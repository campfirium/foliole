package com.foliole.android;

import static org.junit.Assert.*;
import java.io.File;
import java.nio.file.Files;
import java.util.List;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public final class FolioleAttachmentPartialFilesTest {
    private static final int DAY = 24 * 60 * 60 * 1000;
    @Rule public final TemporaryFolder folder = new TemporaryFolder();

    @Test public void listsAndRemovesOnlyPartialsIdleForLongerThanTheLimit() throws Exception {
        String idle = "a".repeat(64), recent = "b".repeat(64);
        File idleFile = file(".attachment-" + idle + ".partial", 25), recentFile = file(".attachment-" + recent + ".partial", 23);
        File lock = file(".attachment-receiver.lock", 25), attachment = file(idle + ".pdf", 25);
        assertEquals(List.of(idle), FolioleAttachmentPartialFiles.idle(folder.getRoot(), DAY));
        assertTrue(FolioleAttachmentPartialFiles.removeIdle(folder.getRoot(), idle, DAY));
        assertFalse(FolioleAttachmentPartialFiles.removeIdle(folder.getRoot(), recent, DAY));
        assertFalse(idleFile.exists());
        for (File kept : new File[] { recentFile, lock, attachment }) assertTrue(kept.exists());
    }

    @Test public void keepsAPartialWrittenAgainAfterTheListing() throws Exception {
        String hash = "c".repeat(64);
        File partial = file(".attachment-" + hash + ".partial", 25);
        assertEquals(List.of(hash), FolioleAttachmentPartialFiles.idle(folder.getRoot(), DAY));
        Files.write(partial.toPath(), new byte[] { 1, 2 });
        assertTrue(partial.setLastModified(System.currentTimeMillis()));
        assertFalse(FolioleAttachmentPartialFiles.removeIdle(folder.getRoot(), hash, DAY));
        assertTrue(partial.exists());
        assertThrows(IllegalArgumentException.class, () -> FolioleAttachmentPartialFiles.removeIdle(folder.getRoot(), "../x", DAY));
    }

    private File file(String name, int hoursAgo) throws Exception {
        File file = folder.newFile(name);
        assertTrue(file.setLastModified(System.currentTimeMillis() - hoursAgo * 3_600_000L));
        return file;
    }
}
