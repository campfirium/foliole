import Capacitor
import Foundation

extension FolioleCompanionSyncPlugin {
    @objc func clearAppData(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                try FolioleAttachmentMaintenanceFiles.clearAppData()
                try FolioleShareInboxQueue.clear()
                call.resolve()
            } catch { call.reject("Failed to clear app data: \(error.localizedDescription)") }
        }
    }

    @objc func maintainAttachmentFiles(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try FolioleAttachmentMaintenanceFiles.execute(call)) }
            catch { call.reject("Attachment maintenance failed: \(error.localizedDescription)") }
        }
    }
}

enum FolioleAttachmentMaintenanceFiles {
    private static let manager = FileManager.default

    static func clearAppData() throws {
        let attachments = try directory(false)
        try FolioleCompanionAppDataFiles.clear(support: attachments.deletingLastPathComponent(),
                                              attachmentDirectory: attachments.lastPathComponent)
    }

    static func directory(_ trash: Bool) throws -> URL {
        let support = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                      appropriateFor: nil, create: true)
        let contract = try FolioleCompanionContractStore().attachmentResourceContract()
        return support.appendingPathComponent(contract.directoryName + (trash ? ".trash" : ""), isDirectory: true)
    }

    static func execute(_ call: CAPPluginCall) throws -> JSObject {
        let operation = call.getString("operation") ?? ""
        let state = try directory(false).deletingLastPathComponent().appendingPathComponent("attachment-observations.json")
        if operation == "read-state" {
            guard manager.fileExists(atPath: state.path) else { return ["state": NSNull()] }
            return ["state": try String(contentsOf: state, encoding: .utf8)]
        }
        if operation == "write-state" {
            try (call.getString("state") ?? "").write(to: state, atomically: true, encoding: .utf8)
            return [:]
        }
        if operation == "generation" { return try generation(call.getString("databasePath") ?? "") }
        if operation == "inventory" { return ["files": try inventory(call.getBool("trash") ?? false)] }
        if operation == "idle-partials" || operation == "remove-idle-partial" {
            guard let idleMs = call.getInt("idleMs") else { throw invalid() }
            if operation == "idle-partials" {
                return ["partials": try FolioleAttachmentPartialFiles.idle(in: directory(false), idleMs: idleMs)]
            }
            let hash = call.getString("contentHash") ?? ""
            try FolioleAttachmentBlockFiles.withPartialRemoval(hash) {
                try FolioleAttachmentPartialFiles.removeIdle(hash, in: directory(false), idleMs: idleMs)
            }
            return [:]
        }
        let key = call.getString("storageKey") ?? ""
        guard FolioleCompanionCanonicalAttachmentKey.valid(key) else { throw invalid() }
        if operation == "move" { try move(key, toTrash: call.getBool("trash") ?? false) }
        else if operation == "remove-trash" {
            try FolioleAttachmentBlockFiles.withRemoval(key) {
            let file = try directory(true).appendingPathComponent(key)
            try FolioleAttachmentTrashMove.requireRegularFile(file)
            try manager.removeItem(at: file)
            }
        } else { throw invalid() }
        return ["available": try available(key)]
    }

    /// Availability is per content hash, so a copy stored under another type keeps it available.
    private static func available(_ key: String) throws -> Bool {
        for candidate in FolioleCompanionCanonicalAttachmentKey.sameContent(key) {
            for trash in [false, true] {
                let file = try directory(trash).appendingPathComponent(candidate)
                if manager.fileExists(atPath: file.path) {
                    try FolioleAttachmentTrashMove.requireRegularFile(file)
                    return true
                }
            }
        }
        return false
    }

    static func move(_ key: String, toTrash: Bool) throws {
        try FolioleAttachmentBlockFiles.withRemoval(key) { try moveUnlocked(key, toTrash: toTrash) }
    }

    private static func moveUnlocked(_ key: String, toTrash: Bool) throws {
        guard FolioleCompanionCanonicalAttachmentKey.valid(key) else { throw invalid() }
        let source = try directory(!toTrash).appendingPathComponent(key)
        let destination = try directory(toTrash).appendingPathComponent(key)
        try FolioleAttachmentTrashMove.move(source, to: destination)
    }

    private static func inventory(_ trash: Bool) throws -> [JSObject] {
        let root = try directory(trash)
        guard manager.fileExists(atPath: root.path) else { return [] }
        return try manager.contentsOfDirectory(at: root, includingPropertiesForKeys: [.fileSizeKey]).compactMap { file in
            guard FolioleCompanionCanonicalAttachmentKey.valid(file.lastPathComponent) else { return nil }
            try FolioleAttachmentTrashMove.requireRegularFile(file)
            let values = try file.resourceValues(forKeys: [.fileSizeKey])
            return ["storageKey": file.lastPathComponent, "sizeBytes": values.fileSize ?? 0]
        }
    }

    private static func generation(_ databasePath: String) throws -> JSObject {
        let path = URL(fileURLWithPath: databasePath).resolvingSymlinksInPath().path
        guard path.hasPrefix(URL(fileURLWithPath: NSHomeDirectory()).resolvingSymlinksInPath().path + "/") else { throw invalid() }
        let values = try manager.attributesOfItem(atPath: path)
        return ["generation": "\(values[.systemNumber] ?? ""):\(values[.systemFileNumber] ?? ""):\(values[.creationDate] ?? "")"]
    }

    private static func invalid() -> NSError {
        NSError(domain: "AttachmentMaintenance", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid attachment file operation"])
    }
}
