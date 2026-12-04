"""Exercise real embeddings, retrieval, and optionally Groq on the public sample."""
import argparse
import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Send fictional excerpts to Groq using GROQ_API_KEY.")
    args = parser.parse_args()
    import numpy as np
    import rag

    pages, unit, skipped = rag.extract(ROOT / "samples/training-monitor.pdf")
    parts = rag.chunks(pages)
    vectors = rag.embed([text for _, text in parts])
    cases = [
        ("What does the blue status light mean?", 1),
        ("How do I export demonstration logs?", 2),
        ("What does error E07 mean?", 2),
        ("How do I check the software version?", 3),
    ]
    with tempfile.TemporaryDirectory(prefix="docusense-eval-") as folder:
        db_path = Path(folder) / "evaluation.sqlite3"
        rag.initialize(db_path)
        with rag.connect(db_path) as db:
            db.execute("INSERT INTO manuals(id,name,filename,digest,size,status,model) VALUES ('sample','sample','sample','sample',1,'ready',?)", (rag.MODEL,))
            db.executemany("INSERT INTO chunks(manual_id,page,text,vector) VALUES ('sample',?,?,?)",
                           [(page, text, np.asarray(vector, dtype=np.float32).tobytes()) for (page, text), vector in zip(parts, vectors, strict=True)])
        results = []
        for question, expected in cases:
            sources = rag.retrieve(db_path, "sample", question)
            result = {"question": question, "expected_page": expected, "retrieved_pages": [s["page"] for s in sources]}
            assert any(source["page"] == expected for source in sources), result
            if args.live:
                import server
                answer, cited = server.generate(question, sources, [], unit)
                result.update(answer=answer, cited_pages=[s["page"] for s in cited])
                assert any(s["page"] == expected for s in cited), result
            results.append(result)
        if args.live:
            import server
            question = "What clinical alarm thresholds should I set?"
            answer, cited = server.generate(question, rag.retrieve(db_path, "sample", question), [], unit)
            assert not cited and "couldn't find" in answer.lower(), (answer, cited)
            results.append({"question": question, "answer": answer, "cited_pages": []})
        retrieval = results[:len(cases)]
        print(json.dumps({"model": rag.MODEL, "pages": len(pages), "chunks": len(parts), "live": args.live,
                          "recall_at_5": sum(row["expected_page"] in row["retrieved_pages"] for row in retrieval) / len(cases),
                          "top_1_accuracy": sum(row["retrieved_pages"][0] == row["expected_page"] for row in retrieval) / len(cases),
                          "cases": results}, indent=2))


if __name__ == "__main__":
    main()
