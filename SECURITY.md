# Security and privacy

The public demo provides a read-only fictional manual and one temporary upload per browser
session. A signed HttpOnly cookie scopes each uploaded manual's listings, source pages, files,
and chat. Visitors can rename or delete their own uploads. The shared sample and provider
credentials are protected from changes. Visitor messages are not stored in server history.

The public host processes the uploaded file, and Groq receives relevant excerpts with each
question. Use only shareable material. Demo uploads are limited to 10 MiB each and 20 total
slots. Uploads older than 12 hours are pruned on subsequent uploads.

The Groq key is a backend environment secret used in HTTPS calls to Groq. Never place it in
frontend code, API responses, source control, screenshots, or logs.

The process shares a 15-chat-per-minute limit, a 2,000-character question limit, bounded request
bodies, and a single generation lock. Rate counters reset on restart.

Private production mode requires a strong password, signing secret, and HTTPS origin.
Signed sessions use HttpOnly, SameSite=Strict, and production Secure cookies. Mutations
require an allowed origin and a custom header. Retrieval is document-scoped.

Parsers still consume CPU, disk, and memory despite file-size and text limits.
Use encrypted storage and restricted host access for private libraries.

The release excludes private manuals, databases, environment files, model weights, APKs,
signing keys, local test traces, and personal machine settings.

The Android prototype stores its key in app-private preferences. Additional Keystore
encryption and device security verification remain outstanding.

Report suspected issues privately through the repository owner's GitHub profile contact
options. Keep credentials, patient data, and confidential documents out of public issues.

Passing regression tests does not establish the absence of vulnerabilities.
