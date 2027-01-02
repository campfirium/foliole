# Sources

## [sources.files] Import files
<!-- platforms: all -->
<!-- keywords: ebook, upload document, zip, add book, pdf, epub, html, txt, which format, papers, convert -->

Turns TXT, Markdown, HTML, EPUB, and PDF files into topics in the library, including images and formulas.

- **Where**: [[ui:desktop.command.importFiles]] on a computer, also in the left toolbar. On the phone, tap [[ui:companion.capture.title]] and choose [[ui:companion.capture.upload]]. Both accept several files at once.
- Both can import ZIP files, which suits Markdown or saved web pages packed with their images. Missing images are listed.
- An EPUB with a table of contents can be imported whole or split by it for sequential reading. Very large files and very long chapters are split automatically.

**Questions**

- **Which format is best for papers?** For arXiv, import the link: text and formulas can then be edited, with no conversion needed. If arXiv has no web version, the PDF is imported. For other papers, choose Markdown or EPUB if you want to edit the text and formulas, and PDF if you want the original pages. Pack Markdown and its images into one ZIP.

## [sources.folder] Import a folder
<!-- platforms: desktop -->
<!-- keywords: bulk import, whole directory, drop folder, inbox folder, automatic import -->
<!-- related: rule.import-folders -->

Imports the Markdown and HTML files of a whole folder, including its subfolders, into the Inbox. You can also set an inbox folder whose files are imported automatically.

- **Where**: search for [[ui:desktop.command.importFolder]] in the command palette. Set the inbox folder in [[ui:settings.category.intake.label]] in settings.
- With [[ui:desktop.command.importFolder]], the original files stay where they are.
- Files in the inbox folder are moved to the system Trash or Recycle Bin once imported; files that fail stay. Images are accepted here too, except HEIC and TIFF.

## [sources.clipboard] Paste as a topic
<!-- platforms: all -->
<!-- keywords: clipboard, copied text, paste url -->

Turns what you just copied into a topic.

- **Where**: [[ui:desktop.command.importClipboard]] on a computer, also in the left toolbar. On the phone, tap [[ui:companion.capture.title]], choose [[ui:companion.capture.paste]], then [[ui:companion.capture.save]].
- A computer accepts text, images, and files.
- If you copied only a web link, the content of the page is imported.

## [sources.quick-capture] Quick capture
<!-- platforms: all -->
<!-- keywords: jot down, idea, write a thought, new note, memo -->

Type a few lines and save them as a new topic.

- **Where**: on a computer, choose [[ui:settings.capture.sectionTitle]] in the left toolbar and write in the box. On the phone, tap [[ui:companion.capture.title]] and write at [[ui:companion.capture.placeholder]].
- It goes to the Inbox by default. When you capture from inside a folder on the phone, it is saved in that folder.

## [sources.global-clip] Global capture
<!-- platforms: desktop -->
<!-- keywords: clip from other apps, system shortcut, save selection, shortcut not working, accessibility -->

Select something in another app and press a shortcut to save it to the Foliole Inbox.

- **Where**: see and change the shortcut in settings → [[ui:settings.category.intake.label]] → [[ui:settings.capture.sectionTitle]]. Available on Mac and Windows.
- With nothing selected, the shortcut opens a text box. Write something and save it, enter only a web link to import the article, or press Enter with the box empty to import the clipboard.
- On Mac, first give Foliole the [[ui:settings.capture.accessibility.title]] in System Settings.

**Questions**

- **Nothing happens when I press the shortcut?** Foliole must be running. On Mac, also check the Accessibility permission. Make sure no other app uses the same shortcut.

## [sources.share] System share
<!-- platforms: mobile -->
<!-- keywords: share to foliole, share sheet, save from browser, send to app -->

Choose share in another phone app and pick Foliole to save the content to the Inbox.

- **Where**: the share sheet of the system.
- Text and web links can be shared, files and images cannot.
- Sharing a single web link imports the text of the page. If it cannot be fetched, only the link is saved.
- On iPhone, shared content enters the library when you open Foliole.

## [sources.web-link] Import a web link
<!-- platforms: all -->
<!-- status: preview -->
<!-- keywords: url, save web page, article, arxiv, paper, only link saved, youtube, video subtitles, transcript -->

Give Foliole a link to save the text and images of the page as a topic.

- **Where**: on a computer, copy the link and use [[ui:desktop.command.importClipboard]]. On the phone, share the link to Foliole or paste it in [[ui:companion.capture.title]].
- A link to an arXiv paper imports the full paper.
- If the page is already in the library, the existing topic opens instead of a second import. If that topic is in Trash, it is restored first.
- A link to a YouTube video saves its description and its subtitles, with a time you can select to open the video at that moment. If no subtitles can be read, only the description is saved.

**Questions**

- **Why was only the link saved?** That happens when the page needs a login or verification, cannot be opened, or has no recognizable main text. Copy the text in the browser and paste it instead.

## [sources.web-rules] Web page rules
<!-- platforms: desktop -->
<!-- status: preview -->
<!-- keywords: wrong content captured, missing text, ads included, css selector, fix capture -->

When a website is always captured wrongly, tell Foliole which part is the text or title and what to leave out.

- **Where**: [[ui:settings.import.webRules.title]] under [[ui:settings.category.intake.label]] in settings, then [[ui:settings.import.webRules.add]]. Or use [[ui:desktop.webPageRepair.action]] on the affected topic.
- Rules apply to a site or path and use CSS selectors. Rules for subscribing to article lists on web pages are managed here too.
- Rules apply only to pages captured from then on. Existing topics do not change.
- Rules sync to the phone but cannot be edited there.

## [sources.clipper] Browser clipper
<!-- platforms: desktop -->
<!-- keywords: browser extension, plugin, chrome, save page, web highlight, copy page as markdown, copy youtube transcript -->

Save the web page you are viewing to Foliole with a browser extension.

- **Where**: install it from [[ui:settings.import.clipper.title]] under [[ui:settings.category.intake.label]] in settings, then use the extension's icon in the browser.
- Select a passage first to save it as a highlight in the article at the same time.
- Foliole must be open on the computer. Allow the extension in Foliole the first time.
- If the page is already in your library, the extension offers to open it or update it. Updating replaces the article's text with the page as it is now, including any changes you made to it. Highlights stay with their text.
- In a ChatGPT or Gemini conversation, every message loaded in the page is saved, in order. Scroll up first if earlier messages have not loaded; an ellipsis at the top marks where they are missing.
- To use a page's text elsewhere, such as in an AI chat, right-click the extension's icon and choose Copy content. It copies the text as Markdown, following your web page rules, and saves nothing. For a YouTube video it copies the transcript. The browser asks once to allow the clipboard.

## [sources.watched-folders] Watched folders
<!-- platforms: desktop -->
<!-- keywords: auto import, obsidian notes, monitor folder, sync directory -->
<!-- related: rule.watched-files, rule.source-updates -->

Choose a folder, and new documents in it are imported as topics automatically.

- **Where**: [[ui:settings.category.import.label]] in settings. Choose [[ui:desktop.importSource.add]], preview, then turn it on.
- Only Markdown and HTML are imported, including from subfolders. For TXT, EPUB, and PDF, use the inbox folder or [[ui:desktop.command.importFiles]].
- Choose whether to [[ui:desktop.readwise.cleanup.keep]] the original files or delete them. When deleting, originals are moved to the system Trash or Recycle Bin after a successful import.
- A folder belongs to the computer that added it, and that computer does the importing.

**Questions**

- **If I change the original file, does the topic change too?** Not automatically. [[ui:desktop.command.reviewSourceUpdate]] appears on the topic. There you compare the two, then choose [[ui:desktop.sourceUpdate.accept]] or Dismiss.
- **What if I delete the original or stop watching?** Imported topics stay. Likewise, topics you delete in Foliole are not imported again automatically.

## [sources.external-folders] External folders
<!-- platforms: all -->
<!-- keywords: view without importing, reference folder, read-only, outside documents -->
<!-- related: rule.live-files -->

Browse and search folders outside the library without turning their contents into topics.

- **Where**: on a computer, [[ui:settings.category.externalSearch.label]] in settings, or right-click [[ui:desktop.externalLibrary.rootTitle]] in the sidebar and choose [[ui:desktop.externalLibrary.menu.settings]] to go there. For the first folder, the sidebar also offers [[ui:desktop.externalLibrary.menu.connectFolder]] under [[ui:desktop.externalLibrary.rootTitle]] until you have clicked it once. On the phone, [[ui:companion.directory.section.external]] in the directory shows connected sources; new folders cannot be connected there.
- Shows Markdown and TXT files only, as a read-only preview.
- To clear out files you do not want, right-click a document in the list and choose [[ui:desktop.externalLibrary.menu.trashFile]], or press Delete. After you confirm, the original file goes to the system Trash or Recycle Bin. This works only on the computer the folder is connected on.
- To study a document, choose [[ui:desktop.externalLibrary.preview.importToFoliole]] and a topic is created in the library.
- On Windows, folders above a connected folder may not be renamable or movable. Quit Foliole completely first if you need to.

**Questions**

- **How is this different from importing?** External files cannot be edited here and are not scheduled for reading or review. Only imported ones are topics in the library.

## [sources.local-markdown] Open Markdown files on the computer
<!-- platforms: desktop -->
<!-- keywords: md editor, default app, edit file directly, double-click file, opened files, clear list -->
<!-- related: rule.live-files -->

Open Markdown files on disk to read and edit them without importing.

- **Where**: [[ui:desktop.command.openFile]] in the left toolbar. Settings → [[ui:settings.category.general.label]] → [[ui:settings.markdownAssociation.title]] explains how to make Foliole the default app.
- Changes are saved to the original file. If another app changed it at the same time, choose [[ui:desktop.externalLibrary.localFile.saveMine]] or [[ui:desktop.externalLibrary.localFile.reload]].
- Opened files stay listed under [[ui:desktop.externalLibrary.rootTitle]] in the sidebar. [[ui:desktop.externalLibrary.menu.removeFromList]] and [[ui:desktop.externalLibrary.menu.clearList]] in the right-click menu do not delete the files.
- TXT files can be opened too.

## [sources.feed-reading] Reading in Feed
<!-- platforms: all -->
<!-- status: preview -->
<!-- keywords: rss reader, subscribed articles, news, unread, old articles removed, feed shortcuts, mark as read -->
<!-- related: rule.feed-kept -->

Read the articles you subscribe to in one place and save the ones worth studying. Read state and progress sync between devices.

- **Where**: Feed in the left toolbar on a computer, in the bottom bar or directory on the phone.
- [[ui:desktop.feed.save]] puts an article in the Inbox. Highlighting, annotating, or making a cloze in an unsaved article saves it first.
- On a computer, J and K go to the next and previous article, and Shift+J and Shift+K to the next and previous subscription or folder. M marks an article as read or unread, and Shift+M marks the articles below it as read. Press ? for the full list.
- The phone can read, search, save, and mark articles, but not add or manage subscriptions.

**Questions**

- **Are unsaved articles removed?** They stay in the list. Unread and saved articles keep their full text. Read articles older than [[ui:desktop.feed.fetch.retention]] keep only the beginning and are fetched again when opened. Articles without a web page always keep their full text. Unsubscribing removes the unsaved articles of that subscription.

## [sources.feed-subscriptions] Feed subscriptions
<!-- platforms: desktop -->
<!-- keywords: add rss, follow website, opml, migrate subscriptions, no rss, refresh, update -->

Add and organize subscriptions.

- **Where**: [[ui:desktop.feed.add]] and [[ui:desktop.feed.manage]] in Feed.
- Enter a feed address or a website address. If a page has no RSS, preview its list of articles and choose [[ui:desktop.feed.webList.subscribe]].
- Subscriptions can be imported and exported as OPML.
- Each subscription is fetched by one computer, which checks for updates while Foliole is running. For one that belongs to another computer, choose [[ui:desktop.feed.takeOver]].

**Questions**

- **Do subscriptions update while the computer is off?** Only with [[ui:desktop.feed.cloudFetching.title]], which uses your own Cloudflare account. Without it, checking resumes the next time Foliole runs.

## [sources.cloud-fetching] Cloud Fetching
<!-- platforms: desktop -->
<!-- keywords: computer turned off, cloudflare, fetch while offline, server -->

Lets your own Cloudflare service check subscriptions on a schedule, even when the computer is off.

- **Where**: settings → Feed → [[ui:desktop.feed.cloudFetching.title]], on the computer that fetches the subscriptions.
- You need your own Cloudflare account; the free plan is usually enough. Choose [[ui:desktop.feed.cloudFetching.connect]] and authorize it in the browser.
- For subscription addresses with a private token, or sites the cloud cannot reach, choose [[ui:desktop.feed.cloudFetching.localOnly]].
- Articles not collected from the cloud within 365 days are deleted.

**Questions**

- **How do I stop using it?** [[ui:desktop.feed.cloudFetching.disconnect]] only disconnects this computer; the cloud service keeps running. To remove it completely, choose [[ui:desktop.feed.cloudFetching.deleteResources]]. Articles not collected yet are permanently deleted with it.

## [sources.readwise-reader] Readwise Reader
<!-- platforms: desktop -->
<!-- keywords: read later, sync reader, token, resync, import from readwise -->
<!-- related: rule.readwise-sync -->

Connect your Readwise account and bring in what you have in Reader.

- **Where**: Readwise Reader in settings. Copy your Readwise token, choose [[ui:desktop.readwise.api.connection.connect]], check the import rules, and turn it on.
- Choose a destination by content type and by whether there are highlights: the Inbox, the external library ([[ui:desktop.externalLibrary.rootTitle]] in the sidebar), or do not import.
- It syncs automatically while Foliole is running, or use [[ui:desktop.readwise.sync.action]]. With several computers, only one does the importing.
- Get an original PDF later with [[ui:desktop.nodeList.readwisePdf.get]] in the right-click menu of the topic. For EPUBs, use [[ui:desktop.nodeList.menu.useOriginalEpub]].

**Questions**

- **Does syncing again overwrite my edits?** Regular syncing does not change the text or title of imported topics. It only adds new highlights, and deleted topics do not come back by themselves. [[ui:desktop.nodeList.menu.readwiseResync]], which you run yourself, overwrites edits to the text but keeps highlights, clozes, and annotations.

## [sources.readwise-highlights] Readwise highlights
<!-- platforms: desktop -->
<!-- keywords: import highlights, reader notes, book highlights -->
<!-- related: sources.kindle-highlights -->

Highlights and notes made in Reader are imported together with their documents.

- **Where**: the same connection as Readwise Reader in settings. Nothing else to turn on.
- Highlights are placed at their original position in the text where possible.
- New highlights are added when syncing, and existing ones are not repeated.

**Questions**

- **Can I import highlights from other sources?** This connection only brings in highlights that belong to Reader documents. For Kindle, see Kindle highlights below.

## [sources.kindle-highlights] Kindle highlights
<!-- platforms: desktop -->
<!-- keywords: import highlights, kindle, my clippings, clippings.txt, book notes -->

Bring the highlights and notes you made on a Kindle into Foliole, with or without the original book. Both ways use `My Clippings.txt` from the `documents` folder of the Kindle.

- **Many books at once**: choose [[ui:desktop.command.importFiles]] and select `My Clippings.txt`. Select the books you want. Each becomes a topic of its own in the “Kindle” folder, named after the book with “(Kindle)” at the end. You can annotate, cloze and review its highlights right away.
- **Link the original later**: right-click such a topic → [[ui:desktop.kindleLink.action]]. Choose the book, or import its file there, and check how many highlights match. They move to their place in the original together with your notes, clozes and review history. The Kindle topic goes to Trash unless you added something of your own to it.
- **One book that is already in Foliole**: right-click the topic that holds it → [[ui:desktop.highlightImport.action]], or open the topic and use the same command in the command palette. Pick the book for this topic if it is not selected yet, and check how many highlights were found in the text. Nothing is written until you choose to import.
- Highlights are placed where their text is found. The ones not found can still be imported; they go after the others.
- The Kindle keeps the old copy in the file when you adjust a highlight. Where one highlight lies inside another, only the longer one is added.
- In a book split into chapters, use it on the book itself: each highlight goes into the chapter it belongs to. The ones not found go to the end of the book.
- A sentence that occurs more than once is placed by its position on the Kindle. If that does not settle it, it counts as not found.
- It is not offered on PDFs or on single chapters.

**Questions**

- **Can I import again after highlighting more?** Yes. The list then shows only the books with new highlights, and they go where the book's earlier ones are. Only new highlights are added. Existing ones stay as they are, the ones in Trash are skipped, and a note is added only where you have none.
- **Why were many highlights not found?** The text in Foliole may be a different edition from the one on your Kindle, or another book may be selected.
- **Why was my book not linked by itself?** Books with the same title can be different editions, so you choose the original yourself.

## [sources.supermemo] Import from SuperMemo
<!-- platforms: desktop -->
<!-- status: preview -->
<!-- keywords: migrate collection, sm, review history, incremental reading migration, xml -->

Bring over a SuperMemo collection with its structure, priorities, and learning history.

- **Where**: settings → [[ui:settings.category.intake.label]] → [[ui:settings.general.dataMigration.superMemo]], or search for [[ui:desktop.command.importSuperMemo]] in the command palette. First export everything in SuperMemo as XML, up to 128 MiB.
- Also point to the original collection folder to include local images and more learning history.
- Before importing, preview the structure, priority mapping, first due dates, and grade mapping step by step.
- Audio is not imported. Empty elements and unsupported types are skipped and listed.

**Questions**

- **Can I import again after adding more in SuperMemo?** Yes. Choose the earlier batch to update it, with a preview before you confirm. What you moved, deleted, or edited in Foliole takes precedence, and items you have reviewed keep their schedule.

## [sources.updates] Source updates
<!-- platforms: desktop -->
<!-- keywords: original changed, compare versions, accept update, file changed -->
<!-- related: rule.source-updates -->

When an original file changes, you decide whether to use the change.

- **Where**: [[ui:desktop.command.reviewSourceUpdate]] on a topic with an update.
- For a file put into the inbox folder again, choose [[ui:desktop.sourceUpdate.accept]], Dismiss, or [[ui:desktop.sourceUpdate.importAsNew]] after comparing. For a watched folder, choose [[ui:desktop.sourceUpdate.accept]] or Dismiss. Updates never apply by themselves.
- Topics imported from a watched folder or Readwise and then deleted can be restored from Trash.
