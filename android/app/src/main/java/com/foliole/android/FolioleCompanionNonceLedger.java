package com.foliole.android;

import android.content.SharedPreferences;

/** Remembers used workgroup nonces for as long as their authenticated timestamp stays fresh. */
final class FolioleCompanionNonceLedger {
    private static final long CLOCK_WINDOW_MS = 60_000;

    private FolioleCompanionNonceLedger() {}

    /**
     * One lock covers the clock read, the lookup and the write: an entry is only removed once its
     * timestamp has expired, and any later caller then fails the freshness check made here.
     */
    static synchronized void consume(
        SharedPreferences prefs, String identity, long timestampMs, String expiredError, String replayedError
    ) {
        long now = System.currentTimeMillis();
        long expiresAt = timestampMs + CLOCK_WINDOW_MS;
        if (now > expiresAt) throw new SecurityException(expiredError);
        if (prefs.contains(identity)) throw new SecurityException(replayedError);
        SharedPreferences.Editor editor = prefs.edit();
        for (String key : prefs.getAll().keySet()) if (prefs.getLong(key, 0) < now) editor.remove(key);
        if (!editor.putLong(identity, expiresAt).commit()) {
            throw new IllegalStateException("Failed to persist workgroup nonce.");
        }
    }
}
