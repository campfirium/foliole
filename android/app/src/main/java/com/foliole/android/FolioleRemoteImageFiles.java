package com.foliole.android;

import android.content.Context;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

final class FolioleRemoteImageFiles {
    private static final int MAX_BYTES = 32 * 1024 * 1024;
    private FolioleRemoteImageFiles() {}

    private static final int PAGE_MAX_BYTES = 20 * 1024 * 1024;

    static JSObject read(PluginCall call) throws Exception {
        JSObject result = fetch(required(call, "url"), MAX_BYTES, 15000, 30000, false, referer(call), null);
        if (result == null) throw new IllegalArgumentException("Image too large");
        return result;
    }

    /** One public page, or the answer to postJson, without following redirects; a body over 20 MB answers tooLarge instead of its bytes. */
    static JSObject readPage(PluginCall call) throws Exception {
        JSObject result = fetch(required(call, "url"), PAGE_MAX_BYTES, 15000, 15000, true, null, call.getString("postJson"));
        return result != null ? result : new JSObject().put("status", 200).put("tooLarge", true);
    }

    /** Past this the app asks before downloading; unlimited is that yes. */
    private static final long DOWNLOAD_PROMPT_BYTES = 100L * 1024 * 1024;

    private static File downloadDirectory(Context context) {
        File directory = new File(context.getCacheDir(), "foliole-downloads");
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IllegalStateException("Download directory unavailable");
        return directory;
    }

    /**
     * One public file, up to 100 MB unless unlimited, streamed to a file the app reads a range at a time with readDownload, so its
     * bytes never cross the bridge whole. Redirects come back as a status and location; a larger file answers tooLarge.
     */
    static JSObject download(Context context, PluginCall call) throws Exception {
        URL url = new URL(required(call, "url"));
        if (!(url.getProtocol().equals("https") || url.getProtocol().equals("http")) || url.getUserInfo() != null) {
            throw new IllegalArgumentException("Invalid URL");
        }
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        long limit = Boolean.TRUE.equals(call.getBoolean("unlimited", false)) ? Long.MAX_VALUE : DOWNLOAD_PROMPT_BYTES;
        try {
            int status = connection.getResponseCode();
            JSObject result = new JSObject().put("status", status);
            String location = connection.getHeaderField("Location");
            if (location != null) result.put("location", location);
            String type = connection.getContentType();
            if (type != null) result.put("contentType", type);
            if (status < 200 || status >= 300) return result;
            long declared = connection.getContentLengthLong();
            if (declared > limit) return result.put("tooLarge", true).put("declaredBytes", declared);
            File target = new File(downloadDirectory(context), java.util.UUID.randomUUID() + ".download");
            boolean kept = false;
            long total = 0;
            try (InputStream stream = connection.getInputStream(); FileOutputStream output = new FileOutputStream(target)) {
                byte[] buffer = new byte[65536];
                int count;
                while ((count = stream.read(buffer)) != -1) {
                    total += count;
                    if (total > limit) return result.put("tooLarge", true);
                    output.write(buffer, 0, count);
                }
                kept = true;
            } finally { if (!kept) target.delete(); }
            return result.put("path", target.getAbsolutePath()).put("byteLength", total);
        } finally { connection.disconnect(); }
    }

    /** A file download wrote; nothing outside its directory. */
    private static File downloadedFile(Context context, PluginCall call) throws Exception {
        File directory = downloadDirectory(context).getCanonicalFile();
        File target = new File(required(call, "path")).getCanonicalFile();
        if (!directory.equals(target.getParentFile())) throw new IllegalArgumentException("Not a download");
        return target;
    }

    /** Removes a file download wrote; nothing outside its directory. */
    static JSObject removeDownload(Context context, PluginCall call) throws Exception {
        File target = downloadedFile(context, call);
        if (target.exists() && !target.delete()) throw new IllegalStateException("Download not removed");
        return new JSObject();
    }

    private static final int READ_MAX_BYTES = 4 * 1024 * 1024;

    /** One range of a downloaded file, so the page never holds the whole file at once. */
    static JSObject readDownload(Context context, PluginCall call) throws Exception {
        Long offset = call.getLong("offset");
        Integer length = call.getInt("length");
        if (offset == null || length == null || offset < 0 || length < 0 || length > READ_MAX_BYTES) {
            throw new IllegalArgumentException("Invalid range");
        }
        byte[] bytes = new byte[length];
        try (RandomAccessFile file = new RandomAccessFile(downloadedFile(context, call), "r")) {
            file.seek(offset);
            file.readFully(bytes);
        }
        return new JSObject().put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
    }

    /**
     * The page address the web app says an image came from, sent as Referer so a hotlink-protected image host answers.
     * The app decides when to send it; only a plain http(s) address without credentials is passed on.
     */
    private static String referer(PluginCall call) {
        String value = call.getString("referer");
        if (value == null || value.isEmpty()) return null;
        try {
            URL page = new URL(value);
            if (!(page.getProtocol().equals("https") || page.getProtocol().equals("http")) || page.getUserInfo() != null) {
                throw new IllegalArgumentException("Invalid referer");
            }
        } catch (java.net.MalformedURLException error) {
            throw new IllegalArgumentException("Invalid referer");
        }
        return value;
    }

    private static JSObject fetch(String value, int limit, int connectTimeout, int readTimeout, boolean contentType, String referer,
        String postJson) throws Exception {
        URL url = new URL(value);
        if (!(url.getProtocol().equals("https") || url.getProtocol().equals("http")) || url.getUserInfo() != null) {
            throw new IllegalArgumentException("Invalid URL");
        }
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(connectTimeout);
        connection.setReadTimeout(readTimeout);
        if (referer != null) connection.setRequestProperty("Referer", referer);
        try {
            if (postJson != null) {
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                try (OutputStream body = connection.getOutputStream()) {
                    body.write(postJson.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            JSObject result = new JSObject().put("status", status);
            String location = connection.getHeaderField("Location");
            if (location != null) result.put("location", location);
            String type = connection.getContentType();
            if (contentType && type != null) result.put("contentType", type);
            if (status >= 200 && status < 300) {
                if (connection.getContentLengthLong() > limit) return null;
                try (InputStream stream = connection.getInputStream()) {
                    byte[] bytes = readBounded(stream, limit);
                    if (bytes == null) return null;
                    result.put("bytesBase64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                }
            }
            return result;
        } finally { connection.disconnect(); }
    }

    static JSObject write(Context context, PluginCall call) throws Exception {
        byte[] bytes = Base64.decode(required(call, "bytesBase64"), Base64.DEFAULT);
        if (bytes.length == 0 || bytes.length > MAX_BYTES) throw new IllegalArgumentException("Invalid image size");
        String hash = required(call, "contentHash");
        String key = required(call, "storageKey");
        if (!FolioleCompanionCanonicalAttachmentKey.matches(hash, required(call, "mimeType"), key)
            || !hash.equals(digest(bytes))) throw new IllegalArgumentException("Invalid image identity");
        File root = new File(context.getFilesDir(), "attachments");
        if (!root.isDirectory() && !root.mkdirs()) throw new IllegalStateException("Image directory unavailable");
        File target = new File(root, key);
        try {
            if (OsConstants.S_ISLNK(Os.lstat(target.getPath()).st_mode)) {
                throw new IllegalArgumentException("Image path is a symbolic link");
            }
        } catch (ErrnoException error) {
            if (error.errno != OsConstants.ENOENT) throw error;
        }
        if (target.exists()) {
            if (!hash.equals(FolioleCompanionAttachmentResourceHash.digestHex(context, target))) {
                throw new IllegalArgumentException("Existing image differs");
            }
            return new JSObject().put("storedFile", "reused");
        }
        File temporary = File.createTempFile("image-", ".part", root);
        try {
            try (FileOutputStream stream = new FileOutputStream(temporary)) { stream.write(bytes); stream.getFD().sync(); }
            // bytes were checked against hash above; the synced temporary holds exactly those bytes.
            boolean created = FolioleAttachmentBlockFiles.publishHashed(context, temporary, target, hash);
            return new JSObject().put("storedFile", created ? "created" : "reused");
        } finally { temporary.delete(); }
    }

    private static byte[] readBounded(InputStream stream, int limit) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[16384];
        int count;
        while ((count = stream.read(buffer)) != -1) {
            if (output.size() + count > limit) return null;
            output.write(buffer, 0, count);
        }
        return output.toByteArray();
    }

    private static String digest(byte[] bytes) throws Exception {
        StringBuilder value = new StringBuilder();
        for (byte item : MessageDigest.getInstance("SHA-256").digest(bytes)) value.append(String.format("%02x", item));
        return value.toString();
    }

    private static String required(PluginCall call, String name) {
        String value = call.getString(name);
        if (value == null || value.isEmpty()) throw new IllegalArgumentException(name + " is required");
        return value;
    }
}
