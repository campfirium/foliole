package com.foliole.android;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Partially received attachments that nothing has written for a while. Which of them to remove is decided by shared code. */
final class FolioleAttachmentPartialFiles {
    private static final Pattern NAME = Pattern.compile("\\.attachment-([a-f0-9]{64})\\.partial");

    static List<String> idle(File root, int idleMs) throws IOException {
        List<String> result = new ArrayList<>();
        if (!root.exists()) return result;
        File[] files = root.listFiles();
        if (files == null) throw new IOException("attachment_partials_failed");
        for (File file : files) {
            Matcher name = NAME.matcher(file.getName());
            if (name.matches() && isIdle(file, idleMs)) result.add(name.group(1));
        }
        return result;
    }

    /** Checks the age again: a block written since the listing makes the partial recent. */
    static boolean removeIdle(File root, String hash, int idleMs) throws IOException {
        File file = new File(root, ".attachment-" + hash + ".partial");
        if (!NAME.matcher(file.getName()).matches()) throw new IllegalArgumentException("attachment_partial_hash_invalid");
        return isIdle(file, idleMs) && Files.deleteIfExists(file.toPath());
    }

    private static boolean isIdle(File file, int idleMs) {
        return Files.isRegularFile(file.toPath(), LinkOption.NOFOLLOW_LINKS)
            && System.currentTimeMillis() - file.lastModified() > idleMs;
    }
}
