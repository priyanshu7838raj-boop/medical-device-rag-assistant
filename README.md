# Medical Device RAG Assistant

DocuSense is an educational retrieval-augmented generation application for medical-device manuals. It extracts text, embeds document passages, searches a persistent vector index, and uses Groq to answer questions with source-page references.

**Educational prototype. Not intended for clinical decision-making, diagnosis, treatment, or operating real medical equipment. Consult approved manufacturer instructions.**

## Demo status

Try the [live DocuSense demo](https://medical-device-rag-assistant.onrender.com/). The free instance may take a minute to wake up.

The demo includes a shared, read-only fictional Aster TM-100 manual. Visitors can also upload one manual up to 10 MiB. The upload is accessible only to the browser session that added it. Provider credentials are configured by the owner as platform secrets, and visitor messages are not saved to the server database.

![Sample library](docs/screenshots/demo-library.png)
![Chat interface](docs/screenshots/demo-chat.png)

These screenshots show the actual local sample-only demo and contain no private documents.

## Problem and features

Long equipment manuals make configuration steps and error-code explanations difficult to locate. DocuSense exposes the passages behind an answer so readers can check the original document.

- PDF extraction preserves physical page positions, including blank pages.
- DOCX, UTF-8 TXT, and Markdown use section references.
- 220-word chunks with 40-word overlap, normalized 384-dimensional BGE embeddings, and exact cosine search with a keyword contribution.
- Persistent SQLite storage and document-scoped retrieval.
- Groq-hosted generation, structured response parsing, citation validation, bullet points, and progressive text display.
- Source text preview and original-document links in the web app.
- Private mode supports upload, duplicate detection, rename, category search, deletion, and conversation history.
- Public demo mode restricts access to the fictional training fixture.
- An optional Android app bundles the same interface with on-device indexing.

## Architecture

```mermaid
flowchart LR
    D[PDF / DOCX / TXT / MD] --> E[Extract text and source locations]
    E --> C[Chunk with overlap]
    C --> B[FastEmbed BGE-small-en-v1.5]
    B --> S[(SQLite text and float32 vectors)]
    U[React interface] --> A[FastAPI]
    A --> Q[Embed question]
    Q --> R[Document-filtered cosine and keyword ranking]
    S --> R
    R --> G[Groq chat completions]
    G --> V[Validate answer and citation IDs]
    V --> U
```

FastAPI serves the built frontend and API from one origin. One ingestion worker indexes files. A generation lock prevents overlapping LLM requests. Embeddings run on the host CPU. Groq receives the question, retrieved passages, and private-mode conversation context. No Ollama installation is required.

The public demo uses the same pipeline with a separate data directory, browser-session upload isolation, and no server-side visitor history.

## Technologies

| Layer | Implementation |
|---|---|
| Backend | Python 3.13, FastAPI, Uvicorn |
| Extraction | pypdf, python-docx |
| Embeddings | FastEmbed / ONNX Runtime, BAAI/bge-small-en-v1.5 |
| Retrieval | NumPy exact cosine similarity and lexical score |
| Storage | SQLite, WAL, foreign keys |
| Generation | Groq OpenAI-compatible chat endpoint, HTTPX |
| Frontend | React 19, TypeScript, Vite, Radix UI, Motion |
| Hosting | Multi-stage Docker image, Render free web service |
| Optional Android | Java, PDFBox-Android, local SQLite |

## Project structure

```text
server.py             API, access control, ingestion, generation
rag.py                Extraction, chunking, embeddings, retrieval
frontend/             Existing React application and mobile preview
android/              Optional Android Studio project
samples/              Fictional sample PDF and document provenance
scripts/              Sample generators and retrieval evaluation
tests/                Backend and runtime checks
docs/                 Deployment, verification, and screenshots
Dockerfile            Full application image
render.yaml           Free-tier sample-demo configuration
.env.example          Configuration names without credentials
```

## Installation

Use Python 3.13 and Node.js 22. Initial embedding model download requires internet access.

```bash
git clone https://github.com/priyanshu7838raj-boop/medical-device-rag-assistant.git
cd medical-device-rag-assistant
python -m venv .venv
# Linux / macOS
source .venv/bin/activate
# Windows PowerShell alternative
# .\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
cd frontend
npm ci
npm run build
cd ..
```

Copy `.env.example` to `.env.local`. Enter `GROQ_API_KEY` locally or through the private app settings. Set `PUBLIC_ORIGIN=http://127.0.0.1:8000`.

```bash
python -m uvicorn server:app --host 127.0.0.1 --port 8000
```

Open [DocuSense locally](http://127.0.0.1:8000). Windows users can also run `start.ps1` to build and launch.

To preview the public demo locally, set `DEMO_MODE=true` and use a new empty `DATA_DIR`. Without an explicit directory, demo mode uses `data-demo/`. It refuses to start with a private-document library. Startup automatically indexes `samples/training-monitor.pdf`.

## Environment configuration

| Variable | Purpose |
|---|---|
| `GROQ_API_KEY` | Backend provider credential |
| `GROQ_MODEL` | Defaults to `openai/gpt-oss-20b` |
| `DEMO_MODE` | `true` enables the public demo with temporary browser-session uploads |
| `DATA_DIR` | Files, database, and model-cache directory |
| `APP_ENV` | `production` enables hosted configuration checks |
| `PUBLIC_ORIGIN` | Exact origin used for host and mutation validation |
| `APP_PASSWORD` | Private hosted library password, at least 16 characters |
| `SESSION_SECRET` | Private hosted signing secret, at least 32 characters |
| `PORT` | Container listening port supplied by the host |

Private production mode requires the password, session secret, and HTTPS origin. Public demo access is anonymous, with library mutations disabled. Enter the demo Groq credential directly into Render's secure environment editor.

## Docker and Render

```bash
docker build -t medical-device-rag-assistant .
docker run --rm --env-file .env.local -p 127.0.0.1:8000:8000 medical-device-rag-assistant
```

Create a Docker Web Service from this repository, explicitly select the **Free** instance, and use the settings in `render.yaml`. On Render, the exact origin defaults to the platform's `RENDER_EXTERNAL_URL`. See [deployment details](docs/deployment.md).

Free hosting may sleep and uses ephemeral disk. The sample index is rebuilt when needed. Demo uploads support up to 100 PDF pages and 200,000 extracted characters. Sessions expire after 12 hours and may reset on redeploy. Use the local app for confidential documents or larger manuals.

## Recruiter walkthrough

1. Open the demo and click **Start Asking Questions** on the sample card, or use **Browse Files** to add your own shareable manual.
2. Ask “How do I export demonstration logs?” and inspect PDF page 2.
3. Ask “What does the blue status light mean?” and inspect PDF page 1.
4. Ask “What clinical alarm thresholds should I set?” The document provides no clinical thresholds, so the assistant should decline to supply them.

See [sample questions and provenance](samples/README.md).

## Testing

```bash
python -m pytest -q
python scripts/evaluate_demo.py
# Requires GROQ_API_KEY and sends fictional excerpts to Groq
python scripts/evaluate_demo.py --live
cd frontend
npm run build
npm run check:runtime
npm audit --omit=dev
```

Backend tests cover parsing, page preservation, isolation, persistence, citations, missing-key behavior, access control, request limits, and public-demo privacy. Their provider and embedding responses are simulated. The evaluation script separately exercises real embeddings and retrieval.

On four synthetic questions across three pages, retrieval returned the expected page in 4/4 cases and ranked it first in 3/4 cases. This is a small functionality check, not a general quality benchmark. See [verification evidence](docs/verification.md).

## Known limitations

- No clinical validation, regulatory certification, or guarantee of answer correctness.
- English-focused embeddings. OCR, diagrams, images, and complex tables require additional processing.
- Exact search loads the selected manual's vectors into RAM and suits small libraries.
- Private upload limits are 1 GiB per PDF and 20 MiB for other supported files. Parsing limits are 1,000 PDF pages, 8 million text characters, and 12,000 chunks. The byte limit does not guarantee every large document fits available RAM.
- One owner, process, and ingestion worker. In-process queues and rate counters reset on restart.
- The public demo shares a global budget of 15 chat requests per minute and permits one generation at a time.
- PDF references use physical page positions, which can differ from printed labels.
- Citation checks validate returned identifiers and inline-reference consistency, not semantic entailment.
- Free hosting has cold starts, constrained RAM, and ephemeral disk.
- Android uses hashed lexical vectors rather than neural BGE embeddings. Large-file handling and security need device testing. Its key uses app-private preferences without additional Keystore encryption.
- Scanned PDFs without searchable text are rejected. Existing private documents and user history are excluded from the repository and demo.

## Android build

Build the frontend, open `android/` in Android Studio, install SDK 35, and run `gradlew assembleDebug`. A fresh checkout uses standard local debug signing. SDK paths, APKs, and signing keys are excluded from Git. This is a sideload prototype.

## Security and licensing

Read [SECURITY.md](SECURITY.md) before hosting private documents. Do not submit patient information or proprietary manuals to a public service. Relevant passages are sent to Groq.

The fictional medical sample is CC0-1.0. The included camera sample is fictional and generated by its script. Libraries and fonts retain their respective licenses. A blanket project license awaits the owner's review of inherited interface and device-preview asset rights.

Official references include [FastEmbed](https://qdrant.tech/documentation/fastembed/), [Groq](https://console.groq.com/docs/text-chat), and [Render free services](https://render.com/docs/free).
