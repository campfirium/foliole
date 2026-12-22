package com.foliole.android;

import java.io.File;

final class FolioleCompanionAttachmentFileStage {
    private FolioleCompanionAttachmentFileStage() {}

    // The caller holds the library receiver lock across the existence check and atomic move.
    static boolean publishVerified(File source, File target, String hash) throws Exception {
        if (!hash.equals(FolioleCompanionAttachmentResourceHash.digestHex(source))) {
            throw new IllegalStateException("Attachment resource hash mismatch.");
        }
        return publish(source, target, hash, () -> {});
    }

    // The caller hashed the bytes in memory and wrote and synced exactly those bytes to source.
    static boolean publishHashed(File source, File target, String hash) throws Exception {
        return publish(source, target, hash, () -> {});
    }

    interface Flush { void run(File file) throws java.io.IOException; }

    static boolean publishReceived(File source, File target, String hash, long length, Runnable check) throws Exception {
        return publishReceived(source, target, hash, length, check, FolioleCompanionAttachmentFileStage::flushToDisk);
    }

    static boolean publishReceived(File source, File target, String hash, long length, Runnable check,
                                   Flush flush) throws Exception {
        FolioleAttachmentBlockFiles.checkedSourceFile(source);
        if (java.nio.file.Files.size(source.toPath()) != length) {
            throw new IllegalStateException("attachment_partial_length_changed");
        }
        check.run();
        if (!hash.equals(FolioleCompanionAttachmentResourceHash.digestHex(source))) return false;
        // Presence checks trust the published name, so a power loss must never leave it with missing bytes.
        flush.run(source);
        publish(source, target, hash, check);
        return true;
    }

    private static void flushToDisk(File file) throws java.io.IOException {
        try (var output = new java.io.RandomAccessFile(file, "rw")) { output.getFD().sync(); }
    }

    private static boolean publish(File source, File target, String hash, Runnable check) throws Exception {
        if (target.exists() && hash.equals(FolioleCompanionAttachmentResourceHash.digestHex(target))) {
            check.run();
            java.nio.file.Files.delete(source.toPath());
            return false;
        }
        check.run();
        java.nio.file.Files.move(source.toPath(), target.toPath(),
            java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        return true;
    }

}
