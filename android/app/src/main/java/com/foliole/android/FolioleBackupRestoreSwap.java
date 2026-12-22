package com.foliole.android;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Replaces the library files with a verified staged candidate by renames only. The replaced
 * library moves into one "previous" slot so it can be put back. Everything that needs disk space
 * is written before the marker; after it, the files' own places say how far the swap got, so an
 * interrupted swap can be finished on a full disk, before any database opens.
 */
final class FolioleBackupRestoreSwap {
    static final String[] DATABASE_SUFFIXES = { "", "-wal", "-shm", "-journal" };
    /** The database itself moves last, so its place tells whether its companions have moved. */
    private static final String[] MOVE_ORDER = { "-wal", "-shm", "-journal", "" };
    private static final String[] LIBRARY_FILES = { "attachments", "attachments.trash",
        "folder-database-backup.json", "attachment-observations.json" };
    /** The staged candidate replaces the library, or the previous library is staged first and then does. */
    private static final String MOVE = "move", PUT_BACK = "put-back";
    private final File database, stagedDatabase, files, stagedAttachments, stagingRoot, previous, partial, marker, strays;

    FolioleBackupRestoreSwap(File database, File stagedDatabase, File files, File stagedAttachments) {
        this.database = database; this.stagedDatabase = stagedDatabase; this.files = files;
        this.stagedAttachments = stagedAttachments;
        stagingRoot = stagedAttachments.getParentFile();
        previous = new File(files, "restore-previous");
        partial = new File(files, "restore-previous.partial");
        marker = new File(files, "restore-commit");
        strays = new File(files, "restore-interrupted");
    }

    boolean interrupted() { return marker.exists(); }
    boolean hasPrevious() { return new File(previous, "saved-at").isFile() && databaseIn(previous).isFile(); }
    String previousSavedAt() throws IOException {
        return hasPrevious() ? new String(Files.readAllBytes(new File(previous, "saved-at").toPath()), StandardCharsets.UTF_8) : null;
    }

    /** Space the previous library takes on this phone. */
    long previousBytes() { return size(previous); }

    /** Delete the previous library for good. Never while a swap is unfinished: it may hold the only library. */
    void deletePrevious() throws IOException {
        requireFinished();
        FolioleBackupRestoreStaging.deleteTree(partial);
        FolioleBackupRestoreStaging.deleteTree(previous);
    }

    private static long size(File file) {
        if (file.isFile()) return file.length();
        File[] children = file.listFiles();
        long total = 0;
        if (children != null) for (File child : children) total += size(child);
        return total;
    }

    /** Staging must stay untouched while a swap is unfinished: it may hold the library to install. */
    void requireFinished() {
        if (interrupted()) throw new IllegalStateException("restore_swap_unfinished");
    }

    void commit(String now) throws IOException {
        if (!interrupted()) {
            if (!stagedDatabase.isFile() || !stagedAttachments.isDirectory()) throw new IllegalStateException("restore_nothing_staged");
            prepare(now);
            new File(stagingRoot, "attachments.trash").mkdirs();
            write(marker, MOVE);
        }
        finish(now);
    }

    /**
     * Put the previous library back. The library it replaces takes the previous slot, so
     * reverting is itself reversible; an unfinished staged backup is discarded first.
     */
    void revert(String now) throws IOException {
        if (!interrupted()) {
            if (!hasPrevious()) throw new IllegalStateException("restore_no_previous");
            for (String suffix : DATABASE_SUFFIXES) {
                File staged = new File(stagedDatabase.getPath() + suffix);
                if (staged.exists() && !staged.delete()) throw new IOException("restore_staging_busy");
            }
            FolioleBackupRestoreStaging.deleteTree(stagingRoot);
            prepare(now);
            write(marker, PUT_BACK);
        }
        finish(now);
    }

    /**
     * Run by every page load. An old swap that never started leaves the library in place, so it waits
     * for the next app start; this page may still hold that library open.
     */
    void finishBeforeOpening(String now) throws IOException {
        if (interrupted() && !untouched()) finish(now);
    }

    private boolean untouched() throws IOException {
        String phase = read(marker);
        return database.isFile() && (phase.equals("prepare") || phase.equals("revert"));
    }

    /** Make the slot the library moves into; a failure here leaves the library in place. */
    private void prepare(String now) throws IOException {
        makeDirectory(databaseIn(partial).getParentFile());
        makeDirectory(stagingRoot);
        write(new File(partial, "saved-at"), now);
    }

    private void finish(String now) throws IOException {
        String phase = read(marker);
        if (cleared(phase)) { finishMarker(); return; }
        // Earlier versions wrote these before preparing the slot, and "install" after the library had moved out.
        if (phase.equals("prepare") || phase.equals("revert")) {
            prepare(now);
            write(marker, phase = phase.equals("revert") ? PUT_BACK : MOVE);
        }
        if (!phase.equals(MOVE) && !phase.equals(PUT_BACK) && !phase.equals("install")) {
            throw new IllegalStateException("restore_swap_marker_invalid");
        }
        if (partial.isDirectory()) {
            if (phase.equals(PUT_BACK)) stagePrevious();
            if (!stagedDatabase.isFile()) { putBack(partial); return; }
            moveLibraryOut();
        }
        // Staging goes only after the marker, so without it nothing was installed: an earlier version discarded it.
        if (stagedDatabase.isFile() || database.isFile() && stagingRoot.isDirectory()) install();
        else putBack(previous);
    }

    /** Earlier versions kept the marker when the user cleared all data; the library made since then stays. */
    private boolean cleared(String phase) {
        if (!database.isFile()) return !stagedDatabase.isFile() && !previous.isDirectory() && !partial.isDirectory();
        if (phase.equals("prepare")) return !stagingRoot.isDirectory();
        return !previous.isDirectory() && (phase.equals("revert") || !partial.isDirectory());
    }

    private void finishMarker() throws IOException {
        if (!marker.delete()) throw new IOException("restore_swap_unavailable");
    }

    /** The swap is over once the marker is gone; the emptied folder goes after it, or with the next swap. */
    private void finishMarker(File emptied) throws IOException {
        finishMarker();
        try { FolioleBackupRestoreStaging.deleteTree(emptied); } catch (IOException ignored) { /* holds no library */ }
    }

    private void stagePrevious() throws IOException {
        for (String suffix : MOVE_ORDER) moveIn(new File(databaseIn(previous).getPath() + suffix), new File(stagedDatabase.getPath() + suffix));
        for (String name : LIBRARY_FILES) moveIn(new File(previous, name), new File(stagingRoot, name));
    }

    /** Whatever is still in the library's place after its files moved out was created by the app since. */
    private void moveLibraryOut() throws IOException {
        FolioleBackupRestoreStaging.deleteTree(previous);
        File slot = databaseIn(partial);
        makeDirectory(slot.getParentFile());
        if (slot.isFile()) setStrayDatabaseAside();
        for (String suffix : MOVE_ORDER) moveOut(new File(database.getPath() + suffix), new File(slot.getPath() + suffix));
        for (String name : LIBRARY_FILES) moveOut(new File(files, name), new File(partial, name));
        rename(partial, previous);
    }

    private void install() throws IOException {
        if (stagedDatabase.isFile()) setStrayDatabaseAside();
        for (String suffix : MOVE_ORDER) moveIn(new File(stagedDatabase.getPath() + suffix), new File(database.getPath() + suffix));
        for (String name : LIBRARY_FILES) moveIn(new File(stagingRoot, name), new File(files, name));
        for (String name : new String[] { "attachments", "attachments.trash" }) makeDirectory(new File(files, name));
        finishMarker(stagingRoot);
    }

    /** The staged library is gone, so the one that moved out returns to its place. Its database moves last. */
    private void putBack(File source) throws IOException {
        File moved = databaseIn(source);
        if (moved.isFile()) setStrayDatabaseAside();
        else if (!database.isFile()) throw new IllegalStateException("restore_swap_database_missing");
        for (String name : LIBRARY_FILES) moveIn(new File(source, name), new File(files, name));
        for (String suffix : MOVE_ORDER) moveIn(new File(moved.getPath() + suffix), new File(database.getPath() + suffix));
        finishMarker(source);
    }

    private File databaseIn(File slot) { return new File(new File(slot, "database"), database.getName()); }

    /** Move what is still at its source; anything already in its place is a stray and is kept aside. */
    private void moveIn(File source, File target) throws IOException {
        if (!source.exists()) return;
        if (target.exists()) setAside(target);
        rename(source, target);
    }

    /** Move a library file out once; a second one at the same place is a stray and is kept aside. */
    private void moveOut(File source, File target) throws IOException {
        if (!source.exists()) return;
        if (target.exists()) setAside(source); else rename(source, target);
    }

    private void setStrayDatabaseAside() throws IOException {
        if (!database.exists()) return;
        File[] group = new File[MOVE_ORDER.length];
        for (int index = 0; index < group.length; index += 1) group[index] = new File(database.getPath() + MOVE_ORDER[index]);
        setAside(group);
    }

    /** Never deleted by a swap: the user may have worked in a library created during an interruption. */
    private void setAside(File... group) throws IOException {
        int index = 1;
        while (new File(strays, String.valueOf(index)).exists()) index += 1;
        File slot = new File(strays, String.valueOf(index));
        makeDirectory(slot);
        for (File file : group) if (file.exists()) rename(file, new File(slot, file.getName()));
    }

    private static void makeDirectory(File directory) throws IOException {
        if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("restore_swap_unavailable");
    }

    private static void rename(File source, File target) throws IOException {
        if (!source.renameTo(target)) throw new IOException("restore_swap_unavailable");
    }

    private static void write(File file, String value) throws IOException {
        File temporary = new File(file.getPath() + ".tmp");
        try (FileOutputStream output = new FileOutputStream(temporary)) {
            output.write(value.getBytes(StandardCharsets.UTF_8));
            output.getFD().sync();
        }
        if (!temporary.renameTo(file)) throw new IOException("restore_swap_unavailable");
    }

    private static String read(File file) throws IOException {
        return new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8).trim();
    }
}
