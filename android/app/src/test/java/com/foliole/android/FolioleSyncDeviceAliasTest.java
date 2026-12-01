package com.foliole.android;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class FolioleSyncDeviceAliasTest {
    private static final String PREFIX = "[1,\"group-11111111-1111-4111-8111-111111111111\","
        + "\"22222222-2222-4222-8222-222222222222\",\"";

    // Same vectors as lib/platform/syncDeviceAlias.test.ts.
    @Test public void matchesTheSharedVectors() {
        assertEquals("85a2607309d4960d542c82f2670e94ad70e178f00568f3610513834d9a2ddca4",
            FolioleSyncDeviceAlias.of(PREFIX + "/Users/ada/Library/foliole.db\"]"));
        assertEquals("c0a8a8c91cb38ab0c31af0471d82fed6c9bf51b6265e5175f3c19142db0edc41",
            FolioleSyncDeviceAlias.of(PREFIX + "/Users/张三/资料/foliole.db\"]"));
        assertEquals("765b239c7543abcd8139892cdd06a49adf807e826544be740d9f827b7839e144",
            FolioleSyncDeviceAlias.of(PREFIX + "c:\\\\users\\\\张三\\\\foliole.db\"]"));
    }
}
