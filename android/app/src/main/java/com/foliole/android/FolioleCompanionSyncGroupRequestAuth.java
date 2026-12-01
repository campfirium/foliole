package com.foliole.android;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.concurrent.Callable;

final class FolioleCompanionSyncGroupRequestAuth {
    private FolioleCompanionSyncGroupRequestAuth() {}

    static String authenticate(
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

    static String authenticate(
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
        long drift = Math.abs(System.currentTimeMillis() - Instant.parse(timestamp).toEpochMilli());
        if (drift > 60_000) throw new SecurityException("expired_timestamp");
        String encodedSecret = workgroupKey.call();
        String canonical = request.method + "\n" + request.path + "\n" + timestamp + "\n" + nonce + "\n" +
            request.signatureBodySha256();
        String expected = FolioleCompanionSyncGroupHmac.sign(encodedSecret, canonical);
        if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.US_ASCII), signature.getBytes(StandardCharsets.US_ASCII))) {
            throw new SecurityException("invalid_signature");
        }
        long now = System.currentTimeMillis();
        if (!allowUnknownDevice) {
            JSONObject verified = bridge.request("verify_device", new org.json.JSONObject()
                .put("group_id", groupId).put("device_id", deviceId));
            if (!verified.optBoolean("active")) throw new SecurityException("sync_group_device_not_active");
        }
        // The signature does not cover X-Device-Id, so the ledger key must not contain it.
        consumeNonce(context, groupId + ":" + timestamp + ":" + nonce, now);
        return deviceId;
    }

    private static void consumeNonce(Context context, String identity, long now) {
        SharedPreferences prefs = context.getSharedPreferences("foliole_workgroup_request_nonces", Context.MODE_PRIVATE);
        if (prefs.contains(identity)) throw new SecurityException("replayed_nonce");
        SharedPreferences.Editor editor = prefs.edit();
        for (String key : prefs.getAll().keySet()) if (prefs.getLong(key, 0) < now) editor.remove(key);
        if (!editor.putLong(identity, now + 60_000).commit()) {
            throw new IllegalStateException("Failed to persist workgroup request nonce.");
        }
    }
}
