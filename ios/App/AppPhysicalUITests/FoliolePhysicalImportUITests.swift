import XCTest

// T1020: Fri acceptance for C574 (single web-page link import by paste) and C575 (large PDF import).
// The system share sheet cannot be driven by XCUITest, so the share entry stays a manual trial row.
// Image display after a link import is recorded as a screenshot only: the CDN referer fix is tracked by T1019.
final class FoliolePhysicalImportUITests: XCTestCase {
    private let articleURL = "https://sspai.com/post/60003"
    private let loginWallURL = "https://www.zhihu.com/question/19550225"
    private let largePdfName = "foliole-c575-large.pdf"
    private let largePdfTitle = "foliole-c575-large"
    private let pdfPageMarkers = ["C575 PAGE ONE", "C575 PAGE TWO", "C575 PAGE THREE"]

    override func setUpWithError() throws { continueAfterFailure = false }

    // MARK: C574

    func testPasteSingleArticleLinkImportsReadableTopicThenReportsExisting() throws {
        let app = launchAcceptanceApp()
        try pasteLink(articleURL, in: app)
        XCTAssertTrue(waitForSheetToClose(in: app), "Capture did not close after pasting the article link.")
        openInboxTopic(titleContaining: "少数派", in: app)
        let body = app.staticTexts.matching(NSPredicate(format: "label.length > 80")).firstMatch
        XCTAssertTrue(body.waitForExistence(timeout: 30), "The imported article body is not readable.")
        attach("C574-article-imported")
        let images = app.images.count
        attach("C574-article-images-\(images)")

        exitTopic(in: app)
        try pasteLink(articleURL, in: app)
        let existing = app.staticTexts["This page is already in your library, so it was not imported again."]
        XCTAssertTrue(existing.waitForExistence(timeout: 45), "The second paste did not report the page as already imported.")
        attach("C574-article-already-in-library")
        closeNotice(in: app)
    }

    func testPasteLoginWallLinkKeepsOnlyLinkWithSignInNotice() throws {
        let app = launchAcceptanceApp()
        try pasteLink(loginWallURL, in: app)
        let notice = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "only the link was saved")).firstMatch
        XCTAssertTrue(notice.waitForExistence(timeout: 60), "No saved-link-only notice appeared for the login-wall page.")
        attach("C574-login-wall-notice")
        XCTAssertTrue(notice.label.contains("needs a sign-in"),
                      "The login-wall page reported another reason: \(notice.label)")
        closeNotice(in: app)
    }

    // MARK: C575

    func testLargePdfUploadImportsPageTextAndReimportsWithoutError() throws {
        let pdf = try ensureLargePdf()
        XCTAssertGreaterThan(try fileSize(pdf), 100 * 1024 * 1024)
        let app = launchAcceptanceApp()

        try uploadFromFilesPicker(in: app)
        XCTAssertTrue(waitForSheetToClose(in: app, timeout: 240), "The large PDF import did not finish.")
        XCTAssertEqual(app.state, .runningForeground, "The app left the foreground during the large PDF import.")
        openInboxTopic(titleContaining: largePdfTitle, in: app)
        for marker in pdfPageMarkers {
            let text = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", marker)).firstMatch
            XCTAssertTrue(text.waitForExistence(timeout: 60), "Imported PDF text is missing: \(marker)")
        }
        attach("C575-large-pdf-imported")
        exitTopic(in: app)

        try uploadFromFilesPicker(in: app)
        XCTAssertTrue(waitForSheetToClose(in: app, timeout: 240), "Importing the same PDF again did not finish.")
        XCTAssertFalse(app.staticTexts["Could not save this topic. Try again."].exists)
        XCTAssertEqual(app.state, .runningForeground)
        attach("C575-large-pdf-reimported")
    }

    // MARK: Flow helpers

    private func launchAcceptanceApp() -> XCUIApplication {
        let app = XCUIApplication(bundleIdentifier: "com.campfirium.foliole.ios.dev")
        app.launchArguments = ["--foliole-physical-acceptance", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        resolveOptionalCellularDataDecision()
        openBrowseSurface(in: app)
        return app
    }

    private func openCapture(in app: XCUIApplication) {
        let capture = app.buttons["Capture"]
        XCTAssertTrue(waitDismissingSyncNotice(capture, in: app, timeout: 30), "Capture is unavailable.")
        capture.tap()
        XCTAssertTrue(app.textViews["Capture text"].waitForExistence(timeout: 30))
    }

    private func pasteLink(_ url: String, in app: XCUIApplication) throws {
        UIPasteboard.general.string = url
        openCapture(in: app)
        let paste = app.buttons["Paste from Clipboard"]
        XCTAssertTrue(paste.waitForExistence(timeout: 15))
        paste.tap()
        allowPasteIfAsked(in: app)
    }

    private func allowPasteIfAsked(in app: XCUIApplication) {
        let labels = ["Allow Paste", "允许粘贴", "粘贴"]
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for host in [springboard, app] {
            let allow = host.buttons.matching(NSPredicate(format: "label IN %@", labels)).firstMatch
            if allow.waitForExistence(timeout: 4) { allow.tap(); return }
        }
    }

    private func waitForSheetToClose(in app: XCUIApplication, timeout: TimeInterval = 90) -> Bool {
        app.textViews["Capture text"].waitForNonExistence(timeout: timeout)
    }

    private func closeNotice(in app: XCUIApplication) {
        let close = app.buttons["Close"].firstMatch
        if close.waitForExistence(timeout: 5) { close.tap() }
    }

    private func openInboxTopic(titleContaining text: String, in app: XCUIApplication) {
        openBrowseSurface(in: app)
        let inbox = app.buttons["Open topic Inbox"]
        if inbox.waitForExistence(timeout: 3) { inbox.tap() }
        let topic = app.buttons.matching(NSPredicate(
            format: "label BEGINSWITH %@ AND label CONTAINS %@", "Open topic ", text)).firstMatch
        XCTAssertTrue(topic.waitForExistence(timeout: 45), "No topic titled with \(text) appeared.")
        if !topic.isHittable { app.webViews.firstMatch.swipeDown() }
        topic.tap()
    }

    private func exitTopic(in app: XCUIApplication) {
        let exit = app.buttons["Exit"]
        if exit.waitForExistence(timeout: 5) { exit.tap() }
        openBrowseSurface(in: app)
    }

    // MARK: Files picker

    private func uploadFromFilesPicker(in app: XCUIApplication) throws {
        openCapture(in: app)
        let upload = app.buttons["Upload File"]
        XCTAssertTrue(upload.waitForExistence(timeout: 15))
        upload.tap()
        // Unproven on device: the generated xctrunner declares LSSupportsOpeningDocumentsInPlace but not
        // UIFileSharingEnabled, so its Documents folder may not appear under On My iPhone. The failure below
        // dumps the picker hierarchy so the fallback (a dev-only file-sharing key on the acceptance app) can be chosen.
        let onMyPhone = app.staticTexts["On My iPhone"].firstMatch
        if onMyPhone.waitForExistence(timeout: 20) { onMyPhone.tap() }
        let runner = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "AppPhysicalUITests")).firstMatch
        if runner.waitForExistence(timeout: 10) { runner.tap() }
        let file = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", largePdfTitle)).firstMatch
        if !file.waitForExistence(timeout: 20) {
            let hierarchy = XCTAttachment(string: app.debugDescription)
            hierarchy.name = "C575-picker-hierarchy"
            hierarchy.lifetime = .keepAlways
            add(hierarchy)
            XCTFail("The large PDF is not visible in the Files picker; the runner Documents folder may not be exposed to Files.")
            return
        }
        file.tap()
        let open = app.buttons["Open"]
        if open.waitForExistence(timeout: 3) { open.tap() }
    }

    // MARK: Fixture

    /// A valid 3-page text PDF carrying one 100 MB uncompressed stream object, written once and reused.
    private func ensureLargePdf() throws -> URL {
        let directory = try FileManager.default.url(for: .documentDirectory, in: .userDomainMask,
                                                    appropriateFor: nil, create: true)
        let url = directory.appendingPathComponent(largePdfName)
        if let size = try? fileSize(url), size > 100 * 1024 * 1024 { return url }
        try? FileManager.default.removeItem(at: url)
        FileManager.default.createFile(atPath: url.path, contents: nil)
        let handle = try FileHandle(forWritingTo: url)
        defer { try? handle.close() }
        var offsets: [Int] = []
        var written = 0
        func put(_ text: String) throws {
            let data = Data(text.utf8)
            try handle.write(contentsOf: data)
            written += data.count
        }
        func object(_ number: Int, _ body: String) throws {
            offsets.append(written)
            try put("\(number) 0 obj\n\(body)\nendobj\n")
        }
        try put("%PDF-1.4\n")
        try object(1, "<< /Type /Catalog /Pages 2 0 R /Extra 10 0 R >>")
        try object(2, "<< /Type /Pages /Kids [4 0 R 5 0 R 6 0 R] /Count 3 >>")
        try object(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
        for index in pdfPageMarkers.indices {
            try object(4 + index, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
                + "/Resources << /Font << /F1 3 0 R >> >> /Contents \(7 + index) 0 R >>")
        }
        // Objects are numbered in write order (1-9, then the large stream as 10), so xref offsets match.
        for (index, marker) in pdfPageMarkers.enumerated() {
            let content = "BT /F1 24 Tf 72 700 Td (\(marker)) Tj ET"
            try object(7 + index, "<< /Length \(content.utf8.count) >>\nstream\n\(content)\nendstream")
        }
        let streamLength = 100 * 1024 * 1024
        offsets.append(written)
        try put("10 0 obj\n<< /Length \(streamLength) >>\nstream\n")
        var state: UInt64 = 0x9E37_79B9_7F4A_7C15
        var chunk = Data(count: 1024 * 1024)
        for _ in 0..<(streamLength / chunk.count) {
            chunk.withUnsafeMutableBytes { raw in
                let words = raw.bindMemory(to: UInt64.self)
                for i in 0..<words.count {
                    state ^= state << 13; state ^= state >> 7; state ^= state << 17
                    words[i] = state
                }
            }
            try handle.write(contentsOf: chunk)
            written += chunk.count
        }
        try put("\nendstream\nendobj\n")
        let xrefOffset = written
        var xref = "xref\n0 11\n0000000000 65535 f \n"
        for offset in offsets { xref += String(format: "%010d 00000 n \n", offset) }
        try put(xref)
        try put("trailer\n<< /Size 11 /Root 1 0 R >>\nstartxref\n\(xrefOffset)\n%%EOF\n")
        return url
    }

    private func fileSize(_ url: URL) throws -> Int {
        (try FileManager.default.attributesOfItem(atPath: url.path)[.size] as? NSNumber)?.intValue ?? 0
    }

    private func attach(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
