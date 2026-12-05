"""Page-preserving extraction and a persistent, exact vector index for one owner."""
import re
import os
import sqlite3
import threading
import zipfile
from contextlib import contextmanager
from pathlib import Path

import numpy as np
from docx import Document
from pypdf import PdfReader

MODEL = "BAAI/bge-small-en-v1.5"
_model = None
_embedding_lock = threading.Lock()


def embed(texts, *, query=False):
    global _model
    with _embedding_lock:
        if _model is None:
            from fastembed import TextEmbedding
            cache = Path(os.getenv("DATA_DIR", Path(__file__).parent / "data")) / "models"
            threads = 1 if os.getenv("DEMO_MODE", "").lower() == "true" else 2
            _model = TextEmbedding(model_name=MODEL, threads=threads, cache_dir=str(cache))
        method = _model.query_embed if query else _model.passage_embed
        vectors = np.asarray(list(method(texts)), dtype=np.float32)
    return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)


def extract(path: Path, *, max_pages=1000, max_text=8_000_000, max_docx_bytes=64 * 1024 * 1024):
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        with path.open("rb") as stream:
            if stream.read(5) != b"%PDF-":
                raise ValueError("This file is not a valid PDF.")
            reader = PdfReader(stream)
            if reader.is_encrypted:
                raise ValueError("Remove the PDF password before uploading.")
            if len(reader.pages) > max_pages:
                raise ValueError(f"Please upload a manual with at most {max_pages:,} pages.")
            pages = []
            total = 0
            for page in reader.pages:
                text = page.extract_text() or ""
                total += len(text)
                if total > max_text:
                    raise ValueError("This manual contains too much text. Split it into smaller files.")
                pages.append(text)
            if not any(p.strip() for p in pages):
                raise ValueError("This PDF is scanned or has no readable text. Run OCR before uploading.")
            return pages, "page", sum(not p.strip() for p in pages)
    if suffix == ".docx":
        with zipfile.ZipFile(path) as archive:
            if sum(i.file_size for i in archive.infolist()) > max_docx_bytes:
                raise ValueError("The expanded Word document is too large.")
        doc = Document(path)
        text = "\n".join([p.text for p in doc.paragraphs] + [" | ".join(c.text for c in row.cells) for t in doc.tables for row in t.rows])
    else:
        try:
            text = path.read_text(encoding="utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ValueError("Save text manuals as UTF-8 and try again.") from exc
        if "\x00" in text:
            raise ValueError("This file contains binary data, not readable text.")
    if not text.strip():
        raise ValueError("This manual contains no readable text.")
    if len(text) > max_text:
        raise ValueError("This manual contains too much text.")
    # Word/text formats have no stable printed pagination; never invent PDF page numbers.
    words = text.split()
    return [" ".join(words[i:i + 600]) for i in range(0, len(words), 600)], "section", 0


def chunks(pages):
    result = []
    for number, page in enumerate(pages, 1):
        words = page.split()
        for start in range(0, len(words), 180):
            text = " ".join(words[start:start + 220])
            if text:
                result.append((number, text))
    if len(result) > 12000:
        raise ValueError("This manual needs more than 12,000 chunks. Please split it.")
    return result


@contextmanager
def connect(path):
    db = sqlite3.connect(path, timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    try:
        with db:
            yield db
    finally:
        db.close()


def initialize(path):
    with connect(path) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS manuals (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, filename TEXT NOT NULL,
                digest TEXT NOT NULL UNIQUE, size INTEGER NOT NULL,
                category TEXT NOT NULL DEFAULT 'Other', status TEXT NOT NULL,
                progress INTEGER NOT NULL DEFAULT 0, error TEXT,
                units INTEGER NOT NULL DEFAULT 0, unit TEXT NOT NULL DEFAULT 'page',
                skipped INTEGER NOT NULL DEFAULT 0, model TEXT NOT NULL,
                created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            );
            CREATE TABLE IF NOT EXISTS pages (
                manual_id TEXT REFERENCES manuals(id) ON DELETE CASCADE,
                number INTEGER NOT NULL, text TEXT NOT NULL,
                PRIMARY KEY(manual_id, number)
            );
            CREATE TABLE IF NOT EXISTS chunks (
                id INTEGER PRIMARY KEY, manual_id TEXT REFERENCES manuals(id) ON DELETE CASCADE,
                page INTEGER NOT NULL, text TEXT NOT NULL, vector BLOB NOT NULL
            );
            CREATE INDEX IF NOT EXISTS chunks_manual ON chunks(manual_id);
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY, manual_id TEXT REFERENCES manuals(id) ON DELETE CASCADE,
                role TEXT NOT NULL, content TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]',
                created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
            );
        """)
        if "demo_owner" not in {row["name"] for row in db.execute("PRAGMA table_info(manuals)")}:
            db.execute("ALTER TABLE manuals ADD COLUMN demo_owner TEXT")
        db.execute("UPDATE manuals SET status='error',error='Indexing was interrupted. Delete this upload and try again.' WHERE status IN ('queued','processing')")


def retrieve(db_path, manual_id, question, limit=5):
    with connect(db_path) as db:
        rows = db.execute("SELECT page,text,vector FROM chunks WHERE manual_id=?", (manual_id,)).fetchall()
    if not rows:
        return []
    query = embed([question], query=True)[0]
    vectors = np.stack([np.frombuffer(r["vector"], dtype=np.float32) for r in rows])
    dense = vectors @ query
    terms = set(re.findall(r"\w+", question.lower()))
    lexical = np.array([len(terms & set(re.findall(r"\w+", r["text"].lower()))) / max(len(terms), 1) for r in rows])
    ranking = dense * .85 + lexical * .15
    # shortcut: exact cosine search suits a personal library; move to Qdrant for larger/multi-user collections.
    indices = np.argsort(ranking)[::-1][:limit]
    return [{"id": i + 1, "page": rows[index]["page"], "text": rows[index]["text"]} for i, index in enumerate(indices) if dense[index] >= .35]
