"""Reject private paths and likely credentials in the staged publication snapshot."""
import re
import subprocess
from pathlib import PurePosixPath

FILES = subprocess.check_output(["git", "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"]).decode().split("\0")
errors = []
count = 0
for name in filter(None, FILES):
    count += 1
    path = PurePosixPath(name)
    parts = set(path.parts)
    if parts & {"data", "data-demo", ".tmp", ".venv", "node_modules", "dist", "build", "evidence", "strix_runs", ".reticle", ".gradle"}:
        errors.append(f"Private/generated directory staged: {name}")
    if path.name.startswith(".env") and path.name != ".env.example":
        errors.append(f"Environment file staged: {name}")
    if path.suffix.lower() in {".apk", ".idsig", ".keystore", ".jks", ".sqlite3", ".db", ".key"}:
        errors.append(f"Private/generated file staged: {name}")
    if path.suffix.lower() in {".pdf", ".docx"} and name not in {"samples/training-monitor.pdf", "frontend/public/sample-manual.pdf"}:
        errors.append(f"Unapproved document staged: {name}")
    content = subprocess.check_output(["git", "show", f":{name}"])
    if len(content) > 10 * 1024 * 1024:
        errors.append(f"Large file staged: {name}")
    for pattern in [
        rb"gsk_[A-Za-z0-9_-]{20,}",
        rb"gh[pousr]_[A-Za-z0-9]{20,}",
        rb"github_pat_[A-Za-z0-9_]{30,}",
        rb"hf_[A-Za-z0-9]{25,}",
        rb"sk-(?:proj-)?[A-Za-z0-9_-]{24,}",
        rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
        rb"(?i)C:[/\\]Users[/\\](?!runner|Public|Default)[^/\\\s]+",
    ]:
        if re.search(pattern, content):
            errors.append(f"Potential secret or personal machine path: {name}")
            break
if not count:
    raise SystemExit("No staged files to scan.")
if errors:
    raise SystemExit("\n".join(errors))
print(f"Publication check passed for {count} staged files. No blocked paths or matching credential patterns.")
