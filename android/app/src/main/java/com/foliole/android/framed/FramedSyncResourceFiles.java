package com.foliole.android.framed;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

final class FramedSyncResourceFiles {
    private FramedSyncResourceFiles() {}

    static File partial(File directory, byte[] transferId, byte[] attemptId, byte[] hash) {
        return new File(directory, ".framed-sync-" + hex(transferId) + "-" + hex(attemptId) +
            "-" + hex(hash) + ".partial");
    }

    static File publication(File directory, byte[] transferId, byte[] attemptId, byte[] hash) {
        return new File(directory, ".framed-sync-publish-" + hex(transferId) + "-" +
            hex(attemptId) + "-" + hex(hash) + ".partial");
    }

    static boolean copyForPublication(File source, File target, File temporary) throws Exception {
        if (target.exists()) return false;
        if (temporary.exists() && !temporary.delete()) {
            throw new FramedSyncValidationException("resource_publication_cleanup_failed");
        }
        boolean moved = false;
        try {
            byte[] buffer = new byte[64 * 1024];
            try (InputStream input = new FileInputStream(source);
                 FileOutputStream output = new FileOutputStream(temporary)) {
                for (int length; (length = input.read(buffer)) >= 0;) {
                    if (length > 0) output.write(buffer, 0, length);
                }
                output.getFD().sync();
            }
            if (target.exists()) return false;
            if (!temporary.renameTo(target)) {
                throw new FramedSyncValidationException("resource_publication_rename_failed");
            }
            moved = true;
            return true;
        } finally {
            if (!moved && temporary.exists()) temporary.delete();
        }
    }

    static String verify(File file, byte[] expectedHash, long expectedLength, int role)
        throws Exception {
        if (!file.isFile() || file.length() != expectedLength ||
            !MessageDigest.isEqual(expectedHash, sha256(file))) return null;
        String extension = extension(file, role);
        return extension == null ? null : hex(expectedHash) + extension;
    }

    private static String extension(File file, int role) throws Exception {
        byte[] prefix = new byte[128];
        int length;
        try (InputStream input = new FileInputStream(file)) {
            length = input.read(prefix);
        }
        if (role == 2) return imageExtension(prefix, length);
        if (role == 3) return starts(prefix, length, "%PDF-".getBytes()) ? ".pdf" : null;
        if (role == 4 && isEpub(file)) return ".epub";
        return null;
    }

    private static String imageExtension(byte[] bytes, int length) {
        if (starts(bytes, length, new byte[] {(byte) 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a})) {
            return ".png";
        }
        if (starts(bytes, length, new byte[] {(byte) 0xff, (byte) 0xd8, (byte) 0xff})) return ".jpg";
        if (starts(bytes, length, "GIF87a".getBytes()) || starts(bytes, length, "GIF89a".getBytes())) {
            return ".gif";
        }
        if (length >= 12 && starts(bytes, length, "RIFF".getBytes()) &&
            Arrays.equals(Arrays.copyOfRange(bytes, 8, 12), "WEBP".getBytes())) {
            return ".webp";
        }
        if (isAvif(bytes, length)) return ".avif";
        if (isBmp(bytes, length)) return ".bmp";
        // A stored SVG is canonical text that starts at the root element; the desktop sanitizer wrote it.
        return starts(bytes, length, "<svg".getBytes()) ? ".svg" : null;
    }

    private static boolean isAvif(byte[] bytes, int length) {
        if (length < 16 || !Arrays.equals(Arrays.copyOfRange(bytes, 4, 8), "ftyp".getBytes())) return false;
        long boxSize = ((bytes[0] & 0xffL) << 24) | ((bytes[1] & 0xffL) << 16)
            | ((bytes[2] & 0xffL) << 8) | (bytes[3] & 0xffL);
        if (boxSize < 16 || boxSize % 4 != 0) return false;
        if (isAvifBrand(bytes, 8)) return true;
        int limit = (int) Math.min(length, boxSize);
        for (int offset = 16; offset + 4 <= limit; offset += 4) {
            if (isAvifBrand(bytes, offset)) return true;
        }
        return false;
    }

    private static boolean isAvifBrand(byte[] bytes, int offset) {
        return bytes[offset] == 'a' && bytes[offset + 1] == 'v' && bytes[offset + 2] == 'i'
            && (bytes[offset + 3] == 'f' || bytes[offset + 3] == 's');
    }

    private static boolean isBmp(byte[] bytes, int length) {
        if (length < 26 || bytes[0] != 0x42 || bytes[1] != 0x4d) return false;
        long pixelOffset = readUint32Le(bytes, 10);
        long dibSize = readUint32Le(bytes, 14);
        boolean validDib = dibSize == 12 || dibSize == 40 || dibSize == 52 || dibSize == 56
            || dibSize == 64 || dibSize == 108 || dibSize == 124;
        return validDib && pixelOffset >= 14 + dibSize;
    }

    private static long readUint32Le(byte[] bytes, int offset) {
        return (bytes[offset] & 0xffL) | ((bytes[offset + 1] & 0xffL) << 8)
            | ((bytes[offset + 2] & 0xffL) << 16) | ((bytes[offset + 3] & 0xffL) << 24);
    }

    private static boolean isEpub(File file) {
        try (ZipFile zip = new ZipFile(file)) {
            ZipEntry entry = zip.getEntry("mimetype");
            if (entry == null || entry.getSize() > 64) return false;
            try (InputStream input = zip.getInputStream(entry)) {
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[64];
                for (int length; (length = input.read(buffer)) >= 0;) output.write(buffer, 0, length);
                return Arrays.equals(output.toByteArray(), "application/epub+zip".getBytes());
            }
        } catch (Exception ignored) {
            return false;
        }
    }

    private static byte[] sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        byte[] buffer = new byte[64 * 1024];
        try (InputStream input = new FileInputStream(file)) {
            for (int length; (length = input.read(buffer)) >= 0;) {
                if (length > 0) digest.update(buffer, 0, length);
            }
        }
        return digest.digest();
    }

    private static boolean starts(byte[] value, int length, byte[] prefix) {
        if (length < prefix.length) return false;
        for (int index = 0; index < prefix.length; index++) {
            if (value[index] != prefix[index]) return false;
        }
        return true;
    }

    static String hex(byte[] value) {
        StringBuilder result = new StringBuilder(value.length * 2);
        for (byte item : value) result.append(String.format("%02x", item & 0xff));
        return result.toString();
    }
}
