package com.foliole.android;

import java.util.HashMap;
import java.util.Map;

final class FolioleCompanionCanonicalAttachmentKey {
    private static final Map<String, String> EXTENSIONS = new HashMap<>();
    static {
        EXTENSIONS.put("application/pdf", ".pdf");
        EXTENSIONS.put("application/vnd.foliole.pdf-text+json", ".pdftext");
        EXTENSIONS.put("application/epub+zip", ".epub");
        EXTENSIONS.put("image/avif", ".avif");
        EXTENSIONS.put("image/bmp", ".bmp");
        EXTENSIONS.put("image/svg+xml", ".svg");
        EXTENSIONS.put("image/gif", ".gif");
        EXTENSIONS.put("image/jpeg", ".jpg");
        EXTENSIONS.put("image/png", ".png");
        EXTENSIONS.put("image/webp", ".webp");
    }

    private FolioleCompanionCanonicalAttachmentKey() {}

    static String storageKey(String contentHash, String mimeType) {
        String extension = EXTENSIONS.get(mimeType == null ? null : mimeType.trim().toLowerCase());
        return extension != null && contentHash != null && contentHash.matches("[a-f0-9]{64}")
            ? contentHash + extension : null;
    }

    static boolean valid(String key) {
        return key != null && key.length() > 64 && key.substring(0, 64).matches("[a-f0-9]{64}")
            && EXTENSIONS.containsValue(key.substring(64));
    }

    /** Every canonical key that stores the same content hash under another type. */
    static java.util.List<String> sameContent(String key) {
        java.util.List<String> keys = new java.util.ArrayList<>();
        if (!valid(key)) return keys;
        for (String extension : EXTENSIONS.values()) keys.add(key.substring(0, 64) + extension);
        return keys;
    }

    static String mimeType(String key) {
        if (!valid(key)) return null;
        for (Map.Entry<String, String> entry : EXTENSIONS.entrySet()) {
            if (entry.getValue().equals(key.substring(64))) return entry.getKey();
        }
        return null;
    }

    static boolean matches(String contentHash, String mimeType, String storageKey) {
        return storageKey != null && storageKey.equals(storageKey(contentHash, mimeType));
    }
}
