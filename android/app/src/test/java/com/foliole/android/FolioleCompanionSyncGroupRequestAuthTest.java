package com.foliole.android;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.ContextWrapper;
import android.content.SharedPreferences;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;

public final class FolioleCompanionSyncGroupRequestAuthTest {
    private static final String KEY = "workgroup-key";
    private static final String PATH = "/sync-group/member-state";

    @Test public void signedRequestIsRejectedWhenReplayedUnderAnotherDeviceId() throws Exception {
        Context context = new PreferencesContext();
        String timestamp = Instant.now().toString();

        assertEquals("device-a", authenticate(context, "device-a", timestamp, "nonce-1"));
        SecurityException replay = assertThrows(SecurityException.class,
            () -> authenticate(context, "device-b", timestamp, "nonce-1"));
        assertEquals("replayed_nonce", replay.getMessage());
        assertEquals("device-b", authenticate(context, "device-b", timestamp, "nonce-2"));
    }

    @Test public void ledgerEntryOutlivesTheSignedTimestampWindow() throws Exception {
        PreferencesContext context = new PreferencesContext();
        Instant ahead = Instant.now().plusSeconds(50);

        authenticate(context, "device-a", ahead.toString(), "nonce-1");

        long expiry = (Long) context.preferences.values.values().iterator().next();
        assertTrue(expiry >= ahead.toEpochMilli() + 60_000);
    }

    @Test public void requestThatLeavesTheWindowBeforeTheLedgerIsRejected() {
        String timestamp = Instant.now().minusMillis(59_000).toString();

        SecurityException expired = assertThrows(SecurityException.class,
            () -> authenticate(new PreferencesContext(), "device-a", timestamp, "nonce-1", () -> {
                Thread.sleep(1_500);
                return KEY;
            }));
        assertEquals("expired_timestamp", expired.getMessage());
    }

    @Test public void concurrentCopiesOfOneRequestPassOnlyOnce() throws Exception {
        PreferencesContext context = new PreferencesContext();
        context.preferences.holdUntilTwoLookups = new CountDownLatch(2);
        String timestamp = Instant.now().toString();
        AtomicInteger accepted = new AtomicInteger();
        Runnable copy = () -> {
            try {
                authenticate(context, "device-a", timestamp, "nonce-1");
                accepted.incrementAndGet();
            } catch (SecurityException replay) {
                assertEquals("replayed_nonce", replay.getMessage());
            } catch (Exception error) {
                throw new AssertionError(error);
            }
        };
        Thread first = new Thread(copy);
        Thread second = new Thread(copy);
        first.start();
        second.start();
        first.join();
        second.join();

        assertEquals(1, accepted.get());
    }

    private static String authenticate(Context context, String deviceId, String timestamp, String nonce)
        throws Exception {
        return authenticate(context, deviceId, timestamp, nonce, () -> KEY);
    }

    private static String authenticate(
        Context context, String deviceId, String timestamp, String nonce, Callable<String> workgroupKey
    ) throws Exception {
        StringBuilder bodyDigest = new StringBuilder();
        for (byte value : MessageDigest.getInstance("SHA-256").digest(new byte[0])) {
            bodyDigest.append(String.format("%02x", value));
        }
        String signature = FolioleCompanionSyncGroupHmac.sign(KEY,
            "POST\n" + PATH + "\n" + timestamp + "\n" + nonce + "\n" + bodyDigest);
        String wire = "POST " + PATH + " HTTP/1.1\r\nContent-Length: 0\r\nX-Sync-Group-Id: group\r\n" +
            "X-Device-Id: " + deviceId + "\r\nX-Timestamp: " + timestamp + "\r\nX-Nonce: " + nonce +
            "\r\nX-Signature: " + signature + "\r\n\r\n";
        FolioleCompanionHttpRequest request = FolioleCompanionHttpRequest.read(
            new ByteArrayInputStream(wire.getBytes(StandardCharsets.US_ASCII)));
        return FolioleCompanionSyncGroupRequestAuth.authenticate(
            context, request, "group", workgroupKey, null, true).wireDeviceId;
    }

    private static final class PreferencesContext extends ContextWrapper {
        private final MemoryPreferences preferences = new MemoryPreferences();

        PreferencesContext() { super(null); }

        @Override public SharedPreferences getSharedPreferences(String name, int mode) { return preferences; }
    }

    private static final class MemoryPreferences implements SharedPreferences, SharedPreferences.Editor {
        private final Map<String, Object> values = new ConcurrentHashMap<>();
        private volatile CountDownLatch holdUntilTwoLookups;

        @Override public Map<String, ?> getAll() { return new HashMap<>(values); }
        @Override public boolean contains(String key) {
            boolean found = values.containsKey(key);
            CountDownLatch latch = holdUntilTwoLookups;
            if (latch != null) {
                // Holds a lookup result so a second, unguarded caller can read the same state.
                latch.countDown();
                try {
                    latch.await(500, TimeUnit.MILLISECONDS);
                } catch (InterruptedException error) {
                    throw new AssertionError(error);
                }
            }
            return found;
        }
        @Override public long getLong(String key, long fallback) { return (Long) values.getOrDefault(key, fallback); }
        @Override public Editor edit() { return this; }
        @Override public Editor putLong(String key, long value) { values.put(key, value); return this; }
        @Override public Editor remove(String key) { values.remove(key); return this; }
        @Override public boolean commit() { return true; }

        @Override public String getString(String key, String fallback) { throw new UnsupportedOperationException(); }
        @Override public Set<String> getStringSet(String key, Set<String> fallback) { throw new UnsupportedOperationException(); }
        @Override public int getInt(String key, int fallback) { throw new UnsupportedOperationException(); }
        @Override public float getFloat(String key, float fallback) { throw new UnsupportedOperationException(); }
        @Override public boolean getBoolean(String key, boolean fallback) { throw new UnsupportedOperationException(); }
        @Override public void registerOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener listener) { throw new UnsupportedOperationException(); }
        @Override public void unregisterOnSharedPreferenceChangeListener(OnSharedPreferenceChangeListener listener) { throw new UnsupportedOperationException(); }
        @Override public Editor putString(String key, String value) { throw new UnsupportedOperationException(); }
        @Override public Editor putStringSet(String key, Set<String> value) { throw new UnsupportedOperationException(); }
        @Override public Editor putInt(String key, int value) { throw new UnsupportedOperationException(); }
        @Override public Editor putFloat(String key, float value) { throw new UnsupportedOperationException(); }
        @Override public Editor putBoolean(String key, boolean value) { throw new UnsupportedOperationException(); }
        @Override public Editor clear() { throw new UnsupportedOperationException(); }
        @Override public void apply() { throw new UnsupportedOperationException(); }
    }
}
