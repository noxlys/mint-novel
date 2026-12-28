#!/usr/bin/env python3
"""Build the local dictionary table from ECDICT CSV and the imported corpus."""

import argparse
import csv
import json
import re
import sqlite3
import time
from pathlib import Path

POS_RE = re.compile(r"^([a-zA-Z]{1,12}\.\s*|\[[^\]]+\]\s*|prep\.\s*|conj\.\s*|pron\.\s*|num\.\s*|art\.\s*|aux\.\s*|int\.\s*|abbr\.\s*)")


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def parse_translation(translation):
    text = (translation or "").replace("\\n", "\n").strip()
    if not text:
        return []
    means = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        m = POS_RE.match(line)
        if m:
            typ = m.group(1)
            rest = line[m.end():].strip()
        else:
            typ = ""
            rest = line
        if rest:
            means.append({"type": typ, "means": rest})
        if len(means) >= 8:
            break
    if not means:
        means.append({"type": "", "means": text[:500]})
    return means


def iter_sentences(obj):
    if isinstance(obj, dict):
        sents = obj.get("sentences")
        if isinstance(sents, list):
            for s in sents:
                if isinstance(s, dict):
                    yield s
        for v in obj.values():
            yield from iter_sentences(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_sentences(v)


def iter_relation_maps(obj):
    if isinstance(obj, dict):
        if isinstance(obj.get("relationMap"), dict):
            yield obj["relationMap"]
        for v in obj.values():
            yield from iter_relation_maps(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_relation_maps(v)


def iter_phrases(obj):
    if isinstance(obj, dict):
        phrases = obj.get("phrases")
        if isinstance(phrases, list):
            for p in phrases:
                if isinstance(p, dict):
                    yield p
        for v in obj.values():
            yield from iter_phrases(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from iter_phrases(v)


def load_ecdict(db, path):
    count = 0
    batch = []
    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f, strict=True)
        if not {"word", "translation"}.issubset(reader.fieldnames or []):
            raise ValueError("ECDICT CSV requires word and translation columns")
        for row in reader:
            if None in row or None in row.values():
                raise ValueError(f"Malformed ECDICT row at line {reader.line_num}")
            word = (row.get("word") or "").strip()
            if not word:
                continue
            key = word.lower()
            translation = (row.get("translation") or "").strip()
            if not translation:
                continue
            means = parse_translation(translation)
            if not means:
                continue
            data = {
                "word": key,
                "phonetic": (row.get("phonetic") or "").strip(),
                "translation": translation,
                "means": means,
                "source": "ecdict",
            }
            batch.append((key, compact(data)))
            count += 1
            if len(batch) >= 5000:
                db.executemany("INSERT OR IGNORE INTO dict(word,data) VALUES(?,?)", batch)
                batch.clear()
    if batch:
        db.executemany("INSERT OR IGNORE INTO dict(word,data) VALUES(?,?)", batch)
    return count


def load_corpus(db):
    words = {}
    phrases = {}
    cur = db.execute("SELECT data FROM articles")
    for (raw,) in cur:
        try:
            article = json.loads(raw)
        except Exception:
            continue
        info = article.get("article_info") or {}
        word_map = {}
        phrase_map = {}
        for rm in iter_relation_maps(info):
            if isinstance(rm.get("word"), dict):
                word_map.update(rm["word"])
            if isinstance(rm.get("phrase"), dict):
                phrase_map.update(rm["phrase"])
        for phrase in iter_phrases(info):
            text = str(phrase.get("text") or "").strip().lower()
            if not text:
                continue
            ids = phrase.get("relationIds") or []
            tr = ""
            for rid in ids:
                entry = phrase_map.get(str(rid)) or word_map.get(str(rid)) or {}
                if entry.get("translate"):
                    tr = entry["translate"]
                    break
            if tr:
                phrases.setdefault(text, tr)
        for sent in iter_sentences(info):
            for w in sent.get("words") or []:
                if not isinstance(w, dict) or w.get("type") != 0:
                    continue
                text = str(w.get("text") or "").strip().lower()
                if not text or text in words:
                    continue
                ids = w.get("relationIds") or []
                tr = ""
                for rid in ids:
                    entry = word_map.get(str(rid)) or phrase_map.get(str(rid)) or {}
                    if entry.get("translate"):
                        tr = entry["translate"]
                        break
                if tr:
                    words[text] = {"translate": tr, "exams": w.get("exams") or []}
    return words, phrases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", default="mint.db", help="SQLite database")
    parser.add_argument("--ecdict", default="", help="ECDICT CSV path (optional)")
    parser.add_argument("--skip-corpus", action="store_true")
    args = parser.parse_args()
    started = time.monotonic()
    db_path = Path(args.db)
    with sqlite3.connect(db_path) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.execute("PRAGMA synchronous=NORMAL")
        db.execute("PRAGMA temp_store=MEMORY")
        db.execute("CREATE TABLE IF NOT EXISTS dict (word TEXT PRIMARY KEY, data TEXT NOT NULL)")
        ecdict_count = 0
        if args.ecdict:
            db.execute("DELETE FROM dict")
            ecdict_count = load_ecdict(db, args.ecdict)
            if not ecdict_count:
                raise ValueError("ECDICT contains no translated words")
            print(f"[ecdict] processed {ecdict_count} entries", flush=True)
        word_count = phrase_count = 0
        if not args.skip_corpus:
            words, phrases = load_corpus(db)
            word_count = len(words)
            phrase_count = len(phrases)

            def put_corpus_entry(key, translate, exams=None):
                row = db.execute("SELECT data FROM dict WHERE word=?", (key,)).fetchone()
                if row:
                    if " " not in key:
                        return
                    try:
                        existing = json.loads(row[0])
                    except Exception:
                        existing = {}
                    means = existing.get("means") or []
                    if not any(m.get("means") == translate for m in means):
                        means = [{"type": "", "means": translate}] + means
                        existing["means"] = means[:8]
                        existing["corpusTranslation"] = translate
                        db.execute("UPDATE dict SET data=? WHERE word=?", (compact(existing), key))
                else:
                    data = {
                        "word": key,
                        "phonetic": "",
                        "translation": translate,
                        "means": [{"type": "", "means": translate}],
                        "exams": exams or [],
                        "source": "corpus",
                    }
                    db.execute("INSERT INTO dict(word,data) VALUES(?,?)", (key, compact(data)))

            for word, item in words.items():
                put_corpus_entry(word, item["translate"], item.get("exams") or [])
            for phrase, translate in phrases.items():
                put_corpus_entry(phrase, translate)
        total = db.execute("SELECT COUNT(*) FROM dict").fetchone()[0]
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='meta'").fetchone():
            db.execute("INSERT OR REPLACE INTO meta(key,value) VALUES ('dict_count',?)", (str(total),))
        db.commit()
        db.execute("PRAGMA optimize")
        print(json.dumps({
            "database": str(db_path),
            "ecdict_entries": ecdict_count,
            "corpus_words": word_count,
            "corpus_phrases": phrase_count,
            "dict_total": total,
            "elapsed_seconds": round(time.monotonic() - started, 1),
        }, ensure_ascii=False))


if __name__ == "__main__":
    main()
