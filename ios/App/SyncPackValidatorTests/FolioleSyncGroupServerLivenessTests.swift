import Foundation
import Network
import XCTest
@testable import FolioleSyncPackValidator

final class FolioleSyncGroupServerLivenessTests: XCTestCase {
    private let key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    private let requestId = "a1111111-1111-4111-8111-111111111111"

    override func setUp() { configureBudget(generation: UUID().uuidString) }

    func testPeerThatGoesSilentMidUploadGivesItsInboundSlotBack() throws {
        let server = try makeServer(bridge: BlockingBridge(), idleTimeout: 0.5)
        let port = try server.start()
        defer { server.stop() }
        let silent = RawClient(port: port)
        defer { silent.close() }
        silent.send(head("/sync-group/join-acceptance", length: 400) + "{")
        Thread.sleep(forTimeInterval: 0.2)

        let body = "{\"request_id\":\"\(requestId)\"}"
        let next = RawClient(port: port)
        defer { next.close() }
        next.send(head("/sync-group/join-acceptance", length: body.utf8.count))
        Thread.sleep(forTimeInterval: 0.1)
        next.send(body)

        XCTAssertTrue(next.response(within: 4).hasPrefix("HTTP/1.1 409"))
    }

    func testOtherRequestsAreAnsweredWhileJoinAndMemberStateWaitForJavaScript() throws {
        let memberState = try SignedRequestFixture.memberState(key: key)
        let requests = [("/sync-group/join-requests", "{}", [String: String]()),
                        ("/sync-group/member-state", memberState.body, memberState.headers)]
        for (path, body, headers) in requests {
            let bridge = BlockingBridge()
            let server = try makeServer(bridge: bridge)
            let port = try server.start()
            let waiting = RawClient(port: port), other = RawClient(port: port)
            defer { bridge.release(); waiting.close(); other.close(); server.stop() }
            waiting.send(head(path, length: body.utf8.count, extra: headers) + body)
            XCTAssertTrue(bridge.entered(within: 3), path)
            other.send("GET /health HTTP/1.1\r\n\r\n")
            XCTAssertTrue(other.response(within: 2).hasPrefix("HTTP/1.1 200"), path)
        }
    }

    func testFailedListenerRecoversWithoutLosingPendingRequests() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        let changed = DispatchSemaphore(value: 0)
        let runtime = try service.install(groupInfo: groupInfo(), discovery: discovery(),
                                          stateChanged: { changed.signal() })
        defer { service.clearForRestart() }
        let provider = try service.withProvider { $0 }
        let failed = try XCTUnwrap(service.server)

        failed.handleListenerFailure()

        XCTAssertThrowsError(try service.state(), "a dead listener must not be reported as running")
        XCTAssertEqual(changed.wait(timeout: .now() + 5), .success)
        let port = try XCTUnwrap(service.state()["port"] as? Int)
        XCTAssertTrue(try service.withProvider { $0 } === provider)
        XCTAssertNotEqual(service.server?.runtimeInstanceId, runtime)
        let client = RawClient(port: UInt16(port))
        defer { client.close() }
        client.send("GET /health HTTP/1.1\r\n\r\n")
        XCTAssertTrue(client.response(within: 2).hasPrefix("HTTP/1.1 200"))
    }

    func testInstallReplacesADeadListenerAndStopEndsRecovery() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        _ = try service.install(groupInfo: groupInfo(), discovery: discovery(), stateChanged: {})
        let provider = try service.withProvider { $0 }
        try XCTUnwrap(service.server).handleListenerFailure()
        _ = try service.install(groupInfo: groupInfo(), discovery: discovery(), stateChanged: {})
        XCTAssertNotNil(try service.state()["port"] as? Int)
        XCTAssertTrue(try service.withProvider { $0 } === provider)

        try XCTUnwrap(service.server).handleListenerFailure()
        service.clearForRestart()
        Thread.sleep(forTimeInterval: 1.5)
        XCTAssertNil(service.server)
    }

    func testRefreshDoesNotWaitForAListenerQueueThatIsReadingServiceState() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        let inCallback = DispatchSemaphore(value: 0), proceed = DispatchSemaphore(value: 0)
        let info = groupInfo(), facts = discovery()
        _ = try service.install(groupInfo: info, discovery: facts, stateChanged: {
            inCallback.signal()
            _ = proceed.wait(timeout: .now() + 0.5)
            _ = try? service.state()
        })
        let port = try XCTUnwrap(service.server?.port)
        let input = try service.withProvider { provider -> String in
            let created = try provider.receive(self.joinRequest())
            let id = try XCTUnwrap(created["request_id"] as? String)
            _ = try provider.accept(id)
            return "{\"request_id\":\"\(id)\"}"
        }
        let client = RawClient(port: port)
        client.send(head("/sync-group/join-acceptance", length: input.utf8.count) + input)
        XCTAssertEqual(inCallback.wait(timeout: .now() + 3), .success)
        let refreshed = expectation(description: "refresh finished")
        DispatchQueue.global().async {
            _ = try? service.install(groupInfo: info, discovery: facts, stateChanged: {})
            refreshed.fulfill()
        }
        client.close()
        // A deadlocked service would also hang its own cleanup.
        guard XCTWaiter.wait(for: [refreshed], timeout: 3) == .completed else {
            return XCTFail("refresh deadlocked with the listener queue")
        }
        service.clearForRestart()
    }

    func testPeerReadinessSurvivesConcurrentReadsAndWrites() throws {
        let server = try makeServer(bridge: BlockingBridge())
        DispatchQueue.concurrentPerform(iterations: 20_000) { index in
            server.setMemberStateReady("device-\(index % 200)", restoreId: index % 3 == 0 ? nil : "restore")
            _ = server.memberStateReady["device-\(index % 7)"]
        }
        for index in 0..<200 { server.setMemberStateReady("device-\(index)", restoreId: "final") }
        XCTAssertEqual(server.memberStateReady.count, 200)
    }

    private func makeServer(bridge: BlockingBridge, idleTimeout: TimeInterval = 30) throws
        -> FolioleCompanionSyncGroupJoinServer {
        try FolioleCompanionSyncGroupJoinServer(
            discovery: discovery(), provider: FolioleCompanionSyncGroupJoinProvider(groupInfo: groupInfo()),
            dataBridge: bridge, idleTimeout: idleTimeout, stateChanged: {})
    }

    private func configureBudget(generation: String) {
        let ready = expectation(description: "budget configured")
        FolioleFramedSyncPayloadBudgetRegistry.shared.configure(libraryKey: "liveness", generationID: generation) { _ in
            ready.fulfill()
        }
        wait(for: [ready], timeout: 5)
    }

    private func head(_ path: String, length: Int, extra: [String: String] = [:]) -> String {
        "POST \(path) HTTP/1.1\r\nContent-Length: \(length)\r\n" +
            extra.map { "\($0.key): \($0.value)\r\n" }.joined() + "\r\n"
    }

    private func groupInfo() -> [String: Any] {
        ["display_name": "My Sync Group", "group_id": "group-a", "workgroup_key": key,
         "provider_device": ["device_identity_key": "provider-identity", "device_name": "iPhone", "platform": "ios"]]
    }

    private func discovery() -> [String: Any] {
        ["group_display_name": "My Sync Group", "group_tag": (try? FolioleCompanionSyncGroupSecurity.groupTag(key)) ?? "",
         "runtime_instance_id": UUID().uuidString.lowercased()]
    }

    private func joinRequest() -> [String: Any] {
        ["contract_version": 1, "device": [
            "canonical_library_path": "/Library/Application Support/Foliole/foliole.db", "device_anchor": requestId,
            "device_name": "iPhone", "path_flavor": "posix", "platform": "ios"
        ], "ephemeral_public_key": SignedRequestFixture.publicKey(), "group_id": "group-a"]
    }
}
