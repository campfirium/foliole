import Capacitor
import CryptoKit
import Foundation

private final class ImageRedirectDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                    completionHandler: @escaping (URLRequest?) -> Void) { completionHandler(nil) }
}

extension FolioleCompanionSyncPlugin {
    @objc func readRemoteImageResponse(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try await FolioleRemoteImageFiles.read(call.getString("url") ?? "", referer: call.getString("referer"))) }
            catch { call.reject("Image download failed: \(error.localizedDescription)") }
        }
    }

    @objc func readRemoteWebPage(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try await FolioleRemoteImageFiles.readPage(call.getString("url") ?? "", postJson: call.getString("postJson"))) }
            catch { call.reject("Page download failed: \(error.localizedDescription)") }
        }
    }

    @objc func downloadRemoteFile(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try await FolioleRemoteImageFiles.download(call.getString("url") ?? "",
                unlimited: call.getBool("unlimited") ?? false)) }
            catch { call.reject("File download failed: \(error.localizedDescription)") }
        }
    }

    @objc func removeDownloadedFile(_ call: CAPPluginCall) {
        do { try FolioleRemoteImageFiles.removeDownload(call.getString("path") ?? ""); call.resolve() }
        catch { call.reject("File removal failed: \(error.localizedDescription)") }
    }

    @objc func readDownloadedFile(_ call: CAPPluginCall) {
        Task {
            do {
                let data = try FolioleRemoteImageFiles.readDownload(call.getString("path") ?? "",
                    offset: call.getInt("offset") ?? -1, length: call.getInt("length") ?? -1)
                call.resolve(["base64": data.base64EncodedString()])
            } catch { call.reject("File read failed: \(error.localizedDescription)") }
        }
    }

    @objc func writeImageAttachment(_ call: CAPPluginCall) {
        Task {
            do { call.resolve(try FolioleRemoteImageFiles.write(call)) }
            catch { call.reject("Image storage failed: \(error.localizedDescription)") }
        }
    }
}

enum FolioleRemoteImageFiles {
    private static let maxBytes = 32 * 1024 * 1024

    private static let pageMaxBytes = 20 * 1024 * 1024

    static func read(_ value: String, referer: String? = nil) async throws -> JSObject {
        guard let result = try await fetch(value, limit: maxBytes, request: 30, resource: 60, referer: referer) else {
            throw invalid("Image too large")
        }
        return result
    }

    /** One public page, or the answer to `postJson`, without following redirects; a body over 20 MB answers tooLarge instead of its bytes. */
    static func readPage(_ value: String, postJson: String? = nil) async throws -> JSObject {
        try await fetch(value, limit: pageMaxBytes, request: 15, resource: 60, contentType: true, postJson: postJson) ?? ["status": 200, "tooLarge": true]
    }

    /** Past this the app asks before downloading; `unlimited` is that yes. */
    private static let downloadPromptBytes = 100 * 1024 * 1024

    private static func downloadDirectory() throws -> URL {
        let caches = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let directory = caches.appendingPathComponent("foliole-downloads", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory
    }

    /**
     * One public file, up to 100 MB unless `unlimited`, streamed to a file the app reads a range at a time with `readDownload`, so its
     * bytes never cross the bridge whole. Redirects come back as a status and location; a larger file answers tooLarge.
     */
    static func download(_ value: String, unlimited: Bool = false) async throws -> JSObject {
        guard let url = URL(string: value), ["http", "https"].contains(url.scheme ?? ""),
              url.user == nil, url.password == nil else { throw invalid("Invalid URL") }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 30
        // A download the user asked for may be large; only a stalled one fails.
        configuration.timeoutIntervalForResource = unlimited ? 6 * 3600 : 300
        let session = URLSession(configuration: configuration, delegate: ImageRedirectDelegate(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (stream, response) = try await session.bytes(from: url)
        let limit = unlimited ? Int.max : downloadPromptBytes
        guard let http = response as? HTTPURLResponse else { throw invalid("Invalid response") }
        var result: JSObject = ["status": http.statusCode]
        if let location = http.value(forHTTPHeaderField: "Location") { result["location"] = location }
        if let type = http.value(forHTTPHeaderField: "Content-Type") { result["contentType"] = type }
        guard (200..<300).contains(http.statusCode) else { return result }
        if response.expectedContentLength > limit {
            result["tooLarge"] = true
            result["declaredBytes"] = Double(response.expectedContentLength)
            return result
        }
        let target = try downloadDirectory().appendingPathComponent("\(UUID().uuidString).download")
        guard FileManager.default.createFile(atPath: target.path, contents: nil) else { throw invalid("Download file unavailable") }
        var kept = false
        defer { if !kept { try? FileManager.default.removeItem(at: target) } }
        let handle = try FileHandle(forWritingTo: target)
        defer { try? handle.close() }
        var buffer = Data()
        var total = 0
        for try await byte in stream {
            total += 1
            if total > limit { result["tooLarge"] = true; return result }
            buffer.append(byte)
            if buffer.count >= 256 * 1024 { try handle.write(contentsOf: buffer); buffer.removeAll(keepingCapacity: true) }
        }
        try handle.write(contentsOf: buffer)
        kept = true
        result["path"] = target.path
        result["byteLength"] = total
        return result
    }

    /** A file `download` wrote; nothing outside its directory. */
    private static func downloadedFile(_ path: String) throws -> URL {
        let directory = try downloadDirectory().standardizedFileURL.resolvingSymlinksInPath()
        let target = URL(fileURLWithPath: path).standardizedFileURL.resolvingSymlinksInPath()
        guard target.deletingLastPathComponent().path == directory.path else { throw invalid("Not a download") }
        return target
    }

    /** Removes a file `download` wrote; nothing outside its directory. */
    static func removeDownload(_ path: String) throws {
        let target = try downloadedFile(path)
        if FileManager.default.fileExists(atPath: target.path) { try FileManager.default.removeItem(at: target) }
    }

    private static let readMaxBytes = 4 * 1024 * 1024

    /** One range of a downloaded file, so the page never holds the whole file at once. */
    static func readDownload(_ path: String, offset: Int, length: Int) throws -> Data {
        guard offset >= 0, length >= 0, length <= readMaxBytes else { throw invalid("Invalid range") }
        let handle = try FileHandle(forReadingFrom: try downloadedFile(path))
        defer { try? handle.close() }
        try handle.seek(toOffset: UInt64(offset))
        let data = try handle.read(upToCount: length) ?? Data()
        guard data.count == length else { throw invalid("Range past the end of the file") }
        return data
    }

    private static func fetch(_ value: String, limit: Int, request: TimeInterval, resource: TimeInterval,
                              contentType: Bool = false, referer: String? = nil, postJson: String? = nil) async throws -> JSObject? {
        guard let url = URL(string: value), ["http", "https"].contains(url.scheme ?? ""),
              url.user == nil, url.password == nil else { throw invalid("Invalid URL") }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = request
        configuration.timeoutIntervalForResource = resource
        let session = URLSession(configuration: configuration, delegate: ImageRedirectDelegate(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        var urlRequest = URLRequest(url: url)
        // The page address the web app says the image came from, so a hotlink-protected image host answers.
        if let referer, !referer.isEmpty {
            guard let page = URL(string: referer), ["http", "https"].contains(page.scheme ?? ""),
                  page.user == nil, page.password == nil else { throw invalid("Invalid referer") }
            urlRequest.setValue(referer, forHTTPHeaderField: "Referer")
        }
        if let postJson {
            urlRequest.httpMethod = "POST"
            urlRequest.httpBody = Data(postJson.utf8)
            urlRequest.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (stream, response) = try await session.bytes(for: urlRequest)
        guard let http = response as? HTTPURLResponse else { throw invalid("Invalid response") }
        var result: JSObject = ["status": http.statusCode]
        if let location = http.value(forHTTPHeaderField: "Location") { result["location"] = location }
        if contentType, let type = http.value(forHTTPHeaderField: "Content-Type") { result["contentType"] = type }
        guard (200..<300).contains(http.statusCode) else { return result }
        if response.expectedContentLength > limit { return nil }
        var bytes = Data()
        for try await byte in stream {
            if bytes.count >= limit { return nil }
            bytes.append(byte)
        }
        result["bytesBase64"] = bytes.base64EncodedString()
        return result
    }

    static func write(_ call: CAPPluginCall) throws -> JSObject {
        guard let encoded = call.getString("bytesBase64"), let bytes = Data(base64Encoded: encoded),
              !bytes.isEmpty, bytes.count <= maxBytes,
              let hash = call.getString("contentHash"), let mime = call.getString("mimeType"),
              let key = call.getString("storageKey"),
              FolioleCompanionCanonicalAttachmentKey.matches(contentHash: hash, mimeType: mime, storageKey: key),
              SHA256.hash(data: bytes).map({ String(format: "%02x", $0) }).joined() == hash
        else { throw invalid("Invalid image identity") }
        let contract = try FolioleCompanionContractStore().attachmentResourceContract()
        let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                 appropriateFor: nil, create: true)
        let root = support.appendingPathComponent(contract.directoryName, isDirectory: true)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let target = root.appendingPathComponent(key)
        if let values = try? target.resourceValues(forKeys: [.isSymbolicLinkKey, .isRegularFileKey]) {
            guard values.isSymbolicLink != true, values.isRegularFile == true,
                  try FolioleCompanionAttachmentResourceDownloader.digestHex(target) == hash
            else { throw invalid("Existing image differs") }
            return ["storedFile": "reused"]
        }
        let temporary = root.appendingPathComponent("image-\(UUID().uuidString).part")
        defer { try? FileManager.default.removeItem(at: temporary) }
        try bytes.write(to: temporary, options: .withoutOverwriting)
        try FileManager.default.moveItem(at: temporary, to: target)
        return ["storedFile": "created"]
    }

    private static func invalid(_ message: String) -> NSError {
        NSError(domain: "FolioleRemoteImageFiles", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }
}
