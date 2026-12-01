import CryptoKit
import Foundation

/// Wire stand-in for a device identity key; mirrors lib/platform/syncDeviceAlias.ts.
enum FolioleSyncDeviceAlias {
    private static let domain = "foliole-sync-device-alias-v1\n"

    /// The single native switch point for what this device and its peers are called on the wire.
    static func wireId(_ identityKey: String) -> String { of(identityKey) }

    static func of(_ identityKey: String) -> String {
        SHA256.hash(data: Data((domain + identityKey).utf8))
            .map { String(format: "%02x", $0) }
            .joined()
    }
}
