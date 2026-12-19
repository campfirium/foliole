#if DEBUG
import Foundation
import Security

/// Returns the physical acceptance app to an empty state without uninstalling it, so iOS keeps
/// the permission decisions already made. Compiled into Debug builds only and accepted by the
/// development bundle identity only.
struct FolioleAcceptanceDataReset {
    static let argument = "--foliole-acceptance-reset"
    static let bundleIdentifier = "com.campfirium.foliole.ios.dev"
    static let receiptPath = "Library/FolioleAcceptanceReset.json"

    let home: URL
    let defaults: UserDefaults
    let clearKeychain: () throws -> Void
    let clearShareInbox: () throws -> Void

    /// Returns false without touching anything unless the development app was asked to reset.
    func run(arguments: [String], bundleIdentifier: String?) throws -> Bool {
        guard bundleIdentifier == Self.bundleIdentifier,
              let index = arguments.firstIndex(of: Self.argument),
              arguments.indices.contains(index + 1) else { return false }
        let nonce = arguments[index + 1]
        try clearContainer()
        defaults.removePersistentDomain(forName: Self.bundleIdentifier)
        defaults.synchronize()
        try clearKeychain()
        try clearShareInbox()
        let receipt = try JSONSerialization.data(withJSONObject: ["nonce": nonce])
        try receipt.write(to: home.appendingPathComponent(Self.receiptPath), options: .atomic)
        return true
    }

    static func clearSystemKeychain() throws {
        // A query by class alone only reaches this app's own access groups.
        for itemClass in [kSecClassGenericPassword, kSecClassInternetPassword, kSecClassKey, kSecClassCertificate] {
            let status = SecItemDelete([kSecClass as String: itemClass] as CFDictionary)
            guard status == errSecSuccess || status == errSecItemNotFound else {
                throw NSError(domain: "FolioleAcceptanceDataReset", code: Int(status))
            }
        }
    }

    private func clearContainer() throws {
        let manager = FileManager.default
        for name in ["Documents", "Library/Application Support", "Library/CapacitorDatabase",
                     "Library/WebKit", "Library/Cookies", "Library/HTTPStorages"] {
            let directory = home.appendingPathComponent(name)
            guard manager.fileExists(atPath: directory.path) else { continue }
            for entry in try manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
                try manager.removeItem(at: entry)
            }
        }
        // The system owns parts of these; nothing durable lives there.
        for name in ["Library/Caches", "tmp"] {
            let directory = home.appendingPathComponent(name)
            for entry in (try? manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? [] {
                try? manager.removeItem(at: entry)
            }
        }
    }
}
#endif
