import Capacitor
import UIKit
import WebKit
#if FOLIOLE_IOS_BRIDGE_ACCEPTANCE && targetEnvironment(simulator)
import Foundation
#endif

final class FolioleCompanionWebView: WKWebView {
    // The renderer turns this on for text editors, or when the app's reading selection toolbar is off.
    var nativeSelectionMenuEnabled = false

    override func buildMenu(with builder: UIMenuBuilder) {
        super.buildMenu(with: builder)
        // The main menu keeps hardware keyboard shortcuts; only the selection popup is cleared.
        if !nativeSelectionMenuEnabled && builder.system != .main {
            builder.replaceChildren(ofMenu: .root) { _ in [] }
        }
    }
}

final class FolioleBridgeViewController: CAPBridgeViewController {
    private var framedLifecycle: FolioleFramedSyncWebViewLifecycle?

    override func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        FolioleCompanionWebView(frame: frame, configuration: configuration)
    }

    override func capacitorDidLoad() {
        // Registered first so an interrupted library swap finishes before anything touches the library.
        bridge?.registerPluginInstance(FolioleCompanionBackupRestorePlugin())
        bridge?.registerPluginInstance(FolioleCompanionBootstrapPlugin())
        bridge?.registerPluginInstance(FolioleCompanionFolderBackupPlugin())
        let sync = FolioleCompanionSyncPlugin()
        bridge?.registerPluginInstance(sync)
        if let original = webView?.navigationDelegate {
            let observer = FolioleFramedSyncWebViewLifecycle(original: original, plugin: sync)
            framedLifecycle = observer
            webView?.navigationDelegate = observer
        }
        bridge?.registerPluginInstance(FolioleCompanionShareInboxPlugin())
        bridge?.registerPluginInstance(FolioleArticleHandoffPlugin())
        if let bridge { FolioleReminderNotificationDelegate.shared.attach(bridge) }
#if FOLIOLE_IOS_BRIDGE_ACCEPTANCE && targetEnvironment(simulator)
        webView?.configuration.userContentController.add(self, name: Self.acceptanceHandler)
#endif
    }
}

#if FOLIOLE_IOS_BRIDGE_ACCEPTANCE && targetEnvironment(simulator)
extension FolioleBridgeViewController: WKScriptMessageHandler {
    private static let acceptanceHandler = "folioleBridgeAcceptance"

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == Self.acceptanceHandler,
              let body = prepareAcceptanceBody(message.body),
              JSONSerialization.isValidJSONObject(body),
              let data = try? JSONSerialization.data(withJSONObject: body, options: [.prettyPrinted, .sortedKeys])
        else { return }
        let directory = FileManager.default.urls(for: .libraryDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("FolioleBridgeAcceptance", isDirectory: true)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: directory.appendingPathComponent("result.json"), options: .atomic)
    }

    private func prepareAcceptanceBody(_ body: Any) -> [String: Any]? {
        guard var result = body as? [String: Any] else { return nil }
        guard result["scenario"] as? String == "device-identity" else { return result }
        do {
            result["device_anchor"] = try FolioleCompanionDeviceAnchorStore().loadOrCreate()
            result["anchor_storage"] = "keychain-after-first-unlock-this-device-only"
            if let path = result["database_path"] as? String {
                result["canonical_database_path"] = try FolioleCompanionDeviceAnchorStore.canonicalLibraryPath(path)
            }
        } catch {
            result["error"] = error.localizedDescription
            result["phase"] = "failed"
            result["status"] = "failed"
        }
        return result
    }
}
#endif
