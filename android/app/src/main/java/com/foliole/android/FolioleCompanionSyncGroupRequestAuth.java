package com.foliole.android;

import android.content.Context;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.concurrent.Callable;

final class FolioleCompanionSyncGroupRequestAuth {
    private FolioleCompanionSyncGroupRequestAuth() {}

    /** The signed wire ID and, once the group names a device for it, that device's identity. */
    static final class Peer {
        final String wireDeviceId;
        final String deviceId;

        Peer(String wireDeviceId, String deviceId) {
            this.wireDeviceId = wireDeviceId;
            this.deviceId = deviceId;
        }
    }

    static Peer authenticate(
        Context context,
        FolioleCompanionHttpRequest request,
        String groupId,
        FolioleCompanionSyncGroupDataBridge bridge,
        boolean allowUnknownDevice
    ) throws Exception {
        return authenticate(context, request, groupId,
            () -> FolioleCompanionCurrentGroupCredential.load(groupId).workgroupKey,
            bridge, allowUnknownDevice);
    }

    static Peer authenticate(
        Context context,
        FolioleCompanionHttpRequest request,
        String groupId,
        Callable<String> workgroupKey,
        FolioleCompanionSyncGroupDataBridge bridge,
        boolean allowUnknownDevice
    ) throws Exception {
        String deviceId = request.header("x-device-id");
        String nonce = request.header("x-nonce");
        String signature = request.header("x-signature");
        String timestamp = request.header("x-timestamp");
        if (deviceId == null || nonce == null || signature == null || timestamp == null ||
            !groupId.equals(request.header("x-sync-group-id"))) throw new SecurityException("missing_headers");
        long timestampMs = Instant.parse(timestamp).toEpochMilli();
        long drift = Math.abs(System.currentTimeMillis() - timestampMs);
        if (drift > 60_000) throw new SecurityException("expired_timestamp");
        String encodedSecret = workgroupKey.call();
        String canonical = request.method + "\n" + request.path + "\n" + timestamp + "\n" + nonce + "\n" +
            request.signatureBodySha256();
        String expected = FolioleCompanionSyncGroupHmac.sign(encodedSecret, canonical);
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII), signature.getBytes(StandardCharsets.US_ASCII))) {
            throw new SecurityException("invalid_signature");
        }
        String identity = null;
        if (!allowUnknownDevice) {
            JSONObject verified = bridge.request("verify_device", new org.json.JSONObject()
                .put("group_id", groupId).put("device_alias", deviceId));
            if (!verified.optBoolean("active")) throw new SecurityException("sync_group_device_not_active");
            identity = verified.getString("device_identity_key");
        }
        // The signature does not cover X-Device-Id, so the ledger key must not contain it.
        FolioleCompanionNonceLedger.consume(
            context.getSharedPreferences("foliole_workgroup_request_nonces", Context.MODE_PRIVATE),
            groupId + ":" + timestamp + ":" + nonce, timestampMs, "expired_timestamp", "replayed_nonce");
        return new Peer(deviceId, identity);
    }
}
