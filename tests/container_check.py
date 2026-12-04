"""Run inside the built image: real production config and session checks, no external API calls."""
import os

os.environ.update(
    APP_ENV="production",
    APP_PASSWORD="container-test-password-only",
    SESSION_SECRET="container-test-session-secret-not-for-deployment-12345",
    PUBLIC_ORIGIN="https://localhost",
)
import fastembed
from fastapi.testclient import TestClient
from server import app

with TestClient(app, base_url="https://localhost", headers={"X-DocuSense": "1", "Origin": "https://localhost"}) as client:
    assert client.get("/").status_code == 200
    assert client.get("/api/manuals").status_code == 401
    response = client.post("/api/login", json={"password": os.environ["APP_PASSWORD"]})
    assert response.status_code == 200
    assert "Secure" in response.headers["set-cookie"] and "HttpOnly" in response.headers["set-cookie"]
    assert client.get("/api/manuals").json() == []
    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/manuals").status_code == 401
    assert client.get("/api/status").headers["strict-transport-security"] == "max-age=31536000"
assert os.getuid() != 0
print("Production container check passed: non-root, embedding runtime, static UI, auth, secure cookies, logout, HSTS.")
