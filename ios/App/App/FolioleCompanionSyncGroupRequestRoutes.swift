import Foundation
import FolioleFramedSyncRuntime
import Network

extension FolioleCompanionSyncGroupJoinServer {
    func respond(_ connection: NWConnection, _ request: FolioleCompanionHttpMessage) throws {
        let route = request.path.split(separator: "?", maxSplits: 1).first.map(String.init) ?? request.path
        if request.method == "GET" && route == "/health" {
            return try send(connection, 200, ["ok": true])
        }
        if request.method == "GET" && route == "/companion/discovery" {
            return try send(
                connection,
                200,
                FolioleCompanionSyncGroupDiscoveryPayload.make(discovery)
            )
        }
        if request.method == "POST" && route == "/sync-group/join-requests" {
            guard let dataBridge else { throw Self.invalid("sync_group_data_owner_unavailable") }
            return respondOnWorker(connection) {
                _ = try dataBridge.request("validate_join", request.body)
                let created = try self.provider.receive(request.body)
                self.stateChanged()
                try self.send(connection, 202, created)
            }
        }
        if request.method == "POST" && route == "/sync-group/join-acceptance" {
            let requestId = try FolioleCompanionSyncGroupJoinRequest.required(
                request.body,
                "request_id"
            )
            guard let accepted = try provider.collect(requestId) else {
                return try send(connection, 409, ["error": "sync_group_join_request_pending"])
            }
            stateChanged()
            return try send(connection, 200, accepted)
        }
        if request.method == "POST" && route == "/sync-group/member-state" {
            guard let dataBridge else { throw Self.invalid("sync_group_data_owner_unavailable") }
            return respondOnWorker(connection) {
                let accepted = try self.acceptMemberState(request, bridge: dataBridge)
                try self.sendWorkgroup(connection, request, "application/json; charset=utf-8", accepted.body)
                self.stateChanged()
            }
        }
        if request.method == "POST" && route == "/companion/framed-sync" {
            return try respondFramedSync(connection, request)
        }
        try send(connection, 404, ["error": "not_found"])
    }

    // These routes wait for JavaScript, which must not hold up the queue that accepts every other request.
    private func respondOnWorker(_ connection: NWConnection, _ operation: @escaping () throws -> Void) {
        FolioleFramedSyncPayloadWorker.queue.async {
            do { try operation() } catch { self.respondError(connection, error) }
        }
    }

    private func respondFramedSync(
        _ connection: NWConnection, _ request: FolioleCompanionHttpMessage
    ) throws {
        guard let owner = request.payloadBudget else { throw Self.invalid("framed_sync_payload_budget_not_configured") }
        let cancellation = request.payloadCancellation
        FolioleFramedSyncPayloadWorker.queue.async {
            do {
                try FolioleFramedSyncPayloadWorker.withCancellation(cancellation) {
                    try self.processFramedSync(connection, request, owner: owner)
                }
            }
            catch { self.respondError(connection, error) }
        }
    }

    private func processFramedSync(_ connection: NWConnection, _ request: FolioleCompanionHttpMessage,
                                   owner: FolioleFramedSyncPayloadBudget) throws {
        try owner.requireActive()
        let contentType = request.header("content-type")?.split(separator: ";", maxSplits: 1).first?
            .trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard contentType == FolioleFramedSyncHTTPTransport.contentType else {
            return try send(connection, 415, ["error": "framed_sync_content_type_required"])
        }
        guard let rawBridge = dataBridge else { throw Self.invalid("sync_group_data_owner_unavailable") }
        let dataBridge = FolioleFramedSyncOwnedBridge(bridge: rawBridge, owner: owner)
        let peer = try authenticate(request, bridge: dataBridge)
        let initiator = try framedIdentity(request, "initiator_device_id")
        guard initiator == peer.wireDeviceId, let initiatorDevice = peer.deviceId else { throw Self.invalid("framed_sync_initiator_identity_mismatch") }
        let initiatorEpoch = try framedIdentity(request, "initiator_library_epoch")
        let responder = try framedIdentity(request, "responder_device_id")
        let responderEpoch = try framedIdentity(request, "responder_library_epoch")
        let localDevice = try Self.requiredDiscovery(discovery, "provider_device_id")
        let memberState = try dataBridge.request("load_member_state", [:])
        guard let localEpoch = memberState["library_epoch"] as? String, !localEpoch.isEmpty,
              responder == FolioleSyncDeviceAlias.wireId(localDevice), responderEpoch == localEpoch else {
            return try send(connection, 409, ["error": "framed_sync_responder_identity_mismatch"])
        }
        if let mode = Self.query(request.path, "request") {
            return try respondRequestSync(connection, request, mode: mode, context: [
                "group_id": provider.groupId, "initiator_device_id": initiatorDevice,
                "initiator_library_epoch": initiatorEpoch, "responder_device_id": localDevice,
                "responder_library_epoch": responderEpoch
            ], bridge: dataBridge, owner: owner)
        }
        return try send(connection, 410, ["error": "request_sync_required"])

    }

    private func framedIdentity(_ request: FolioleCompanionHttpMessage, _ name: String) throws -> String {
        guard let value = Self.query(request.path, name)?.trimmingCharacters(in: .whitespacesAndNewlines),
              !value.isEmpty else { throw Self.invalid("framed_sync_identity_context_required") }
        return value
    }

    func acceptMemberState(_ request: FolioleCompanionHttpMessage,
        bridge: FolioleCompanionSyncGroupDataRequesting) throws -> FolioleCompanionSyncGroupMemberStateEndpoint.Accepted {
        let peer = try FolioleCompanionSyncGroupWorkgroup.authenticate(request,
            groupId: provider.groupId, workgroupKey: provider.workgroupKey,
            dataBridge: bridge, allowUnknownDevice: true).wireDeviceId
        do {
            let accepted = try FolioleCompanionSyncGroupMemberStateEndpoint.apply(request, peer: peer,
                bridge: bridge, groupTag: Self.requiredDiscovery(discovery, "group_tag"),
                workgroupKey: provider.workgroupKey)
            setMemberStateReady(peer, restoreId: accepted.normalSyncReady ? accepted.restoreId : nil)
            return accepted
        } catch {
            setMemberStateReady(peer, restoreId: nil)
            throw error
        }
    }

    func authenticate(_ request: FolioleCompanionHttpMessage, bridge: FolioleCompanionSyncGroupDataRequesting? = nil) throws
        -> FolioleCompanionSyncGroupWorkgroup.Peer {
        guard let dataBridge = bridge ?? dataBridge else { throw Self.invalid("sync_group_data_owner_unavailable") }
        let peer = try FolioleCompanionSyncGroupWorkgroup.authenticate(
            request,
            groupId: provider.groupId,
            workgroupKey: provider.workgroupKey,
            dataBridge: dataBridge
        )
        guard let approvedRestore = memberStateReady[peer.wireDeviceId] else {
            throw Self.invalid("sync_group_member_state_required")
        }
        let current = try dataBridge.request("load_member_state", [:])
        let restore = current["restore"] as? [String: Any]
        guard restore == nil || restore?["applied"] as? Bool == true,
              approvedRestore == FolioleCompanionSyncGroupMemberStateEndpoint.restoreId(current) else {
            setMemberStateReady(peer.wireDeviceId, restoreId: nil)
            throw Self.invalid("sync_group_member_state_required")
        }
        return peer
    }
}
