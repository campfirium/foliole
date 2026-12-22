import Foundation

/// Partially received attachments that nothing has written for a while. Which of them to remove is decided by shared code.
enum FolioleAttachmentPartialFiles {
    private static let manager = FileManager.default

    static func idle(in root: URL, idleMs: Int) throws -> [String] {
        guard manager.fileExists(atPath: root.path) else { return [] }
        return try manager.contentsOfDirectory(atPath: root.path).compactMap { name in
            guard let hash = contentHash(name), isIdle(root.appendingPathComponent(name), idleMs: idleMs) else { return nil }
            return hash
        }
    }

    /// Checks the age again: a block written since the listing makes the partial recent.
    @discardableResult
    static func removeIdle(_ hash: String, in root: URL, idleMs: Int) throws -> Bool {
        let name = ".attachment-\(hash).partial"
        guard contentHash(name) == hash else {
            throw NSError(domain: "AttachmentMaintenance", code: 1,
                          userInfo: [NSLocalizedDescriptionKey: "Invalid attachment partial"])
        }
        let file = root.appendingPathComponent(name)
        guard isIdle(file, idleMs: idleMs) else { return false }
        try manager.removeItem(at: file)
        return true
    }

    private static func contentHash(_ name: String) -> String? {
        guard name.range(of: "^\\.attachment-[a-f0-9]{64}\\.partial$", options: .regularExpression) != nil else { return nil }
        return String(name.dropFirst(".attachment-".count).prefix(64))
    }

    private static func isIdle(_ file: URL, idleMs: Int) -> Bool {
        guard let values = try? manager.attributesOfItem(atPath: file.path),
              values[.type] as? FileAttributeType == .typeRegular,
              let modified = values[.modificationDate] as? Date else { return false }
        return Date().timeIntervalSince(modified) * 1000 > Double(idleMs)
    }
}
