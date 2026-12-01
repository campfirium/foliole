import CryptoKit
import XCTest
@testable import FolioleSyncPackValidator

final class FolioleSyncGroupProviderDataPlaneTests: XCTestCase {
    func testAuthenticatedProviderRequestRejectsReplay() throws {
        let key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        let timestamp = ISO8601DateFormatter().string(from: Date())
        let nonce = UUID().uuidString.lowercased()
        let body = Data()
        let canonical = ["GET", "/companion/framed-sync?request=inventory", timestamp, nonce,
            SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()].joined(separator: "\n")
        let signature = HMAC<SHA256>.authenticationCode(
            for: Data(canonical.utf8), using: SymmetricKey(data: Data(key.utf8))
        ).map { String(format: "%02x", $0) }.joined()
        let request = FolioleCompanionHttpMessage(body: [:], bodyData: body, headers: [
            "x-device-id": "device-b", "x-nonce": nonce, "x-signature": signature,
            "x-sync-group-id": "group-a", "x-timestamp": timestamp
        ], method: "GET", path: "/companion/framed-sync?request=inventory")
        let bridge = ActiveDeviceBridge()
        XCTAssertEqual(try FolioleCompanionSyncGroupWorkgroup.authenticate(
            request, groupId: "group-a", workgroupKey: key, dataBridge: bridge
        ).deviceId, "device-b")
        XCTAssertThrowsError(try FolioleCompanionSyncGroupWorkgroup.authenticate(
            request, groupId: "group-a", workgroupKey: key, dataBridge: bridge
        ))
    }

    func testSignedRequestIsRejectedWhenReplayedUnderAnotherDeviceId() throws {
        let key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        let timestamp = ISO8601DateFormatter().string(from: Date())
        let nonce = UUID().uuidString.lowercased()
        let path = "/sync-group/member-state"
        let canonical = ["POST", path, timestamp, nonce,
            SHA256.hash(data: Data()).map { String(format: "%02x", $0) }.joined()].joined(separator: "\n")
        let signature = HMAC<SHA256>.authenticationCode(
            for: Data(canonical.utf8), using: SymmetricKey(data: Data(key.utf8))
        ).map { String(format: "%02x", $0) }.joined()
        func authenticate(as deviceId: String) throws -> String? {
            let request = FolioleCompanionHttpMessage(body: [:], bodyData: Data(), headers: [
                "x-device-id": deviceId, "x-nonce": nonce, "x-signature": signature,
                "x-sync-group-id": "group-a", "x-timestamp": timestamp
            ], method: "POST", path: path)
            return try FolioleCompanionSyncGroupWorkgroup.authenticate(
                request, groupId: "group-a", workgroupKey: key, dataBridge: EveryDeviceActiveBridge()).deviceId
        }
        XCTAssertEqual(try authenticate(as: "device-b"), "device-b")
        XCTAssertThrowsError(try authenticate(as: "device-c")) {
            XCTAssertEqual($0.localizedDescription, "replayed_nonce")
        }
    }

    func testLedgerEntryOutlivesTheSignedTimestampWindow() throws {
        let ahead = Date().addingTimeInterval(50)
        let signed = try SignedRequest(ahead)

        _ = try signed.authenticate(dataBridge: EveryDeviceActiveBridge())

        let expiry = UserDefaults.standard.double(
            forKey: "foliole.sync.request.nonce.group-a:\(signed.timestamp):\(signed.nonce)")
        let signedDate = try XCTUnwrap(ISO8601DateFormatter().date(from: signed.timestamp))
        XCTAssertGreaterThanOrEqual(expiry, signedDate.timeIntervalSince1970 + 60)
    }

    func testRequestThatLeavesTheWindowBeforeTheLedgerIsRejected() throws {
        // Whole-second timestamps leave between half a second and a second and a half of the window.
        let signed = try SignedRequest(Date().addingTimeInterval(-58.5))

        XCTAssertThrowsError(try signed.authenticate(dataBridge: SlowActiveBridge())) {
            XCTAssertEqual($0.localizedDescription, "expired_timestamp")
        }
    }

    func testAuthenticatedProviderRequestAcceptsDesktopFractionalTimestamp() throws {
        let key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let timestamp = formatter.string(from: Date())
        let nonce = UUID().uuidString.lowercased()
        let body = Data()
        let path = "/companion/framed-sync?request=inventory"
        let canonical = ["GET", path, timestamp, nonce,
            SHA256.hash(data: body).map { String(format: "%02x", $0) }.joined()].joined(separator: "\n")
        let signature = HMAC<SHA256>.authenticationCode(
            for: Data(canonical.utf8), using: SymmetricKey(data: Data(key.utf8))
        ).map { String(format: "%02x", $0) }.joined()
        let request = FolioleCompanionHttpMessage(body: [:], bodyData: body, headers: [
            "x-device-id": "device-b", "x-nonce": nonce, "x-signature": signature,
            "x-sync-group-id": "group-a", "x-timestamp": timestamp
        ], method: "GET", path: path)

        XCTAssertEqual(try FolioleCompanionSyncGroupWorkgroup.authenticate(
            request, groupId: "group-a", workgroupKey: key, dataBridge: ActiveDeviceBridge()
        ).deviceId, "device-b")
    }

    func testRetiredIdentityRoutesDoNotAllowLargeBodies() throws {
        let payload = String(repeating: "a", count: 1_500_000)
        func request(_ route: String) -> Data {
            Data("POST \(route) HTTP/1.1\r\nContent-Length: \(payload.count)\r\n\r\n\(payload)".utf8)
        }
        let push = request("/companion/sync-identity-push")
        XCTAssertThrowsError(try FolioleCompanionHttpMessage.expectedLength(push))
        XCTAssertThrowsError(try FolioleCompanionHttpMessage.expectedLength(
            request("/companion/sync-identity-pack")))
    }
}

private struct ActiveDeviceBridge: FolioleCompanionSyncGroupDataRequesting {
    func request(_ operation: String, _ payload: [String: Any]) throws -> [String: Any] {
        XCTAssertEqual(operation, "verify_device")
        XCTAssertEqual(payload["group_id"] as? String, "group-a")
        XCTAssertEqual(payload["device_alias"] as? String, "device-b")
        return ["active": true, "device_identity_key": "device-b"]
    }
}

private struct SignedRequest {
    let nonce = UUID().uuidString.lowercased()
    let timestamp: String
    private let key = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"
    private let message: FolioleCompanionHttpMessage

    init(_ date: Date) throws {
        timestamp = ISO8601DateFormatter().string(from: date)
        let path = "/sync-group/member-state"
        let canonical = ["POST", path, timestamp, nonce,
            SHA256.hash(data: Data()).map { String(format: "%02x", $0) }.joined()].joined(separator: "\n")
        let signature = HMAC<SHA256>.authenticationCode(
            for: Data(canonical.utf8), using: SymmetricKey(data: Data(key.utf8))
        ).map { String(format: "%02x", $0) }.joined()
        message = FolioleCompanionHttpMessage(body: [:], bodyData: Data(), headers: [
            "x-device-id": "device-b", "x-nonce": nonce, "x-signature": signature,
            "x-sync-group-id": "group-a", "x-timestamp": timestamp
        ], method: "POST", path: path)
    }

    func authenticate(dataBridge: FolioleCompanionSyncGroupDataRequesting) throws -> String? {
        try FolioleCompanionSyncGroupWorkgroup.authenticate(
            message, groupId: "group-a", workgroupKey: key, dataBridge: dataBridge).deviceId
    }
}

private struct SlowActiveBridge: FolioleCompanionSyncGroupDataRequesting {
    func request(_ operation: String, _ payload: [String: Any]) throws -> [String: Any] {
        Thread.sleep(forTimeInterval: 2)
        return ["active": true, "device_identity_key": "device-b"]
    }
}

private struct EveryDeviceActiveBridge: FolioleCompanionSyncGroupDataRequesting {
    func request(_ operation: String, _ payload: [String: Any]) throws -> [String: Any] {
        ["active": true, "device_identity_key": payload["device_alias"] as Any]
    }
}
