#!/usr/bin/env python3
"""Copy only the public reading resources from a trusted Mint SQLite database."""

import argparse
import json
import os
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path


# Never back up the entire file and then delete the reader tables. Deleted
# pages, WAL files or new tables could otherwise carry private data along.
TABLES = {
    "books": "id INTEGER PRIMARY KEY, data TEXT NOT NULL",
    "articles": "id INTEGER PRIMARY KEY, book_id INTEGER NOT NULL, chapter INTEGER NOT NULL, data TEXT NOT NULL",
    "packages": "pack_id INTEGER PRIMARY KEY, sort_order INTEGER NOT NULL, data TEXT NOT NULL",
    "cards": "id INTEGER PRIMARY KEY, article_id INTEGER, data TEXT NOT NULL",
    "article_cards": "article_id INTEGER NOT NULL, card_id INTEGER NOT NULL, project_id INTEGER, PRIMARY KEY(article_id, card_id)",
    "dict": "word TEXT PRIMARY KEY, data TEXT NOT NULL",
}
META_KEYS = ("corpus", "book_count", "readable_book_count", "article_count",
             "package_count", "card_count", "imported_at")
READER_FIELDS = json.loads(Path(__file__).with_name("reader-fields.json").read_text(encoding="utf-8"))


def strip_reader_state(record):
    """Clean resource envelopes, without changing the lesson, quiz or story itself."""
    if isinstance(record, dict):
        for field in READER_FIELDS:
            record.pop(field, None)
        for key in ("book", "book_version", "catalog"):
            strip_reader_state(record.get(key))
        for book in record.get("books") or ():
            strip_reader_state(book)
    return record


def resource_json(data):
    return json.dumps(strip_reader_state(json.loads(data)), ensure_ascii=False, separators=(",", ":"))


def export(source, output):
    if output.exists():
        raise FileExistsError(f"Refusing to replace {output}")
    uri = source.resolve(strict=True).as_uri() + "?mode=ro"
    counts = {}
    # Write to a new database, then publish it only after the copy commits.
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        snapshot = Path(tmp) / "library.sqlite"
        with closing(sqlite3.connect(snapshot.as_uri(), uri=True)) as db, db:
            db.execute("PRAGMA trusted_schema=OFF")
            db.create_function("resource_json", 1, resource_json)
            db.execute("ATTACH DATABASE ? AS src", (uri,))
            db.execute("BEGIN")
            db.execute("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
            db.executemany("INSERT INTO meta SELECT key, value FROM src.meta WHERE key=?",
                           [(key,) for key in META_KEYS])
            if not db.execute("SELECT 1 FROM meta WHERE key='corpus'").fetchone():
                raise ValueError("Expected an imported corpus")
            for table, schema in TABLES.items():
                db.execute(f"CREATE TABLE {table} ({schema})")
                columns = [row[1] for row in db.execute(f"PRAGMA main.table_info({table})")]
                # Strip before writing, so even SQLite free pages never contain old progress.
                if table in ("books", "articles", "packages"):
                    columns[columns.index("data")] = "resource_json(data)"
                result = db.execute(f"INSERT INTO main.{table} SELECT {','.join(columns)} FROM src.{table}")
                counts[table] = result.rowcount
            if not all(counts[key] for key in ("books", "articles", "dict")):
                raise ValueError("Empty book, article or dictionary table")
            for key, table in (("book_count", "books"), ("article_count", "articles"),
                               ("package_count", "packages"), ("card_count", "cards"), ("dict_count", "dict")):
                expected = db.execute("SELECT value FROM src.meta WHERE key=?", (key,)).fetchone()
                if expected and int(expected[0]) != counts[table]:
                    raise ValueError(f"Incomplete library: mismatched {key}")
            db.execute("INSERT INTO meta VALUES ('dict_count', ?)", (str(counts["dict"]),))
            db.execute("CREATE INDEX articles_book_chapter ON articles(book_id, chapter, id)")
        snapshot.chmod(0o600)
        os.link(snapshot, output)
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=lambda s: Path(s).absolute())
    args = parser.parse_args()
    print(json.dumps(export(args.source, args.output)))
