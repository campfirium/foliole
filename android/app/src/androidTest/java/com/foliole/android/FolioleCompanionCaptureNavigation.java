package com.foliole.android;

import android.app.Instrumentation;
import android.webkit.WebView;
import android.view.KeyEvent;

import org.json.JSONObject;

final class FolioleCompanionCaptureNavigation {
    private static final String BROWSE_READY = "companion-capture-open";
    private static final String BROWSE_TAB = "companion-tab-browse";
    private static final String DIRECTORY_SHORTCUT_TAB = "companion-tab-shortcut";
    private static final String INBOX_NODE = "companion-directory-node-special-inbox";
    private static final String READING_EXIT = "companion-reading-exit";
    private static final String TOP_BAR_BACK = "companion-top-bar-back";
    private static final String TOP_BAR_LEFT_ACTION = "companion-top-bar-left-action";

    private FolioleCompanionCaptureNavigation() {}

    static void enterBrowseSurface(
        Instrumentation instrumentation,
        WebView webView,
        long timeoutMs
    ) throws Exception {
        long deadline = System.nanoTime() + timeoutMs * 1_000_000L;
        while (!hasTestId(instrumentation, webView, BROWSE_READY)) {
            long remainingMs = (deadline - System.nanoTime()) / 1_000_000L;
            if (remainingMs <= 0) {
                throw new IllegalStateException("Timed out entering Browse; semantic="
                    + FolioleCompanionWebViewSemanticAdapter.snapshot(instrumentation, webView));
            }
            String entry = waitForBrowseEntry(instrumentation, webView, remainingMs);
            if (BROWSE_READY.equals(entry)) return;
            JSONObject receipt = FolioleCompanionWebViewSemanticAdapter.perform(
                instrumentation, webView, entry, "click", ""
            );
            if (!receipt.optBoolean("ok") && !"target_missing".equals(receipt.optString("code"))) {
                throw new IllegalStateException("Browse navigation failed: " + receipt);
            }
            Thread.sleep(250);
        }
    }

    private static String waitForBrowseEntry(
        Instrumentation instrumentation,
        WebView webView,
        long timeoutMs
    ) throws Exception {
        long deadline = System.nanoTime() + timeoutMs * 1_000_000L;
        while (System.nanoTime() < deadline) {
            if (hasTestId(instrumentation, webView, BROWSE_READY)) return BROWSE_READY;
            if (hasTestId(instrumentation, webView, "companion-article-document")
                || hasTestId(instrumentation, webView, "companion-review-action-read")) {
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            }
            if (hasTestId(instrumentation, webView, READING_EXIT)) return READING_EXIT;
            if (hasTestId(instrumentation, webView, BROWSE_TAB)) return BROWSE_TAB;
            if (hasTestId(instrumentation, webView, TOP_BAR_BACK)) return TOP_BAR_BACK;
            if (hasTestId(instrumentation, webView, TOP_BAR_LEFT_ACTION)) return TOP_BAR_LEFT_ACTION;
            Thread.sleep(100);
        }
        throw new IllegalStateException("Timed out waiting for Browse navigation entry; semantic="
            + FolioleCompanionWebViewSemanticAdapter.snapshot(instrumentation, webView));
    }

    static void openDirectorySurface(
        Instrumentation instrumentation,
        WebView webView,
        long timeoutMs
    ) throws Exception {
        enterBrowseSurface(instrumentation, webView, timeoutMs);
        // The Directory is the first bottom-bar slot; Browse no longer lists the Inbox itself.
        if (!hasTestId(instrumentation, webView, INBOX_NODE)
            && !hasTestId(instrumentation, webView, READING_EXIT)
            && !hasTestId(instrumentation, webView, TOP_BAR_LEFT_ACTION)
            && !hasTestId(instrumentation, webView, TOP_BAR_BACK)
            && hasTestId(instrumentation, webView, DIRECTORY_SHORTCUT_TAB)) {
            FolioleCompanionCaptureAnnotationScenario.perform(
                instrumentation, webView, DIRECTORY_SHORTCUT_TAB, "click", ""
            );
        }
        String directoryState = waitForDirectoryState(instrumentation, webView, timeoutMs, true);
        if (READING_EXIT.equals(directoryState)) {
            FolioleCompanionCaptureAnnotationScenario.perform(
                instrumentation, webView, READING_EXIT, "click", ""
            );
            directoryState = waitForDirectoryState(instrumentation, webView, timeoutMs, false);
        }
        if (TOP_BAR_LEFT_ACTION.equals(directoryState) || TOP_BAR_BACK.equals(directoryState)) {
            FolioleCompanionCaptureAnnotationScenario.perform(
                instrumentation, webView, directoryState, "click", ""
            );
        }
        FolioleCompanionCaptureAnnotationScenario.waitForTestId(
            instrumentation, webView, INBOX_NODE, timeoutMs
        );
    }

    static void waitForAnnotationPersistence(
        Instrumentation instrumentation,
        WebView webView,
        long timeoutMs,
        String kind
    ) throws Exception {
        FolioleCompanionCaptureAnnotationScenario.waitFor(instrumentation, webView,
            "document.querySelector('[data-companion-selection-toolbar=\"true\"]')===null",
            timeoutMs, kind + " annotation persistence");
    }

    private static String waitForDirectoryState(
        Instrumentation instrumentation,
        WebView webView,
        long timeoutMs,
        boolean includeReadingExit
    ) throws Exception {
        long deadline = System.nanoTime() + timeoutMs * 1_000_000L;
        while (System.nanoTime() < deadline) {
            if (includeReadingExit && hasTestId(instrumentation, webView, READING_EXIT)) return READING_EXIT;
            if (hasTestId(instrumentation, webView, INBOX_NODE)) return INBOX_NODE;
            if (hasTestId(instrumentation, webView, TOP_BAR_LEFT_ACTION)) return TOP_BAR_LEFT_ACTION;
            if (hasTestId(instrumentation, webView, TOP_BAR_BACK)) return TOP_BAR_BACK;
            Thread.sleep(100);
        }
        throw new IllegalStateException("Timed out waiting for capture directory state");
    }

    private static boolean hasTestId(
        Instrumentation instrumentation,
        WebView webView,
        String testId
    ) throws Exception {
        return FolioleCompanionWebViewSemanticAdapter.tryEvaluateBoolean(instrumentation, webView,
            "(function(){return JSON.stringify({ok:document.querySelector('[data-testid=\"" +
                testId + "\"]')!==null});})()");
    }
}
