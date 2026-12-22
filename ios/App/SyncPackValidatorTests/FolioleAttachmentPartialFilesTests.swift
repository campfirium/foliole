import Foundation
import XCTest
@testable import FolioleSyncPackValidator

final class FolioleAttachmentPartialFilesTests: XCTestCase {
    private let day = 24 * 60 * 60 * 1000

    func testListsAndRemovesOnlyPartialsIdleForLongerThanTheLimit() throws {
        let fixture = try AttachmentBlockStorageFixture()
        defer { fixture.close() }
        let idle = String(repeating: "b", count: 64), recent = String(repeating: "c", count: 64)
        let idleFile = try write(".attachment-\(idle).partial", hoursAgo: 25, fixture)
        let kept = [try write(".attachment-\(recent).partial", hoursAgo: 23, fixture),
                    try write(".attachment-receiver.lock", hoursAgo: 25, fixture),
                    try write("\(idle).pdf", hoursAgo: 25, fixture)]
        XCTAssertEqual(try FolioleAttachmentPartialFiles.idle(in: fixture.root, idleMs: day), [idle])
        XCTAssertTrue(try FolioleAttachmentPartialFiles.removeIdle(idle, in: fixture.root, idleMs: day))
        XCTAssertFalse(try FolioleAttachmentPartialFiles.removeIdle(recent, in: fixture.root, idleMs: day))
        XCTAssertFalse(FileManager.default.fileExists(atPath: idleFile.path))
        for file in kept { XCTAssertTrue(FileManager.default.fileExists(atPath: file.path)) }
        XCTAssertThrowsError(try FolioleAttachmentPartialFiles.removeIdle("../x", in: fixture.root, idleMs: day))
    }

    func testKeepsAPartialWrittenAgainAfterTheListing() throws {
        let fixture = try AttachmentBlockStorageFixture()
        defer { fixture.close() }
        let hash = String(fixture.key.prefix(64))
        try fixture.call("append", numbers: ["offset": 0], bytes: Data([1, 2]))
        try age(fixture.partial, hoursAgo: 25)
        XCTAssertEqual(try FolioleAttachmentPartialFiles.idle(in: fixture.root, idleMs: day), [hash])
        try fixture.call("append", numbers: ["offset": 2], bytes: Data([3]))
        XCTAssertFalse(try FolioleAttachmentPartialFiles.removeIdle(hash, in: fixture.root, idleMs: day))
        XCTAssertEqual(try Data(contentsOf: fixture.partial), Data([1, 2, 3]))
    }

    private func write(_ name: String, hoursAgo: Double, _ fixture: AttachmentBlockStorageFixture) throws -> URL {
        let file = fixture.root.appendingPathComponent(name)
        try Data([1]).write(to: file)
        try age(file, hoursAgo: hoursAgo)
        return file
    }

    private func age(_ file: URL, hoursAgo: Double) throws {
        try FileManager.default.setAttributes([.modificationDate: Date().addingTimeInterval(-hoursAgo * 3600)],
                                              ofItemAtPath: file.path)
    }
}
