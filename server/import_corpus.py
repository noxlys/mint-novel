#!/usr/bin/env python3
"""Import the Mint Novel corpus ZIP into the server's SQLite database."""

import argparse
import json
import sqlite3
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from export_library import META_KEYS, strip_reader_state


def read_json(archive, name):
    return json.loads(archive.read(name))


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def phrase_names(article_info):
    result = {}
    content = article_info.get("content") or {}
    for phrase in content.get("phrases") or []:
        if not isinstance(phrase, dict):
            continue
        for relation_id in phrase.get("relationIds") or []:
            result[str(relation_id)] = phrase.get("text") or ""
    return result


def card_candidates(article):
    info = article.get("article_info") or {}
    relation_map = info.get("relationMap") or {}
    names = phrase_names(info)
    for relation_type in ("phrase", "word", "sentence", "pastExam"):
        entries = relation_map.get(relation_type) or {}
        if not isinstance(entries, dict):
            continue
        for relation_id, entry in entries.items():
            if not isinstance(entry, dict):
                continue
            points = entry.get("point") or []
            point_infos = entry.get("pointInfo") or []
            info_by_id = {str(p.get("id")): p for p in point_infos if isinstance(p, dict)}
            for point_id in points:
                point_info = info_by_id.get(str(point_id), {})
                card_id = point_info.get("id", point_id)
                try:
                    card_id = int(card_id)
                except (TypeError, ValueError):
                    continue
                label = point_info.get("label") or point_info.get("displayName") or ""
                name = names.get(str(relation_id)) or entry.get("name") or ""
                translate = entry.get("translate") or ""
                explain = entry.get("explain") or translate
                if relation_type == "word" and not name:
                    name = label if label and label != "abandon" else ""
                if relation_type in ("sentence", "pastExam"):
                    explain = explain or translate
                project_id = point_info.get("projectId")
                card = {
                    "id": card_id,
                    "bizType": 1,
                    "componentName": "articlePhrase",
                    "attrs": {
                        "name": name or (label if label != "abandon" else ""),
                        "types": [6],
                        "cultureTypes": None,
                        "translate": translate,
                        "explain": explain,
                    },
                }
                yield card_id, project_id, card


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", help="source corpus ZIP")
    parser.add_argument("--db", default="mint.db", help="destination SQLite file")
    args = parser.parse_args()

    archive_path = Path(args.archive)
    db_path = Path(args.db)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    started = time.monotonic()
    with zipfile.ZipFile(archive_path) as zf, sqlite3.connect(db_path) as db:
        root = next((n[:-len("catalog.json")] for n in zf.namelist() if n.endswith("/catalog.json")), None)
        if not root:
            raise SystemExit("ZIP does not contain catalog.json")
        books_all = read_json(zf, root + "bookscan/books_all.json")
        catalog = read_json(zf, root + "catalog.json")
        packages = read_json(zf, root + "packages.json")
        readable_ids = {int(book["book_id"]) for book in catalog}
        bookscan = {int(book["book_id"]): book for book in books_all}
        raw_names = sorted(n for n in zf.namelist() if n.startswith(root + "raw/") and n.endswith(".json"))
        if not readable_ids or not bookscan or not raw_names:
            raise ValueError("Incomplete corpus: expected a catalog, books and raw chapter files")

        db.executescript("""
          PRAGMA journal_mode=WAL;
          PRAGMA synchronous=NORMAL;
          PRAGMA temp_store=MEMORY;
          CREATE TABLE IF NOT EXISTS books (id INTEGER PRIMARY KEY, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS articles (id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS cards (id INTEGER PRIMARY KEY, article_id INTEGER, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY AUTOINCREMENT, article_id INTEGER, sentence_id TEXT, content TEXT, created_at TEXT);
          CREATE TABLE IF NOT EXISTS star_words (word TEXT PRIMARY KEY, data TEXT, created_at TEXT);
          CREATE TABLE IF NOT EXISTS bookshelf (book_id INTEGER PRIMARY KEY, created_at TEXT);
          CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
          CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
          CREATE TABLE IF NOT EXISTS story_state (key TEXT PRIMARY KEY, value TEXT);
          CREATE TABLE IF NOT EXISTS packages (pack_id INTEGER PRIMARY KEY, sort_order INTEGER NOT NULL, data TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS article_cards (article_id INTEGER NOT NULL, card_id INTEGER NOT NULL, project_id INTEGER, PRIMARY KEY(article_id, card_id));
          CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS dict (word TEXT PRIMARY KEY, data TEXT NOT NULL);
          CREATE INDEX IF NOT EXISTS idx_articles_book_chapter ON articles(book_id, chapter);
          CREATE INDEX IF NOT EXISTS idx_article_cards_article ON article_cards(article_id);
          CREATE INDEX IF NOT EXISTS idx_packages_sort ON packages(sort_order);
        """)

        readable_catalog = {int(b["book_id"]): b for b in catalog}
        with db:
            # Replace resources and invalidate the derived chapter index together.
            # Keep reader state, the independently installed dictionary and its count.
            for table in ("books", "articles", "cards", "packages", "article_cards"):
                db.execute(f"DELETE FROM {table}")
            db.executemany("DELETE FROM meta WHERE key=?", [(key,) for key in META_KEYS + ("article_briefs:v1",)])
            insert_book = db.cursor()
            for bid, base in bookscan.items():
                info = read_json(zf, f"{root}bookscan/info/{bid}.json").get("data") or {}
                merged = {**base, **info}
                merged["id"] = bid
                merged["readable"] = bid in readable_ids
                merged["catalog"] = readable_catalog.get(bid)
                merged["option_tags"] = info.get("optionTags", base.get("option_tags", [])) or []
                merged["status"] = info.get("status", 0)
                insert_book.execute("INSERT INTO books(id,data) VALUES(?,?)", (bid, compact(strip_reader_state(merged))))

            db.executemany(
                "INSERT INTO packages(pack_id,sort_order,data) VALUES(?,?,?)",
                [(int(p["pack_id"]), i, compact(strip_reader_state(p))) for i, p in enumerate(packages)],
            )

            article_count = 0
            card_count = 0
            insert_article = db.cursor()
            insert_card = db.cursor()
            insert_mapping = db.cursor()
            canonical = {}
            has_readable_chapter = False
            for name in raw_names:
                raw = read_json(zf, name)
                article = strip_reader_state(raw.get("data") or {})
                if not article:
                    continue
                bid = int((article.get("book") or {}).get("book_id") or name.split("/")[-2])
                article["book_id"] = bid
                aid = int(article["id"])
                chapter = int(article.get("chapter") or 0)
                insert_article.execute("INSERT INTO articles(id,book_id,chapter,data) VALUES(?,?,?,?)", (aid, bid, chapter, compact(article)))
                article_count += 1
                if bid in readable_ids and bid in bookscan:
                    has_readable_chapter = True
                for cid, project_id, card in card_candidates(article):
                    if cid not in canonical:
                        canonical[cid] = card
                        insert_card.execute("INSERT INTO cards(id,article_id,data) VALUES(?,?,?)", (cid, aid, compact(card)))
                        card_count += 1
                    insert_mapping.execute("INSERT OR IGNORE INTO article_cards(article_id,card_id,project_id) VALUES(?,?,?)", (aid, cid, project_id))

            if not has_readable_chapter:
                raise ValueError("Incomplete corpus: no chapters matched a readable book")
            db.executemany("INSERT INTO meta(key,value) VALUES(?,?)", [
                ("corpus", "mint-novel-2026-12-17"),
                ("book_count", str(len(bookscan))),
                ("readable_book_count", str(len(readable_ids))),
                ("article_count", str(article_count)),
                ("package_count", str(len(packages))),
                ("card_count", str(card_count)),
                ("imported_at", datetime.now(timezone.utc).isoformat(timespec="microseconds")),
            ])
        db.execute("PRAGMA optimize")
        print(json.dumps({
            "database": str(db_path), "books": len(bookscan), "readable_books": len(readable_ids),
            "articles": article_count, "packages": len(packages), "cards": card_count,
            "elapsed_seconds": round(time.monotonic() - started, 1),
        }, ensure_ascii=False))


if __name__ == "__main__":
    main()
