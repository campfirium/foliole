import Darwin
import Foundation

/// Replaces the library files with a verified staged candidate by renames only. The replaced
/// library moves into one "previous" slot so it can be put back. Everything that needs disk space
/// is written before the marker; after it, the files' own places say how far the swap got, so an
/// interrupted swap can be finished on a full disk, before any database opens.
/// The staged candidate may come from any source: a picked backup or a library prepared elsewhere.
final class FolioleBackupRestoreSwap {
    static let databaseSuffixes = ["", "-wal", "-shm", "-journal"]
    /// The database itself moves last, so its place tells whether its companions have moved.
    private static let moveOrder = ["-wal", "-shm", "-journal", ""]
    /// The staged candidate replaces the library, or the previous library is staged first and then does.
    private static let movePhase = "move", putBackPhase = "put-back"
    private let database: URL, stagedDatabase: URL, files: URL, stagingRoot: URL
    private let stagedAttachments: URL, libraryFiles: [String], directories: [String]
    private let previous: URL, partial: URL, marker: URL, strays: URL

    /// `files` holds the library's attachment folders and state files; `stagingRoot` mirrors them by name.
    init(database: URL, stagedDatabase: URL, files: URL, stagingRoot: URL, attachmentDirectory: String) {
        self.database = database
        self.stagedDatabase = stagedDatabase
        self.files = files
        self.stagingRoot = stagingRoot
        stagedAttachments = stagingRoot.appendingPathComponent(attachmentDirectory, isDirectory: true)
        directories = [attachmentDirectory, attachmentDirectory + ".trash"]
        libraryFiles = directories + ["folder-database-backup.json", "attachment-observations.json"]
        previous = files.appendingPathComponent("restore-previous", isDirectory: true)
        partial = files.appendingPathComponent("restore-previous.partial", isDirectory: true)
        marker = files.appendingPathComponent("restore-commit")
        strays = files.appendingPathComponent("restore-interrupted", isDirectory: true)
    }

    var interrupted: Bool { exists(marker) }
    var hasPrevious: Bool { exists(previous.appendingPathComponent("saved-at")) && exists(database(in: previous)) }

    func previousSavedAt() throws -> String? {
        hasPrevious ? try read(previous.appendingPathComponent("saved-at")) : nil
    }

    /// Space the previous library takes on this phone.
    func previousBytes() -> Int64 {
        guard let items = FileManager.default.enumerator(at: previous, includingPropertiesForKeys: [.fileSizeKey]) else { return 0 }
        var total: Int64 = 0
        for case let item as URL in items { total += Int64((try? item.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
        return total
    }

    /// Delete the previous library for good. Never while a swap is unfinished: it may hold the only library.
    func deletePrevious() throws {
        try requireFinished()
        try FolioleBackupRestoreStaging.deleteTree(partial)
        try FolioleBackupRestoreStaging.deleteTree(previous)
    }

    /// Staging must stay untouched while a swap is unfinished: it may hold the library to install.
    func requireFinished() throws {
        if interrupted { throw restoreError("restore_swap_unfinished") }
    }

    func commit(_ now: String) throws {
        if !interrupted {
            guard exists(stagedDatabase), isDirectory(stagedAttachments) else { throw restoreError("restore_nothing_staged") }
            try prepare(now)
            for name in directories { try? makeDirectory(stagingRoot.appendingPathComponent(name, isDirectory: true)) }
            try write(marker, Self.movePhase)
        }
        try finish(now)
    }

    /// Put the previous library back. The library it replaces takes the previous slot, so
    /// reverting is itself reversible; an unfinished staged backup is discarded first.
    func revert(_ now: String) throws {
        if !interrupted {
            guard hasPrevious else { throw restoreError("restore_no_previous") }
            for suffix in Self.databaseSuffixes { try FolioleBackupRestoreStaging.deleteTree(sibling(stagedDatabase, suffix)) }
            try FolioleBackupRestoreStaging.deleteTree(stagingRoot)
            try prepare(now)
            try write(marker, Self.putBackPhase)
        }
        try finish(now)
    }

    /// Run by every page load. An old swap that never started leaves the library in place, so it waits
    /// for the next app start; this page may still hold that library open.
    func finishBeforeOpening(_ now: String) throws {
        if interrupted, try !untouched() { try finish(now) }
    }

    private func untouched() throws -> Bool {
        let phase = try read(marker)
        return exists(database) && (phase == "prepare" || phase == "revert")
    }

    /// Make the slot the library moves into; a failure here leaves the library in place.
    private func prepare(_ now: String) throws {
        try makeDirectory(database(in: partial).deletingLastPathComponent())
        try makeDirectory(stagingRoot)
        try write(partial.appendingPathComponent("saved-at"), now)
    }

    private func finish(_ now: String) throws {
        var phase = try read(marker)
        if cleared(phase) { return try finishMarker() }
        // Earlier versions wrote these before preparing the slot, and "install" after the library had moved out.
        if phase == "prepare" || phase == "revert" {
            try prepare(now)
            phase = phase == "revert" ? Self.putBackPhase : Self.movePhase
            try write(marker, phase)
        }
        guard [Self.movePhase, Self.putBackPhase, "install"].contains(phase) else { throw restoreError("restore_swap_marker_invalid") }
        if isDirectory(partial) {
            if phase == Self.putBackPhase { try stagePrevious() }
            guard exists(stagedDatabase) else { return try putBack(partial) }
            try moveLibraryOut()
        }
        // Staging goes only after the marker, so without it nothing was installed: an earlier version discarded it.
        if exists(stagedDatabase) || (exists(database) && isDirectory(stagingRoot)) { try install() } else { try putBack(previous) }
    }

    /// Earlier versions kept the marker when the user cleared all data; the library made since then stays.
    private func cleared(_ phase: String) -> Bool {
        guard exists(database) else { return !exists(stagedDatabase) && !isDirectory(previous) && !isDirectory(partial) }
        if phase == "prepare" { return !isDirectory(stagingRoot) }
        return !isDirectory(previous) && (phase == "revert" || !isDirectory(partial))
    }

    /// The swap is over once the marker is gone; the emptied folder goes after it, or with the next swap.
    private func finishMarker(emptied: URL? = nil) throws {
        guard Darwin.unlink(marker.path) == 0 else { throw restoreError("restore_swap_unavailable") }
        if let emptied { try? FolioleBackupRestoreStaging.deleteTree(emptied) }
    }

    private func stagePrevious() throws {
        for suffix in Self.moveOrder { try moveIn(sibling(database(in: previous), suffix), sibling(stagedDatabase, suffix)) }
        for name in libraryFiles { try moveIn(previous.appendingPathComponent(name), stagingRoot.appendingPathComponent(name)) }
    }

    /// Whatever is still in the library's place after its files moved out was created by the app since.
    private func moveLibraryOut() throws {
        try FolioleBackupRestoreStaging.deleteTree(previous)
        let slot = database(in: partial)
        try makeDirectory(slot.deletingLastPathComponent())
        if exists(slot) { try setStrayDatabaseAside() }
        for suffix in Self.moveOrder { try moveOut(sibling(database, suffix), sibling(slot, suffix)) }
        for name in libraryFiles { try moveOut(files.appendingPathComponent(name), partial.appendingPathComponent(name)) }
        try rename(partial, previous)
    }

    private func install() throws {
        if exists(stagedDatabase) { try setStrayDatabaseAside() }
        for suffix in Self.moveOrder { try moveIn(sibling(stagedDatabase, suffix), sibling(database, suffix)) }
        for name in libraryFiles { try moveIn(stagingRoot.appendingPathComponent(name), files.appendingPathComponent(name)) }
        for name in directories { try makeDirectory(files.appendingPathComponent(name, isDirectory: true)) }
        try finishMarker(emptied: stagingRoot)
    }

    /// The staged library is gone, so the one that moved out returns to its place. Its database moves last.
    private func putBack(_ source: URL) throws {
        let moved = database(in: source)
        if exists(moved) { try setStrayDatabaseAside() }
        else if !exists(database) { throw restoreError("restore_swap_database_missing") }
        for name in libraryFiles { try moveIn(source.appendingPathComponent(name), files.appendingPathComponent(name)) }
        for suffix in Self.moveOrder { try moveIn(sibling(moved, suffix), sibling(database, suffix)) }
        try finishMarker(emptied: source)
    }

    private func database(in slot: URL) -> URL {
        slot.appendingPathComponent("database", isDirectory: true).appendingPathComponent(database.lastPathComponent)
    }

    /// Move what is still at its source; anything already in its place is a stray and is kept aside.
    private func moveIn(_ source: URL, _ target: URL) throws {
        guard exists(source) else { return }
        if exists(target) { try setAside([target]) }
        try rename(source, target)
    }

    /// Move a library file out once; a second one at the same place is a stray and is kept aside.
    private func moveOut(_ source: URL, _ target: URL) throws {
        guard exists(source) else { return }
        if exists(target) { try setAside([source]) } else { try rename(source, target) }
    }

    private func setStrayDatabaseAside() throws {
        guard exists(database) else { return }
        try setAside(Self.moveOrder.map { sibling(database, $0) })
    }

    /// Never deleted by a swap: the user may have worked in a library created during an interruption.
    private func setAside(_ group: [URL]) throws {
        var index = 1
        while exists(strays.appendingPathComponent(String(index))) { index += 1 }
        let slot = strays.appendingPathComponent(String(index), isDirectory: true)
        try makeDirectory(slot)
        for file in group where exists(file) { try rename(file, slot.appendingPathComponent(file.lastPathComponent)) }
    }

    private func rename(_ source: URL, _ target: URL) throws {
        guard Darwin.rename(source.path, target.path) == 0 else { throw restoreError("restore_swap_unavailable") }
    }

    private func makeDirectory(_ url: URL) throws {
        if isDirectory(url) { return }
        do { try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true) }
        catch { throw restoreError("restore_swap_unavailable") }
    }

    private func write(_ file: URL, _ value: String) throws {
        let temporary = URL(fileURLWithPath: file.path + ".tmp")
        guard FileManager.default.createFile(atPath: temporary.path, contents: Data(value.utf8)),
              let handle = FileHandle(forWritingAtPath: temporary.path) else { throw restoreError("restore_swap_unavailable") }
        defer { try? handle.close() }
        try handle.synchronize()
        try rename(temporary, file)
    }

    private func read(_ file: URL) throws -> String {
        do { return try String(contentsOf: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines) }
        catch { throw restoreError("restore_swap_unavailable") }
    }

    private func sibling(_ url: URL, _ suffix: String) -> URL { URL(fileURLWithPath: url.path + suffix) }
    private func exists(_ url: URL) -> Bool { FileManager.default.fileExists(atPath: url.path) }
    private func isDirectory(_ url: URL) -> Bool {
        var directory: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &directory) && directory.boolValue
    }
}
