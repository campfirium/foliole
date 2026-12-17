import Foundation

enum FolioleCompanionCanonicalAttachmentKey {
    private static let extensions = [
        "application/epub+zip": ".epub", "application/pdf": ".pdf", "application/vnd.foliole.pdf-text+json": ".pdftext",
        "image/avif": ".avif", "image/bmp": ".bmp", "image/gif": ".gif", "image/jpeg": ".jpg", "image/svg+xml": ".svg",
        "image/png": ".png", "image/webp": ".webp"
    ]

    static func storageKey(contentHash: String, mimeType: String) -> String? {
        guard contentHash.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil,
              let suffix = extensions[mimeType.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()] else {
            return nil
        }
        return contentHash + suffix
    }

    static func valid(_ key: String) -> Bool {
        guard key.count > 64, String(key.prefix(64)).range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return false }
        return extensions.values.contains(String(key.dropFirst(64)))
    }

    /// Every canonical key that stores the same content hash under another type.
    static func sameContent(_ key: String) -> [String] {
        guard valid(key) else { return [] }
        return extensions.values.map { String(key.prefix(64)) + $0 }
    }

    static func mimeType(_ key: String) -> String? {
        guard valid(key) else { return nil }
        return extensions.first { $0.value == String(key.dropFirst(64)) }?.key
    }

    static func matches(contentHash: String, mimeType: String, storageKey: String) -> Bool {
        return storageKey == self.storageKey(contentHash: contentHash, mimeType: mimeType)
    }
}
