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
        let body = app.staticTexts.matching(NSPredicate(format: "label MATCHES %@", "(?s).{80,}")).firstMatch
        XCTAssertTrue(body.waitForExistence(timeout: 30), "The imported article body is not readable.")
        attach("C574-article-imported")
        // Images are recorded, not asserted (T1019 owns them): retry the first unavailable one and screenshot.
        let retry = app.buttons["Retry"].firstMatch
        if retry.exists {
            attach("C574-article-image-unavailable-before-retry")
            retry.tap()
            sleep(20)
        }
        attach("C574-article-image-state-after-retry-images-\(app.images.count)")

        exitTopic(in: app)
        try pasteLink(articleURL, in: app)
        let existing = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "already in your library")).firstMatch
        XCTAssertTrue(existing.waitForExistence(timeout: 90), "The second paste did not report the page as already imported.")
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

    /// The system "Paste from other apps" confirmation is not exposed to XCUITest, and the runner cannot write
    /// the pasteboard. So the link is typed into the Capture box and cut with the keyboard shortcuts, which
    /// fills the pasteboard from inside the app (no cross-app confirmation); then the "Paste from Clipboard"
    /// action reads it back.
    private func pasteLink(_ url: String, in app: XCUIApplication) throws {
        openCapture(in: app)
        let editor = app.textViews["Capture text"]
        editor.tap()
        editor.typeText(url)
        editor.typeKey("a", modifierFlags: .command)
        editor.typeKey("x", modifierFlags: .command)
        XCTAssertTrue(waitUntil { (editor.value as? String).map { !$0.contains("http") } ?? true },
                      "Cutting the link did not empty the Capture box.")
        let done = app.toolbars["Toolbar"].buttons["Done"]
        if done.waitForExistence(timeout: 2) { done.tap() }
        let paste = app.buttons["Paste from Clipboard"]
        XCTAssertTrue(paste.waitForExistence(timeout: 15))
        for attempt in 1...3 {
            paste.tap()
            allowPasteIfAsked(in: app)
            let failed = app.staticTexts["Could not read the clipboard. Allow clipboard access and try again."]
            if !failed.waitForExistence(timeout: 4) { return }
            let system = XCTAttachment(string: XCUIApplication(bundleIdentifier: "com.apple.springboard").debugDescription)
            system.name = "paste-attempt-\(attempt)-springboard-hierarchy"
            system.lifetime = .keepAlways
            add(system)
        }
    }

    private func waitUntil(timeout: TimeInterval = 10, _ condition: () -> Bool) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline { if condition() { return true }; usleep(200_000) }
        return condition()
    }

    private func allowPasteIfAsked(in app: XCUIApplication) {
        let labels = ["Paste", "Allow Paste", "允许粘贴", "粘贴"]
        let wireless = ["WLAN & Cellular Data", "Wi-Fi & Cellular Data", "无线局域网与蜂窝网络", "无线局域网与蜂窝数据"]
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let deadline = Date().addingTimeInterval(12)
        while Date() < deadline {
            for host in [springboard, app] {
                let predicate = NSPredicate(format: "label IN %@", labels)
                for query in [host.buttons, host.menuItems] {
                    let allow = query.matching(predicate).firstMatch
                    if allow.exists { allow.tap(); return }
                }
            }
            let data = springboard.buttons.matching(NSPredicate(format: "label IN %@", wireless)).firstMatch
            if data.exists { data.tap() }
            usleep(200_000)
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
        resolveOptionalCellularDataDecision()
        // The acceptance build exposes its Documents folder to Files (FOLIOLE_ACCEPTANCE_FILE_SHARING=1); the fixture
        // is copied there beforehand: make-c575-large-pdf.py, then devicectl device copy to ... Documents/<name>.
        let onMyPhone = app.staticTexts["On My iPhone"].firstMatch
        if onMyPhone.waitForExistence(timeout: 20) { onMyPhone.tap() }
        let appFolder = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Foliole Mobile")).firstMatch
        if appFolder.waitForExistence(timeout: 10) { appFolder.tap() }
        let file = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", largePdfTitle)).firstMatch
        if !file.waitForExistence(timeout: 30) {
            let hierarchy = XCTAttachment(string: app.debugDescription)
            hierarchy.name = "C575-picker-hierarchy"
            hierarchy.lifetime = .keepAlways
            add(hierarchy)
            XCTFail("\(largePdfName) is not in the acceptance app Documents folder; generate it with make-c575-large-pdf.py and devicectl-copy it there first.")
            return
        }
        file.tap()
        let open = app.buttons["Open"]
        if open.waitForExistence(timeout: 3) { open.tap() }
    }

    private func attach(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
