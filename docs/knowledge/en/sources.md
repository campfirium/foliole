# Connected source rules

## [rule.source-updates] When an original changes
<!-- platforms: desktop -->
<!-- keywords: file changed on disk, accept update, same file in the inbox folder again, Readwise text changed, no update prompt -->
<!-- related: rule.watched-files, rule.readwise-sync -->

Foliole never replaces a topic's text with a changed original on its own.

- **Watched folder**: the topic shows that its source changed. In the comparison view you can accept the update or dismiss it, also when the topic has highlights or clozes. Accepting replaces the whole text with what the comparison shows; highlight marks added to the file do not become new highlights. Dismissing keeps your text. Either way the notice stays away until the file changes again. It also clears when your text already matches the file.
- **Inbox folder**: when the same file is put there again and its topic has no highlights or clozes yet, you can accept the update, dismiss it, or import it as new. Accepting replaces the whole text and keeps the title. If the topic already has highlights or clozes, the file is imported in the usual way instead.
- **Web page saved with the browser extension**: saving a page already in the library offers Update. Nothing is checked beforehand and nothing is compared: choosing Update replaces the whole text with the page as it is now, including your own edits. Highlights and clozes stay.
- **No notice**: topics from import commands or from an external folder are independent copies. Text changed in Readwise Reader is not reported either.

## [rule.watched-files] How watched folders follow files
<!-- platforms: desktop -->
<!-- keywords: rename file in watched folder, moved note imported twice, switch to delete originals, deleted topic comes back -->
<!-- related: rule.source-updates -->

A watched folder recognizes a file by its path inside the folder.

- A renamed or moved file is imported as new, and the earlier topic stays.
- A topic you deleted is not imported again, even if the file changes. Restoring it reads the file as it is now, so the file must still be there.
- With deleting originals on, files imported earlier and unchanged since are removed too on the next run, not only new ones. They go to the system Trash or Recycle Bin. Files changed since import, and files whose topic you deleted, are left.

## [rule.readwise-sync] What syncing Readwise changes
<!-- platforms: desktop -->
<!-- keywords: edited highlight in Reader, deleted in Reader still in Foliole, archived article, sync frequency, deleted highlight comes back -->
<!-- related: rule.source-updates -->

Syncing only adds. It runs hourly by default, while Foliole is running.

- New documents, highlights, and notes are added. The text and title you have in Foliole stay as they are.
- Editing or deleting a highlight or note in Reader does not change what was already imported.
- Deleting or archiving a document in Reader does not remove its topic.
- A highlight or topic you deleted in Foliole does not come back.

## [rule.live-files] Files opened without importing
<!-- platforms: desktop -->
<!-- keywords: auto save markdown, edited by another program, how fast does an external folder update -->

- A Markdown or TXT file you open directly is written back about a second after you stop typing. When you return to the window it is read again, unless you have unsaved changes; if both sides changed, you choose.
- Documents in external folders cannot be edited in Foliole. On the computer a folder is connected on, a file can be moved to the system trash after confirmation; Topics imported from it stay. Other devices only hold a copy and cannot remove files.
- External folders follow changes on disk, usually at once. Some locations, such as network drives, can take about 15 minutes.

## [rule.feed-kept] What Feed keeps
<!-- platforms: all -->
<!-- status: preview -->
<!-- keywords: only 20 articles after subscribing, author edited article, save an article twice, unsubscribe keeps saved -->

- A new subscription brings in the newest 20 articles. Later checks take up to 50 new ones each; older ones beyond that are not shown later either.
- An article already received is not updated if its author edits it.
- A saved article is an independent topic. It stays when you unsubscribe. Saving something already in the library opens that topic, restoring it from Trash if needed.
