package app.docusense;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.tom_roush.pdfbox.android.PDFBoxResourceLoader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "docusense.local";
    private static final Pattern MANUAL = Pattern.compile("/manuals/([0-9]+)(?:/(messages|chat|pages/([0-9]+)))?");
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private ManualIndex index;
    private WebView web;
    private int pickerRequest = -1;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        PDFBoxResourceLoader.init(getApplicationContext());
        index = new ManualIndex(getApplicationContext());
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.addJavascriptInterface(new Bridge(), "DocuSenseAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !local(request.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!local(url)) return emptyResponse();
                String path = url.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                if (path.contains("..") || path.contains("\\")) return emptyResponse();
                try {
                    String mime = android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                            path.substring(path.lastIndexOf('.') + 1));
                    if (path.endsWith(".js")) mime = "text/javascript";
                    if (path.endsWith(".woff2")) mime = "font/woff2";
                    return new WebResourceResponse(mime == null ? "application/octet-stream" : mime,
                            "UTF-8", getAssets().open("web" + path));
                } catch (IOException error) {
                    return emptyResponse();
                }
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/");
    }

    private static boolean local(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private static WebResourceResponse emptyResponse() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found",
                java.util.Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    public final class Bridge {
        @JavascriptInterface public void request(int id, String method, String path, String body) {
            if ("IMPORT".equals(method) && "/manuals".equals(path)) {
                runOnUiThread(() -> selectFile(id));
                return;
            }
            worker.execute(() -> {
                try {
                    respond(id, handle(method, path, body), null);
                } catch (IOException | IllegalArgumentException error) {
                    respond(id, null, error.getMessage());
                } catch (Exception error) {
                    respond(id, null, "DocuSense could not complete this request.");
                }
            });
        }
    }

    private void respond(int id, Object data, String error) {
        JSONObject reply = new JSONObject();
        try {
            if (error == null) reply.put("data", data == null ? JSONObject.NULL : data);
            else reply.put("error", error);
        } catch (org.json.JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
        runOnUiThread(() -> {
            if (!isDestroyed()) web.evaluateJavascript("window.docuSenseReply(" + id + "," + reply + ")", null);
        });
    }

    private void selectFile(int id) {
        if (pickerRequest != -1) {
            respond(id, null, "A file picker is already open.");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                "application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "text/plain", "text/markdown", "application/octet-stream"});
        pickerRequest = id;
        try {
            startActivityForResult(intent, 1);
        } catch (android.content.ActivityNotFoundException error) {
            pickerRequest = -1;
            respond(id, null, "No document picker is available.");
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 1 || pickerRequest == -1) return;
        int id = pickerRequest;
        pickerRequest = -1;
        if (result != RESULT_OK || data == null || data.getData() == null) {
            respond(id, null, null);
            return;
        }
        Uri uri = data.getData();
        worker.execute(() -> {
            try {
                if (!"content".equals(uri.getScheme())) throw new IOException("Choose a document from Android Files.");
                String name = "";
                try (Cursor row = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (row != null && row.moveToFirst()) name = row.getString(0);
                }
                if (name == null || !name.toLowerCase(Locale.ROOT).matches(".+\\.(pdf|docx|txt|md)"))
                    throw new IOException("Choose a PDF, DOCX, TXT, or Markdown file.");
                respond(id, importFile(getContentResolver().openInputStream(uri), name), null);
            } catch (Exception error) {
                respond(id, null, error instanceof IOException && error.getMessage() != null
                        ? error.getMessage() : "Could not index this document.");
            }
        });
    }

    private JSONObject importFile(InputStream stream, String name) throws Exception {
        long id = index.importFile(stream, name, page -> {});
        return manual(Long.toString(id));
    }

    private String key() {
        return getPreferences(MODE_PRIVATE).getString("groq", "");
    }

    private Object handle(String method, String path, String body) throws Exception {
        if ("GET".equals(method) && "/status".equals(path)) return new JSONObject()
                .put("authenticated", true).put("password_required", false)
                .put("groq_configured", !key().isEmpty()).put("model", "openai/gpt-oss-20b");
        if ("PUT".equals(method) && "/settings/groq".equals(path)) {
            String value = new JSONObject(body).optString("key").trim();
            if (!value.matches("gsk_[A-Za-z0-9_-]{1,508}")) throw new IllegalArgumentException("Enter a Groq API key starting with gsk_.");
            if (!getPreferences(MODE_PRIVATE).edit().putString("groq", value).commit()) throw new IOException("Could not save the API key.");
            return new JSONObject().put("groq_configured", true);
        }
        if ("SAMPLE".equals(method) && "/manuals".equals(path))
            return importFile(getAssets().open("web/sample-manual.pdf"), "Fieldnote Mini Camera.pdf");

        SQLiteDatabase db = index.getWritableDatabase();
        if ("GET".equals(method) && "/manuals".equals(path)) {
            JSONArray result = new JSONArray();
            try (Cursor rows = db.rawQuery("SELECT * FROM manuals ORDER BY id DESC", null)) {
                while (rows.moveToNext()) result.put(manualRow(rows));
            }
            return result;
        }
        Matcher match = MANUAL.matcher(path);
        if (!match.matches()) throw new IllegalArgumentException("This action is unavailable.");
        String id = match.group(1);
        String action = match.group(2);
        JSONObject manual = manual(id);
        if (action == null && "PATCH".equals(method)) {
            JSONObject update = new JSONObject(body);
            String name = update.getString("name").trim();
            if (name.isEmpty() || name.length() > 240) throw new IllegalArgumentException("Enter a valid manual name.");
            ContentValues values = new ContentValues();
            values.put("name", name);
            values.put("category", update.getString("category"));
            db.update("manuals", values, "id=?", new String[]{id});
            return manual(id);
        }
        if (action == null && "DELETE".equals(method)) {
            db.beginTransaction();
            try {
                db.delete("messages", "manual=?", new String[]{id});
                db.delete("chunks", "manual=?", new String[]{id});
                db.delete("manuals", "id=?", new String[]{id});
                db.setTransactionSuccessful();
            } finally { db.endTransaction(); }
            return new JSONObject();
        }
        if ("messages".equals(action) && "GET".equals(method)) {
            JSONArray result = new JSONArray();
            try (Cursor rows = db.rawQuery("SELECT id,role,content,sources FROM messages WHERE manual=? ORDER BY id", new String[]{id})) {
                while (rows.moveToNext()) result.put(new JSONObject().put("id", rows.getLong(0)).put("role", rows.getString(1))
                        .put("content", rows.getString(2)).put("sources", new JSONArray(rows.getString(3))));
            }
            return result;
        }
        if (match.group(3) != null && "GET".equals(method)) {
            int page = Integer.parseInt(match.group(3));
            int total = manual.getInt("units");
            if (page < 1 || page > total) throw new IllegalArgumentException("Page not found.");
            StringBuilder content = new StringBuilder();
            try (Cursor rows = db.rawQuery("SELECT text FROM chunks WHERE manual=? AND page=? ORDER BY rowid",
                    new String[]{id, Integer.toString(page)})) {
                while (rows.moveToNext()) {
                    String chunk = rows.getString(0);
                    content.append(content.length() == 0 ? chunk : chunk.substring(Math.min(150, chunk.length())));
                }
            }
            return new JSONObject().put("number", page).put("text", content.toString())
                    .put("total", total).put("unit", manual.getString("unit"));
        }
        if ("chat".equals(action) && "POST".equals(method)) return chat(db, id, body);
        throw new IllegalArgumentException("This action is unavailable.");
    }

    private JSONObject manual(String id) throws Exception {
        try (Cursor row = index.getReadableDatabase().rawQuery("SELECT * FROM manuals WHERE id=?", new String[]{id})) {
            if (row.moveToFirst()) return manualRow(row);
        }
        throw new IllegalArgumentException("Manual not found.");
    }

    private static JSONObject manualRow(Cursor row) throws Exception {
        return new JSONObject().put("id", Long.toString(row.getLong(0))).put("name", row.getString(1))
                .put("units", row.getInt(2)).put("size", row.getLong(3)).put("category", row.getString(4))
                .put("unit", row.getString(5)).put("status", "ready").put("progress", 100)
                .put("error", JSONObject.NULL).put("skipped", 0).put("created", "");
    }

    private JSONObject chat(SQLiteDatabase db, String id, String body) throws Exception {
        String question = new JSONObject(body).getString("question").trim();
        if (question.isEmpty() || question.length() > 2000) throw new IllegalArgumentException("Enter a question up to 2,000 characters.");
        String normalized = question.toLowerCase(Locale.ROOT).replaceAll("[?!.]+$", "");
        JSONObject reply;
        if (normalized.matches("hi|hello|hey|who are you|what are you|what can you do|what can you help me with|introduce yourself")) {
            reply = Groq.reply("I’m DocuSense, your manual assistant. I help you find answers in your uploaded manual and show you the source pages.", new JSONArray());
        } else {
            String saved = key();
            if (saved.isEmpty()) throw new IOException("Save your Groq API key in settings first.");
            List<ManualIndex.Source> sources = index.search(Long.parseLong(id), question);
            reply = sources.isEmpty() ? Groq.reply("I couldn’t find that in this manual.", new JSONArray()) : Groq.answer(saved, question, sources);
        }
        db.beginTransaction();
        try {
            storeMessage(db, id, "user", question, "[]");
            storeMessage(db, id, "assistant", reply.getString("answer"), reply.getJSONArray("sources").toString());
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
        return reply;
    }

    private static void storeMessage(SQLiteDatabase db, String id, String role, String content, String sources) {
        ContentValues row = new ContentValues();
        row.put("manual", id);
        row.put("role", role);
        row.put("content", content);
        row.put("sources", sources);
        db.insertOrThrow("messages", null, row);
    }

    @Override protected void onDestroy() {
        worker.execute(index::close);
        worker.shutdown();
        web.destroy();
        super.onDestroy();
    }
}
