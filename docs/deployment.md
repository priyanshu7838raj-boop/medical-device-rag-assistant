# Free Render demo

1. Create a Docker Web Service from the GitHub repository and select the Free instance.
2. Set APP_ENV=production, DEMO_MODE=true, DATA_DIR=/app/data/demo.
3. Render supplies RENDER_EXTERNAL_URL automatically. The server uses it for the exact origin unless PUBLIC_ORIGIN is explicitly set.
4. Enter GROQ_API_KEY manually in the secure environment editor. Keep values out of screenshots and logs.
5. Keep GROQ_MODEL=openai/gpt-oss-20b, or evaluate an available JSON-capable model.
6. Deploy and wait for /api/status. Startup downloads the embedding model and indexes the fictional sample.
7. Test questions, refusal, source cards, and page navigation from a fresh browser.
8. Verify uploads, edits, credential changes, and server conversation history are disabled.
9. Add the actual tested demo URL to README.

This configuration requests no paid database, disk, model service, or upgraded instance.
The free service may sleep and loses local files on redeploy. The sample is rebuilt on startup.
Use one Uvicorn process, a small fixture, and one in-flight generation. The private
1 GiB upload allowance is disabled on the demo.

Keep the private library on separately planned durable encrypted storage with access controls.
The sample demo is intentionally public. Rate limits and provider quota errors remain visible
instead of substituting fabricated answers.
