import json
import time
from io import BytesIO
from unittest.mock import MagicMock

import httpx
import numpy as np
import pytest
from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from reportlab.pdfgen import canvas

import rag
import server


def pdf_bytes(texts):
    stream = BytesIO()
    pdf = canvas.Canvas(stream)
    for text in texts:
        pdf.drawString(50, 700, text)
        pdf.showPage()
    pdf.save()
    return stream.getvalue()


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(server, "DB", tmp_path / "test.sqlite3")
    monkeypatch.setattr(server, "DATA", tmp_path)
    monkeypatch.setattr(server, "PASSWORD", "")
    monkeypatch.setattr(server, "PRODUCTION", False)
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")
    monkeypatch.setattr(server.pool, "submit", lambda fn, *args: fn(*args))
    monkeypatch.setattr(server.pool, "shutdown", lambda **kwargs: None)
    monkeypatch.setattr(rag, "embed", lambda texts, **kwargs: np.array([[1., 0., 0.] for _ in texts], dtype=np.float32))
    server.rates.clear()
    with TestClient(server.app, headers={"X-DocuSense": "1"}) as client:
        yield client


def test_groq_settings(client, monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY")
    endpoint = "/api/settings/groq"
    assert client.put(endpoint, json={"key": "invalid"}).status_code == 422
    assert not client.get("/api/status").json()["groq_configured"]
    key = "gsk_test_fixture"
    assert client.put(endpoint, json={"key": key}, headers={"X-DocuSense": ""}).status_code == 403
    result = client.put(endpoint, json={"key": key})
    assert result.json() == {"groq_configured": True}
    assert client.get("/api/status").json()["groq_configured"]
    assert key in (server.DATA / ".groq.env").read_text()
    monkeypatch.setattr(server, "PASSWORD", "test-owner-password")
    assert client.put(endpoint, json={"key": key}).status_code == 401


def test_public_demo_privacy_and_write_protection(client, monkeypatch):
    monkeypatch.setattr(server, "DEMO", True)
    server.seed_demo()
    manual = client.get("/api/manuals").json()[0]
    assert "Aster" in manual["name"]
    assert client.get("/api/status").json()["demo"]
    endpoint = f"/api/manuals/{manual['id']}"
    for method, url, body in [
        ("PUT", "/api/settings/groq", {"key": "gsk_fixture"}),
        ("PATCH", endpoint, {"name": "changed", "category": "Other"}),
        ("DELETE", endpoint, None),
    ]:
        assert client.request(method, url, json=body).status_code == 403
    response = client.post(endpoint + "/chat", json={"question": "Who are you?"})
    assert response.status_code == 200
    assert client.get(endpoint + "/messages").json() == []
    with rag.connect(server.DB) as db:
        assert db.execute("SELECT count(*) FROM messages").fetchone()[0] == 0


def test_demo_uploads_are_isolated_by_browser(client, monkeypatch):
    monkeypatch.setattr(server, "DEMO", True)
    server.seed_demo()
    client.get("/api/status")
    private = upload(client, content=b"Fictional lavender switch test.", name="private.txt")
    assert not private["sample"] and private["status"] == "ready"
    endpoint = f"/api/manuals/{private['id']}"
    assert client.get(endpoint + "/pages/1").json()["text"] == "Fictional lavender switch test."
    assert len(client.get("/api/manuals").json()) == 2
    with TestClient(server.app, headers={"X-DocuSense": "1"}) as visitor:
        visitor.get("/api/status")
        assert all(row["sample"] for row in visitor.get("/api/manuals").json())
        for tail in ("/pages/1", "/file", "/messages"):
            assert visitor.get(endpoint + tail).status_code == 404
        assert visitor.post(endpoint + "/chat", json={"question": "Who are you?"}).status_code == 404
        assert visitor.delete(endpoint).status_code == 404
        other = upload(visitor, content=b"Fictional lavender switch test.", name="private.txt")
        assert other["id"] != private["id"]
    assert client.delete(endpoint).status_code == 200


def test_demo_refuses_private_library(client, monkeypatch):
    upload(client)
    monkeypatch.setattr(server, "DEMO", True)
    with pytest.raises(RuntimeError, match="sample-only"):
        server.seed_demo()


def upload(client, content=None, name="manual.pdf"):
    response = client.post("/api/manuals", files={"file": (name, content or pdf_bytes(["Camera uses battery FN120.", "Charge using USB-C for 90 minutes."]), "application/pdf")})
    assert response.status_code == 200, response.text
    return response.json()


def test_pdf_page_numbers_survive_empty_pages(tmp_path):
    path = tmp_path / "manual.pdf"
    path.write_bytes(pdf_bytes(["First page", "", "Third page"]))
    pages, unit, skipped = rag.extract(path)
    assert unit == "page" and skipped == 1 and len(pages) == 3
    assert [number for number, text in rag.chunks(pages)] == [1, 3]


def test_non_pdf_formats_use_sections(tmp_path):
    path = tmp_path / "manual.docx"
    document = Document()
    document.add_paragraph("Use a USB-C cable.")
    document.save(path)
    pages, unit, _ = rag.extract(path)
    assert unit == "section" and "USB-C" in pages[0]
    path = tmp_path / "manual.txt"
    path.write_text("word " * 650)
    pages, unit, _ = rag.extract(path)
    assert unit == "section" and len(pages) == 2


def test_chunking_preserves_page_and_overlap():
    result = rag.chunks([" ".join(f"w{i}" for i in range(450)), "Second page"])
    assert result[0][1].split()[-40:] == result[1][1].split()[:40]
    assert result[-1] == (2, "Second page")


def test_upload_persistence_dedup_and_manual_isolation(client):
    content = pdf_bytes(["Camera uses battery FN120.", "Charge using USB-C for 90 minutes."])
    first = upload(client, content)
    duplicate = upload(client, content)
    second = upload(client, pdf_bytes(["A vacuum filter must be rinsed."]))
    assert first["id"] == duplicate["id"] != second["id"]
    assert first["status"] == "ready" and first["units"] == 2
    assert "filename" not in first
    sources = rag.retrieve(server.DB, first["id"], "charging")
    assert all("vacuum" not in s["text"] for s in sources)
    assert client.get(f"/api/manuals/{first['id']}/pages/2").json()["text"].startswith("Charge")
    assert client.get(f"/api/manuals/{first['id']}/file").headers["content-type"] == "application/pdf"
    assert "sandbox" in client.get(f"/api/manuals/{first['id']}/file").headers["content-security-policy"]


def test_chat_saves_answer_and_sources(client, monkeypatch):
    manual = upload(client)
    monkeypatch.setattr(server, "generate", lambda q, sources, h, unit: ("Charge for 90 minutes [p. 2].", [next(s for s in sources if s["page"] == 2)]))
    response = client.post(f"/api/manuals/{manual['id']}/chat", json={"question": "How long should I charge it?"})
    assert response.status_code == 200 and response.json()["sources"][0]["page"] == 2
    saved = client.get(f"/api/manuals/{manual['id']}/messages").json()
    assert [m["role"] for m in saved] == ["user", "assistant"]
    assert saved[1]["sources"][0]["page"] == 2


def test_groq_generation_validates_references(monkeypatch):
    response = httpx.Response(200, request=httpx.Request("POST", "https://api.groq.com"), json={"choices": [{"message": {"content": json.dumps({"answer": "Charge for 90 minutes [1].", "citations": [1]})}}]})
    mocked = MagicMock()
    mocked.__enter__.return_value.post.return_value = response
    monkeypatch.setattr(server.httpx, "Client", lambda **kwargs: mocked)
    monkeypatch.setenv("GROQ_API_KEY", "test-key-not-real")
    sources = [{"id": 1, "page": 2, "text": "Charge for 90 minutes."}]
    answer, citations = server.generate("How long?", sources, [], "page")
    assert "[p. 2]" in answer and citations == sources
    payload = mocked.__enter__.return_value.post.call_args.kwargs["json"]
    assert payload["temperature"] == 0 and "untrusted" in payload["messages"][0]["content"]
    for bad in [{"answer": "Invented [99].", "citations": [99]}, {"answer": "No reference", "citations": [1]}, {"answer": "Invented [1] [99]", "citations": [1]}]:
        mocked.__enter__.return_value.post.return_value = httpx.Response(200, request=response.request, json={"choices": [{"message": {"content": json.dumps(bad)}}]})
        answer, citations = server.generate("How long?", sources, [], "page")
        assert not citations and "couldn't find" in answer


def test_missing_groq_does_not_fake_answer(client, monkeypatch):
    manual = upload(client)
    monkeypatch.delenv("GROQ_API_KEY")
    response = client.post(f"/api/manuals/{manual['id']}/chat", json={"question": "How long?"})
    assert response.status_code == 503
    assert client.get(f"/api/manuals/{manual['id']}/messages").json() == []


def test_assistant_intro_without_retrieval(client, monkeypatch):
    manual = upload(client)
    monkeypatch.delenv("GROQ_API_KEY")
    endpoint = f"/api/manuals/{manual['id']}/chat"
    for question in ("Who are you?", "What can you help me with?", "What’s your name?"):
        response = client.post(endpoint, json={"question": question})
        assert response.status_code == 200
        assert "your manual assistant" in response.json()["answer"]
        assert response.json()["sources"] == []
    response = client.post(endpoint, json={"question": "What can you do if the camera freezes?"})
    assert response.status_code == 503


def test_refusal_when_no_relevant_sources(client, monkeypatch):
    manual = upload(client)
    monkeypatch.setattr(rag, "retrieve", lambda *args: [])
    response = client.post(f"/api/manuals/{manual['id']}/chat", json={"question": "What is tomorrow's weather?"})
    assert response.status_code == 200 and response.json()["sources"] == []
    assert "couldn't find" in response.json()["answer"]


def test_rejects_unsafe_uploads_and_scanned_pdf(client):
    assert client.post("/api/manuals", files={"file": ("attack.exe", b"payload")}).status_code == 415
    fake = upload(client, b"not a PDF")
    assert fake["status"] == "error"
    blank = BytesIO()
    writer = PdfWriter()
    writer.add_blank_page(300, 300)
    writer.write(blank)
    scanned = upload(client, blank.getvalue())
    assert scanned["status"] == "error" and "OCR" in scanned["error"]
    traversal = upload(client, pdf_bytes(["Unique text"]), "../../outside.pdf")
    assert traversal["name"] == "outside.pdf"


def test_auth_csrf_and_session_logout(client, monkeypatch):
    manual = upload(client)
    monkeypatch.setattr(server, "PASSWORD", "a-long-unique-test-password")
    assert client.get("/api/manuals").status_code == 401
    assert client.get(f"/api/manuals/{manual['id']}/file").status_code == 401
    assert client.post("/api/login", json={"password": "wrong"}).status_code == 401
    response = client.post("/api/login", json={"password": server.PASSWORD})
    assert response.status_code == 200 and "HttpOnly" in response.headers["set-cookie"]
    assert client.get("/api/manuals").status_code == 200
    assert client.post("/api/logout", headers={"Origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/logout", headers={"X-DocuSense": ""}).status_code == 403
    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/manuals").status_code == 401


def test_edit_delete_cascades_and_invalid_ids(client):
    manual = upload(client)
    path = f"/api/manuals/{manual['id']}"
    response = client.patch(path, json={"name": "My camera", "category": "Electronics"})
    assert response.status_code == 200 and response.json()["name"] == "My camera"
    assert client.patch(path, json={"name": "  ", "category": "bad"}).status_code == 422
    assert client.delete(path).status_code == 200
    assert client.get(path + "/pages/1").status_code == 404
    with rag.connect(server.DB) as db:
        assert db.execute("SELECT count(*) FROM chunks").fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM pages").fetchone()[0] == 0
    assert not list(server.DATA.glob("*.pdf"))


def test_body_limits_and_security_headers(client):
    assert client.post("/api/login", content=b"x" * 65537).status_code == 413
    response = client.get("/api/manuals")
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "frame-ancestors 'self'" in response.headers["content-security-policy"]


def test_index_interruptions_recover(client):
    with rag.connect(server.DB) as db:
        db.execute("INSERT INTO manuals(id,name,filename,digest,size,status,model) VALUES ('interrupted','x','x','x',1,'processing',?)", (rag.MODEL,))
    rag.initialize(server.DB)
    assert server.get_manual("interrupted")["status"] == "error"
