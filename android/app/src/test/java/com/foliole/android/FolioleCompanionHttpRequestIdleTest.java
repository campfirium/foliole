package com.foliole.android;

import static org.junit.Assert.*;

import com.foliole.android.framed.FramedSyncPayloadBudget;
import com.foliole.android.framed.FramedSyncPreamble;
import com.foliole.android.framed.FramedSyncWireHeader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.junit.Test;

public final class FolioleCompanionHttpRequestIdleTest {
    private static final int IDLE_MILLIS = 200;

    @Test(timeout = 10_000) public void peerThatGoesSilentMidUploadGivesItsInboundSlotBack() throws Exception {
        var budget = new FramedSyncPayloadBudget("business.sqlite", "generation-1");
        File directory = Files.createTempDirectory("framed-http-idle-").toFile();
        var body = new ByteArrayOutputStream();
        body.write(FramedSyncPreamble.transfer(new byte[32], new byte[16], new byte[4]).encoded());
        body.write(FramedSyncWireHeader.encode(4096, 0, 1));
        try (var server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
             var peer = new Socket(server.getInetAddress(), server.getLocalPort());
             var accepted = server.accept()) {
            peer.getOutputStream().write(("POST /companion/framed-sync HTTP/1.1\r\nContent-Length: 8192\r\n\r\n")
                .getBytes(StandardCharsets.US_ASCII));
            peer.getOutputStream().write(body.toByteArray());
            var request = FolioleCompanionHttpRequest.read(accepted, IDLE_MILLIS);
            assertThrows(SocketTimeoutException.class, () -> FolioleCompanionFramedHttpBody.spool(
                request.bodyStream(), directory, "0".repeat(64), budget));
            try (var next = budget.acquire(FramedSyncPayloadBudget.Direction.INBOUND, FramedSyncPayloadBudget.Lane.PAYLOAD)) {
                assertNotNull(next);
            }
            assertEquals(0, directory.list().length);
        } finally { budget.cancel(); budget.drain(); directory.delete(); }
    }

    @Test(timeout = 10_000) public void peerThatNeverFinishesItsHeadersIsReportedAsAnIncompleteRequest() throws Exception {
        try (var server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
             var peer = new Socket(server.getInetAddress(), server.getLocalPort());
             var accepted = server.accept()) {
            peer.getOutputStream().write("POST /sync".getBytes(StandardCharsets.US_ASCII));
            var error = assertThrows(SocketTimeoutException.class,
                () -> FolioleCompanionHttpRequest.read(accepted, IDLE_MILLIS));
            assertEquals(400, new FolioleCompanionSyncGroupHttpError(error).status);
        }
    }
}
