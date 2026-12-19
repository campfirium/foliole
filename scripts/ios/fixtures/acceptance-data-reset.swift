import Foundation

@main
struct AcceptanceDataResetFixture {
    static func main() throws {
        let manager = FileManager.default
        let home = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let library = home.appendingPathComponent("Library/CapacitorDatabase/library.db")
        try manager.createDirectory(at: library.deletingLastPathComponent(), withIntermediateDirectories: true)
        try Data("library".utf8).write(to: library)
        var secretsCleared = 0
        let suite = "foliole.acceptance-reset.fixture"
        let reset = FolioleAcceptanceDataReset(
            home: home, defaults: UserDefaults(suiteName: suite)!,
            clearKeychain: { secretsCleared += 1 }, clearShareInbox: { secretsCleared += 1 })
        let request = ["App", FolioleAcceptanceDataReset.argument, "nonce-1"]

        for identity in ["com.campfirium.foliole.ios", "com.campfirium.foliole.ios.dev.share", nil] {
            guard try !reset.run(arguments: request, bundleIdentifier: identity) else { fatalError("foreign identity reset") }
        }
        for arguments in [["App"], ["App", FolioleAcceptanceDataReset.argument]] {
            guard try !reset.run(arguments: arguments, bundleIdentifier: FolioleAcceptanceDataReset.bundleIdentifier)
            else { fatalError("unrequested reset") }
        }
        guard manager.fileExists(atPath: library.path), secretsCleared == 0 else { fatalError("guard touched data") }

        guard try reset.run(arguments: request, bundleIdentifier: FolioleAcceptanceDataReset.bundleIdentifier),
              !manager.fileExists(atPath: library.path), secretsCleared == 2 else { fatalError("reset incomplete") }
        let receipt = try Data(contentsOf: home.appendingPathComponent(FolioleAcceptanceDataReset.receiptPath))
        let value = try JSONSerialization.jsonObject(with: receipt) as? [String: String]
        guard value?["nonce"] == "nonce-1" else { fatalError("receipt mismatch") }
        print("acceptance-data-reset-passed")
    }
}
