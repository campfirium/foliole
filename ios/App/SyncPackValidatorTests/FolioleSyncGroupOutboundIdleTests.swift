import Foundation
import Network
import XCTest
@testable import FolioleSyncPackValidator

final class FolioleSyncGroupOutboundIdleTests: XCTestCase {
    func testPeerThatStopsReadingGivesTheOutboundSlotBack() throws {
        let owner = FolioleFramedSyncPayloadBudget(libraryKey: "outbound-idle", generationID: "one")
        let directory = FileManager.default.temporaryDirectory
            .appendingPathComponent("foliole-outbound-idle-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let file = directory.appendingPathComponent("response.body")
        try Data(count: 32 * 1024 * 1024).write(to: file)

        let listener = try NWListener(using: .tcp)
        let interrupted = DispatchSemaphore(value: 0)
        listener.newConnectionHandler = { connection in
            connection.start(queue: .global())
            try? FolioleFramedSyncFileResponse.sendFile(connection, url: file, directory: directory,
                deviceID: "device-a", epoch: "epoch-a", owner: owner, idleTimeout: 0.5,
                onInterrupted: { interrupted.signal() })
        }
        let listening = expectation(description: "listening")
        listener.stateUpdateHandler = { if case .ready = $0 { listening.fulfill() } }
        listener.start(queue: .global())
        defer { listener.cancel() }
        wait(for: [listening], timeout: 5)

        // Never receives: a sleeping or vanished peer stops acknowledging without closing.
        let silent = NWConnection(host: "127.0.0.1", port: try XCTUnwrap(listener.port), using: .tcp)
        silent.start(queue: .global())
        defer { silent.cancel() }

        XCTAssertEqual(interrupted.wait(timeout: .now() + 8), .success)
        let granted = expectation(description: "next transfer gets the outbound slot")
        owner.acquire(.outbound) { result in
            (try? result.get())?.release()
            granted.fulfill()
        }
        wait(for: [granted], timeout: 3)
    }
}
