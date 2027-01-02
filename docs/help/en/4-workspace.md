# Workspace

## [workspace.language] Interface language
<!-- platforms: all -->
<!-- keywords: change language, chinese, english, translation -->

Change the language of the Foliole interface. Follow the system or choose a language such as English, 简体中文, 繁體中文, or 日本語.

- **Where**: [[ui:settings.general.language.row]] in settings → [[ui:settings.category.general.label]] on a computer; settings → [[ui:companion.settings.appearance.title]] on the phone.
- This changes only the interface. It does not translate your material.

## [workspace.custom-copy] Custom copy
<!-- platforms: desktop -->
<!-- keywords: rename buttons, change wording, rename system folders, relabel -->

Change the wording of the interface to what you prefer. System folders can be renamed too.

- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.customCopy.row]] → [[ui:settings.customCopy.manage]].
- Search for the original wording and type the new one. Your changes can be saved with [[ui:settings.customCopy.export]].
- Changes are kept separately for each interface language and apply only on this computer.
- Rename system folders such as [[sys:home]], [[sys:inbox]], [[sys:trash]], and [[sys:virtual-root]] directly in the workspace. These names belong to the library; in a sync group, update every device to the new version first.

## [workspace.action-help] Action help
<!-- platforms: desktop -->
<!-- keywords: tooltip, what does this button do, hover explanation, turn off tips -->

When the pointer rests on a button or menu item, an explanation of what it does appears next to it.

- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.appearance.actionHelp.row]].
- Turn it off once you know your way around.

## [workspace.background] Start at login and run in the background
<!-- platforms: desktop -->
<!-- keywords: autostart, tray, menu bar, close window, keep running, quit -->

Start Foliole when you log in, and keep it running after the window is closed.

- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.general.openAtLogin.title]] and [[ui:settings.general.quitOnClose.title]].
- While it runs in the background, open it again from the Mac menu bar or the Windows tray.
- With [[ui:settings.general.quitOnClose.title]] on, global capture, reminders, and background sync stop until Foliole is opened again.
- The system may block starting at login. Follow the message in settings to allow it in the system settings.

## [workspace.update] Updates
<!-- platforms: desktop -->
<!-- keywords: new version, upgrade, check for updates, version number, app store, changelog, what's new, release notes -->

See the current version, and check for and install new ones.

- **Where**: settings → [[ui:settings.category.about.label]].
- The Windows version from the releases page checks automatically and downloads updates in the background. It updates only after you choose [[ui:settings.about.restartToInstall]].
- The Mac version is updated through the App Store.
- [[ui:settings.about.openReleases]] shows all versions.
- [[ui:settings.about.changelog]] lists what changed in each version. If an update is waiting, it shows what that update brings.
- Some updates cannot sync with older versions. If the phone version is not out yet, Foliole tells you before installing and can remind you when it is ready.

## [workspace.guided-sample] Guided sample
<!-- platforms: all -->
<!-- keywords: tutorial, getting started, example library, onboarding, how to begin -->

A set of sample material. Read through it and review a few items to learn the basics.

- **Where**: on a computer it appears the first time a new library is opened, and later from [[ui:desktop.command.openGuidedSample]] in the command palette. On the phone it appears the first time you enter Flow, if the library has nothing of your own and is not in a sync group.
- The samples are ordinary material. Delete them when you no longer want them.

## [workspace.about] About, feedback, and logs
<!-- platforms: all -->
<!-- keywords: report a bug, error, contact developer, version number, diagnostics -->

See the version, send feedback to the developer, and export a log for troubleshooting.

- **Where**: settings → [[ui:settings.category.about.label]] on a computer. On the phone, [[ui:settings.category.about.label]], [[ui:settings.about.feedback]], and [[ui:supportLog.title]] are on the settings home page.
- Feedback can include up to 3 images. Leave an email address if you want a reply.
- If a problem can be repeated, record it: [[ui:supportLog.start]], repeat the problem, [[ui:supportLog.stop]], then [[ui:supportLog.export]]. A recording lasts up to 5 minutes.
- Logs stay on the device and are not uploaded automatically.

## [workspace.color-mode] Light, dark, and reading colors
<!-- platforms: all -->
<!-- keywords: dark mode, night mode, black background, highlight color, dark pdf, eye strain -->

Switch between light and dark, and adjust the colors of highlights, clozes, and more.

- **Where**: settings → [[ui:settings.category.appearance.label]].
- [[ui:settings.appearance.colorMode.row]] can be [[ui:settings.appearance.colorMode.light]], [[ui:settings.appearance.colorMode.dark]], or [[ui:settings.appearance.colorMode.system]].
- [[ui:settings.appearance.colors.section]] has the accent color, [[ui:settings.appearance.highlightColor.title]], [[ui:settings.appearance.clozeColor.title]], and others.
- [[ui:settings.appearance.dimImages.title]] is available everywhere. [[ui:settings.appearance.pdfDarkMode.title]] is only on a computer: [[ui:settings.appearance.pdfDarkMode.original]], [[ui:settings.appearance.pdfDarkMode.inverted]], or [[ui:settings.appearance.pdfDarkMode.warm]].

## [workspace.palette] Workspace colors
<!-- platforms: desktop -->
<!-- keywords: theme, skin, accent color, background color, palette -->

Change the colors of the areas of the workspace.

- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.surface.section.title]].
- [[ui:settings.appearance.surface.automatic]] builds a full set from one main color, [[ui:settings.appearance.surface.random]] offers ready-made ones, and [[ui:settings.appearance.surface.freePalette.title]] lets you color each area yourself.
- Save the palettes you like and switch back to them from [[ui:settings.appearance.surface.collection]].

## [workspace.sidebar-layout] Sidebar layout
<!-- platforms: desktop -->
<!-- keywords: sidebar disappeared, left sidebar, right sidebar, small window, narrow window -->

Set how the left and right sidebars behave at different window widths.

- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.sidebarLayout.title]].
- Tiers are based on how much of the screen width the window takes. Use [[ui:settings.appearance.sidebarLayout.add]] for more.
- In each tier, the left navigation and the right inspector can each be [[ui:settings.appearance.sidebarLayout.dock]], [[ui:settings.appearance.sidebarLayout.edge]] (shown when the pointer touches the edge), or [[ui:settings.appearance.sidebarLayout.closed]].

**Questions**

- **The sidebar disappeared when I made the window smaller?** The tier for that width hides it. Widen the window or change that tier here.

## [workspace.node-icons] Material icons
<!-- platforms: desktop -->
<!-- keywords: change icon, list symbols, icon color, svg -->

Change the icons in front of topics and items in lists, so type and state are easy to tell apart.

- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.icons.node.title]].
- Set icon and color separately, also for states such as [[ui:settings.icons.node.pending]] and [[ui:settings.icons.node.scheduled]].
- Search the built-in icons or paste your own SVG.

## [workspace.css] Custom CSS
<!-- platforms: all -->
<!-- keywords: style, theme code, snippet, customize look -->

Change the look of the app with your own CSS snippets, each with its own switch.

- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:companion.settings.appearance.css.title]].
- **Computer**: [[ui:companion.settings.appearance.css.openFolder]], put in `.css` files, then [[ui:companion.settings.appearance.css.reload]] and turn them on.
- **Phone**: choose [[ui:companion.settings.appearance.css.add]] in the app, enter a name and the CSS, and save. Up to 16 snippets of at most 16 KB each.
- Only ordinary style rules are supported, and external files cannot be referenced. Snippets in the folder on a computer do not appear on the phone.

## [workspace.typography] Fonts and typography
<!-- platforms: all -->
<!-- keywords: text too small, change font, line spacing, page width, side margins, font size -->

Adjust the fonts and layout used for reading.

- **Computer**: settings → [[ui:settings.category.typography.label]]. Change [[ui:settings.appearance.textFont.title]], [[ui:settings.appearance.monospaceFont.title]], [[ui:settings.appearance.fontSize.title]], [[ui:settings.appearance.fontWeight.title]], [[ui:settings.appearance.lineHeight.title]], [[ui:settings.appearance.paragraphSpacing.title]], and [[ui:settings.appearance.readingWidth.title]], as well as the font size and line height of the topic list.
- **Phone**: [[ui:companion.reading.font]] in the menu of the reading page. Change the size, line height, paragraph spacing, margins, font, and text contrast, or use [[ui:companion.reading.font.import]] to import a TTF or OTF file.
- How far [[ui:settings.appearance.fontWeight.title]] can be adjusted depends on the font.

## [workspace.display-scale] Display size and zoom
<!-- platforms: all -->
<!-- keywords: interface too small, enlarge, high dpi, zoom in, bigger text -->

Make everything in the app larger or smaller.

- **Computer**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.displayScale.title]]. To enlarge just one pane, click it first, then run [[ui:desktop.command.increasePanelContentSize]] or [[ui:desktop.command.decreasePanelContentSize]] from the command palette.
- **Phone**: settings → [[ui:companion.settings.appearance.title]] → [[ui:companion.settings.appearance.textScale]].
- If only the reading text is too small, changing the font size is enough.

## [workspace.floating-toolbar] Floating toolbar
<!-- platforms: all -->
<!-- keywords: popup when selecting text, selection menu, covers text, turn off popup -->

Common actions that appear next to selected text or an existing highlight.

- **Where**: settings → [[ui:settings.category.editor.label]] on a computer, settings → [[ui:companion.settings.appearance.title]] on the phone.
- Turn it off with [[ui:settings.appearance.floatingToolbar.show]], or make it fainter with [[ui:settings.appearance.floatingToolbar.opacity]].

## [workspace.scheduling] Scheduling
<!-- platforms: all -->
<!-- keywords: too many reviews, interval, retention, fsrs, algorithm parameters, optimize -->

Set the pace at which reviews and reading appear.

- **Where**: settings → [[ui:settings.scheduling.title]] on a computer, settings → [[ui:settings.category.review.label]] on the phone.
- [[ui:settings.search.reviewRetention.title]]: the share you want to recall when reviewing. A higher value shortens intervals and adds reviews; 80% to 95% is recommended.
- [[ui:settings.scheduling.intervalTitle]]: even well-known items are not scheduled further ahead than this. Lowering it does not move existing due dates; it applies from the next grade.
- [[ui:settings.search.reviewMix.title]]: how many items come between topics in Flow when both are due.
- [[ui:settings.review.optimization]]: adjusts the algorithm to your review history, folder by folder, after about a thousand new reviews. You do not need to do anything.

**Questions**

- **Can I remember just some material better?** Yes. Open [[ui:desktop.nodeReview.title]] in its menu and set its own desired retention.

## [workspace.reminders] Reminders
<!-- platforms: all -->
<!-- keywords: notification, daily habit, break reminder, alarm, not ringing -->

Shows a system notification at a set time or after continuous use.

- **Where**: settings → [[ui:settings.reminders.title]], or [[ui:settings.reminders.createForDive]] in the menu of a Dive.
- **When**: on a computer, [[ui:settings.reminders.daily]] at a fixed time or after a number of minutes of [[ui:settings.reminders.foreground]]. The phone can also set a single date and time. Leaving the app restarts the [[ui:settings.reminders.foreground]] count.
- **When you open the notification**: [[ui:settings.reminders.notifyOnly]], [[ui:settings.reminders.openFlow]], or [[ui:settings.reminders.openDiveFlow]].
- A reminder works only on the device where it was created and needs permission for notifications; Android also needs "Alarms & reminders". Reminders cannot be deleted, only turned off. On a computer Foliole must be running, in the background is fine.
- The two built-in examples are off by default.

## [workspace.publish] Publishing
<!-- platforms: desktop -->
<!-- keywords: share online, blog, website, wordpress, discourse, cloudflare, unpublish -->

Publish a topic to your own website, a Discourse forum, or a WordPress blog.

- **Where**: connect first in settings → [[ui:settings.category.publishing.label]]. Then open a topic and choose a publish command from the menu at the top right of the editor or the command palette. Excerpts and items cannot be published directly.
- **Publish to the site**: hosted in your Cloudflare account. Needs an API token, account ID, and a subdomain. Topics with local images cannot be published for now.
- **Publish to WordPress**: needs the site address, user name, and an application password (not your login password). Save it as a [[ui:desktop.wordpressPublish.status.draft]] or choose [[ui:desktop.wordpressPublish.confirm]] right away.
- **Publish to Discourse**: enter the forum address and authorize it. Choose a category when publishing.
- After editing, publish again to update the same post.

**Questions**

- **How do I take something down?** For your own site, open the topic and choose [[ui:desktop.foliolePublish.unpublish]] at the top. The topic stays in Foliole. Unpublish it before moving it to Trash, too. Posts on WordPress and Discourse must be deleted on those sites.
