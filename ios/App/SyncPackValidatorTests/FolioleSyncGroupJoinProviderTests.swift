import CryptoKit
import XCTest
@testable import FolioleSyncPackValidator

final class FolioleSyncGroupJoinProviderTests: XCTestCase {
    private let now = Date(timeIntervalSince1970: 1_788_000_000)

    func testAcceptanceOnlyEncryptsExactGroupInfoAndClearsEphemeralState() throws {
        let requester = P256.KeyAgreement.PrivateKey()
        let provider = try FolioleCompanionSyncGroupJoinProvider(groupInfo: groupInfo())
        let received = try provider.receive(request(publicKey: requester.publicKey.x963Representation), now: now)
        let requestId = try XCTUnwrap(received["request_id"] as? String)

        XCTAssertNil(try provider.collect(requestId, now: now))
        let accepted = try provider.accept(requestId, now: now.addingTimeInterval(1))
        XCTAssertFalse(String(describing: accepted).contains("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"))
        let collected = try XCTUnwrap(provider.collect(requestId, now: now.addingTimeInterval(2)))
        XCTAssertEqual(try decrypt(collected, requester: requester), groupInfo())
        XCTAssertNil(try provider.collect(requestId, now: now.addingTimeInterval(3)))
    }

    func testRetriesReuseTheSameRequestUntilItLeavesRetention() throws {
        let requester = P256.KeyAgreement.PrivateKey()
        let provider = try provider()
        let input = request(publicKey: requester.publicKey.x963Representation)
        let first = try provider.receive(input, now: now)
        XCTAssertEqual(try provider.receive(input, now: now.addingTimeInterval(1)) as NSDictionary,
                       first as NSDictionary)
        let requestId = try XCTUnwrap(first["request_id"] as? String)
        _ = try provider.accept(requestId, now: now.addingTimeInterval(2))
        let acceptedRetry = try provider.receive(input, now: now.addingTimeInterval(3))
        XCTAssertEqual(acceptedRetry["request_id"] as? String, requestId)
        XCTAssertEqual(acceptedRetry["status"] as? String, "accepted")
        _ = try provider.collect(requestId, now: now.addingTimeInterval(4))
        XCTAssertNotEqual(try provider.receive(input, now: now.addingTimeInterval(5))["request_id"] as? String,
                          requestId)
        XCTAssertNotEqual(
            try provider.receive(request(
                publicKey: P256.KeyAgreement.PrivateKey().publicKey.x963Representation
            ), now: now.addingTimeInterval(6))["request_id"] as? String,
            try provider.receive(input, now: now.addingTimeInterval(6))["request_id"] as? String
        )
    }

    func testRetriesDoNotConsumePendingCapacity() throws {
        let provider = try provider()
        let input = request(publicKey: P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
        let first = try XCTUnwrap(provider.receive(input, now: now)["request_id"] as? String)
        for index in 0..<20 {
            XCTAssertEqual(try provider.receive(input, now: now.addingTimeInterval(Double(index)))["request_id"] as? String,
                           first)
        }
        for index in 1..<16 {
            var distinct = input
            var device = try XCTUnwrap(distinct["device"] as? [String: Any])
            device["device_name"] = "iPhone-\(index)"
            distinct["device"] = device
            _ = try provider.receive(distinct, now: now)
        }
        var overflow = input
        var device = try XCTUnwrap(overflow["device"] as? [String: Any])
        device["device_name"] = "overflow"
        overflow["device"] = device
        XCTAssertThrowsError(try provider.receive(overflow, now: now)) {
            XCTAssertEqual($0.localizedDescription, "sync_group_join_capacity_exceeded")
        }
    }

    func testOversizedRequestsDoNotConsumeCapacity() throws {
        let provider = try provider()
        var oversized = request(publicKey: P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
        var device = try XCTUnwrap(oversized["device"] as? [String: Any])
        device["device_name"] = String(repeating: "界", count: 6_000)
        oversized["device"] = device
        XCTAssertThrowsError(try provider.receive(oversized, now: now)) {
            XCTAssertEqual($0.localizedDescription, "request_too_large")
        }
        XCTAssertEqual(provider.pending(now: now).count, 0)
    }

    func testRejectTimeoutAndRestartRemoveTemporaryRequests() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        _ = try service.install(groupInfo: groupInfo(), discovery: discovery(), stateChanged: {})
        let requester = P256.KeyAgreement.PrivateKey()
        let request = try service.withProvider { try $0.receive(
            self.request(publicKey: requester.publicKey.x963Representation), now: self.now
        ) }
        let requestId = try XCTUnwrap(request["request_id"] as? String)
        XCTAssertTrue(try service.withProvider { try $0.reject(requestId, now: now) })
        _ = try service.withProvider { try $0.receive(
            self.request(publicKey: requester.publicKey.x963Representation), now: self.now
        ) }
        XCTAssertEqual(try service.withProvider {
            $0.pending(now: now.addingTimeInterval(121)).count
        }, 0)
        service.clearForRestart()
        XCTAssertThrowsError(try service.withProvider { $0.pending(now: self.now) })
    }

    func testRefreshKeepsListenerRuntimePortAndPendingRequests() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        let firstRuntime = try service.install(
            groupInfo: groupInfo(), discovery: discovery(runtime: "runtime-a", revision: "1"), stateChanged: {}
        )
        let firstPort = try XCTUnwrap(service.state()["port"] as? Int)
        let requester = P256.KeyAgreement.PrivateKey()
        let requestNow = Date()
        _ = try service.withProvider { try $0.receive(
            self.request(publicKey: requester.publicKey.x963Representation), now: requestNow
        ) }

        let refreshedRuntime = try service.install(
            groupInfo: groupInfo(), discovery: discovery(runtime: "runtime-b", revision: "2"), stateChanged: {}
        )

        XCTAssertEqual(firstRuntime, "runtime-a")
        XCTAssertEqual(refreshedRuntime, firstRuntime)
        XCTAssertEqual(try service.state()["port"] as? Int, firstPort)
        XCTAssertEqual(try service.withProvider { $0.pending(now: requestNow).count }, 1)
        service.clearForRestart()
    }

    func testMalformedPayloadsFailClosed() throws {
        let key = P256.KeyAgreement.PrivateKey().publicKey.x963Representation
        var extra = request(publicKey: key); extra["unexpected"] = true
        XCTAssertThrowsError(try provider().receive(extra, now: now))
        var wrongGroup = request(publicKey: key); wrongGroup["group_id"] = "group-b"
        XCTAssertThrowsError(try provider().receive(wrongGroup, now: now))
        var paddedKey = request(publicKey: key); paddedKey["ephemeral_public_key"] = Base64URL.encode(key) + "="
        XCTAssertThrowsError(try provider().receive(paddedKey, now: now))
    }

    func testWindowsDesktopCanRequestJoinFromMobileProvider() throws {
        let key = P256.KeyAgreement.PrivateKey().publicKey.x963Representation
        var input = request(publicKey: key)
        var device = try XCTUnwrap(input["device"] as? [String: Any])
        device["canonical_library_path"] = "d:\\c\\foliole\\data\\foliole.db"
        device["device_name"] = "Windows C"
        device["path_flavor"] = "windows"
        device["platform"] = "win32"
        input["device"] = device
        XCTAssertEqual(try provider().receive(input, now: now)["device_name"] as? String, "Windows C")
        device["canonical_library_path"] = "D:\\C\\Foliole\\Data\\foliole.db"
        input["device"] = device
        XCTAssertThrowsError(try provider().receive(input, now: now))
    }

    func testRegisteredDeviceIdentityMatchesTheKeyJavaScriptDerivesFromTheSamePath() throws {
        let input = request(publicKey: P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
        let joinRequest = try FolioleCompanionSyncGroupJoinRequest(value: input, now: now)
        XCTAssertEqual(
            try joinRequest.registeredDevice(groupId: "group-a")["device_identity_key"] as? String,
            #"[1,"group-a","a1111111-1111-4111-8111-111111111111","/Library/Application Support/Foliole/foliole.db"]"#
        )
    }

    func testApprovalLeavesProviderStateReadableWhileTheDeviceIsRegistered() throws {
        let service = FolioleCompanionSyncGroupJoinService()
        _ = try service.install(groupInfo: groupInfo(), discovery: discovery(), stateChanged: {})
        defer { service.clearForRestart() }
        let input = request(publicKey: P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
        let received = try service.withProvider { try $0.receive(input, now: Date()) }
        let requestId = try XCTUnwrap(received["request_id"] as? String)
        let data = StateReadingGroupData(service: service)

        try service.approve(requestId, groupData: data, readwiseRekey: nil, restoreBaseline: nil)

        XCTAssertTrue(data.stateWasReadable)
        let pending = try XCTUnwrap(service.state()["pending_requests"] as? [[String: Any]])
        XCTAssertTrue(pending.isEmpty)
    }

    private final class StateReadingGroupData: FolioleCompanionSyncGroupDataRequesting {
        private let service: FolioleCompanionSyncGroupJoinService
        private(set) var stateWasReadable = false

        init(service: FolioleCompanionSyncGroupJoinService) { self.service = service }

        func request(_ operation: String, _ payload: [String: Any]) throws -> [String: Any] {
            let finished = DispatchSemaphore(value: 0)
            DispatchQueue.global().async { [service] in
                _ = try? service.state()
                finished.signal()
            }
            stateWasReadable = finished.wait(timeout: .now() + 2) == .success
            return [:]
        }

        func request(_ operation: String, _ payload: [String: Any],
                     documentOwner: FolioleFramedSyncPayloadBudget) throws -> [String: Any] {
            try request(operation, payload)
        }
    }

    private func provider() throws -> FolioleCompanionSyncGroupJoinProvider {
        try FolioleCompanionSyncGroupJoinProvider(groupInfo: groupInfo())
    }

    private func groupInfo() -> [String: AnyHashable] {
        ["display_name": "My Sync Group", "group_id": "group-a",
         "provider_device": ["device_identity_key": "provider-identity", "device_name": "iPhone",
                             "platform": "ios"],
         "workgroup_key": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"]
    }

    private func discovery(
        runtime: String = UUID().uuidString.lowercased(), revision: String = "1"
    ) -> [String: Any] {
        ["facts_revision": revision, "group_display_name": "My Sync Group", "runtime_instance_id": runtime]
    }

    private func request(publicKey: Data) -> [String: Any] {
        ["contract_version": 1, "device": [
            "canonical_library_path": "/Library/Application Support/Foliole/foliole.db",
            "device_anchor": "a1111111-1111-4111-8111-111111111111",
            "device_name": "iPhone", "path_flavor": "posix", "platform": "ios"
        ], "ephemeral_public_key": Base64URL.encode(publicKey), "group_id": "group-a"]
    }

    private func decrypt(_ acceptance: [String: Any], requester: P256.KeyAgreement.PrivateKey) throws -> [String: AnyHashable] {
        let envelope = try XCTUnwrap(acceptance["encrypted_group_info"] as? [String: Any])
        let server = try P256.KeyAgreement.PublicKey(x963Representation: try decode(envelope, "server_public_key"))
        let shared = try requester.sharedSecretFromKeyAgreement(with: server)
        let key = shared.hkdfDerivedSymmetricKey(using: SHA256.self, salt: try decode(envelope, "salt"),
            sharedInfo: Data("Foliole companion pairing v1".utf8), outputByteCount: 32)
        let combined = try decode(envelope, "ciphertext")
        let box = try AES.GCM.SealedBox(nonce: AES.GCM.Nonce(data: try decode(envelope, "iv")),
            ciphertext: combined.dropLast(16), tag: combined.suffix(16))
        return try XCTUnwrap(JSONSerialization.jsonObject(with: AES.GCM.open(box, using: key)) as? [String: AnyHashable])
    }

    private func decode(_ value: [String: Any], _ key: String) throws -> Data {
        try Base64URL.decode(try XCTUnwrap(value[key] as? String))
    }
}
