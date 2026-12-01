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

    private static String authenticate(Context context, String deviceId, String timestamp, String nonce)
        throws Exception {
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
            context, request, "group", () -> KEY, null, true);
    }

    private static final class PreferencesContext extends ContextWrapper {
        private final MemoryPreferences preferences = new MemoryPreferences();

        PreferencesContext() { super(null); }

        @Override public SharedPreferences getSharedPreferences(String name, int mode) { return preferences; }
    }

    private static final class MemoryPreferences implements SharedPreferences, SharedPreferences.Editor {
        private final Map<String, Object> values = new HashMap<>();

        @Override public Map<String, ?> getAll() { return new HashMap<>(values); }
        @Override public boolean contains(String key) { return values.containsKey(key); }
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
