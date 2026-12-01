import CryptoKit
import Foundation

/// Wire stand-in for a device identity key; mirrors lib/platform/syncDeviceAlias.ts.
enum FolioleSyncDeviceAlias {
    private static let domain = "foliole-sync-device-alias-v1\n"

    static func of(_ identityKey: String) -> String {
        SHA256.hash(data: Data((domain + identityKey).utf8))
            .map { String(format: "%02x", $0) }
            .joined()
    }
}
