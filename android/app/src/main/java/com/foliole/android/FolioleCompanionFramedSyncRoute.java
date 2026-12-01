package com.foliole.android;

import android.content.Context;
import com.foliole.android.framed.FramedSyncPreamble;
import com.foliole.android.framed.FramedSyncPayloadBudget;
import com.foliole.android.framed.FramedSyncPayloadBudgetRegistry;
import com.foliole.android.framed.FramedSyncValidationException;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

final class FolioleCompanionFramedSyncRoute {
    private static final String CONTENT_TYPE = "application/vnd.foliole.framed-sync";

    private FolioleCompanionFramedSyncRoute() {}

    static void handle(
        Context hostContext, JSONObject config,
        FolioleCompanionSyncGroupDataBridge bridge,
        FolioleCompanionHttpRequest request,
        OutputStream output,
        FolioleCompanionSyncGroupRequestAuth.Peer authenticatedPeer,
        File requestDirectory
    ) throws Exception {
        if (!contentType(request)) {
            FolioleCompanionHttpResponse.json(
                output, 415, new JSONObject().put("error", "framed_sync_content_type_required"));
            return;
        }
        var budget = FramedSyncPayloadBudgetRegistry.current();
        String groupId = config.getJSONObject("sync_group").getString("group_id");
        String localDeviceId = config.getString("device_id");
        String localEpoch = required(
            bridge.request("load_member_state", new JSONObject(), budget).optString("library_epoch", null));
        Map<String, String> identity = identity(request.path);
        if (!authenticatedPeer.wireDeviceId.equals(identity.get("initiator_device_id"))) {
            throw new SecurityException("framed_sync_initiator_identity_mismatch");
        }
        if (!FolioleSyncDeviceAlias.wireId(localDeviceId).equals(identity.get("responder_device_id")) ||
            !localEpoch.equals(identity.get("responder_library_epoch"))) {
            FolioleCompanionHttpResponse.json(
                output, 409, new JSONObject().put("error", "framed_sync_responder_identity_mismatch"));
            return;
        }
        // Everything behind this route works with full identities.
        identity.put("initiator_device_id", authenticatedPeer.deviceId);
        identity.put("responder_device_id", localDeviceId);
        if (!identity.containsKey("request")) {
            FolioleCompanionHttpResponse.json(output, 410, new JSONObject().put("error", "request_sync_required"));
            return;
        }
        try (FolioleCompanionFramedHttpBody body = FolioleCompanionFramedHttpBody.spool(
                request.bodyStream(), requestDirectory, request.signatureBodySha256(), budget);
             BufferedInputStream input = new BufferedInputStream(body.open(), FramedSyncPreamble.BYTES)) {
            FolioleRequestSyncRoute.respond(hostContext, bridge, input, output, identity, groupId, requestDirectory, budget);
        } catch (FramedSyncValidationException error) {
            throw new IllegalArgumentException(error.code());
        }
    }

    private static boolean contentType(FolioleCompanionHttpRequest request) {
        String value = request.header("content-type");
        return value != null && CONTENT_TYPE.equalsIgnoreCase(value.split(";", 2)[0].trim());
    }

    private static Map<String, String> identity(String path) throws Exception {
        Map<String, String> values = new HashMap<>();
        String query = path.contains("?") ? path.substring(path.indexOf('?') + 1) : "";
        for (String item : query.split("&")) {
            String[] pair = item.split("=", 2);
            if (pair.length == 2) values.put(pair[0], required(
                URLDecoder.decode(pair[1], "UTF-8").trim()));
        }
        for (String key : new String[] { "initiator_device_id", "initiator_library_epoch",
            "responder_device_id", "responder_library_epoch" }) {
            if (!values.containsKey(key)) {
                throw new IllegalArgumentException("framed_sync_identity_context_required");
            }
        }
        return values;
    }

    private static String required(String value) {
        if (value == null || value.trim().isEmpty()) {
            throw new IllegalArgumentException("framed_sync_identity_context_required");
        }
        return value.trim();
    }
}
