import Foundation

final class FolioleCompanionSyncGroupJoinProvider {
    private static let maximumPendingRequests = 16
    private static let maximumRequestBytes = 16 * 1024
    private static let maximumRetainedRequests = 32
    private let groupInfo: [String: Any]
    private let lock = NSLock()
    private var requests: [String: FolioleCompanionSyncGroupJoinRequest] = [:]

    init(groupInfo value: [String: Any]) throws {
        try FolioleCompanionSyncGroupJoinRequest.exactKeys(
            value, ["display_name", "group_id", "provider_device", "workgroup_key"]
        )
        guard let providerDevice = value["provider_device"] as? [String: Any] else {
            throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_provider_identity_invalid")
        }
        try FolioleCompanionSyncGroupJoinRequest.exactKeys(
            providerDevice, ["device_identity_key", "device_name", "platform"]
        )
        for field in ["device_identity_key", "device_name", "platform"] {
            _ = try FolioleCompanionSyncGroupJoinRequest.required(providerDevice, field)
        }
        _ = try FolioleCompanionSyncGroupJoinRequest.required(value, "display_name")
        _ = try FolioleCompanionSyncGroupJoinRequest.required(value, "group_id")
        let workgroupKey = try FolioleCompanionSyncGroupJoinRequest.required(value, "workgroup_key")
        guard try Base64URL.decode(workgroupKey).count == 32 else {
            throw FolioleCompanionSyncGroupJoinRequest.invalid("workgroup_key_invalid")
        }
        groupInfo = value
    }

    func receive(_ input: [String: Any], now: Date = Date()) throws -> [String: Any] {
        try lock.withLock {
            prune(now: now)
            guard try JSONSerialization.data(withJSONObject: input).count <= Self.maximumRequestBytes else {
                throw FolioleCompanionSyncGroupJoinRequest.invalid("request_too_large")
            }
            let request = try FolioleCompanionSyncGroupJoinRequest(value: input, now: now)
            guard request.groupId == groupInfo["group_id"] as? String else {
                throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_identity_mismatch")
            }
            if let retry = requests.values.first(where: { $0.fingerprint == request.fingerprint }) {
                return retry.publicValue()
            }
            if requests.values.filter(\.isPending).count >= Self.maximumPendingRequests ||
                requests.count >= Self.maximumRetainedRequests {
                throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_capacity_exceeded")
            }
            requests[request.requestId] = request
            return request.publicValue()
        }
    }

    func pending(now: Date = Date()) -> [[String: Any]] {
        lock.withLock {
            prune(now: now)
            return requests.values.filter(\.isPending)
                .sorted { $0.requestedAt < $1.requestedAt }.map { $0.publicValue() }
        }
    }

    func accept(_ requestId: String, readwiseRekey: String? = nil, restoreBaseline: String? = nil,
                now: Date = Date()) throws -> [String: Any] {
        try lock.withLock {
            let request = try requirePending(requestId, now: now)
            let plaintext = try JSONSerialization.data(withJSONObject: groupInfo, options: [.sortedKeys])
            var acceptance: [String: Any] = [
                "encrypted_group_info": try FolioleCompanionSyncGroupJoinCrypto.encrypt(
                    publicKey: request.publicKey, plaintext: plaintext
                ),
                "expires_at": FolioleCompanionSyncGroupJoinRequest.timestamp(request.expiresAt),
                "request_id": request.requestId
            ]
            if let readwiseRekey {
                acceptance["encrypted_readwise_rekey"] = try FolioleCompanionSyncGroupJoinCrypto.encrypt(
                    publicKey: request.publicKey, plaintext: Data(readwiseRekey.utf8)
                )
            }
            if let restoreBaseline {
                acceptance["encrypted_restore_baseline"] = try FolioleCompanionSyncGroupJoinCrypto.encrypt(
                    publicKey: request.publicKey, plaintext: Data(restoreBaseline.utf8)
                )
            }
            request.acceptance = acceptance
            return acceptance
        }
    }

    func request(_ requestId: String, now: Date = Date()) throws -> FolioleCompanionSyncGroupJoinRequest {
        try lock.withLock { try requirePending(requestId, now: now) }
    }

    var groupId: String { groupInfo["group_id"] as? String ?? "" }
    var workgroupKey: String { groupInfo["workgroup_key"] as? String ?? "" }

    func collect(_ requestId: String, now: Date = Date()) throws -> [String: Any]? {
        try lock.withLock {
            prune(now: now)
            let id = try validRequestId(requestId)
            guard let acceptance = requests[id]?.acceptance else { return nil }
            requests.removeValue(forKey: id)
            return acceptance
        }
    }

    func reject(_ requestId: String, now: Date = Date()) throws -> Bool {
        try lock.withLock {
            prune(now: now)
            return requests.removeValue(forKey: try validRequestId(requestId)) != nil
        }
    }

    func clear() { lock.withLock { requests.removeAll() } }

    private func requirePending(_ requestId: String, now: Date) throws -> FolioleCompanionSyncGroupJoinRequest {
        prune(now: now)
        guard let request = requests[try validRequestId(requestId)] else {
            throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_request_not_found")
        }
        guard request.isPending else {
            throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_request_already_accepted")
        }
        return request
    }

    private func prune(now: Date) {
        requests = requests.filter { !$0.value.isExpired(at: now) }
    }

    private func validRequestId(_ value: String) throws -> String {
        let pattern = "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
        guard value.range(of: pattern, options: .regularExpression) != nil else {
            throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_request_id_invalid")
        }
        return value
    }
}

final class FolioleCompanionSyncGroupJoinService {
    static let shared = FolioleCompanionSyncGroupJoinService()
    private let lock = NSLock()
    private var provider: FolioleCompanionSyncGroupJoinProvider?
    private(set) var server: FolioleCompanionSyncGroupJoinServer?

    func install(
        groupInfo: [String: Any], discovery: [String: Any],
        dataBridge: FolioleCompanionSyncGroupDataRequesting? = nil, stateChanged: @escaping () -> Void
    ) throws -> String {
        let next = try FolioleCompanionSyncGroupJoinProvider(groupInfo: groupInfo)
        var kept: FolioleCompanionSyncGroupJoinProvider?
        if let runtimeId = lock.withLock({ () -> String? in
            guard let provider, provider.groupId == next.groupId,
                  provider.workgroupKey == next.workgroupKey else { return nil }
            kept = provider
            guard let server, server.port != nil else { return nil }
            var updatedDiscovery = discovery
            updatedDiscovery["runtime_instance_id"] = server.runtimeInstanceId
            server.updateDiscovery(updatedDiscovery)
            return server.runtimeInstanceId
        }) { return runtimeId }
        // A dead listener is replaced, but the join requests waiting for the user's answer stay.
        return try launch(provider: kept ?? next, discovery: discovery, dataBridge: dataBridge,
                          stateChanged: stateChanged)
    }

    private func launch(
        provider next: FolioleCompanionSyncGroupJoinProvider, discovery: [String: Any],
        dataBridge: FolioleCompanionSyncGroupDataRequesting?, stateChanged: @escaping () -> Void,
        replacing failed: FolioleCompanionSyncGroupJoinServer? = nil
    ) throws -> String {
        let nextServer = try FolioleCompanionSyncGroupJoinServer(
            discovery: discovery, provider: next, dataBridge: dataBridge, stateChanged: stateChanged
        )
        nextServer.listenerFailed = { [weak self, weak nextServer] in nextServer.map { self?.scheduleRecovery(of: $0) } }
        _ = try nextServer.start()
        lock.withLock {
            // Stopped or reinstalled while this listener was starting.
            if let failed, server !== failed { nextServer.stop(); return }
            server?.stop()
            if provider !== next { provider?.clear() }
            provider = next
            server = nextServer
        }
        return nextServer.runtimeInstanceId
    }

    /// A new runtime id makes peers treat the replacement as a fresh advertisement on its new port.
    private func scheduleRecovery(of failed: FolioleCompanionSyncGroupJoinServer, delay: TimeInterval = 1) {
        DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + delay) { [weak self] in
            guard let self, self.lock.withLock({ self.server === failed }) else { return }
            var discovery = failed.discovery
            discovery["runtime_instance_id"] = UUID().uuidString.lowercased()
            do {
                _ = try self.launch(provider: failed.provider, discovery: discovery, dataBridge: failed.dataBridge,
                                    stateChanged: failed.stateChanged, replacing: failed)
                failed.stateChanged()
            } catch { self.scheduleRecovery(of: failed, delay: min(delay * 2, 8)) }
        }
    }

    func clearForRestart() {
        lock.withLock {
            server?.stop()
            provider?.clear()
            server = nil
            provider = nil
        }
    }

    func state() throws -> [String: Any] {
        try lock.withLock {
            guard let provider, let port = server?.port else {
                throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_provider_unavailable")
            }
            return ["pending_requests": provider.pending(), "port": Int(port), "state": "running"]
        }
    }

    func approve(_ requestId: String, groupData: FolioleCompanionSyncGroupDataRequesting,
                 readwiseRekey: String?, restoreBaseline: String?) throws {
        // The service lock is not held here: registering waits for JavaScript, and state reads take that lock.
        let provider = try withProvider { $0 }
        let request = try provider.request(requestId)
        _ = try groupData.request("register_device", [
            "group_id": provider.groupId,
            "device": try request.registeredDevice(groupId: provider.groupId)
        ])
        _ = try provider.accept(requestId, readwiseRekey: readwiseRekey, restoreBaseline: restoreBaseline)
    }

    func withProvider<T>(_ operation: (FolioleCompanionSyncGroupJoinProvider) throws -> T) throws -> T {
        try lock.withLock {
            guard let provider else {
                throw FolioleCompanionSyncGroupJoinRequest.invalid("sync_group_join_provider_unavailable")
            }
            return try operation(provider)
        }
    }
}
