package com.foliole.android;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

/** Wire stand-in for a device identity key; mirrors lib/platform/syncDeviceAlias.ts. */
public final class FolioleSyncDeviceAlias {
    private static final String DOMAIN = "foliole-sync-device-alias-v1\n";

    private FolioleSyncDeviceAlias() {}

    /**
     * The only switch point for the device ID this host puts on the wire.
     * The identity key embeds the library path, so only its alias travels; callers keep full identities.
     */
    public static String wireId(String identityKey) {
        return of(identityKey);
    }

    static String of(String identityKey) {
        if (identityKey == null || identityKey.isEmpty()) {
            throw new IllegalArgumentException("sync_device_identity_required");
        }
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                .digest((DOMAIN + identityKey).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte value : digest) {
                hex.append(Character.forDigit((value >> 4) & 0x0f, 16));
                hex.append(Character.forDigit(value & 0x0f, 16));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }
}
