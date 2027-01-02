# Reading, editing, and excerpting

## [reading.position] Reading position
<!-- platforms: all -->
<!-- keywords: resume reading, where I left off, progress, bookmark, continue -->

Foliole remembers how far you have read in each topic and opens it there next time.

- Nothing to set up. Open a topic and you are back where you stopped.
- On a computer, if another device has read further, a prompt appears. Your place changes only when you choose [[ui:desktop.document.readingResume.jump]]. The phone shows the same prompt for PDFs.

## [reading.immersive] Immersive reading
<!-- platforms: desktop -->
<!-- keywords: full screen, focus mode, distraction free, hide sidebars, read only, lock text, accidental edit -->

Hides the rest of the interface and leaves only the text.

- **Where**: run the command [[ui:desktop.command.enterImmersiveReading]]; leave with [[ui:desktop.command.exitImmersiveReading]].
- You can still highlight, annotate, and see the outline.
- Press A, or use the Aide button on the selection toolbar, to open Aide beside the text. Esc closes it. Press ? for all the shortcuts here.
- To edit, press Enter or double-click the text.
- The phone reading page already fills the screen. Tap the text to show or hide the toolbar.

**Questions**

- **Can I lock the text so I do not edit it by accident?** Read in this mode and turn off [[ui:settings.search.editorImmersiveDoubleClick.title]] in settings. Outside it the text is always editable, because incremental reading means trimming and rewriting as you read.

## [reading.mobile-paging] Paged reading and end-of-topic actions on the phone
<!-- platforms: mobile -->
<!-- keywords: tap to turn pages, page turning, finished reading, next chapter, e-reader, review buttons disappear -->

Turn pages by tapping, as in an e-reader, then finish a topic and go straight to the next one.

- **Where**: the ⋯ menu on the reading page → [[ui:companion.reading.font]] → [[ui:companion.reading.mode]], then choose [[ui:companion.reading.mode.paged]].
- Tap the left side for the previous page, the right side for the next, and the middle for the toolbar. The other layout turns to the next page from either side and goes back from the top; switch with [[ui:companion.reading.pageTap]] in settings.
- In a long topic in Flow, the review buttons hide as you read on. They return at the end of the topic or when you tap the text to show the toolbar. Turn on [[ui:companion.reading.alwaysShowReviewActions]] under [[ui:companion.reading.font]] to keep them.
- At the end of a topic in Flow, if the book or imported material has another section, the buttons [[ui:companion.reading.readNextTopic]] and [[ui:companion.reading.dismissNextTopic]] appear.

**Questions**

- **Why do some topics not show these buttons?** They appear only in Flow, in material with several parts, when another part follows.

## [reading.outline] Outline
<!-- platforms: all -->
<!-- keywords: table of contents, headings, chapters, jump to section, structure -->

Lists the headings in the text. Select one to jump to it.

- **Where**: on a computer, [[ui:desktop.rightPanel.outline]] in the right sidebar; on the phone, the outline button at the top of the reading page, or [[ui:companion.reading.outline]] in the ⋯ menu.
- The phone outline also lists the excerpts and items made from the topic. For an excerpt, [[ui:companion.reading.outline.goToPassage]] returns to the original text; tapping an item opens it.
- Text without headings has nothing to list. Bookmarks from the original PDF pages are not shown here.

## [reading.structure-view] Structure View (experimental)
<!-- platforms: desktop -->
<!-- keywords: writing, rearrange, reorder sections, move chapter, cards, storyboard, polish text, rewrite a section, focus on one section -->

Work on a long text with its structure, the text, and Aide side by side.

- **Where**: turn it on under [[ui:settings.experimentalFeatures.title]] in settings. Then open a topic and click [[ui:desktop.command.structureView]] in the left rail, below Feed. Press Esc or click the arrow at the top left to leave.
- Drag the line beside the text or Aide until it is very narrow to close it. Drag it back, or click its icon at the top right, to open it again.
- Chapters and sections come from the headings. The text stays one ordinary topic.
- [[ui:desktop.structureView.size]] sets how many columns there are, how much text each section shows, and the text size. Sections keep about the same width when the window changes.
- Hold Option (Alt on Windows) to number every chapter and section.
- Drag a section, a subsection, or a whole chapter to move it. Everything below it moves along, and heading levels adjust.
- Click a section to edit it in place, and press Esc or click elsewhere to finish; the text beside it goes to the same section. Click in the text to edit there instead, or press Tab to go between the two at the same words; in a list, Tab still indents. Click a chapter title to change it.
- Text before the first section has no title, so its first line is empty. Click that line to give it one; it then becomes a section.
- To polish a section elsewhere, choose [[ui:desktop.structureView.copy]] on it, then [[ui:desktop.structureView.pasteReplace]] with the new version.
- Aide receives the section you are on. Replace that section with a reply using [[ui:desktop.structureView.replace.confirm]] below the reply.
- [[ui:desktop.structureView.focus]] hides the rest of the text while you write.
- Every change can be undone.

**Questions**

- **What happens to my highlights and clozes?** They are not shown here, but they stay with their text when you move it.

## [reading.find] Find in a topic
<!-- platforms: all -->
<!-- keywords: find text, search within page, search this document, ctrl f -->

Finds text in the current topic only and steps through the matches.

- **Where**: on a computer, the command [[ui:desktop.command.findInTopic]]; on the phone, [[ui:companion.reading.find]] in the ⋯ menu of the reading page.
- PDFs on a computer have their own find box. The original PDF pages on the phone cannot be searched; switch to the text version first.

## [reading.epub] EPUB reading
<!-- platforms: all -->
<!-- keywords: ebook, book, chapters, footnote links -->

An imported book is split into topics by chapter and read one chapter at a time.

- **Where**: choose how to read the EPUB when importing it, then open the chapters under the book.
- The table of contents and internal links work and jump to the matching chapter.
- If a linked chapter has been deleted, Foliole says it cannot be found.

## [reading.pdf] PDF reading
<!-- platforms: all -->
<!-- keywords: original pages, scanned document, zoom, rotate, page number, ocr -->

Shows a PDF in its original layout, with page navigation, zoom, and rotation.

- **Where**: on a computer, open a PDF topic to see its toolbar, which also has find and [[ui:desktop.pdf.zoom.fitWidth]]. On the phone, tap [[ui:companion.reading.openPdf]] in the text version and [[ui:companion.reading.info.text]] to go back.
- On a computer, turn on [[ui:desktop.pdf.zoom.expandWidth]] in the toolbar to let the reading area grow with the page as you zoom in. [[ui:desktop.pdf.topBars.autoHide]] leaves more room for the page.
- The reader does not show the bookmarks stored in a PDF. Use the page number or find instead. On the phone, a library search result can open the matching page.
- Text cannot be selected in a scan without a text layer. Foliole does not do text recognition (OCR).

**Questions**

- **The original PDF will not open on my phone?** Android needs a recent system WebView. Update it and try again; the text version still works.

## [reading.pdf-excerpt] PDF highlights and region excerpts
<!-- platforms: desktop -->
<!-- keywords: highlight pdf, screenshot excerpt, select a chart, scanned page, crop figure -->

Highlight directly on the original PDF pages, or select a region and save it as an image excerpt.

- **Where**: select text and choose [[ui:desktop.pdf.selection.highlight]]; annotation and cloze are there too. For a region, use [[ui:desktop.pdf.imageExcerpt.mode]] in the toolbar.
- [[ui:desktop.pdf.imageExcerpt.ordinary.title]] needs Alt (Option on Mac) held while dragging. [[ui:desktop.pdf.imageExcerpt.quick.title]] starts with a plain drag.
- A region excerpt is an image, so it also works on scans. Like any excerpt it is scheduled for reading again and can be annotated.
- On the phone, original PDF pages cannot be highlighted or excerpted; do it in the text version.

## [reading.highlight] Highlights and excerpts
<!-- platforms: all -->
<!-- keywords: mark text, underline, extract, clip passage, remove highlight -->

Highlighting marks the original text and also creates an excerpt, a separate topic you can read again later.

- **Where**: select text and choose [[ui:desktop.pdf.selection.highlight]].
- A highlight and its excerpt belong together. [[ui:desktop.highlightToolbar.close]] moves the excerpt, with everything made from it, to Trash. Deleting the excerpt removes the mark.
- Drag either end of a highlight to change its range. The excerpt text follows unless you have edited it yourself.
- Editing an excerpt does not change the original. When you edit the original, the mark moves with it, but existing excerpts are not rewritten.

**Questions**

- **Can I remove just the yellow mark and keep the excerpt?** No. Closing the highlight deletes its excerpt. If it was a mistake, undo it or restore the excerpt from Trash.

## [reading.annotation] Annotations
<!-- platforms: all -->
<!-- keywords: comment, write thoughts, margin remark, add a note to text -->

Write your own thoughts about a passage.

- **Where**: select text, then use [[ui:desktop.command.annotateSelection]] on a computer or [[ui:companion.selection.addAnnotation]] on the phone. For an existing highlight, select it and choose to add an annotation.
- The annotation is saved in the excerpt together with the passage, so you see both when reading it again.
- Closing the highlight deletes its annotation too.
- Change the symbol in front of annotation lines with [[ui:settings.search.editorHighlightPrefix.title]].

## [reading.text-cloze] Text cloze
<!-- platforms: all -->
<!-- keywords: fill in the blank, make a question, flashcard, hide a word, test myself -->
<!-- related: rule.kinds, rule.edit-source, rule.cloze-count -->

Hides key words in a passage to make a fill-in-the-blank item.

- **Where**: select the text to hide and choose [[ui:companion.selection.cloze]].
- The question is the whole text as it is at that moment, with the selected part replaced by [...]. The original stays unchanged apart from a mark.
- Later edits to the original do not change the question. Delete the item if you no longer want it.
- For a long text, Foliole warns: [[ui:desktop.clozeGuard.title]]. It is better to excerpt a short passage first, but [[ui:desktop.clozeGuard.cloze]] also works. Adjust the warning with the [[ui:settings.editor.clozeGuard.section]] setting.

**Questions**

- **I fixed a typo in the original but the question still has it?** Questions are not updated automatically. Edit the item directly.

## [reading.image-cloze] Image cloze
<!-- platforms: all -->
<!-- keywords: image occlusion, hide part of a picture, anatomy, map, diagram -->
<!-- related: rule.cloze-count -->

Covers parts of an image to make an item you answer by looking at the picture.

- **Where**: on a computer, drag over the areas to cover on an image in the text and confirm with the check mark. On the phone, tap the image, choose [[ui:companion.imageCloze.modeCloze]], and draw the boxes.
- The image must already be saved on the device.
- Later you can [[ui:desktop.editor.image.editCloze]] or [[ui:desktop.editor.image.removeImageCloze]].

## [reading.formula-cloze] Formula cloze
<!-- platforms: all -->
<!-- keywords: math, equation, hide a term, latex, chemistry, whole formula -->

Covers part of a formula to test yourself.

- **Where**: on a computer, drag over the part to hide in the rendered formula. On the phone, tap the formula, choose [[ui:companion.formulaCloze.title]], draw boxes on the full-screen view, and tap [[ui:companion.formulaCloze.confirm]].
- On the phone, each box makes one item.

**Questions**

- **Should I cover the whole formula?** It is better to leave part of it as a cue, for example by covering only one side of the equation. Recalling all of it at once makes the item harder than it needs to be. On a computer, you can add your own explanation in the answer section of the item.

## [reading.table] Marking text in tables
<!-- platforms: all -->
<!-- keywords: highlight in table, cell, enlarge table, wide table -->

Text in tables can also be highlighted, annotated, and turned into clozes.

- **Where**: select text inside a cell. For a wide table, use [[ui:desktop.editorPreview.openTable]].
- A selection must stay within one cell.
- The table preview on a computer can only add or remove highlights; annotate and cloze in the text itself. The phone preview supports pinch zoom and allows annotations and clozes too.

## [reading.image-view] Image preview, focus, and crop
<!-- platforms: all -->
<!-- keywords: enlarge image, zoom picture, dim surroundings, trim margins -->

Enlarge an image, or have it emphasize or show only the part you care about.

- **Where**: on a computer, choose [[ui:desktop.editorPreview.openImage]] on the image, drag a box, then choose focus or crop. On the phone, tap the image to open the [[ui:companion.imageCloze.mode]] and choose [[ui:companion.imageCloze.modeFocus]] or [[ui:companion.imageCloze.modeCrop]].
- Focus dims everything outside the box. Crop shows only the box.
- The original image is not changed. Use [[ui:desktop.editor.image.removeCrop]] or [[ui:desktop.editor.image.removeFocus]] to undo it. On a computer you can also use [[ui:desktop.editor.image.returnToOriginal]].
- Works only with images saved on the device.

## [reading.image-excerpt] Excerpt part of an image
<!-- platforms: desktop -->
<!-- keywords: cut out part of an image, annotate a picture, image region -->

Select a region of an image and save it with an annotation as a separate excerpt.

- **Where**: choose [[ui:desktop.editorPreview.openImage]], drag a box, select the annotation button, and write the annotation.
- The excerpt is created only once you write an annotation. A box alone is not saved.
- Not available on the phone.

## [reading.send-to-app] Send to another app
<!-- platforms: all -->
<!-- keywords: read aloud, text to speech, open in browser, share, copy whole text -->

Hand the current topic to another app, for example to have a browser read it aloud or to share it with a friend.

- **Where**: on a computer, send the topic from the right-click menu of the text; choose the target app in [[ui:settings.category.webLookup.label]] → [[ui:settings.webLookup.articleTarget]] in settings. On the phone, use [[ui:companion.reading.shareArticle]] or [[ui:companion.reading.copyArticle]] in the ⋯ menu of the reading page.
- Targets on a computer are the installed browsers, or any other app you pick.
- What is sent is a copy. Changes made elsewhere do not come back to Foliole.

## [reading.link-preview] Link preview
<!-- platforms: desktop -->
<!-- keywords: open web link, popup window, floating window, peek at page -->

Opens web links from the text in a small floating window, so you do not leave what you are reading.

- **Where**: click a link. Ctrl-click (Command-click on Mac) or middle-click opens it in the system browser instead.
- In the window you can go back and forward, or choose [[ui:desktop.linkPanels.openInBrowser]].
- [[ui:desktop.linkPanels.readerView]] shows only the main text. You can also save the page to the Inbox.

## [reading.markdown-edit] Markdown editing
<!-- platforms: all -->
<!-- keywords: edit text, fix typo, source mode, remote images, bold, italic, cursor, stop bold, type after bold -->

The text can be edited at any time and supports Markdown.

- **Where**: on a computer, type directly in the text; the menu has [[ui:desktop.document.switchToSource]]. On the phone, tap the edit button for [[ui:companion.reading.editContent]] and finish with [[ui:companion.reading.doneEditing]].
- On the phone, [[ui:desktop.document.switchToSource]] is in the ⋯ menu while you are editing.
- Formatting markers such as `**` stay hidden. At the edge of bold, italic, strikethrough, or highlighted text, the foot of the cursor shows whether what you type goes inside or outside the formatting. Press the left or right arrow key to switch.
- Editing does not change excerpts and items already made from the text.
- If you delete a highlighted passage, its excerpt remains.
- On a computer, [[ui:settings.search.editorRemoteImages.title]] is on by default. It keeps a copy of web images so they remain visible if the website disappears.

## [reading.insert-image] Insert an image
<!-- platforms: all -->
<!-- keywords: paste screenshot, add photo, image size, resize picture -->

Puts an image into the text.

- **Where**: on a computer, copy an image and paste it. On the phone, start editing and choose [[ui:desktop.editor.insertImage]] or [[ui:desktop.editor.pasteClipboardImage]] in the ⋯ menu.
- On a computer, drag the handle at the edge of an image to change its width.
- Images over 32 MB cannot be inserted.

## [reading.frontmatter] Document properties (frontmatter)
<!-- platforms: all -->
<!-- keywords: metadata, author, source url, publish date, yaml, properties -->

A block above the text with details such as author, source, and date.

- **Where**: at the top of any topic that has this information. Expand it to see every field. On the phone, start editing before changing it.
- On a computer, choose which fields are shown by default in the [[ui:settings.search.editorFrontmatter.title]] setting.

## [reading.clean-formatting] Clean formatting
<!-- platforms: desktop -->
<!-- keywords: messy layout, extra blank lines, indentation, find and replace, bulk replace -->

Tidies messy formatting in imported text in one go.

- **Where**: [[ui:desktop.command.configureCleanFormatting]] in the right-click menu of the text or the menu at the top right.
- Includes [[ui:desktop.formatCleanup.removeIndentation]] and [[ui:desktop.formatCleanup.collapseBlankLines]]; add [[ui:desktop.formatCleanup.customRules]] for find and replace.
- Check the result with [[ui:desktop.formatCleanup.preview]], then choose [[ui:desktop.formatCleanup.clean]].

## [reading.repair-table] Repair a table
<!-- platforms: desktop -->
<!-- keywords: broken table, table not rendering, misaligned columns, pipes -->

Fixes a malformed Markdown table that does not display as a table.

- **Where**: put the cursor in the broken table, right-click, and choose [[ui:desktop.webLookup.repairTable]].
- It repairs one table at a time. Check afterwards that the columns line up with their content.

## [reading.compare-draft] Compare with a draft
<!-- platforms: desktop -->
<!-- keywords: revised version, rewrite, diff, side by side, proofread result -->

Paste a version revised elsewhere and compare it side by side with the current text.

- **Where**: [[ui:desktop.command.compareWithDraft]] in the menu at the top right, then [[ui:desktop.sourceUpdate.manualOption]].
- Afterwards choose [[ui:desktop.sourceUpdate.setAsBody]], or keep both with [[ui:desktop.sourceUpdate.manual.saveAsTopic]].
- The pasted draft is kept only for a while. It is not a permanent archive.

## [reading.alternative-body] Alternative text versions
<!-- platforms: all -->
<!-- keywords: sync conflict, other version, lost edit, merged library, two versions -->
<!-- related: rule.sync-conflict -->

When two devices edit the same topic, or a merged library has different text, the version that was not used is kept for you to choose from.

- **Where**: on a computer, the [[ui:desktop.sourceUpdate.alternative.title]] button at the top of the topic. On the phone, [[ui:companion.reading.alternative.open]] at the top.
- Choose [[ui:desktop.sourceUpdate.setAsBody]] to use it. If you do not need it, choose [[ui:desktop.sourceUpdate.alternative.remove]] on a computer or [[ui:companion.reading.alternative.dismiss]] on the phone.
- Up to 3 versions are kept per topic, for 30 days each. After that they are gone, so handle important ones in time.
