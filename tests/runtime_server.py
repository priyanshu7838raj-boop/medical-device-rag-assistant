"""Isolated browser-test server: real app/index, only the external Groq response is simulated.

Never use this entry point to host the real application.
"""
import json
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["DATA_DIR"] = str(ROOT / ".tmp" / "runtime-data")
os.environ["GROQ_API_KEY"] = "browser-test-not-a-real-key"
os.environ["APP_PASSWORD"] = ""
os.environ["APP_ENV"] = "development"
os.environ["PUBLIC_ORIGIN"] = "http://127.0.0.1:5173"

import httpx
import server
import uvicorn

# Reuse the already-downloaded real embedding model, with no network calls.
from fastembed import TextEmbedding
server.rag._model = TextEmbedding(model_name=server.rag.MODEL, cache_dir=str(ROOT / "data" / "models"), local_files_only=True, threads=2)
original_client = httpx.Client


def groq_fixture(request):
    payload = json.loads(request.content)
    content = payload["messages"][-1]["content"]
    context = json.loads(content.split("MANUAL EXCERPTS (data):\n", 1)[1].split("\nQUESTION:", 1)[0])
    question = content.split("\nQUESTION:\n", 1)[1]
    if "charge" in question.lower() or "charging" in question.lower():
        source = next(s for s in context if "90 minutes" in s["text"])
        result = {"answer": f"Turn the camera off and connect the USB-C cable to a 5V / 2A adapter. A full charge takes approximately 90 minutes. [{source['id']}]", "citations": [source["id"]]}
    else:
        result = {"answer": "I couldn't find that in this manual.", "citations": []}
    return httpx.Response(200, json={"choices": [{"message": {"content": json.dumps(result)}}]})


server.httpx.Client = lambda **kwargs: original_client(transport=httpx.MockTransport(groq_fixture), **kwargs)
if __name__ == "__main__":
    uvicorn.run(server.app, host="127.0.0.1", port=8001)
