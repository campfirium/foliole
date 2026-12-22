import Foundation
import FolioleFramedSyncRuntime
import Network

final class FolioleCompanionSyncGroupJoinServer {
    // Discovery, port and peer readiness are written on one queue and read on others.
    private let stateLock = NSLock()
    private var storedDiscovery: [String: Any]
    private var storedPort: UInt16?
    private var readyPeers = [String: String]()
    var discovery: [String: Any] { stateLock.withLock { storedDiscovery } }
    /// Nil whenever the listener cannot accept connections.
    var port: UInt16? { stateLock.withLock { storedPort } }
    var memberStateReady: [String: String] { stateLock.withLock { readyPeers } }
    let dataBridge: FolioleCompanionSyncGroupDataRequesting?
    private let listener: NWListener
    let provider: FolioleCompanionSyncGroupJoinProvider
    private let queue = DispatchQueue(label: "com.campfirium.foliole.ios.sync-group-provider")
    let stateChanged: () -> Void
    /// Called once when a listener that had been running stops accepting connections.
    var listenerFailed: (() -> Void)?
    private let idleTimeout: TimeInterval
    let runtimeInstanceId: String

    init(
        discovery: [String: Any], provider: FolioleCompanionSyncGroupJoinProvider,
        dataBridge: FolioleCompanionSyncGroupDataRequesting? = nil,
        idleTimeout: TimeInterval = 30, stateChanged: @escaping () -> Void
    ) throws {
        storedDiscovery = discovery
        self.idleTimeout = idleTimeout
        self.provider = provider
        self.dataBridge = dataBridge
        self.stateChanged = stateChanged
        runtimeInstanceId = discovery["runtime_instance_id"] as? String ?? ""
        listener = try NWListener(using: .tcp, on: .any)
        listener.service = FolioleCompanionSyncGroupAdvertisement.service(discovery)
    }

    func start() throws -> UInt16 {
        let ready = DispatchSemaphore(value: 0)
        let result = LockedStartResult()
        listener.stateUpdateHandler = { [weak self] state in
            switch state {
            case .ready:
                guard let raw = self?.listener.port?.rawValue else {
                    result.finish(.failure(Self.invalid("sync_group_provider_port_missing"))); ready.signal(); return
                }
                self?.setPort(raw)
                result.finish(.success(raw)); ready.signal()
            case .failed(let error):
                result.finish(.failure(error)); ready.signal()
                self?.handleListenerFailure()
            case .waiting(let error):
                result.finish(.failure(error)); ready.signal()
            default: break
            }
        }
        listener.newConnectionHandler = { [weak self] connection in self?.receive(connection) }
        listener.start(queue: queue)
        guard ready.wait(timeout: .now() + 5) == .success,
              let outcome = result.value else { stop(); throw Self.invalid("sync_group_provider_start_timed_out") }
        do { return try outcome.get() } catch { stop(); throw error }
    }

    func stop() { setPort(nil); listener.cancel() }

    /// iOS reclaims the listening socket of a suspended app, so a running listener can fail at any time.
    func handleListenerFailure() {
        let wasRunning = port != nil
        stop()
        if wasRunning { listenerFailed?() }
    }

    // Callers hold the service lock, which this queue also needs, so this must not wait for the queue.
    func updateDiscovery(_ value: [String: Any]) {
        stateLock.withLock { storedDiscovery = value }
        queue.async { self.listener.service = FolioleCompanionSyncGroupAdvertisement.service(value) }
    }

    func setMemberStateReady(_ peer: String, restoreId: String?) {
        stateLock.withLock { readyPeers[peer] = restoreId }
    }

    private func setPort(_ value: UInt16?) { stateLock.withLock { storedPort = value } }

    private func receive(_ connection: NWConnection) {
        connection.start(queue: queue)
        do {
            let owner = try dataBridge.map { _ in try FolioleFramedSyncPayloadBudgetRegistry.shared.requireCurrent() }
            let reader = FolioleCompanionHttpRequestReader(payloadBudget: owner)
            connection.stateUpdateHandler = { state in
                if case .cancelled = state { reader.payloadCancellation.cancel() }
                if case .failed = state { reader.payloadCancellation.cancel() }
            }
            read(connection, reader)
        } catch { respondError(connection, error) }
    }

    private func read(_ connection: NWConnection, _ reader: FolioleCompanionHttpRequestReader) {
        guard let owner = reader.payloadBudget, let lane = reader.networkLane else { return readGranted(connection, reader, loan: nil) }
        let id = owner.acquire(.inbound, lane: lane) { result in
            self.queue.async {
                do {
                    let loan = try result.get()
                    reader.payloadCancellation.remove(loan.requestID)
                    guard !reader.payloadCancellation.isCancelled else { loan.release(); return }
                    self.readGranted(connection, reader, loan: loan)
                } catch { self.respondError(connection, error) }
            }
        }
        reader.payloadCancellation.register(id) { owner.cancel(id) }
    }

    private func readGranted(_ connection: NWConnection, _ reader: FolioleCompanionHttpRequestReader,
                             loan: FolioleFramedSyncPayloadBudget.Loan?) {
        // A peer that sleeps or loses Wi-Fi never closes the connection; cancelling it returns the loan.
        let idle = DispatchWorkItem { connection.cancel() }
        queue.asyncAfter(deadline: .now() + idleTimeout, execute: idle)
        connection.receive(minimumIncompleteLength: 1, maximumLength: reader.networkReadBytes) {
            [weak self] data, _, complete, error in
            idle.cancel()
            defer { loan?.release() }
            guard let self else { connection.cancel(); return }
            do {
                if let data, let request = try reader.append(data) {
                    try self.respond(connection, request); return
                }
                if complete || error != nil { throw Self.invalid("incomplete_http_request") }
                self.read(connection, reader)
            } catch { self.respondError(connection, error) }
        }
    }

    func sendWorkgroup(
        _ connection: NWConnection, _ request: FolioleCompanionHttpMessage,
        _ contentType: String, _ body: Data, status: Int = 200, totalBytes: Int? = nil
    ) throws {
        let response = try FolioleCompanionSyncGroupWorkgroup.response(
            request, status: status, contentType: contentType, body: body,
            groupTag: try Self.requiredDiscovery(discovery, "group_tag"),
            workgroupKey: provider.workgroupKey, totalBytes: totalBytes
        )
        connection.send(content: response, completion: .contentProcessed { _ in connection.cancel() })
    }

    func respondError(_ connection: NWConnection, _ error: Error) {
        let message = error.localizedDescription
        let status = (error as NSError).domain == "FolioleCompanionSyncGroupWorkgroup" ? 401 :
            message == "request_too_large" ? 413 :
            message == "sync_group_join_capacity_exceeded" ? 429 :
            message.contains("identity_mismatch") || message == "sync_group_member_state_required" ? 409 : 400
        try? send(connection, status, ["error": message])
    }

    func send(_ connection: NWConnection, _ status: Int, _ value: [String: Any]) throws {
        let response = try FolioleCompanionHttpMessage.response(status: status, value: value)
        connection.send(content: response, completion: .contentProcessed { _ in connection.cancel() })
    }

    static func requiredDiscovery(_ value: [String: Any], _ key: String) throws -> String {
        guard let result = value[key] as? String, !result.isEmpty else { throw invalid("\(key)_missing") }
        return result
    }

    static func query(_ path: String, _ name: String) -> String? {
        guard let query = path.split(separator: "?", maxSplits: 1).dropFirst().first else { return nil }
        for item in query.split(separator: "&") {
            let pair = item.split(separator: "=", maxSplits: 1).map(String.init)
            if pair.first == name { return (pair.count == 2 ? pair[1] : "").removingPercentEncoding }
        }
        return nil
    }

    static func invalid(_ message: String) -> Error {
        NSError(domain: "FolioleCompanionSyncGroupProvider", code: 1,
                userInfo: [NSLocalizedDescriptionKey: message])
    }
}

private final class LockedStartResult: @unchecked Sendable {
    private let lock = NSLock()
    private var stored: Result<UInt16, Error>?
    var value: Result<UInt16, Error>? { lock.withLock { stored } }
    func finish(_ value: Result<UInt16, Error>) { lock.withLock { if stored == nil { stored = value } } }
}
