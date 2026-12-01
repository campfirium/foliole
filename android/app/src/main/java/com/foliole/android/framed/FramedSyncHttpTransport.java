package com.foliole.android.framed;

import com.foliole.android.FolioleSyncDeviceAlias;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;

public final class FramedSyncHttpTransport {
    public static final String CONTENT_TYPE = "application/vnd.foliole.framed-sync";
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int ERROR_BODY_LIMIT_BYTES = 4 * 1024;
    private static final String DIFFERENCE_SOURCE_CHANGED =
        "framed_sync_difference_request_source_changed";
    private static final String MISSING_PARENT = "framed_sync_node_parent_missing:";
    private static final String SOURCE_CHANGED = "framed_sync_source_changed";
    private static final int READ_TIMEOUT_MS = 60_000;

    public interface RequestBody {
        void write(FramedSyncStreamWriter writer) throws Exception;
    }

    public interface ResponseBody<T> {
        T read(FramedSyncStreamReader reader) throws Exception;
    }

    public interface RawResponseBody<T> {
        T read(InputStream input) throws Exception;
    }

    public interface RawRequestBody {
        void write(OutputStream output) throws Exception;
        default void sent() throws Exception {}
    }

    private FramedSyncHttpTransport() {}

    public static <T> T post(
        URL url,
        String groupId,
        String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch,
        Map<String, String> memberAuthHeaders,
        RequestBody requestBody,
        ResponseBody<T> responseBody
    ) throws Exception {
        return postStream(url, groupId, expectedRemoteDeviceId, expectedRemoteLibraryEpoch,
            memberAuthHeaders, requestBody,
            input -> responseBody.read(new FramedSyncStreamReader(input)));
    }

    public static <T> T postStream(
        URL url,
        String groupId,
        String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch,
        Map<String, String> memberAuthHeaders,
        RequestBody requestBody,
        RawResponseBody<T> responseBody
    ) throws Exception {
        return postRawStream(url, groupId, expectedRemoteDeviceId, expectedRemoteLibraryEpoch,
            memberAuthHeaders, output -> requestBody.write(new FramedSyncStreamWriter(output)), responseBody);
    }

    public static <T> T postRawStream(URL url, String groupId, String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch, Map<String, String> memberAuthHeaders,
        RawRequestBody requestBody, RawResponseBody<T> responseBody) throws Exception {
        return postRawStream(url, groupId, expectedRemoteDeviceId, expectedRemoteLibraryEpoch,
            memberAuthHeaders, requestBody, responseBody, connection -> {});
    }

    public interface ConnectionOwner { void opened(HttpURLConnection connection) throws Exception; }

    public static <T> T postRawStream(URL url, String groupId, String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch, Map<String, String> memberAuthHeaders,
        RawRequestBody requestBody, RawResponseBody<T> responseBody, ConnectionOwner owner) throws Exception {
        return postRawStream(url, groupId, expectedRemoteDeviceId, expectedRemoteLibraryEpoch,
            memberAuthHeaders, requestBody, responseBody, owner, FramedSyncHttpRequestTiming.NONE);
    }

    public static <T> T postRawStream(URL url, String groupId, String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch, Map<String, String> memberAuthHeaders,
        RawRequestBody requestBody, RawResponseBody<T> responseBody, ConnectionOwner owner,
        FramedSyncHttpRequestTiming.Observer timing) throws Exception {
        requireText(groupId, "sync_group_id_required");
        requireText(expectedRemoteDeviceId, "remote_device_id_required");
        requireText(expectedRemoteLibraryEpoch, "remote_library_epoch_required");
        requireMemberAuth(memberAuthHeaders, groupId);
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
        connection.setReadTimeout(READ_TIMEOUT_MS);
        connection.setRequestMethod("POST");
        connection.setDoOutput(true);
        connection.setChunkedStreamingMode(64 * 1024);
        // Streaming POST bodies cannot be replayed when an idle pooled connection closes.
        connection.setRequestProperty("Connection", "close");
        connection.setRequestProperty("Accept", CONTENT_TYPE);
        connection.setRequestProperty("Content-Type", CONTENT_TYPE);
        for (Map.Entry<String, String> header : memberAuthHeaders.entrySet()) {
            connection.setRequestProperty(header.getKey(), header.getValue());
        }
        connection.setRequestProperty("X-Sync-Group-Id", groupId);
        try {
            owner.opened(connection);
            FramedSyncHttpRequestTiming.send(connection, requestBody, timing);
            int status = FramedSyncHttpRequestTiming.responseCode(connection, timing);
            if (status != 200) {
                String detail = readSafeErrorDetail(connection.getErrorStream(), status);
                throw new IllegalStateException(
                    "framed_sync_http_" + status + (detail == null ? "" : ":" + detail));
            }
            requireResponseIdentity(connection, expectedRemoteDeviceId, expectedRemoteLibraryEpoch);
            try (InputStream input = connection.getInputStream()) {
                return responseBody.read(input);
            }
        } finally {
            connection.disconnect();
        }
    }

    private static String readSafeErrorDetail(InputStream input, int status) {
        if (input == null) return null;
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[512];
            for (int count; (count = stream.read(buffer)) >= 0;) {
                if (output.size() + count > ERROR_BODY_LIMIT_BYTES) return null;
                output.write(buffer, 0, count);
            }
            String body = new String(output.toByteArray(), StandardCharsets.UTF_8).trim();
            String prefix = "{\"error\":\"";
            if (!body.startsWith(prefix) || !body.endsWith("\"}")) return null;
            String error = body.substring(prefix.length(), body.length() - 2);
            if (status == 409 && "sync_session_expired".equals(error)) return error;
            if ("sync_round_busy".equals(error) || "sync_round_expired".equals(error) ||
                SOURCE_CHANGED.equals(error) || DIFFERENCE_SOURCE_CHANGED.equals(error) ||
                "framed_sync_resource_source_unavailable".equals(error) || "node_version_graph_cycle".equals(error) ||
                "sync_group_local_adoption_source_unavailable".equals(error)) return error;
            for (String graph : new String[] { "node_version_missing_parents:", "node_version_parent_identity_mismatch:" }) {
                if (error.startsWith(graph)) return error.substring(graph.length()).matches("[A-Za-z0-9_,:-]{1,3000}") ? error : null;
            }
            for (String dependency : new String[] { MISSING_PARENT,
                "framed_sync_review_node_missing:", "sync_node_open_state_node_missing:",
                "framed_sync_parent_relation_version_missing:", "sync_reading_resume_node_missing:" }) {
                if (!error.startsWith(dependency)) continue;
                String identity = error.substring(dependency.length());
                return identity.matches("[A-Za-z0-9_-]{1,128}") ? error : null;
            }
            return null;
        } catch (Exception ignored) {
            return null;
        }
    }

    public static void postNoResponse(
        URL url,
        String groupId,
        String expectedRemoteDeviceId,
        String expectedRemoteLibraryEpoch,
        Map<String, String> memberAuthHeaders,
        RequestBody requestBody
    ) throws Exception {
        postStream(url, groupId, expectedRemoteDeviceId, expectedRemoteLibraryEpoch,
            memberAuthHeaders, requestBody, input -> {
                byte[] buffer = new byte[8192];
                while (input.read(buffer) != -1) {}
                return null;
            });
    }

    private static void requireMemberAuth(Map<String, String> headers, String groupId) {
        if (headers == null) throw new SecurityException("member_auth_headers_required");
        requireHeader(headers, "x-device-id");
        requireHeader(headers, "x-nonce");
        requireHeader(headers, "x-signature");
        requireHeader(headers, "x-timestamp");
        String signedGroup = header(headers, "x-sync-group-id");
        if (signedGroup != null && !groupId.equals(signedGroup)) {
            throw new SecurityException("sync_group_identity_mismatch");
        }
    }

    private static void requireResponseIdentity(
        HttpURLConnection connection,
        String expectedDeviceId,
        String expectedLibraryEpoch
    ) {
        String contentType = connection.getContentType();
        if (contentType == null || !CONTENT_TYPE.equals(
            contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT))) {
            throw new SecurityException("framed_sync_response_content_type_invalid");
        }
        if (!FolioleSyncDeviceAlias.wireId(expectedDeviceId).equals(connection.getHeaderField("X-Foliole-Device-Id")) ||
            !expectedLibraryEpoch.equals(connection.getHeaderField("X-Foliole-Library-Epoch"))) {
            throw new SecurityException("framed_sync_response_identity_mismatch");
        }
    }

    private static void requireHeader(Map<String, String> headers, String name) {
        if (header(headers, name) == null) throw new SecurityException("member_auth_headers_required");
    }

    private static String header(Map<String, String> headers, String name) {
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (name.equals(entry.getKey().toLowerCase(Locale.ROOT)) &&
                entry.getValue() != null && !entry.getValue().trim().isEmpty()) {
                return entry.getValue().trim();
            }
        }
        return null;
    }

    private static void requireText(String value, String error) {
        if (value == null || value.trim().isEmpty()) throw new IllegalArgumentException(error);
    }
}
