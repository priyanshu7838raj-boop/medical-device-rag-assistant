# Security and privacy

The public demo permits questions against a fixed fictional manual. It rejects uploads,
metadata changes, deletion, and credential updates. Visitor messages are not stored in the
server database or exposed through history. Only public source text and metadata are returned.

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
