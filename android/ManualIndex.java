package app.docusense;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.tom_roush.pdfbox.io.MemoryUsageSetting;
import com.tom_roush.pdfbox.pdmodel.PDDocument;
import com.tom_roush.pdfbox.pdmodel.PDPage;
import com.tom_roush.pdfbox.text.PDFTextStripper;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringWriter;
import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.PriorityQueue;
import java.util.function.IntConsumer;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipInputStream;
import android.util.Xml;
import org.xmlpull.v1.XmlPullParser;

final class ManualIndex extends SQLiteOpenHelper {
    static final int DIMENSIONS = 256;
    private static final long MAX_BYTES = 1L << 30;
    private final Context context;

    ManualIndex(Context context) {
        super(context, "manuals.db", null, 2);
        this.context = context;
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE manuals (id INTEGER PRIMARY KEY, name TEXT NOT NULL, pages INTEGER NOT NULL)");
        db.execSQL("CREATE TABLE chunks (manual INTEGER NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, vector BLOB NOT NULL)");
        db.execSQL("CREATE INDEX chunks_manual ON chunks(manual)");
        onUpgrade(db, 1, 2);
    }

    @Override public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        db.execSQL("ALTER TABLE manuals ADD COLUMN size INTEGER NOT NULL DEFAULT 0");
        db.execSQL("ALTER TABLE manuals ADD COLUMN category TEXT NOT NULL DEFAULT 'Other'");
        db.execSQL("ALTER TABLE manuals ADD COLUMN unit TEXT NOT NULL DEFAULT 'page'");
        db.execSQL("CREATE TABLE messages (id INTEGER PRIMARY KEY, manual INTEGER NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, sources TEXT NOT NULL)");
    }

    long importFile(InputStream source, String name, IntConsumer progress) throws Exception {
        boolean pdfFile = name.toLowerCase(Locale.ROOT).endsWith(".pdf");
        boolean docx = name.toLowerCase(Locale.ROOT).endsWith(".docx");
        File temp = File.createTempFile("manual-", ".pdf", context.getCacheDir());
        try {
            try (InputStream input = source;
                 FileOutputStream output = new FileOutputStream(temp)) {
                if (input == null) throw new IOException("Could not open this PDF.");
                byte[] buffer = new byte[65536];
                long total = 0;
                for (int size; (size = input.read(buffer)) != -1; ) {
                    total += size;
                    if (total > (pdfFile ? MAX_BYTES : 20L << 20)) throw new IOException("This file exceeds the upload limit.");
                    output.write(buffer, 0, size);
                }
            }
            if (!pdfFile) {
                String text = docx ? readDocx(temp) : new String(java.nio.file.Files.readAllBytes(temp.toPath()), StandardCharsets.UTF_8);
                SQLiteDatabase db = getWritableDatabase();
                db.beginTransaction();
                try {
                    if (text.trim().isEmpty()) throw new IOException("This file has no searchable text.");
                    long id = addManual(db, name, temp.length(), (text.length() + 1999) / 2000, "section");
                    for (int start = 0; start < text.length(); start += 2000) {
                        addChunks(db, id, start / 2000 + 1, text.substring(start, Math.min(start + 2000, text.length())));
                    }
                    db.setTransactionSuccessful();
                    return id;
                } finally {
                    db.endTransaction();
                }
            }
            MemoryUsageSetting memory = MemoryUsageSetting.setupTempFileOnly();
            memory.setTempDir(context.getCacheDir());
            try (PDDocument pdf = PDDocument.load(temp, memory)) {
                return index(pdf, name, temp.length(), progress);
            }
        } finally {
            temp.delete();
        }
    }

    private static String readDocx(File file) throws Exception {
        try (ZipInputStream zip = new ZipInputStream(new java.io.FileInputStream(file))) {
            for (java.util.zip.ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                if (!"word/document.xml".equals(entry.getName())) continue;
                java.io.ByteArrayOutputStream xml = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int size; (size = zip.read(buffer)) != -1; ) {
                    if (xml.size() + size > 20 * 1024 * 1024) throw new IOException("The DOCX text is too large.");
                    xml.write(buffer, 0, size);
                }
                XmlPullParser parser = Xml.newPullParser();
                parser.setFeature(XmlPullParser.FEATURE_PROCESS_DOCDECL, false);
                parser.setInput(new java.io.ByteArrayInputStream(xml.toByteArray()), null);
                StringBuilder text = new StringBuilder();
                for (int event = parser.next(); event != XmlPullParser.END_DOCUMENT; event = parser.next()) {
                    if (event == XmlPullParser.START_TAG && "t".equals(parser.getName())) text.append(parser.nextText());
                    if (event == XmlPullParser.END_TAG && "p".equals(parser.getName())) text.append('\n');
                }
                return text.toString();
            }
        }
        throw new IOException("This DOCX has no readable document text.");
    }

    private static long addManual(SQLiteDatabase db, String name, long size, int pages, String unit) {
        ContentValues row = new ContentValues();
        row.put("name", name);
        row.put("size", size);
        row.put("pages", pages);
        row.put("unit", unit);
        return db.insertOrThrow("manuals", null, row);
    }

    private static void addChunks(SQLiteDatabase db, long id, int page, String text) {
        for (int start = 0; start < text.length(); start += 950) {
            String chunk = text.substring(start, Math.min(start + 1100, text.length()));
            ContentValues row = new ContentValues();
            row.put("manual", id);
            row.put("page", page);
            row.put("text", chunk);
            row.put("vector", vector(chunk).array());
            db.insertOrThrow("chunks", null, row);
            if (start + 1100 >= text.length()) break;
        }
    }

    private long index(PDDocument pdf, String name, long size, IntConsumer progress) throws IOException {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            long id = addManual(db, name, size, pdf.getNumberOfPages(), "page");
            StringWriter pageText = new StringWriter();
            int[] count = {0};
            PDFTextStripper stripper = new PDFTextStripper() {
                @Override protected void endPage(PDPage page) throws IOException {
                    super.endPage(page);
                    int number = getCurrentPageNo();
                    String text = pageText.toString().replaceAll("\\s+", " ").trim();
                    pageText.getBuffer().setLength(0);
                    addChunks(db, id, number, text);
                    if (!text.isEmpty()) count[0]++;
                    if (number % 10 == 0) progress.accept(number);
                }
            };
            stripper.writeText(pdf, pageText);
            if (count[0] == 0) throw new IOException("This PDF has no searchable text. Choose a text-based PDF.");
            db.setTransactionSuccessful();
            return id;
        } finally {
            db.endTransaction();
        }
    }

    static ByteBuffer vector(String text) {
        float[] counts = new float[DIMENSIONS];
        for (String token : text.toLowerCase(Locale.ROOT).split("[^\\p{L}\\p{N}]+")) {
            if (token.length() < 2 || (" a an and are do does for how i in is it me of on or that the this to what when where which who with you your ").contains(" " + token + " ")) continue;
            int hash = token.hashCode();
            counts[hash & (DIMENSIONS - 1)] += hash < 0 ? -1 : 1;
        }
        double sum = 0;
        for (float value : counts) sum += value * value;
        float norm = (float) Math.sqrt(Math.max(1, sum));
        ByteBuffer result = ByteBuffer.allocate(DIMENSIONS * Float.BYTES);
        for (float value : counts) result.putFloat(value / norm);
        return result;
    }

    static final class Source {
        final int page;
        final String text;
        final float score;
        Source(int page, String text, float score) {
            this.page = page;
            this.text = text;
            this.score = score;
        }
    }

    List<Source> search(long manual, String question) {
        ByteBuffer query = vector(question);
        PriorityQueue<Source> best = new PriorityQueue<>(Comparator.comparingDouble(source -> source.score));
        try (Cursor rows = getReadableDatabase().rawQuery(
                "SELECT page,text,vector FROM chunks WHERE manual=?", new String[]{Long.toString(manual)})) {
            while (rows.moveToNext()) {
                ByteBuffer candidate = ByteBuffer.wrap(rows.getBlob(2));
                float score = 0;
                for (int i = 0; i < DIMENSIONS; i++) score += query.getFloat(i * Float.BYTES) * candidate.getFloat();
                if (score > 0.12f && (best.size() < 5 || score > best.peek().score)) {
                    best.add(new Source(rows.getInt(0), rows.getString(1), score));
                    if (best.size() > 5) best.poll();
                }
            }
        }
        List<Source> results = new ArrayList<>(best);
        results.sort(Comparator.comparingDouble(source -> -source.score));
        return results;
    }
}
