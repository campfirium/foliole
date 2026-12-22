package com.foliole.android;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

/** What versions before the marker stopped being rewritten could leave behind. */
public class FolioleBackupRestoreSwapLegacyTest {
    private static final String NAME = "foliole-companionSQLite.db";
    @Rule public TemporaryFolder temporary = new TemporaryFolder();
    private File files, database, staged, stagingRoot, marker, previousDatabase;

    @Before public void library() throws Exception {
        files = new File(temporary.getRoot(), "files");
        database = new File(temporary.getRoot(), "databases/" + NAME);
        staged = new File(temporary.getRoot(), "databases/foliole-restore-stagingSQLite.db");
        stagingRoot = new File(files, "restore-staging");
        marker = new File(files, "restore-commit");
        previousDatabase = new File(files, "restore-previous/database/" + NAME);
        write(database, "current");
    }

    private FolioleBackupRestoreSwap swap() {
        return new FolioleBackupRestoreSwap(database, staged, files, new File(stagingRoot, "attachments"));
    }

    private static void write(File file, String value) throws Exception {
        file.getParentFile().mkdirs();
        Files.write(file.toPath(), value.getBytes(StandardCharsets.UTF_8));
    }

    private static String read(File file) throws Exception { return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8); }

    @Test public void keepsTheLibraryMadeAfterTheDataWasCleared() throws Exception {
        for (String phase : new String[] { "prepare", "revert", "move", "install" }) {
            write(staged, "abandoned");
            write(marker, phase);
            swap().commit("later");
            assertFalse(swap().interrupted());
            assertEquals("current", read(database));
            assertFalse(new File(files, "restore-interrupted").exists());
        }
    }

    @Test public void doesNotBlockAPhoneWhoseDataWasClearedCompletely() throws Exception {
        assertTrue(database.delete());
        write(marker, "install");
        swap().commit("later");
        assertFalse(swap().interrupted());
    }

    @Test public void putsBackALibraryThatNeverHadAttachments() throws Exception {
        write(staged, "original");
        assertTrue(stagingRoot.mkdirs());
        write(marker, "prepare");
        swap().commit("later");
        assertEquals("original", read(database));
        assertEquals("current", read(previousDatabase));
        assertFalse(swap().interrupted());
    }

    @Test public void returnsTheOriginalWhenTheStagedBackupWasDiscardedMeanwhile() throws Exception {
        for (String phase : new String[] { "move", "install" }) {
            write(database, "stray");
            write(previousDatabase, "original");
            write(new File(files, "restore-previous/saved-at"), "then");
            write(marker, phase);
            swap().commit("later");
            assertEquals("original", read(database));
            assertFalse(swap().interrupted());
            assertFalse(swap().hasPrevious());
        }
        assertEquals("stray", read(new File(files, "restore-interrupted/1/" + NAME)));
    }

    @Test public void opensTheUntouchedLibraryWhileTheOldSwapCannotStart() throws Exception {
        for (String phase : new String[] { "prepare", "revert" }) {
            write(staged, "candidate");
            write(new File(stagingRoot, "attachments/new.png"), "new");
            write(previousDatabase, "original");
            write(new File(files, "restore-previous.partial"), "nothing can be prepared here");
            write(marker, phase);
            try { swap().commit("later"); fail("expected restore_swap_unavailable"); }
            catch (IOException error) { assertEquals("restore_swap_unavailable", error.getMessage()); }
            swap().finishBeforeOpening("later");
            assertTrue(swap().interrupted());
            assertEquals("current", read(database));
        }
    }

    @Test public void refusesToOpenWhileTheLibraryIsOutOfPlace() throws Exception {
        assertTrue(database.delete());
        write(previousDatabase, "original");
        write(marker, "unknown");
        try { swap().finishBeforeOpening("later"); fail("expected restore_swap_marker_invalid"); }
        catch (IllegalStateException error) { assertEquals("restore_swap_marker_invalid", error.getMessage()); }
        assertTrue(swap().interrupted());
    }
}
