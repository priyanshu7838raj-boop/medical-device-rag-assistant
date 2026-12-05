# Verification record

Reviewed on 2026-12-04. Hosted chat and source navigation were verified on 2026-12-05.

| Check | Observed outcome |
|---|---|
| Backend regression suite | 17 passed, one test-client deprecation warning |
| Frontend build | TypeScript, runtime integrity check, and Vite production build passed |
| Frontend runtime dependency audit | npm audit reported zero known vulnerabilities |
| Python installed dependency consistency | pip check passed |
| Python vulnerability audit | Direct runtime dependencies passed pip-audit. Full installed-environment attempt timed out at PyPI, so transitive coverage is incomplete |
| Real BGE retrieval | Four expected pages found among retrieved chunks, three ranked first |
| Live Groq evaluation | Saved credential rejected with HTTP 401/403. Needs a valid Render secret |
| Local fresh-browser demo | Sample library and chat route loaded, read-only controls verified, no page errors or failed API responses in the checked flow |
| Public demo privacy | The sample is immutable, provider key changes are blocked, and visitors cannot read or delete another browser's upload. No shared chat history |
| Reticle | No connected session for the production-style frontend. Browser runtime checks used Playwright |
| Android device | Not available for this verification |
| Public GitHub repository | Verified without authentication |
| Clean Linux CI | Passed after pinning OpenTelemetry API 1.45.2 |
| Render free-tier startup | Public endpoint returned HTTP 200 and loaded the indexed sample |
| Fresh public browser | Sample library and source page worked without sign-in |
| Hosted answer generation | Live Groq response answered the demo log-export question and cited PDF page 2. The source card opened page 2 in a fresh browser. An unsupported clinical-threshold question returned a refusal with no citations. Shared history remained empty |

The retrieval evaluation uses three chunks from three fictional pages and four questions.
Recall@5 of 1.0 and top-1 page accuracy of 0.75 are smoke-test observations on this tiny fixture.
They are not evidence of clinical correctness or generalization to unseen manuals.

The LLM response fixtures in backend tests are simulated. The unsuccessful live request was
reported as a provider error. No canned answer was substituted for a live response.

A clean Linux CI run exposed a FastAPI/OpenTelemetry logger API incompatibility.
The compatible OpenTelemetry API version is now explicitly pinned for reproducibility.

Existing historical Strix results were inconclusive. A new successful Strix assessment has
not been performed and no production-security certification is claimed.
