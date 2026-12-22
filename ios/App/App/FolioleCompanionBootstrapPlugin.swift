import Capacitor
import Foundation
import UIKit

@objc(FolioleCompanionBootstrapPlugin)
public class FolioleCompanionBootstrapPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FolioleCompanionBootstrapPlugin"
    public let jsName = "FolioleCompanionBootstrap"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "loadBootstrap", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeClipboardText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readClipboardText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hasClipboardImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readClipboardImage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setNativeSelectionMenu", returnType: CAPPluginReturnPromise)
    ]

    @objc func setNativeSelectionMenu(_ call: CAPPluginCall) {
        guard let enabled = call.getBool("enabled") else {
            call.reject("Native selection menu state is required.")
            return
        }
        DispatchQueue.main.async {
            guard let webView = self.bridge?.webView as? FolioleCompanionWebView else {
                call.reject("The reading view is unavailable.")
                return
            }
            webView.nativeSelectionMenuEnabled = enabled
            call.resolve()
        }
    }

    @objc func writeClipboardText(_ call: CAPPluginCall) {
        guard let text = call.getString("text") else {
            call.reject("Clipboard text is required.")
            return
        }
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            call.resolve()
        }
    }

    @objc func readClipboardText(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let pasteboard = UIPasteboard.general
            guard pasteboard.hasStrings else {
                call.resolve(["text": ""])
                return
            }
            guard let text = pasteboard.string else {
                call.reject("Could not read the clipboard. Allow paste access and try again.")
                return
            }
            call.resolve(["text": text])
        }
    }

    @objc func hasClipboardImage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            // hasImages only reports the pasteboard kind; it does not read the image or show the paste permission prompt.
            call.resolve(["available": UIPasteboard.general.hasImages])
        }
    }

    @objc func readClipboardImage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let pasteboard = UIPasteboard.general
            guard pasteboard.hasImages else {
                call.resolve([:])
                return
            }
            let formats: [(String, String)] = [
                ("public.png", "image/png"), ("public.jpeg", "image/jpeg"), ("com.compuserve.gif", "image/gif"),
                ("org.webmproject.webp", "image/webp"), ("public.avif", "image/avif"), ("com.microsoft.bmp", "image/bmp")
            ]
            var bytes: Data?
            var mimeType = "image/png"
            for (typeIdentifier, mime) in formats {
                if let data = pasteboard.data(forPasteboardType: typeIdentifier) {
                    bytes = data
                    mimeType = mime
                    break
                }
            }
            if bytes == nil, let image = pasteboard.image {
                bytes = image.pngData()
                mimeType = "image/png"
            }
            guard let data = bytes else {
                call.reject("Could not read the clipboard image. Allow paste access and try again.")
                return
            }
            if data.count > 32 * 1024 * 1024 {
                call.reject("clipboard_image_too_large")
                return
            }
            call.resolve(["bytesBase64": data.base64EncodedString(), "mimeType": mimeType])
        }
    }

    @objc func loadBootstrap(_ call: CAPPluginCall) {
        do { try FolioleCompanionBackupRestorePlugin.finishBeforeOpening() }
        catch {
            call.reject("restore_swap_unfinished", nil, error)
            return
        }
        call.resolve([
            "booted_at": ISO8601DateFormatter().string(from: Date()),
            "database_path": NSNull(),
            "database_ready": false,
            "host_name": loadHostName(),
            "runtime_kind": "ios-capacitor"
        ])
    }

    private func loadHostName() -> String {
        let current = UIDevice.current.name.trimmingCharacters(in: .whitespacesAndNewlines)
        let profile = current.isEmpty ? UIDevice.current.model : current
        return profile
    }
}
