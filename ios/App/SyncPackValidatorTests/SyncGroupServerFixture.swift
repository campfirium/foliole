import CryptoKit
import Foundation
import Network
@testable import FolioleSyncPackValidator

/// Sends raw bytes so a test decides when each part of a request arrives.
final class RawClient {
    private let connection: NWConnection
    private let lock = NSLock()
    private var received = Data()
    private let finished = DispatchSemaphore(value: 0)

    init(port: UInt16) {
        connection = NWConnection(host: "127.0.0.1", port: NWEndpoint.Port(rawValue: port)!, using: .tcp)
        connection.start(queue: DispatchQueue(label: "raw-client"))
        read()
    }

    func send(_ text: String) { connection.send(content: Data(text.utf8), completion: .contentProcessed { _ in }) }
    func close() { connection.cancel() }

    func response(within seconds: TimeInterval) -> String {
        _ = finished.wait(timeout: .now() + seconds)
        return lock.withLock { String(decoding: received, as: UTF8.self) }
    }

    private func read() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, complete, error in
            guard let self else { return }
            if let data { lock.withLock { self.received.append(data) } }
            if complete || error != nil { finished.signal() } else { read() }
        }
    }
}

/// Stands in for JavaScript that has not answered yet.
final class BlockingBridge: FolioleCompanionSyncGroupDataRequesting {
    private let started = DispatchSemaphore(value: 0)
    private let gate = DispatchSemaphore(value: 0)

    func entered(within seconds: TimeInterval) -> Bool { started.wait(timeout: .now() + seconds) == .success }
    func release() { for _ in 0..<8 { gate.signal() } }

    func request(_ operation: String, _ payload: [String: Any]) throws -> [String: Any] {
        started.signal()
        _ = gate.wait(timeout: .now() + 10)
        return [:]
    }

    func request(_ operation: String, _ payload: [String: Any],
                 documentOwner: FolioleFramedSyncPayloadBudget) throws -> [String: Any] {
        try request(operation, payload)
    }
}

enum SignedRequestFixture {
    static func memberState(key: String) throws -> (body: String, headers: [String: String]) {
        let body = "{}"
        let prepared = try FolioleCompanionSignedClientRequests.prepare(
            body: body, bodyHash: SHA256.hash(data: Data(body.utf8)).map { String(format: "%02x", $0) }.joined(),
            endpointUrl: "http://local.test", groupId: "group-a", method: "POST",
            nonce: UUID().uuidString.lowercased(), path: "/sync-group/member-state",
            timestamp: ISO8601DateFormatter().string(from: Date()), deviceId: "device-b", workgroupKey: key)
        return (prepared["body"] as? String ?? "", prepared["headers"] as? [String: String] ?? [:])
    }

    static func publicKey() -> String {
        Base64URL.encode(P256.KeyAgreement.PrivateKey().publicKey.x963Representation)
    }
}
