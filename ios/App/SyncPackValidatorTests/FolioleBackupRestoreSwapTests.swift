import Foundation
import XCTest
@testable import FolioleSyncPackValidator

/// Swaps real files on disk; interruptions come from a directory the swap cannot write,
/// after which a fresh swap (as on the next app start) must finish the job.
final class FolioleBackupRestoreSwapTests: XCTestCase {
    private var root: URL!
    private var databases: URL { root.appendingPathComponent("CapacitorDatabase") }
    private var support: URL { root.appendingPathComponent("Application Support") }
    private var stagingRoot: URL { support.appendingPathComponent("restore-staging") }
    private var database: URL { databases.appendingPathComponent("foliole-companionSQLite.db") }
    private var staged: URL { databases.appendingPathComponent("foliole-restore-stagingSQLite.db") }

    override func setUpWithError() throws {
        root = URL(fileURLWithPath: ProcessInfo.processInfo.environment["TMPDIR"] ?? NSTemporaryDirectory()).appendingPathComponent("restore-swap-" + UUID().uuidString)
        try write("current", database)
        try write("current-wal", URL(fileURLWithPath: database.path + "-wal"))
        try write("current-file", support.appendingPathComponent("attachments/current.png"))
        try write("current-trash", support.appendingPathComponent("attachments.trash/old.png"))
        try write("{\"current\":true}", support.appendingPathComponent("folder-database-backup.json"))
        try write("unrelated", support.appendingPathComponent("SyncRequests/keep"))
    }

    override func tearDownWithError() throws {
        for path in [databases, stagingRoot] { chmod(path.path, 0o755) }
        try? FileManager.default.removeItem(at: root)
    }

    func testCommitInstallsCandidateAndKeepsThePreviousLibrary() throws {
        try stageCandidate()
        let swap = makeSwap()
        try swap.commit("2026-11-22T10:00:00Z")
        XCTAssertEqual(try text(database), "candidate")
        XCTAssertFalse(exists(database.path + "-wal"))
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/new.png")), "candidate-file")
        XCTAssertFalse(exists(support.appendingPathComponent("attachments/current.png").path))
        XCTAssertTrue(isDirectory(support.appendingPathComponent("attachments.trash")))
        XCTAssertFalse(exists(support.appendingPathComponent("folder-database-backup.json").path))
        XCTAssertEqual(try text(support.appendingPathComponent("SyncRequests/keep")), "unrelated")
        XCTAssertFalse(exists(stagingRoot.path))
        XCTAssertFalse(swap.interrupted)
        XCTAssertEqual(try swap.previousSavedAt(), "2026-11-22T10:00:00Z")
        let previous = support.appendingPathComponent("restore-previous")
        XCTAssertEqual(try text(previous.appendingPathComponent("database/foliole-companionSQLite.db")), "current")
        XCTAssertEqual(try text(previous.appendingPathComponent("database/foliole-companionSQLite.db-wal")), "current-wal")
        XCTAssertEqual(try text(previous.appendingPathComponent("attachments/current.png")), "current-file")
    }

    func testRevertPutsThePreviousLibraryBackAndKeepsTheReplacedOne() throws {
        try stageCandidate()
        try makeSwap().commit("first")
        try makeSwap().revert("second")
        XCTAssertEqual(try text(database), "current")
        XCTAssertEqual(try text(URL(fileURLWithPath: database.path + "-wal")), "current-wal")
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/current.png")), "current-file")
        XCTAssertEqual(try text(support.appendingPathComponent("folder-database-backup.json")), "{\"current\":true}")
        XCTAssertEqual(try makeSwap().previousSavedAt(), "second")
        let previous = support.appendingPathComponent("restore-previous")
        XCTAssertEqual(try text(previous.appendingPathComponent("database/foliole-companionSQLite.db")), "candidate")
        try makeSwap().revert("third")
        XCTAssertEqual(try text(database), "candidate")
    }

    func testNothingStagedAndNoPreviousAreRejected() throws {
        XCTAssertThrowsError(try makeSwap().commit("now")) {
            XCTAssertEqual(($0 as NSError).localizedDescription, "restore_nothing_staged")
        }
        XCTAssertThrowsError(try makeSwap().revert("now")) {
            XCTAssertEqual(($0 as NSError).localizedDescription, "restore_no_previous")
        }
        XCTAssertEqual(try text(database), "current")
    }

    func testSwapInterruptedWhileMovingTheLibraryOutFinishesOnNextStart() throws {
        try stageCandidate()
        chmod(databases.path, 0o555)
        XCTAssertThrowsError(try makeSwap().commit("now"))
        chmod(databases.path, 0o755)
        let restarted = makeSwap()
        XCTAssertTrue(restarted.interrupted)
        try restarted.commit("later")
        XCTAssertEqual(try text(database), "candidate")
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/new.png")), "candidate-file")
        XCTAssertEqual(try text(support.appendingPathComponent("restore-previous/database/foliole-companionSQLite.db")), "current")
        XCTAssertFalse(restarted.interrupted)
    }

    func testSwapInterruptedWhileInstallingFinishesOnNextStart() throws {
        try stageCandidate()
        chmod(stagingRoot.path, 0o555)
        XCTAssertThrowsError(try makeSwap().commit("now"))
        XCTAssertEqual(try text(database), "candidate")
        XCTAssertFalse(exists(support.appendingPathComponent("attachments").path))
        chmod(stagingRoot.path, 0o755)
        try makeSwap().commit("later")
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/new.png")), "candidate-file")
        XCTAssertEqual(try text(support.appendingPathComponent("restore-previous/attachments/current.png")), "current-file")
        XCTAssertFalse(exists(stagingRoot.path))
        XCTAssertFalse(makeSwap().interrupted)
    }

    func testInterruptedRevertFinishesOnNextStart() throws {
        try stageCandidate()
        try makeSwap().commit("first")
        chmod(databases.path, 0o555)
        XCTAssertThrowsError(try makeSwap().revert("second"))
        chmod(databases.path, 0o755)
        try makeSwap().commit("second")
        XCTAssertEqual(try text(database), "current")
        XCTAssertEqual(try text(support.appendingPathComponent("restore-previous/database/foliole-companionSQLite.db")), "candidate")
    }

    func testFinishesWithoutWritingOnceTheLibraryHasMovedOut() throws {
        try stageCandidate()
        try stopAfterMovingTheLibraryOut("move")
        try write("no file can be written here", support.appendingPathComponent("restore-commit.tmp/full"))
        try makeSwap().commit("later")
        try assertInstalled()
    }

    func testFinishesOverALibraryCreatedDuringTheInterruption() throws {
        for phase in ["move", "install"] {
            try stageCandidate()
            try stopAfterMovingTheLibraryOut(phase)
            try openAnEmptyLibrary()
            try makeSwap().commit("later")
            try assertInstalled()
            try assertStrayKept()
            try FileManager.default.removeItem(at: root)
            try setUpWithError()
        }
    }

    func testFinishesWhenALibraryWasCreatedHalfwayThroughMovingOut() throws {
        try stageCandidate()
        try stopAfterMovingTheLibraryOut("move")
        let previous = support.appendingPathComponent("restore-previous")
        try FileManager.default.moveItem(at: previous.appendingPathComponent("folder-database-backup.json"),
                                         to: support.appendingPathComponent("folder-database-backup.json"))
        try FileManager.default.moveItem(at: previous, to: support.appendingPathComponent("restore-previous.partial"))
        try openAnEmptyLibrary()
        try makeSwap().commit("later")
        try assertInstalled()
        try assertStrayKept()
    }

    func testKeepsTheLibraryMadeAfterTheDataWasCleared() throws {
        try stageCandidate()
        try write("install", support.appendingPathComponent("restore-commit"))
        try makeSwap().commit("later")
        XCTAssertFalse(makeSwap().interrupted)
        XCTAssertEqual(try text(database), "current")
        XCTAssertFalse(exists(support.appendingPathComponent("restore-interrupted").path))
    }

    func testPutsBackALibraryThatNeverHadAttachments() throws {
        try write("original", staged)
        try FileManager.default.createDirectory(at: stagingRoot, withIntermediateDirectories: true)
        try write("prepare", support.appendingPathComponent("restore-commit"))
        try makeSwap().commit("later")
        XCTAssertEqual(try text(database), "original")
        XCTAssertTrue(makeSwap().hasPrevious)
    }

    func testReturnsTheOriginalWhenTheStagedBackupWasDiscardedMeanwhile() throws {
        for phase in ["move", "install"] {
            try stopAfterMovingTheLibraryOut(phase)
            try openAnEmptyLibrary()
            try makeSwap().commit("later")
            XCTAssertEqual(try text(database), "current")
            XCTAssertFalse(makeSwap().interrupted)
        }
        try assertStrayKept()
    }

    func testOpensTheUntouchedLibraryWhileTheOldSwapCannotStart() throws {
        try stageCandidate()
        try write("blocks the folder", support.appendingPathComponent("restore-previous.partial"))
        try write("prepare", support.appendingPathComponent("restore-commit"))
        XCTAssertThrowsError(try makeSwap().commit("later"))
        try makeSwap().finishBeforeOpening("later")
        XCTAssertTrue(makeSwap().interrupted)
        XCTAssertEqual(try text(database), "current")
    }

    func testPutsTheLibraryBackWhenTheStagedOneIsGone() throws {
        try stopAfterMovingTheLibraryOut("move")
        try makeSwap().commit("later")
        XCTAssertEqual(try text(database), "current")
        XCTAssertEqual(try text(URL(fileURLWithPath: database.path + "-wal")), "current-wal")
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/current.png")), "current-file")
        XCTAssertEqual(try text(support.appendingPathComponent("folder-database-backup.json")), "{\"current\":true}")
        XCTAssertFalse(makeSwap().interrupted)
        XCTAssertFalse(makeSwap().hasPrevious)
    }

    func testLeavesTheLibraryAloneWhenTheSwapCannotBePrepared() throws {
        try stageCandidate()
        try write("blocks the folder", support.appendingPathComponent("restore-previous.partial"))
        XCTAssertThrowsError(try makeSwap().commit("now")) {
            XCTAssertEqual(($0 as NSError).localizedDescription, "restore_swap_unavailable")
        }
        XCTAssertFalse(makeSwap().interrupted)
        XCTAssertEqual(try text(database), "current")
        XCTAssertEqual(try text(staged), "candidate")
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/current.png")), "current-file")
    }

    /// The library moved out completely and the app stopped there; nothing but the marker says so.
    private func stopAfterMovingTheLibraryOut(_ phase: String) throws {
        let previous = support.appendingPathComponent("restore-previous")
        try write(phase, support.appendingPathComponent("restore-commit"))
        try write("then", previous.appendingPathComponent("saved-at"))
        let slot = previous.appendingPathComponent("database")
        try FileManager.default.createDirectory(at: slot, withIntermediateDirectories: true)
        for suffix in ["", "-wal"] {
            try FileManager.default.moveItem(atPath: database.path + suffix,
                                             toPath: slot.appendingPathComponent(database.lastPathComponent + suffix).path)
        }
        for name in ["attachments", "attachments.trash", "folder-database-backup.json"] {
            try FileManager.default.moveItem(at: support.appendingPathComponent(name), to: previous.appendingPathComponent(name))
        }
    }

    /// What the app leaves behind when it opens a library while the real one is set aside.
    private func openAnEmptyLibrary() throws {
        try write("stray", database)
        try write("stray-wal", URL(fileURLWithPath: database.path + "-wal"))
        try write("stray-file", support.appendingPathComponent("attachments/stray.png"))
    }

    private func assertInstalled() throws {
        XCTAssertEqual(try text(database), "candidate")
        XCTAssertFalse(exists(database.path + "-wal"))
        XCTAssertEqual(try text(support.appendingPathComponent("attachments/new.png")), "candidate-file")
        XCTAssertFalse(exists(support.appendingPathComponent("attachments/stray.png").path))
        let previous = support.appendingPathComponent("restore-previous")
        XCTAssertEqual(try text(previous.appendingPathComponent("database/foliole-companionSQLite.db")), "current")
        XCTAssertEqual(try text(previous.appendingPathComponent("database/foliole-companionSQLite.db-wal")), "current-wal")
        XCTAssertEqual(try text(previous.appendingPathComponent("attachments/current.png")), "current-file")
        XCTAssertEqual(try text(previous.appendingPathComponent("folder-database-backup.json")), "{\"current\":true}")
        XCTAssertFalse(exists(stagingRoot.path))
        XCTAssertFalse(makeSwap().interrupted)
    }

    private func assertStrayKept() throws {
        let kept = support.appendingPathComponent("restore-interrupted")
        XCTAssertEqual(try text(kept.appendingPathComponent("1/foliole-companionSQLite.db")), "stray")
        XCTAssertEqual(try text(kept.appendingPathComponent("1/foliole-companionSQLite.db-wal")), "stray-wal")
        XCTAssertEqual(try text(kept.appendingPathComponent("2/attachments/stray.png")), "stray-file")
    }

    private func stageCandidate() throws {
        try write("candidate", staged)
        try write("candidate-file", stagingRoot.appendingPathComponent("attachments/new.png"))
    }

    private func makeSwap() -> FolioleBackupRestoreSwap {
        FolioleBackupRestoreSwap(database: database, stagedDatabase: staged, files: support, stagingRoot: stagingRoot,
                                 attachmentDirectory: "attachments")
    }

    private func write(_ value: String, _ url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        FileManager.default.createFile(atPath: url.path, contents: Data(value.utf8))
    }

    private func text(_ url: URL) throws -> String { try String(contentsOf: url, encoding: .utf8) }
    private func exists(_ path: String) -> Bool { FileManager.default.fileExists(atPath: path) }
    private func isDirectory(_ url: URL) -> Bool {
        var directory: ObjCBool = false
        return FileManager.default.fileExists(atPath: url.path, isDirectory: &directory) && directory.boolValue
    }
}
