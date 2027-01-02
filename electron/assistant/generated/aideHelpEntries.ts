// Generated from docs/help/en and docs/knowledge/en by `npm run help:generate`. Do not edit.
import type { AideHelpEntry } from '../aideHelpSearch.js';

export const AIDE_HELP_ENTRIES: readonly AideHelpEntry[] = [
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.position",
    "keywords": "resume reading, where I left off, progress, bookmark, continue",
    "platforms": "all",
    "text": "Foliole remembers how far you have read in each topic and opens it there next time.\n\n- Nothing to set up. Open a topic and you are back where you stopped.\n- On a computer, if another device has read further, a prompt appears. Your place changes only when you choose [[ui:desktop.document.readingResume.jump]]. The phone shows the same prompt for PDFs.",
    "title": "Reading position"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.immersive",
    "keywords": "full screen, focus mode, distraction free, hide sidebars, read only, lock text, accidental edit",
    "platforms": "desktop",
    "text": "Hides the rest of the interface and leaves only the text.\n\n- **Where**: run the command [[ui:desktop.command.enterImmersiveReading]]; leave with [[ui:desktop.command.exitImmersiveReading]].\n- You can still highlight, annotate, and see the outline.\n- Press A, or use the Aide button on the selection toolbar, to open Aide beside the text. Esc closes it. Press ? for all the shortcuts here.\n- To edit, press Enter or double-click the text.\n- The phone reading page already fills the screen. Tap the text to show or hide the toolbar.\n\n**Questions**\n\n- **Can I lock the text so I do not edit it by accident?** Read in this mode and turn off [[ui:settings.search.editorImmersiveDoubleClick.title]] in settings. Outside it the text is always editable, because incremental reading means trimming and rewriting as you read.",
    "title": "Immersive reading"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.mobile-paging",
    "keywords": "tap to turn pages, page turning, finished reading, next chapter, e-reader, review buttons disappear",
    "platforms": "mobile",
    "text": "Turn pages by tapping, as in an e-reader, then finish a topic and go straight to the next one.\n\n- **Where**: the ⋯ menu on the reading page → [[ui:companion.reading.font]] → [[ui:companion.reading.mode]], then choose [[ui:companion.reading.mode.paged]].\n- Tap the left side for the previous page, the right side for the next, and the middle for the toolbar. The other layout turns to the next page from either side and goes back from the top; switch with [[ui:companion.reading.pageTap]] in settings.\n- In a long topic in Flow, the review buttons hide as you read on. They return at the end of the topic or when you tap the text to show the toolbar. Turn on [[ui:companion.reading.alwaysShowReviewActions]] under [[ui:companion.reading.font]] to keep them.\n- At the end of a topic in Flow, if the book or imported material has another section, the buttons [[ui:companion.reading.readNextTopic]] and [[ui:companion.reading.dismissNextTopic]] appear.\n\n**Questions**\n\n- **Why do some topics not show these buttons?** They appear only in Flow, in material with several parts, when another part follows.",
    "title": "Paged reading and end-of-topic actions on the phone"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.outline",
    "keywords": "table of contents, headings, chapters, jump to section, structure",
    "platforms": "all",
    "text": "Lists the headings in the text. Select one to jump to it.\n\n- **Where**: on a computer, [[ui:desktop.rightPanel.outline]] in the right sidebar; on the phone, the outline button at the top of the reading page, or [[ui:companion.reading.outline]] in the ⋯ menu.\n- The phone outline also lists the excerpts and items made from the topic. For an excerpt, [[ui:companion.reading.outline.goToPassage]] returns to the original text; tapping an item opens it.\n- Text without headings has nothing to list. Bookmarks from the original PDF pages are not shown here.",
    "title": "Outline"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.structure-view",
    "keywords": "writing, rearrange, reorder sections, move chapter, cards, storyboard, polish text, rewrite a section, focus on one section",
    "platforms": "desktop",
    "text": "Work on a long text with its structure, the text, and Aide side by side.\n\n- **Where**: turn it on under [[ui:settings.experimentalFeatures.title]] in settings. Then open a topic and click [[ui:desktop.command.structureView]] in the left rail, below Feed. Press Esc or click the arrow at the top left to leave.\n- Drag the line beside the text or Aide until it is very narrow to close it. Drag it back, or click its icon at the top right, to open it again.\n- Chapters and sections come from the headings. The text stays one ordinary topic.\n- [[ui:desktop.structureView.size]] sets how many columns there are, how much text each section shows, and the text size. Sections keep about the same width when the window changes.\n- Hold Option (Alt on Windows) to number every chapter and section.\n- Drag a section, a subsection, or a whole chapter to move it. Everything below it moves along, and heading levels adjust.\n- Click a section to edit it in place, and press Esc or click elsewhere to finish; the text beside it goes to the same section. Click in the text to edit there instead, or press Tab to go between the two at the same words; in a list, Tab still indents. Click a chapter title to change it.\n- Text before the first section has no title, so its first line is empty. Click that line to give it one; it then becomes a section.\n- To polish a section elsewhere, choose [[ui:desktop.structureView.copy]] on it, then [[ui:desktop.structureView.pasteReplace]] with the new version.\n- Aide receives the section you are on. Replace that section with a reply using [[ui:desktop.structureView.replace.confirm]] below the reply.\n- [[ui:desktop.structureView.focus]] hides the rest of the text while you write.\n- Every change can be undone.\n\n**Questions**\n\n- **What happens to my highlights and clozes?** They are not shown here, but they stay with their text when you move it.",
    "title": "Structure View (experimental)"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.find",
    "keywords": "find text, search within page, search this document, ctrl f",
    "platforms": "all",
    "text": "Finds text in the current topic only and steps through the matches.\n\n- **Where**: on a computer, the command [[ui:desktop.command.findInTopic]]; on the phone, [[ui:companion.reading.find]] in the ⋯ menu of the reading page.\n- PDFs on a computer have their own find box. The original PDF pages on the phone cannot be searched; switch to the text version first.",
    "title": "Find in a topic"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.epub",
    "keywords": "ebook, book, chapters, footnote links",
    "platforms": "all",
    "text": "An imported book is split into topics by chapter and read one chapter at a time.\n\n- **Where**: choose how to read the EPUB when importing it, then open the chapters under the book.\n- The table of contents and internal links work and jump to the matching chapter.\n- If a linked chapter has been deleted, Foliole says it cannot be found.",
    "title": "EPUB reading"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.pdf",
    "keywords": "original pages, scanned document, zoom, rotate, page number, ocr",
    "platforms": "all",
    "text": "Shows a PDF in its original layout, with page navigation, zoom, and rotation.\n\n- **Where**: on a computer, open a PDF topic to see its toolbar, which also has find and [[ui:desktop.pdf.zoom.fitWidth]]. On the phone, tap [[ui:companion.reading.openPdf]] in the text version and [[ui:companion.reading.info.text]] to go back.\n- On a computer, turn on [[ui:desktop.pdf.zoom.expandWidth]] in the toolbar to let the reading area grow with the page as you zoom in. [[ui:desktop.pdf.topBars.autoHide]] leaves more room for the page.\n- The reader does not show the bookmarks stored in a PDF. Use the page number or find instead. On the phone, a library search result can open the matching page.\n- Text cannot be selected in a scan without a text layer. Foliole does not do text recognition (OCR).\n\n**Questions**\n\n- **The original PDF will not open on my phone?** Android needs a recent system WebView. Update it and try again; the text version still works.",
    "title": "PDF reading"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.pdf-excerpt",
    "keywords": "highlight pdf, screenshot excerpt, select a chart, scanned page, crop figure",
    "platforms": "desktop",
    "text": "Highlight directly on the original PDF pages, or select a region and save it as an image excerpt.\n\n- **Where**: select text and choose [[ui:desktop.pdf.selection.highlight]]; annotation and cloze are there too. For a region, use [[ui:desktop.pdf.imageExcerpt.mode]] in the toolbar.\n- [[ui:desktop.pdf.imageExcerpt.ordinary.title]] needs Alt (Option on Mac) held while dragging. [[ui:desktop.pdf.imageExcerpt.quick.title]] starts with a plain drag.\n- A region excerpt is an image, so it also works on scans. Like any excerpt it is scheduled for reading again and can be annotated.\n- On the phone, original PDF pages cannot be highlighted or excerpted; do it in the text version.",
    "title": "PDF highlights and region excerpts"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.highlight",
    "keywords": "mark text, underline, extract, clip passage, remove highlight",
    "platforms": "all",
    "text": "Highlighting marks the original text and also creates an excerpt, a separate topic you can read again later.\n\n- **Where**: select text and choose [[ui:desktop.pdf.selection.highlight]].\n- A highlight and its excerpt belong together. [[ui:desktop.highlightToolbar.close]] moves the excerpt, with everything made from it, to Trash. Deleting the excerpt removes the mark.\n- Drag either end of a highlight to change its range. The excerpt text follows unless you have edited it yourself.\n- Editing an excerpt does not change the original. When you edit the original, the mark moves with it, but existing excerpts are not rewritten.\n\n**Questions**\n\n- **Can I remove just the yellow mark and keep the excerpt?** No. Closing the highlight deletes its excerpt. If it was a mistake, undo it or restore the excerpt from Trash.",
    "title": "Highlights and excerpts"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.annotation",
    "keywords": "comment, write thoughts, margin remark, add a note to text",
    "platforms": "all",
    "text": "Write your own thoughts about a passage.\n\n- **Where**: select text, then use [[ui:desktop.command.annotateSelection]] on a computer or [[ui:companion.selection.addAnnotation]] on the phone. For an existing highlight, select it and choose to add an annotation.\n- The annotation is saved in the excerpt together with the passage, so you see both when reading it again.\n- Closing the highlight deletes its annotation too.\n- Change the symbol in front of annotation lines with [[ui:settings.search.editorHighlightPrefix.title]].",
    "title": "Annotations"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.text-cloze",
    "keywords": "fill in the blank, make a question, flashcard, hide a word, test myself",
    "platforms": "all",
    "related": [
      "rule.kinds",
      "rule.edit-source",
      "rule.cloze-count"
    ],
    "text": "Hides key words in a passage to make a fill-in-the-blank item.\n\n- **Where**: select the text to hide and choose [[ui:companion.selection.cloze]].\n- The question is the whole text as it is at that moment, with the selected part replaced by [...]. The original stays unchanged apart from a mark.\n- Later edits to the original do not change the question. Delete the item if you no longer want it.\n- For a long text, Foliole warns: [[ui:desktop.clozeGuard.title]]. It is better to excerpt a short passage first, but [[ui:desktop.clozeGuard.cloze]] also works. Adjust the warning with the [[ui:settings.editor.clozeGuard.section]] setting.\n\n**Questions**\n\n- **I fixed a typo in the original but the question still has it?** Questions are not updated automatically. Edit the item directly.",
    "title": "Text cloze"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.image-cloze",
    "keywords": "image occlusion, hide part of a picture, anatomy, map, diagram",
    "platforms": "all",
    "related": [
      "rule.cloze-count"
    ],
    "text": "Covers parts of an image to make an item you answer by looking at the picture.\n\n- **Where**: on a computer, drag over the areas to cover on an image in the text and confirm with the check mark. On the phone, tap the image, choose [[ui:companion.imageCloze.modeCloze]], and draw the boxes.\n- The image must already be saved on the device.\n- Later you can [[ui:desktop.editor.image.editCloze]] or [[ui:desktop.editor.image.removeImageCloze]].",
    "title": "Image cloze"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.formula-cloze",
    "keywords": "math, equation, hide a term, latex, chemistry, whole formula",
    "platforms": "all",
    "text": "Covers part of a formula to test yourself.\n\n- **Where**: on a computer, drag over the part to hide in the rendered formula. On the phone, tap the formula, choose [[ui:companion.formulaCloze.title]], draw boxes on the full-screen view, and tap [[ui:companion.formulaCloze.confirm]].\n- On the phone, each box makes one item.\n\n**Questions**\n\n- **Should I cover the whole formula?** It is better to leave part of it as a cue, for example by covering only one side of the equation. Recalling all of it at once makes the item harder than it needs to be. On a computer, you can add your own explanation in the answer section of the item.",
    "title": "Formula cloze"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.table",
    "keywords": "highlight in table, cell, enlarge table, wide table",
    "platforms": "all",
    "text": "Text in tables can also be highlighted, annotated, and turned into clozes.\n\n- **Where**: select text inside a cell. For a wide table, use [[ui:desktop.editorPreview.openTable]].\n- A selection must stay within one cell.\n- The table preview on a computer can only add or remove highlights; annotate and cloze in the text itself. The phone preview supports pinch zoom and allows annotations and clozes too.",
    "title": "Marking text in tables"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.image-view",
    "keywords": "enlarge image, zoom picture, dim surroundings, trim margins",
    "platforms": "all",
    "text": "Enlarge an image, or have it emphasize or show only the part you care about.\n\n- **Where**: on a computer, choose [[ui:desktop.editorPreview.openImage]] on the image, drag a box, then choose focus or crop. On the phone, tap the image to open the [[ui:companion.imageCloze.mode]] and choose [[ui:companion.imageCloze.modeFocus]] or [[ui:companion.imageCloze.modeCrop]].\n- Focus dims everything outside the box. Crop shows only the box.\n- The original image is not changed. Use [[ui:desktop.editor.image.removeCrop]] or [[ui:desktop.editor.image.removeFocus]] to undo it. On a computer you can also use [[ui:desktop.editor.image.returnToOriginal]].\n- Works only with images saved on the device.",
    "title": "Image preview, focus, and crop"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.image-excerpt",
    "keywords": "cut out part of an image, annotate a picture, image region",
    "platforms": "desktop",
    "text": "Select a region of an image and save it with an annotation as a separate excerpt.\n\n- **Where**: choose [[ui:desktop.editorPreview.openImage]], drag a box, select the annotation button, and write the annotation.\n- The excerpt is created only once you write an annotation. A box alone is not saved.\n- Not available on the phone.",
    "title": "Excerpt part of an image"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.send-to-app",
    "keywords": "read aloud, text to speech, open in browser, share, copy whole text",
    "platforms": "all",
    "text": "Hand the current topic to another app, for example to have a browser read it aloud or to share it with a friend.\n\n- **Where**: on a computer, send the topic from the right-click menu of the text; choose the target app in [[ui:settings.category.webLookup.label]] → [[ui:settings.webLookup.articleTarget]] in settings. On the phone, use [[ui:companion.reading.shareArticle]] or [[ui:companion.reading.copyArticle]] in the ⋯ menu of the reading page.\n- Targets on a computer are the installed browsers, or any other app you pick.\n- What is sent is a copy. Changes made elsewhere do not come back to Foliole.",
    "title": "Send to another app"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.link-preview",
    "keywords": "open web link, popup window, floating window, peek at page",
    "platforms": "desktop",
    "text": "Opens web links from the text in a small floating window, so you do not leave what you are reading.\n\n- **Where**: click a link. Ctrl-click (Command-click on Mac) or middle-click opens it in the system browser instead.\n- In the window you can go back and forward, or choose [[ui:desktop.linkPanels.openInBrowser]].\n- [[ui:desktop.linkPanels.readerView]] shows only the main text. You can also save the page to the Inbox.",
    "title": "Link preview"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.markdown-edit",
    "keywords": "edit text, fix typo, source mode, remote images, bold, italic, cursor, stop bold, type after bold",
    "platforms": "all",
    "text": "The text can be edited at any time and supports Markdown.\n\n- **Where**: on a computer, type directly in the text; the menu has [[ui:desktop.document.switchToSource]]. On the phone, tap the edit button for [[ui:companion.reading.editContent]] and finish with [[ui:companion.reading.doneEditing]].\n- On the phone, [[ui:desktop.document.switchToSource]] is in the ⋯ menu while you are editing.\n- Formatting markers such as `**` stay hidden. At the edge of bold, italic, strikethrough, or highlighted text, the foot of the cursor shows whether what you type goes inside or outside the formatting. Press the left or right arrow key to switch.\n- Editing does not change excerpts and items already made from the text.\n- If you delete a highlighted passage, its excerpt remains.\n- On a computer, [[ui:settings.search.editorRemoteImages.title]] is on by default. It keeps a copy of web images so they remain visible if the website disappears.",
    "title": "Markdown editing"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.insert-image",
    "keywords": "paste screenshot, add photo, image size, resize picture",
    "platforms": "all",
    "text": "Puts an image into the text.\n\n- **Where**: on a computer, copy an image and paste it. On the phone, start editing and choose [[ui:desktop.editor.insertImage]] or [[ui:desktop.editor.pasteClipboardImage]] in the ⋯ menu.\n- On a computer, drag the handle at the edge of an image to change its width.\n- Images over 32 MB cannot be inserted.",
    "title": "Insert an image"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.frontmatter",
    "keywords": "metadata, author, source url, publish date, yaml, properties",
    "platforms": "all",
    "text": "A block above the text with details such as author, source, and date.\n\n- **Where**: at the top of any topic that has this information. Expand it to see every field. On the phone, start editing before changing it.\n- On a computer, choose which fields are shown by default in the [[ui:settings.search.editorFrontmatter.title]] setting.",
    "title": "Document properties (frontmatter)"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.clean-formatting",
    "keywords": "messy layout, extra blank lines, indentation, find and replace, bulk replace",
    "platforms": "desktop",
    "text": "Tidies messy formatting in imported text in one go.\n\n- **Where**: [[ui:desktop.command.configureCleanFormatting]] in the right-click menu of the text or the menu at the top right.\n- Includes [[ui:desktop.formatCleanup.removeIndentation]] and [[ui:desktop.formatCleanup.collapseBlankLines]]; add [[ui:desktop.formatCleanup.customRules]] for find and replace.\n- Check the result with [[ui:desktop.formatCleanup.preview]], then choose [[ui:desktop.formatCleanup.clean]].",
    "title": "Clean formatting"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.repair-table",
    "keywords": "broken table, table not rendering, misaligned columns, pipes",
    "platforms": "desktop",
    "text": "Fixes a malformed Markdown table that does not display as a table.\n\n- **Where**: put the cursor in the broken table, right-click, and choose [[ui:desktop.webLookup.repairTable]].\n- It repairs one table at a time. Check afterwards that the columns line up with their content.",
    "title": "Repair a table"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.compare-draft",
    "keywords": "revised version, rewrite, diff, side by side, proofread result",
    "platforms": "desktop",
    "text": "Paste a version revised elsewhere and compare it side by side with the current text.\n\n- **Where**: [[ui:desktop.command.compareWithDraft]] in the menu at the top right, then [[ui:desktop.sourceUpdate.manualOption]].\n- Afterwards choose [[ui:desktop.sourceUpdate.setAsBody]], or keep both with [[ui:desktop.sourceUpdate.manual.saveAsTopic]].\n- The pasted draft is kept only for a while. It is not a permanent archive.",
    "title": "Compare with a draft"
  },
  {
    "group": "Reading, editing, and excerpting",
    "id": "reading.alternative-body",
    "keywords": "sync conflict, other version, lost edit, merged library, two versions",
    "platforms": "all",
    "related": [
      "rule.sync-conflict"
    ],
    "text": "When two devices edit the same topic, or a merged library has different text, the version that was not used is kept for you to choose from.\n\n- **Where**: on a computer, the [[ui:desktop.sourceUpdate.alternative.title]] button at the top of the topic. On the phone, [[ui:companion.reading.alternative.open]] at the top.\n- Choose [[ui:desktop.sourceUpdate.setAsBody]] to use it. If you do not need it, choose [[ui:desktop.sourceUpdate.alternative.remove]] on a computer or [[ui:companion.reading.alternative.dismiss]] on the phone.\n- Up to 3 versions are kept per topic, for 30 days each. After that they are gone, so handle important ones in time.",
    "title": "Alternative text versions"
  },
  {
    "group": "Flow and review",
    "id": "flow.daily-practice",
    "keywords": "incremental reading, method, workflow, daily routine, getting started, how to learn, why it works, spaced repetition, active recall",
    "platforms": "all",
    "related": [
      "rule.queue",
      "rule.kinds"
    ],
    "text": "Read many things a little at a time, and turn what matters into questions that come back for review.\n\n- Import what you want to read, highlight the passages worth keeping, and turn their key points into cloze items.\n- Each day, open Flow and work through what it brings: articles, excerpts, and items, mixed together.\n- Make a real attempt to recall each item before showing the answer. Reading can be looser: a chapter, a paragraph, or skip it for now.\n- When time is short, switch to [[ui:desktop.reviewSession.mode.reviewFirst]] and only review items.\n\n**Questions**\n\n- **Why does this work?** Recalling an answer strengthens memory more than seeing it again, and reviews help most around the time you begin to forget. Mixing materials and spreading them over several days, with sleep in between, also tends to work better than finishing one thing in a single sitting.",
    "title": "Learning with Foliole day by day"
  },
  {
    "group": "Flow and review",
    "id": "flow.flow",
    "keywords": "study, what to do today, review queue, start reviewing, backlog, queue clear, overdue",
    "platforms": "all",
    "related": [
      "rule.flow",
      "rule.queue"
    ],
    "text": "Presents the topics to read and the items to review in order, so you do not have to decide what comes next.\n\n- **Where**: the left toolbar on a computer, the bottom bar on the phone.\n- Read a topic, then choose when to see it again. For an item, recall first, then show the answer and grade it.\n- Stop at any time and continue later.\n\n**Questions**\n\n- **Does Queue clear mean everything is finished?** It means the Queue, the part of today's Flow with an end, is done. Other topics, and those you chose Soon for, can still follow; stop whenever you like.\n- **What if a lot has piled up?** You do not need to clear it all at once. Higher priority tends to come first, so do as much as your time allows.",
    "title": "Flow"
  },
  {
    "group": "Flow and review",
    "id": "flow.reading-schedule",
    "keywords": "finished reading, read again, not now, stop showing, difference between later and read, custom interval",
    "platforms": "all",
    "related": [
      "rule.reading-interval",
      "rule.soon"
    ],
    "text": "After reading a topic, decide when it comes back.\n\n- **Where**: the action bar while reading a topic in Flow.\n- **Soon**: not now. It returns later the same day, after the rest of the list.\n- **Later**: you read part of it and want to continue after a somewhat shorter interval.\n- **Read**: you read part of it and want to continue after the normal interval. It does not mean \"finished\"; the topic will appear again.\n- **Dismiss**: you are done with it or no longer want to read it. It stops appearing automatically.\n\n**Questions**\n\n- **Why do Later and Read give the same interval?** The first time you handle a topic, both use the same initial interval. From the second time on, Later is shorter than Read.\n- **Can Later always wait a fixed number of days?** Yes. Enter the days in the [[ui:settings.review.later.title]] setting.",
    "title": "Reading schedule (Soon, Later, Read, Dismiss)"
  },
  {
    "group": "Flow and review",
    "id": "flow.grading",
    "keywords": "score, rating, remember, forgot, again hard good easy, repeats immediately, undo grade",
    "platforms": "all",
    "related": [
      "rule.item-grading"
    ],
    "text": "After seeing the answer, grade how hard it was to recall. Foliole schedules the next review from that.\n\n- **Where**: the action bar in Flow once the answer is shown.\n- [[ui:desktop.reviewActions.grade.again]]: you could not recall the answer.\n- [[ui:desktop.reviewActions.grade.hard]]: you recalled it, with effort.\n- [[ui:desktop.reviewActions.grade.good]]: you recalled it.\n- [[ui:desktop.reviewActions.grade.easy]]: the answer was obvious.\n\nGrade only how well you recalled it before seeing the answer. Do not choose by how soon you want to see it again.\n\n**Questions**\n\n- **I chose Again and the same item came straight back?** That is normal when it is due again very soon: it repeats when nothing else is due. If you recall it this time, grade it accordingly.\n- **I chose Again and the item did not come back today?** A well-known item can be scheduled days later even after Again.\n- **I chose the wrong grade?** Use [[ui:desktop.command.undo]] and grade it again. On the phone, the undo button is at the top of the item page.",
    "title": "Grading items"
  },
  {
    "group": "Flow and review",
    "id": "flow.mode",
    "keywords": "only review, only reading, no review today, mode resets",
    "platforms": "all",
    "text": "Choose what Flow gives you: [[ui:desktop.reviewSession.mode.recommended]] (recommended), [[ui:desktop.reviewSession.mode.reviewFirst]], or [[ui:desktop.reviewSession.mode.readingOnly]].\n\n- **Where**: the mode button in the Flow action bar on a computer; the ⋯ menu in Flow on the phone.\n- [[ui:desktop.reviewSession.mode.reviewFirst]] gives items only and does not continue with topics when they are done. To read, switch back to [[ui:desktop.reviewSession.mode.recommended]].\n- [[ui:desktop.reviewSession.mode.readingOnly]] gives topics only, for times when you do not want to review.\n\n**Questions**\n\n- **Why did the mode change back the next day?** On a computer the other two modes are temporary, and a new day returns to [[ui:desktop.reviewSession.mode.recommended]]. The phone keeps the mode you chose.",
    "title": "Flow mode"
  },
  {
    "group": "Flow and review",
    "id": "flow.dive-session",
    "keywords": "study one subject, focus on one topic, study one folder, limit flow",
    "platforms": "all",
    "text": "Study only the material in one Dive and leave the rest alone for now.\n\n- **Where**: the menu of the Dive → [[ui:desktop.nodeList.dive.startFlow]].\n- Due material in the Dive comes first. After that you can go on to its unread material.\n- It stops at the end of each part, where you can continue, switch to another Dive, or return to the whole library.\n\n**Questions**\n\n- **Can I study just a folder or a Virtual?** Not directly. Add the folder to a Dive, or convert the Virtual to a Dive, and start from there.",
    "title": "Flow within a Dive"
  },
  {
    "group": "Flow and review",
    "id": "flow.priority",
    "keywords": "importance, what comes first, P0, order, enforce priority",
    "platforms": "all",
    "related": [
      "rule.priority"
    ],
    "text": "Decides what comes first among due material, from P0 to P9. A smaller number means higher priority.\n\n- **Where**: the menu of the material or folder → [[ui:desktop.nodeReview.title]].\n- Due P0 topics always come before other topics, and due P0 items before other items. P1 to P9 are mixed: smaller numbers come up more often, but larger ones still get a turn.\n- Material without its own setting uses the priority of the topic or folder above it. Set priorities mainly on folders rather than one by one.\n- Turn on [[ui:desktop.nodeReview.priority.enforce]] for a folder to apply its priority to everything inside. Priorities set on the material itself are kept but not used meanwhile. If an inner folder also has it on, the one closest to the material wins.\n\n**Questions**\n\n- **Are ten levels enough for thousands of topics?** Usually, because even a large library tends to have only a few dozen folders to set. Finer values are hard to tell apart consistently and take effort to maintain, while changing little about what you see each day.",
    "title": "Priority"
  },
  {
    "group": "Flow and review",
    "id": "flow.postpone",
    "keywords": "delay, push back, read in a few weeks, snooze",
    "platforms": "all",
    "related": [
      "rule.postpone"
    ],
    "text": "Have a topic appear again after a number of days or weeks, for example when the next chapter depends on something you have not learned yet.\n\n- **Where**: the right-click menu of a topic on a computer, also available in Flow. On the phone, long-press a topic while browsing, or use the ⋯ menu of the reading page.\n- Choose a number of weeks or enter the days, counted from now. 0 cancels a postpone.\n- For topics only. Items are scheduled by their grades.\n\n**Questions**\n\n- **How is it different from Later?** Later means you read part of it, and Foliole decides when to continue. With Postpone you choose the time yourself. Flow on the phone has only Later.",
    "title": "Postpone a topic"
  },
  {
    "group": "Flow and review",
    "id": "flow.dismiss-relearn",
    "keywords": "ignore, stop showing, stop appearing, finish reading, reset progress, start over, bring back dismissed, resume ignored topic reading",
    "platforms": "all",
    "related": [
      "rule.item-stop",
      "rule.relearn"
    ],
    "text": "Dismiss stops a topic from appearing automatically. Relearn clears its progress and starts over.\n\n- **Where**: the menu of the topic. Dismiss is also in the Flow action bar.\n- Dismiss does not delete the topic. It stays where it is and can be opened at any time. Excerpts and items made from it keep appearing.\n- [[ui:desktop.nodeList.menu.dismissTopic]] in the menu also stops the sections and excerpts under it, while items continue to be reviewed. The phone also has [[ui:companion.workspace.dismissEntireTopic]], which starts from the outermost book or article.\n- Relearn works for topics and items and does not affect material made from them.\n- Items cannot be dismissed. To stop one from appearing, move it to Trash.\n\n**Questions**\n\n- **How do I continue reading something I dismissed?** Right after a mistake, just undo. Later, find the topic and choose [[ui:desktop.nodeList.menu.relearn]] in its menu, on a computer or the phone.",
    "title": "Dismiss and Relearn"
  },
  {
    "group": "Flow and review",
    "id": "flow.shelve",
    "keywords": "set aside, pause reading, hide for now, read later, unshelve",
    "platforms": "all",
    "text": "Set material aside for now and continue later from the same progress.\n\n- **Where**: the menu of the topic: [[ui:desktop.nodeList.menu.shelveTopic]] on a computer, [[ui:companion.workspace.shelve]] on the phone.\n- The topic and the topics made from it stop appearing, and each keeps its reading state. Items continue to be reviewed.\n- Excerpts cannot be shelved on their own. On a computer, only outermost topics can be shelved, such as a whole book or article.\n- [[sys:shelved]] under Virtual lists every shelved topic. Unshelve them there.\n\n**Questions**\n\n- **Shelve or Dismiss?** Shelve what you mean to continue later. Dismiss what is finished or no longer interesting.",
    "title": "Shelve"
  },
  {
    "group": "Flow and review",
    "id": "flow.sequential",
    "keywords": "read in order, chapter by chapter, start to finish, series, next chapter does not appear",
    "platforms": "all",
    "related": [
      "rule.sequential-release",
      "rule.queue"
    ],
    "text": "Presents a book or folder one topic at a time in order, for material meant to be read from start to finish.\n\n- **Where**: the menu of a folder, or of a topic directly in a folder such as a book → [[ui:desktop.nodeList.menu.enableSequentialReading]]. You can also choose it when importing an EPUB.\n- Only the first topic appears at the start. Read to the end and choose Read, and the next one appears later in Flow. Dismiss works too.\n- To stay with the same book or folder, use [[ui:companion.reading.readNextTopic]] or [[ui:companion.reading.dismissNextTopic]] at the end of the topic. The next one opens right away.\n- Topics still waiting do not appear in Flow. They return when sequential reading is turned off.\n- Excerpts you make in a book do not wait for their turn. They appear in Flow on their own schedule.\n\n**Questions**\n\n- **I chose Read, so why did the next one not appear?** Choose Read at the end of the topic. In the middle, Read only schedules this topic to be continued.\n- **I used Dismiss and the next one still did not appear?** With sequential reading on a folder, excerpts of the topic that are not finished come first. Use [[ui:desktop.nodeList.menu.dismissTopic]] to stop the topic together with its excerpts.\n- **Why does the Flow list never get shorter?** Finishing a topic makes the next one available right away. It is not part of today's Queue. On a computer, a line in the list on the right marks where the Queue ends, and a small sprout next to the heading means it is clear. You can stop there and continue another day.",
    "title": "Sequential reading"
  },
  {
    "group": "Flow and review",
    "id": "flow.deep-dive",
    "keywords": "exam, test preparation, cram, target date, extra review",
    "platforms": "all",
    "text": "Give a Dive a target date and get extra review before it, for example before an exam.\n\n- **Where**: the menu of the Dive → [[ui:desktop.nodeList.dive.settings]]. Turn it on and set the target date and the number of days to prepare.\n- During the preparation period, finish the Dive's regular work for the day, then choose [[ui:desktop.diveCheckpoint.enterDeep]] to review upcoming items early.\n- You can finish the extra review or stop at any time. You do not have to finish all the material before starting.\n- The target date itself still counts. It ends automatically afterwards; set a new date to continue.\n\n**Questions**\n\n- **Why do I not see the option to start?** Check that the preparation period has begun and that the mode is not [[ui:desktop.reviewSession.mode.readingOnly]]. If you are at [[ui:desktop.nodeList.dive.initialDone]], choose [[ui:desktop.diveCheckpoint.continue]] and finish the rest of today's work first.",
    "title": "Deep Dive (experimental)"
  },
  {
    "group": "Flow and review",
    "id": "flow.review-options",
    "keywords": "retention, per folder settings, remember better, short-term steps",
    "platforms": "all",
    "text": "Set review requirements for one folder, topic, or item without affecting anything else.\n\n- **Where**: the menu of the material → [[ui:desktop.nodeReview.title]].\n- **Desired retention**: the share you want to recall when reviewing. A higher value means better memory and more reviews.\n- **Short-term learning steps** (experimental): extra reviews for new items. Use them only for material that needs more practice at the start.\n- Without its own settings, material uses those of the topic or folder above it, then the global ones.",
    "title": "Separate review settings"
  },
  {
    "group": "Flow and review",
    "id": "flow.navigate",
    "keywords": "previous, back to source, see context, undo, parent topic",
    "platforms": "all",
    "text": "While in Flow, visit the material above or next to the current one, or return to what you just saw.\n\n- **Up**: to see the context of an excerpt, go up to the topic it came from. On the phone, tap the path on the page.\n- **Back and forward**: on a computer, move between things you have viewed. This does not undo grades or reading choices. A computer can also go down and sideways in the tree; the phone cannot.\n- **Undo**: go back one step and choose again. On the phone, use [[ui:desktop.command.undo]] in the ⋯ menu or swipe in from the left edge of the screen.",
    "title": "Look back and move around"
  },
  {
    "group": "Flow and review",
    "id": "flow.stats",
    "keywords": "time spent, number of reviews, heatmap, workload, day starts at 4",
    "platforms": "all",
    "text": "See by date how many topics and items you handled, how many are coming due, and how long you spent.\n\n- **Where**: the command [[ui:desktop.command.openReviewCalendar]] on a computer, [[ui:desktop.reviewCalendar.title]] in settings on the phone.\n- A computer totals active time by month. The phone shows the overall active time.\n- For the current Flow only, use the clock icon in the action bar on a computer or the ⋯ menu in Flow on the phone.\n\n**Questions**\n\n- **Why does work after midnight count for the day before?** A new day starts at 4 a.m. by default. You can change this in settings.",
    "title": "Study statistics"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.folder",
    "keywords": "directory, categories, hierarchy, subfolder, difference between folder dive virtual",
    "platforms": "all",
    "text": "Store material in levels. Each piece of material has one fixed place, and folders can contain folders.\n\n- **Where**: the library tree on the left on a computer, the directory on the phone.\n- Open a folder to see what is in it. For the contents of a subfolder, open the subfolder.\n- Deleting a folder moves everything in it to Trash.\n- To bring material together without moving it, use a Dive or a Virtual.\n\n**Questions**\n\n- **What is the difference between a folder, a Dive, and a Virtual?** A folder decides where material is kept, and material is in only one place. Dives and Virtuals only refer to material, so the same material can be in several of them. A Dive is for concentrated reading and study; a Virtual is for collecting and finding.",
    "title": "Folders"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.folder-view",
    "keywords": "table, gallery, list style, custom view, columns, fields, filter",
    "platforms": "desktop",
    "status": "preview",
    "text": "Show the contents of a folder as a list, a table, or tiles with images.\n\n- **Where**: open a folder on a computer and choose [[ui:desktop.folderList.view.new]] or [[ui:desktop.folderList.view.edit]] above the contents.\n- Choose which fields to show, set a [[ui:desktop.folderList.filter]], and save it all as a view.\n- Deleting a view does not delete any material.\n- The phone has no views, only sorting.",
    "title": "Folder views"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.dive",
    "keywords": "collection, project, exam material, group material, study set",
    "platforms": "all",
    "related": [
      "rule.dive-members"
    ],
    "text": "Bring together material from different places to read and study it as one subject. The material stays where it is.\n\n- **Where**: [[ui:desktop.nodeList.dive.create]] on a computer, [[ui:companion.browse.createHere]] in the directory on the phone. To add material, choose [[ui:desktop.nodeList.menu.addToDive]] from its right-click menu on a computer or its menu on the phone.\n- Add whole folders, or topics that sit directly in a folder or at the top level. Sections, excerpts, and items cannot be added on their own. Topics added to such a folder later are included automatically.\n- The same material can be in several Dives.\n- Deleting a Dive deletes only the Dive. The material stays in the library.\n\n**Questions**\n\n- **Can a Dive and a Virtual be converted into each other?** Yes, with [[ui:desktop.nodeList.dive.convertToIndex]] and [[ui:desktop.nodeList.dive.convertToDive]]. A Virtual based on a keyword keeps only what matched at that moment once it becomes a Dive, and no longer collects new material.",
    "title": "Dives"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.index",
    "keywords": "smart folder, saved search, collection, favorites, auto collect, virtual folder, index",
    "platforms": "all",
    "related": [
      "rule.virtual-members"
    ],
    "text": "Collect material in one list without moving it, picked by hand or gathered automatically by keyword.\n\n- **Where**: on a computer, [[ui:desktop.command.createVirtualFolder]], then [[ui:desktop.nodeList.menu.addToVirtualFolder]] on the material. On the phone, create one in the directory, then choose [[ui:companion.index.addSourcePrompt]] on it.\n- Automatic: on a computer, open the root of Virtual, search, and choose [[ui:desktop.virtualSearch.save]]. On the phone, choose [[ui:companion.search.saveAsIndex]] on the search page.\n- An automatic Virtual matches one keyword against titles, text, and document properties, and keeps itself up to date. It leaves out excerpts, clozes, folders, and text inside PDFs.\n- Three are built in: [[sys:published]], [[sys:shelved]], and [[sys:removed]]. The first two list topics published to a website and shelved. On a computer, [[sys:removed]] lists topics imported from a watched folder that you deleted permanently and whose file is still there; choose [[ui:desktop.removed.preview.reimport]] to bring one back. Deleted topics not yet removed permanently are in [[sys:trash]]. On the phone, [[sys:removed]] lists deleted topics.\n\n**Questions**\n\n- **Does deleting a Virtual delete the material?** No, only the Virtual itself.",
    "title": "Virtuals"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.create",
    "keywords": "write my own, new note, make flashcards, question and answer, manual card",
    "platforms": "all",
    "text": "Write something yourself without importing, or make a question and answer directly.\n\n- **Where**: [[ui:desktop.command.createTopic]] and [[ui:desktop.command.createItem]] on a computer. On the phone, open the menu of a folder in the directory and choose [[ui:companion.browse.createHere]].\n- A topic is material you can read and excerpt from.\n- An item has a question and an answer and is used to test yourself in review.",
    "title": "Create topics and items"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.move",
    "keywords": "change folder, multi-select, batch, drag and drop, relocate",
    "platforms": "all",
    "related": [
      "rule.move-inherit"
    ],
    "text": "Move material somewhere else, or handle several pieces at once.\n\n- **Where**: on a computer, right-click and choose [[ui:desktop.nodeList.menu.moveTo]], or drag. On the phone, move from the menu of the material.\n- On a computer, [[ui:desktop.palette.move.executeAndGo]] moves the material and opens the destination.\n- With several selected on a computer, you can move them, add them to a Virtual or Dive, [[ui:desktop.folderList.pick.priority]], [[ui:desktop.folderList.pick.postpone]], shelve them, or move them to Trash.\n- On the phone, choose [[ui:companion.batch.select]] in the menu. The available actions depend on the page; in a folder they are move, add to a Dive, and delete.",
    "title": "Move and organize in bulk"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.sort",
    "keywords": "order, by date, alphabetical, manual order, newest first, hide dismissed, hide shelved, topic focus",
    "platforms": "all",
    "text": "Change the order of a list.\n\n- **Where**: the sort button above the list on a computer, [[ui:companion.browse.sort]] in the list menu on the phone.\n- Sort by date modified, last opened, date imported, or name, or arrange by hand.\n- To leave finished material out of a list, choose [[ui:desktop.nodeList.hideDismissedAndShelvedTopics]] above the topic list on a computer or at the top of a folder on the phone. [[ui:desktop.nodeList.showAllTopics]] brings it back.",
    "title": "Sorting"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.search",
    "keywords": "full text search, find article, cannot find, chinese search, keyword, cjk",
    "platforms": "all",
    "text": "Searches titles and text across the library, including PDF text, external documents, and Feed articles.\n\n- **Where**: [[ui:desktop.command.openWorkspaceSearch]] on a computer; the search field at the top of the directory or browse page on the phone.\n- Results on a computer include material in Trash, listed last. The phone does not search Trash.\n\n**Questions**\n\n- **Search on my computer misses Chinese, Japanese, or Korean text?** In [[ui:settings.category.general.label]] in settings, change [[ui:settings.search.generalSearchEnhancement.title]] to [[ui:settings.general.searchEnhancement.option.cjk]]. It uses more space for search data. The phone needs no setting.",
    "title": "Search the library"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.alias",
    "keywords": "alias, abbreviation, equivalent words, bilingual terms",
    "platforms": "desktop",
    "text": "Define words with the same meaning, so that searching for one also finds the others.\n\n- **Where**: [[ui:settings.category.general.label]] in settings on a computer → [[ui:settings.general.searchAliases.title]] → [[ui:settings.general.searchAliases.openFile]].\n- In the file, put words that should find each other on one line, separated by |.\n- Search on the phone does not use synonyms.",
    "title": "Search synonyms"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.goto",
    "keywords": "quick open, quick switcher, jump to title, find by name",
    "platforms": "desktop",
    "text": "Type a title to go straight to a folder, topic, or item.\n\n- **Where**: [[ui:desktop.command.goToNode]] on a computer.\n- Use it to open something by name. To look inside the text, use [[ui:desktop.command.openWorkspaceSearch]].",
    "title": "Go to"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.history",
    "keywords": "recently opened, recent, just read, pin, reading history",
    "platforms": "all",
    "text": "Find material you recently opened, edited, or pinned.\n\n- **Where**: [[ui:desktop.command.openMaterialHistory]] on a computer.\n- Pinned material comes first, then the last one you edited, then the rest by when it was opened. The panel can be searched.\n- The phone has no history panel. Sort by last opened while browsing instead.",
    "title": "History panel"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.links",
    "keywords": "wiki links, double brackets, internal links, references, graph",
    "platforms": "all",
    "related": [
      "rule.link-rename"
    ],
    "text": "Link to other material from the text, and see what links to the current topic.\n\n- **Where**: put the target title in double square brackets in the text. [[ui:desktop.rightPanel.backlinks]] is in the right sidebar on a computer and in the menu of the reading page on the phone.\n- Select a link to open its target.\n- Backlinks count only this kind of link.\n\n**Questions**\n\n- **What if the linked title does not exist?** On a computer, selecting the link creates a topic with that title. The phone only says it cannot be found.",
    "title": "Links between topics and backlinks"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.foliole-link",
    "keywords": "deep link, open from another app, link address, url to topic",
    "platforms": "all",
    "text": "Create a link to a piece of material that opens it from other apps. An agent can use it too.\n\n- **Where**: [[ui:desktop.command.copyLink]] in the menu of the material.\n- The link works only with the library that contains the material. It is not a public web page.",
    "title": "Foliole links"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.split",
    "keywords": "divide long text, into chapters, separator, one into many",
    "platforms": "desktop",
    "text": "Splits a long topic into several at a separator you choose.\n\n- **Where**: open the topic on a computer and use [[ui:desktop.command.splitTopic]]. You can preview the result before confirming.\n- The default separator is `---`. You can change it.\n- Replace the original topic with the result, or keep it and place the new topics under it.\n- Items, excerpts, and topics in Trash cannot be split.",
    "title": "Split a topic"
  },
  {
    "group": "Organizing and finding",
    "id": "organize.trash",
    "keywords": "deleted by mistake, recover, undelete, delete forever, recycle bin",
    "platforms": "all",
    "related": [
      "rule.trash-scope",
      "rule.trash-restore",
      "rule.permanent-delete"
    ],
    "text": "Deleted material goes here first. It can be restored or deleted permanently.\n\n- **Where**: the left sidebar on a computer, the directory on the phone.\n- On a computer, use [[ui:desktop.nodeList.menu.restore]] or [[ui:desktop.nodeList.menu.deletePermanently]] on a deleted entry, which also acts on what was deleted with it, or [[ui:desktop.nodeList.emptyTrash]]. On the phone, use [[ui:companion.batch.emptyTrash]] or select several.\n- On the phone, if the folder or topic that contained the material is also in Trash, choose [[ui:companion.reading.restorePlacement.path]] or [[ui:companion.reading.restorePlacement.inbox]] when restoring.\n- Permanent deletion cannot be undone. The phone can permanently delete only material that has been synced and is not published.\n- If a deleted topic is published to your website, a computer asks you to unpublish it first. On the phone, go to a computer to unpublish it.",
    "title": "Trash"
  },
  {
    "group": "Workspace",
    "id": "workspace.language",
    "keywords": "change language, chinese, english, translation",
    "platforms": "all",
    "text": "Change the language of the Foliole interface. Follow the system or choose a language such as English, 简体中文, 繁體中文, or 日本語.\n\n- **Where**: [[ui:settings.general.language.row]] in settings → [[ui:settings.category.general.label]] on a computer; settings → [[ui:companion.settings.appearance.title]] on the phone.\n- This changes only the interface. It does not translate your material.",
    "title": "Interface language"
  },
  {
    "group": "Workspace",
    "id": "workspace.custom-copy",
    "keywords": "rename buttons, change wording, rename system folders, relabel",
    "platforms": "desktop",
    "text": "Change the wording of the interface to what you prefer. System folders can be renamed too.\n\n- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.customCopy.row]] → [[ui:settings.customCopy.manage]].\n- Search for the original wording and type the new one. Your changes can be saved with [[ui:settings.customCopy.export]].\n- Changes are kept separately for each interface language and apply only on this computer.\n- Rename system folders such as [[sys:home]], [[sys:inbox]], [[sys:trash]], and [[sys:virtual-root]] directly in the workspace. These names belong to the library; in a sync group, update every device to the new version first.",
    "title": "Custom copy"
  },
  {
    "group": "Workspace",
    "id": "workspace.action-help",
    "keywords": "tooltip, what does this button do, hover explanation, turn off tips",
    "platforms": "desktop",
    "text": "When the pointer rests on a button or menu item, an explanation of what it does appears next to it.\n\n- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.appearance.actionHelp.row]].\n- Turn it off once you know your way around.",
    "title": "Action help"
  },
  {
    "group": "Workspace",
    "id": "workspace.background",
    "keywords": "autostart, tray, menu bar, close window, keep running, quit",
    "platforms": "desktop",
    "text": "Start Foliole when you log in, and keep it running after the window is closed.\n\n- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.general.openAtLogin.title]] and [[ui:settings.general.quitOnClose.title]].\n- While it runs in the background, open it again from the Mac menu bar or the Windows tray.\n- With [[ui:settings.general.quitOnClose.title]] on, global capture, reminders, and background sync stop until Foliole is opened again.\n- The system may block starting at login. Follow the message in settings to allow it in the system settings.",
    "title": "Start at login and run in the background"
  },
  {
    "group": "Workspace",
    "id": "workspace.update",
    "keywords": "new version, upgrade, check for updates, version number, app store, changelog, what's new, release notes",
    "platforms": "desktop",
    "text": "See the current version, and check for and install new ones.\n\n- **Where**: settings → [[ui:settings.category.about.label]].\n- The Windows version from the releases page checks automatically and downloads updates in the background. It updates only after you choose [[ui:settings.about.restartToInstall]].\n- The Mac version is updated through the App Store.\n- [[ui:settings.about.openReleases]] shows all versions.\n- [[ui:settings.about.changelog]] lists what changed in each version. If an update is waiting, it shows what that update brings.\n- Some updates cannot sync with older versions. If the phone version is not out yet, Foliole tells you before installing and can remind you when it is ready.",
    "title": "Updates"
  },
  {
    "group": "Workspace",
    "id": "workspace.guided-sample",
    "keywords": "tutorial, getting started, example library, onboarding, how to begin",
    "platforms": "all",
    "text": "A set of sample material. Read through it and review a few items to learn the basics.\n\n- **Where**: on a computer it appears the first time a new library is opened, and later from [[ui:desktop.command.openGuidedSample]] in the command palette. On the phone it appears the first time you enter Flow, if the library has nothing of your own and is not in a sync group.\n- The samples are ordinary material. Delete them when you no longer want them.",
    "title": "Guided sample"
  },
  {
    "group": "Workspace",
    "id": "workspace.about",
    "keywords": "report a bug, error, contact developer, version number, diagnostics",
    "platforms": "all",
    "text": "See the version, send feedback to the developer, and export a log for troubleshooting.\n\n- **Where**: settings → [[ui:settings.category.about.label]] on a computer. On the phone, [[ui:settings.category.about.label]], [[ui:settings.about.feedback]], and [[ui:supportLog.title]] are on the settings home page.\n- Feedback can include up to 3 images. Leave an email address if you want a reply.\n- If a problem can be repeated, record it: [[ui:supportLog.start]], repeat the problem, [[ui:supportLog.stop]], then [[ui:supportLog.export]]. A recording lasts up to 5 minutes.\n- Logs stay on the device and are not uploaded automatically.",
    "title": "About, feedback, and logs"
  },
  {
    "group": "Workspace",
    "id": "workspace.color-mode",
    "keywords": "dark mode, night mode, black background, highlight color, dark pdf, eye strain",
    "platforms": "all",
    "text": "Switch between light and dark, and adjust the colors of highlights, clozes, and more.\n\n- **Where**: settings → [[ui:settings.category.appearance.label]].\n- [[ui:settings.appearance.colorMode.row]] can be [[ui:settings.appearance.colorMode.light]], [[ui:settings.appearance.colorMode.dark]], or [[ui:settings.appearance.colorMode.system]].\n- [[ui:settings.appearance.colors.section]] has the accent color, [[ui:settings.appearance.highlightColor.title]], [[ui:settings.appearance.clozeColor.title]], and others.\n- [[ui:settings.appearance.dimImages.title]] is available everywhere. [[ui:settings.appearance.pdfDarkMode.title]] is only on a computer: [[ui:settings.appearance.pdfDarkMode.original]], [[ui:settings.appearance.pdfDarkMode.inverted]], or [[ui:settings.appearance.pdfDarkMode.warm]].",
    "title": "Light, dark, and reading colors"
  },
  {
    "group": "Workspace",
    "id": "workspace.palette",
    "keywords": "theme, skin, accent color, background color, palette",
    "platforms": "desktop",
    "text": "Change the colors of the areas of the workspace.\n\n- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.surface.section.title]].\n- [[ui:settings.appearance.surface.automatic]] builds a full set from one main color, [[ui:settings.appearance.surface.random]] offers ready-made ones, and [[ui:settings.appearance.surface.freePalette.title]] lets you color each area yourself.\n- Save the palettes you like and switch back to them from [[ui:settings.appearance.surface.collection]].",
    "title": "Workspace colors"
  },
  {
    "group": "Workspace",
    "id": "workspace.sidebar-layout",
    "keywords": "sidebar disappeared, left sidebar, right sidebar, small window, narrow window",
    "platforms": "desktop",
    "text": "Set how the left and right sidebars behave at different window widths.\n\n- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.sidebarLayout.title]].\n- Tiers are based on how much of the screen width the window takes. Use [[ui:settings.appearance.sidebarLayout.add]] for more.\n- In each tier, the left navigation and the right inspector can each be [[ui:settings.appearance.sidebarLayout.dock]], [[ui:settings.appearance.sidebarLayout.edge]] (shown when the pointer touches the edge), or [[ui:settings.appearance.sidebarLayout.closed]].\n\n**Questions**\n\n- **The sidebar disappeared when I made the window smaller?** The tier for that width hides it. Widen the window or change that tier here.",
    "title": "Sidebar layout"
  },
  {
    "group": "Workspace",
    "id": "workspace.node-icons",
    "keywords": "change icon, list symbols, icon color, svg",
    "platforms": "desktop",
    "text": "Change the icons in front of topics and items in lists, so type and state are easy to tell apart.\n\n- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.icons.node.title]].\n- Set icon and color separately, also for states such as [[ui:settings.icons.node.pending]] and [[ui:settings.icons.node.scheduled]].\n- Search the built-in icons or paste your own SVG.",
    "title": "Material icons"
  },
  {
    "group": "Workspace",
    "id": "workspace.css",
    "keywords": "style, theme code, snippet, customize look",
    "platforms": "all",
    "text": "Change the look of the app with your own CSS snippets, each with its own switch.\n\n- **Where**: settings → [[ui:settings.category.appearance.label]] → [[ui:companion.settings.appearance.css.title]].\n- **Computer**: [[ui:companion.settings.appearance.css.openFolder]], put in `.css` files, then [[ui:companion.settings.appearance.css.reload]] and turn them on.\n- **Phone**: choose [[ui:companion.settings.appearance.css.add]] in the app, enter a name and the CSS, and save. Up to 16 snippets of at most 16 KB each.\n- Only ordinary style rules are supported, and external files cannot be referenced. Snippets in the folder on a computer do not appear on the phone.",
    "title": "Custom CSS"
  },
  {
    "group": "Workspace",
    "id": "workspace.typography",
    "keywords": "text too small, change font, line spacing, page width, side margins, font size",
    "platforms": "all",
    "text": "Adjust the fonts and layout used for reading.\n\n- **Computer**: settings → [[ui:settings.category.typography.label]]. Change [[ui:settings.appearance.textFont.title]], [[ui:settings.appearance.monospaceFont.title]], [[ui:settings.appearance.fontSize.title]], [[ui:settings.appearance.fontWeight.title]], [[ui:settings.appearance.lineHeight.title]], [[ui:settings.appearance.paragraphSpacing.title]], and [[ui:settings.appearance.readingWidth.title]], as well as the font size and line height of the topic list.\n- **Phone**: [[ui:companion.reading.font]] in the menu of the reading page. Change the size, line height, paragraph spacing, margins, font, and text contrast, or use [[ui:companion.reading.font.import]] to import a TTF or OTF file.\n- How far [[ui:settings.appearance.fontWeight.title]] can be adjusted depends on the font.",
    "title": "Fonts and typography"
  },
  {
    "group": "Workspace",
    "id": "workspace.display-scale",
    "keywords": "interface too small, enlarge, high dpi, zoom in, bigger text",
    "platforms": "all",
    "text": "Make everything in the app larger or smaller.\n\n- **Computer**: settings → [[ui:settings.category.appearance.label]] → [[ui:settings.appearance.displayScale.title]]. To enlarge just one pane, click it first, then run [[ui:desktop.command.increasePanelContentSize]] or [[ui:desktop.command.decreasePanelContentSize]] from the command palette.\n- **Phone**: settings → [[ui:companion.settings.appearance.title]] → [[ui:companion.settings.appearance.textScale]].\n- If only the reading text is too small, changing the font size is enough.",
    "title": "Display size and zoom"
  },
  {
    "group": "Workspace",
    "id": "workspace.floating-toolbar",
    "keywords": "popup when selecting text, selection menu, covers text, turn off popup",
    "platforms": "all",
    "text": "Common actions that appear next to selected text or an existing highlight.\n\n- **Where**: settings → [[ui:settings.category.editor.label]] on a computer, settings → [[ui:companion.settings.appearance.title]] on the phone.\n- Turn it off with [[ui:settings.appearance.floatingToolbar.show]], or make it fainter with [[ui:settings.appearance.floatingToolbar.opacity]].",
    "title": "Floating toolbar"
  },
  {
    "group": "Workspace",
    "id": "workspace.scheduling",
    "keywords": "too many reviews, interval, retention, fsrs, algorithm parameters, optimize",
    "platforms": "all",
    "text": "Set the pace at which reviews and reading appear.\n\n- **Where**: settings → [[ui:settings.scheduling.title]] on a computer, settings → [[ui:settings.category.review.label]] on the phone.\n- [[ui:settings.search.reviewRetention.title]]: the share you want to recall when reviewing. A higher value shortens intervals and adds reviews; 80% to 95% is recommended.\n- [[ui:settings.scheduling.intervalTitle]]: even well-known items are not scheduled further ahead than this. Lowering it does not move existing due dates; it applies from the next grade.\n- [[ui:settings.search.reviewMix.title]]: how many items come between topics in Flow when both are due.\n- [[ui:settings.review.optimization]]: adjusts the algorithm to your review history, folder by folder, after about a thousand new reviews. You do not need to do anything.\n\n**Questions**\n\n- **Can I remember just some material better?** Yes. Open [[ui:desktop.nodeReview.title]] in its menu and set its own desired retention.",
    "title": "Scheduling"
  },
  {
    "group": "Workspace",
    "id": "workspace.reminders",
    "keywords": "notification, daily habit, break reminder, alarm, not ringing",
    "platforms": "all",
    "text": "Shows a system notification at a set time or after continuous use.\n\n- **Where**: settings → [[ui:settings.reminders.title]], or [[ui:settings.reminders.createForDive]] in the menu of a Dive.\n- **When**: on a computer, [[ui:settings.reminders.daily]] at a fixed time or after a number of minutes of [[ui:settings.reminders.foreground]]. The phone can also set a single date and time. Leaving the app restarts the [[ui:settings.reminders.foreground]] count.\n- **When you open the notification**: [[ui:settings.reminders.notifyOnly]], [[ui:settings.reminders.openFlow]], or [[ui:settings.reminders.openDiveFlow]].\n- A reminder works only on the device where it was created and needs permission for notifications; Android also needs \"Alarms & reminders\". Reminders cannot be deleted, only turned off. On a computer Foliole must be running, in the background is fine.\n- The two built-in examples are off by default.",
    "title": "Reminders"
  },
  {
    "group": "Workspace",
    "id": "workspace.publish",
    "keywords": "share online, blog, website, wordpress, discourse, cloudflare, unpublish",
    "platforms": "desktop",
    "text": "Publish a topic to your own website, a Discourse forum, or a WordPress blog.\n\n- **Where**: connect first in settings → [[ui:settings.category.publishing.label]]. Then open a topic and choose a publish command from the menu at the top right of the editor or the command palette. Excerpts and items cannot be published directly.\n- **Publish to the site**: hosted in your Cloudflare account. Needs an API token, account ID, and a subdomain. Topics with local images cannot be published for now.\n- **Publish to WordPress**: needs the site address, user name, and an application password (not your login password). Save it as a [[ui:desktop.wordpressPublish.status.draft]] or choose [[ui:desktop.wordpressPublish.confirm]] right away.\n- **Publish to Discourse**: enter the forum address and authorize it. Choose a category when publishing.\n- After editing, publish again to update the same post.\n\n**Questions**\n\n- **How do I take something down?** For your own site, open the topic and choose [[ui:desktop.foliolePublish.unpublish]] at the top. The topic stays in Foliole. Unpublish it before moving it to Trash, too. Posts on WordPress and Discourse must be deleted on those sites.",
    "title": "Publishing"
  },
  {
    "group": "Commands and controls",
    "id": "operations.command-palette",
    "keywords": "find a feature, where is, run command, search actions",
    "platforms": "desktop",
    "text": "Find a feature by name and run it when you do not remember where it is.\n\n- **Where**: the [[ui:desktop.command.openCommandPalette]] button in the left toolbar.\n- Type part of the name to filter.\n- The available commands depend on where you are and what is open.",
    "title": "Command palette"
  },
  {
    "group": "Commands and controls",
    "id": "operations.hotkeys",
    "keywords": "hotkeys, key bindings, change shortcut, conflict, toggle sidebar",
    "platforms": "desktop",
    "text": "Set the keys you prefer for common actions.\n\n- **Where**: settings → [[ui:settings.category.hotkeys.label]].\n- Search by name, or press keys to see what they do now.\n- An action can have a main and a second shortcut. Clear the ones you do not need.\n- Toggling the left, right, or both sidebars is also set here.\n- The page warns you when two actions share the same keys or the keys are taken.",
    "title": "Keyboard shortcuts"
  },
  {
    "group": "Commands and controls",
    "id": "operations.rail",
    "keywords": "side buttons, icon bar, add button, reorder icons",
    "platforms": "desktop",
    "text": "Choose which buttons are in the left toolbar and in what order.\n\n- **Where**: settings → [[ui:settings.category.rail.label]].\n- Turn each button on or off, drag to reorder, or move it between the top and the bottom.\n- Use [[ui:settings.rail.addAction]] to add other features and pick an icon for them.\n- You can restore the defaults at any time.",
    "title": "Left toolbar"
  },
  {
    "group": "Commands and controls",
    "id": "operations.document-menu",
    "keywords": "top right menu, three dots, topic menu, simplify menu",
    "platforms": "desktop",
    "text": "Choose which actions are in the menu at the top right of the editor.\n\n- **Where**: settings → [[ui:settings.category.documentMenu.label]].\n- Turn each action on or off and drag to reorder.\n- Click the line between two actions to add or remove a separator.\n- Use [[ui:settings.rail.addAction]] to add other features. You can also restore the defaults.",
    "title": "Editor menu"
  },
  {
    "group": "Commands and controls",
    "id": "operations.mouse-gestures",
    "keywords": "right-click drag, draw a shape, record gesture, swipe",
    "platforms": "desktop",
    "text": "Hold the right mouse button and draw a shape to run an action without moving to a button.\n\n- **Where**: settings → [[ui:settings.category.mouseGestures.label]]. The switch at the top right turns them on.\n- Then hold the right button and drag in the main window. They do not work in dialogs and menus. A right-click without dragging still opens the right-click menu.\n- [[ui:settings.mouseGestures.bindings.title]] comes with a set of gestures. Assign another command, or choose [[ui:settings.mouseGestures.bindings.unbound]] to disable one.\n- To record your own, search in [[ui:settings.mouseGestures.bindings.title]] for a command that has no gesture, select the plus sign next to it, draw the shape in the box with the right button held, and save. If the shape is taken, you can choose [[ui:settings.mouseGestures.record.replace]].\n- Change how the trail and the direction hint look in [[ui:settings.mouseGestures.display.title]].\n\n**Questions**\n\n- **I found the command, but there is no plus sign?** It already has a gesture. Use [[ui:settings.mouseGestures.bindings.remove]] on a recorded one, or set a built-in one to [[ui:settings.mouseGestures.bindings.unbound]], then record it again.",
    "title": "Mouse gestures"
  },
  {
    "group": "Commands and controls",
    "id": "operations.context-menu",
    "keywords": "dictionary, look up word, translate selection, search engine, add website, chatgpt",
    "platforms": "all",
    "text": "Send selected text straight to a dictionary, a search site, or ChatGPT.\n\n- **Where**: on a computer, right-click selected text; set it up in settings → [[ui:settings.category.webLookup.label]]. On the phone, select text and open the More menu; set it up in settings → [[ui:companion.settings.webLookup.title]].\n- To add a website, choose [[ui:settings.webLookup.add]] and enter a name and link. Search for any word on that site, copy the address of the results page, and replace the word with `{selection}`.\n- The link must be an http or https address and contain `{selection}`. `{title}` stands for the title of the current topic. On a computer, paste the whole address over the existing link.\n- Turn off the ones you do not use.\n- On a computer, you can also reorder the right-click menu and add other features with [[ui:settings.rail.addAction]].",
    "title": "Right-click menu and web lookup"
  },
  {
    "group": "Data",
    "id": "data.storage-location",
    "keywords": "where is my library, move library, data folder, other drive, change folder",
    "platforms": "desktop",
    "text": "Choose the folders for the library, attachments, and the Markdown mirror.\n\n- **Where**: [[ui:settings.category.library.label]] in settings on a computer. Each item under [[ui:settings.library.title]] has [[ui:settings.library.changeLocation]].\n- [[ui:settings.search.libraryHome.title]] holds the database and app data. [[ui:settings.search.libraryAssets.title]] and [[ui:settings.search.libraryMirror.title]] can be set separately.\n- Existing content is moved to the new location.\n- If the main folder you choose already contains a library, Foliole switches to that library after you confirm. The two are not merged, and the old one is not overwritten.\n- The mirror folder must be empty.",
    "title": "Storage locations"
  },
  {
    "group": "Data",
    "id": "data.storage-space",
    "keywords": "disk usage, free up space, compress pdf, replace pdf, delete attachments, compact database",
    "platforms": "all",
    "text": "See how much space attachments take and remove unused ones. A computer can also compress files and compact the database.\n\n- **Where**: [[ui:settings.attachments.title]], in settings → [[ui:settings.category.library.label]] on a computer and in settings on the phone.\n- With [[ui:settings.attachments.automatic]] on, attachments no topic uses are permanently deleted after the number of days you set. Only days on which Foliole was opened count.\n- On a computer, [[ui:settings.attachments.manager.title]] can delete [[ui:settings.attachments.manager.tab.unreferenced]] attachments or [[ui:settings.attachments.manager.compress.start]] PDFs and images that are in use. The files before compression are kept in the \"Foliole Original Files\" folder in Downloads. The phone has no manual cleanup or compression.\n- For a single PDF on a computer, choose [[ui:desktop.pdf.compress.action]] in the right-click menu of the topic and compare the result with the original before applying it. [[ui:desktop.pdf.compress.tier.textOnly]] removes the images and keeps searchable text. After compressing, [[ui:desktop.pdf.replace.action]] in the same menu lets you put back the original or use another file.\n- [[ui:settings.backups.database.action]], in [[ui:settings.category.backups.label]] in settings on a computer, reclaims database space and deletes no material.\n\n**Questions**\n\n- **Can cleanup delete attachments still in use?** Attachments the library still refers to are not deleted. References in backups do not count: if you later restore an old backup, images or PDFs in it may be missing and cannot be recovered.",
    "title": "Attachment and database space"
  },
  {
    "group": "Data",
    "id": "data.clear-mobile",
    "keywords": "reset, erase, start over, delete everything on phone",
    "platforms": "mobile",
    "text": "Permanently deletes the Foliole library and device data on this phone and disconnects it.\n\n- **Where**: [[ui:companion.settings.storage.clear]] under [[ui:companion.settings.section.data]] in settings on the phone.\n- Anything that exists only on this phone and has not been synced is lost. This cannot be undone.\n- Data already on other devices is not affected.\n- To keep a copy, first make a backup under [[ui:companion.settings.storage.databaseBackup]] or make sure syncing is finished.",
    "title": "Clear data on the phone"
  },
  {
    "group": "Data",
    "id": "data.mirror",
    "keywords": "export to md, obsidian, plain text copy, export whole library",
    "platforms": "desktop",
    "text": "Continuously writes the library as a set of Markdown files you can view in other software.\n\n- **Where**: [[ui:settings.search.libraryMirror.title]] in settings → [[ui:settings.category.library.label]] on a computer.\n- It works in one direction, from the library to the folder. Editing mirror files does not change the library, and they may be overwritten or deleted. Files and folders whose names start with a period are left alone.\n- After restoring a backup or moving folders, use [[ui:settings.search.libraryMirrorOutput.title]] or [[ui:settings.search.libraryMirrorLinks.title]] under [[ui:settings.library.mirrorMaintenance.title]].\n- Images and attachments stay in the attachments folder, so copying only the mirror folder leaves them out. The mirror does not replace a backup.",
    "title": "Markdown mirror"
  },
  {
    "group": "Data",
    "id": "data.export",
    "keywords": "save as, get pdf out, save image, download original file, markdown file",
    "platforms": "all",
    "text": "Save a single topic, PDF, or image outside Foliole.\n\n- **Where**: [[ui:desktop.pdf.export.action]] is in the right-click menu of the topic on a computer and in the ⋯ menu of the reading page on the phone. For [[ui:desktop.editor.imageMenu.export]], right-click the image on a computer or long-press it on the phone.\n- On a computer, the command [[ui:desktop.command.exportCurrentTopic]] saves a Markdown file.\n- For EPUBs imported from Readwise, a computer has [[ui:desktop.nodeList.menu.exportOriginalEpub]].\n- The exported PDF is the one Foliole has now. If it was compressed or replaced, you get the processed file.",
    "title": "Export"
  },
  {
    "group": "Data",
    "id": "data.lan-sync",
    "keywords": "sync phone and computer, pair devices, cannot connect, overwrite, merge, wifi, multiple devices",
    "platforms": "all",
    "related": [
      "rule.sync-timing",
      "rule.sync-settings"
    ],
    "text": "Syncs devices on the same network with each other, without a cloud server.\n\n- **Where**: [[ui:settings.category.companionSync.label]] in settings, called [[ui:settings.companionSync.webdav.lanCategory]] on Mac. Choose [[ui:settings.companionSync.group.create]] on one device and [[ui:settings.companionSync.group.find]] on the others to ask to join. Syncing starts after approval. Use [[ui:settings.companionSync.group.syncNow.title]] when needed.\n- When joining, [[ui:syncGroup.join.mode.merge]] keeps both. Material deleted earlier may come back; what Foliole recognizes goes into a \"Merge conflicts\" folder. A computer makes a backup before merging, the phone does not.\n- [[ui:syncGroup.join.mode.useGroup]] replaces what is on this device after asking you to confirm. A computer makes a backup first, the phone does not, so make one there yourself if you want to keep anything.\n- [[ui:syncGroup.join.mode.overwrite]], under [[ui:syncGroup.join.mode.more]], appears only when a computer joins another computer. It replaces the data on every other device in the group, and changes only they had are lost. You must type the name of the sync group to run it.\n- Attachments arrive when you open material that uses them. A computer can use [[ui:settings.companionSync.group.remove]] on other devices, and any device can [[ui:settings.companionSync.group.leave]].\n\n**Questions**\n\n- **Can a device that has not synced for a long time keep going?** After more than 90 days without syncing, its data must first be overwritten with the group's data. Changes on it that were never synced are lost.",
    "title": "Sync on the local network and sync groups"
  },
  {
    "group": "Data",
    "id": "data.webdav",
    "keywords": "cloud drive, remote sync, different network, away from home, nextcloud, encrypted",
    "platforms": "all",
    "related": [
      "rule.sync-webdav",
      "rule.sync-timing"
    ],
    "text": "When the computer and phone are not on the same network, relays encrypted data through your own WebDAV service.\n\n- **Where**: [[ui:settings.companionSync.webdav.category]] in settings on Mac. For now it supports only one Mac with one Android phone. Windows and iPhone are not supported.\n- Finish one sync on the local network first, then [[ui:settings.companionSync.webdav.service]]. On the same network, choose [[ui:settings.companionSync.webdav.connectDevice]] and check that the security code (fingerprint) is the same on both screens.\n- It can be used together with local network sync, which is preferred when the devices can reach each other.\n- Everything is encrypted before upload. The server cannot see text or attachments, but it can see the number, size, and time of files.\n- [[ui:settings.companionSync.webdav.attachments]] can be turned off or limited by size. Skipped attachments can still sync on the local network. WebDAV is only a relay, not a backup.",
    "title": "WebDAV sync"
  },
  {
    "group": "Data",
    "id": "data.backup",
    "keywords": "recover data, restore library, snapshot, new phone, new computer, lost data, missing pdf after restore, damaged library, cannot open library",
    "platforms": "all",
    "related": [
      "rule.backup-kept",
      "rule.backup-phone",
      "rule.backup-contents"
    ],
    "text": "Save a copy of the library and use it to replace the current one when something goes wrong.\n\n- **Where**: [[ui:settings.category.backups.label]] in settings on a computer. Use [[ui:settings.backups.create.title]], view and restore automatic backups, or set [[ui:settings.backups.location.title]], [[ui:settings.backups.extra.title]], and [[ui:settings.backups.rules.title]]. Old backups beyond the rules are moved to the system Trash or Recycle Bin.\n- **Backups on a computer do not include attachments**: keep imported PDFs, images, and external originals separately.\n- Before restoring, a computer saves a safety snapshot. If neither the current library nor the backup is in a sync group, restoring starts at once without asking again.\n- If their sync groups differ, first choose which sync settings to use. If you choose the side with a sync group, also choose between overwriting the whole group now, or pausing sync and restoring only this device. Resuming sync later still overwrites the whole group with this device's data.\n- **Phone**: choose a folder under [[ui:companion.settings.storage.databaseBackup]], then use [[ui:companion.settings.storage.backupNow]] or turn on [[ui:companion.settings.storage.automaticBackup]]. Backups include the attachments on the phone. [[ui:companion.settings.storage.restore]] replaces the library on this phone and clears the backup folder setting, so choose the folder again afterwards to continue automatic backups.\n\n**Questions**\n\n- **Can I go back if I restored the wrong backup on the phone?** Yes, with [[ui:companion.settings.storage.revert]]. Only the latest one is kept; another restore deletes the one before.\n- **Foliole says my library can’t be opened?** On a computer, if the library file is damaged, choose Restore from Backup in that message and pick a backup. The damaged file is kept.\n- **Why are PDFs and images missing after I restored a backup on another computer?** The backup does not contain them. Close Foliole on both computers and copy the contents of the attachments folder to the one on the other computer; files already there can be skipped. The folder is shown in settings → [[ui:settings.category.library.label]]. If you use several computers regularly, use sync instead of moving backups.\n- **Can a backup from a computer be restored on the phone?** No. Use a sync group to bring material to the phone. A phone already in a sync group must leave it before restoring a backup.",
    "title": "Backup and restore"
  },
  {
    "group": "Data",
    "id": "data.merge-library",
    "keywords": "combine two libraries, import from backup, old computer, bring phone data to computer",
    "platforms": "desktop",
    "related": [
      "rule.merge-scope"
    ],
    "text": "Adds the contents of another library or backup to the current library instead of replacing it.\n\n- **Where**: [[ui:settings.backups.merge.title]] in settings → [[ui:settings.category.backups.label]] on a computer. Use [[ui:settings.backups.merge.choose]], then [[ui:settings.backups.merge.run]].\n- Choose a computer library, a computer backup, or a phone backup.\n- New material goes into its own \"Merged material\" folder together with its review history. Settings are not brought over.\n- Existing material is not overwritten. If the other text differs, it is kept as an alternative version. Material you deleted here is not merged back in.\n- Whether two pieces are the same depends on their identity, not on title or text. A file imported separately into both libraries will appear twice.\n- Make a backup before merging.",
    "title": "Merge another library"
  },
  {
    "group": "Data",
    "id": "data.backup-search",
    "keywords": "find deleted text, old version, something I wrote before, look inside backup",
    "platforms": "desktop",
    "text": "Look for lost or earlier content inside backups without restoring them.\n\n- **Where**: [[ui:settings.backups.search.title]] in settings → [[ui:settings.category.backups.label]] on a computer.\n- Searches titles and text. Results can only be previewed and do not change the current library.\n- Content that was in Trash at the time is marked [[ui:settings.backups.search.trashed]].\n- To get something back, copy it from the preview. There is no need to restore the whole backup.",
    "title": "Search backup content"
  },
  {
    "group": "Sources",
    "id": "sources.files",
    "keywords": "ebook, upload document, zip, add book, pdf, epub, html, txt, which format, papers, convert",
    "platforms": "all",
    "text": "Turns TXT, Markdown, HTML, EPUB, and PDF files into topics in the library, including images and formulas.\n\n- **Where**: [[ui:desktop.command.importFiles]] on a computer, also in the left toolbar. On the phone, tap [[ui:companion.capture.title]] and choose [[ui:companion.capture.upload]]. Both accept several files at once.\n- Both can import ZIP files, which suits Markdown or saved web pages packed with their images. Missing images are listed.\n- An EPUB with a table of contents can be imported whole or split by it for sequential reading. Very large files and very long chapters are split automatically.\n\n**Questions**\n\n- **Which format is best for papers?** For arXiv, import the link: text and formulas can then be edited, with no conversion needed. If arXiv has no web version, the PDF is imported. For other papers, choose Markdown or EPUB if you want to edit the text and formulas, and PDF if you want the original pages. Pack Markdown and its images into one ZIP.",
    "title": "Import files"
  },
  {
    "group": "Sources",
    "id": "sources.folder",
    "keywords": "bulk import, whole directory, drop folder, inbox folder, automatic import",
    "platforms": "desktop",
    "related": [
      "rule.import-folders"
    ],
    "text": "Imports the Markdown and HTML files of a whole folder, including its subfolders, into the Inbox. You can also set an inbox folder whose files are imported automatically.\n\n- **Where**: search for [[ui:desktop.command.importFolder]] in the command palette. Set the inbox folder in [[ui:settings.category.intake.label]] in settings.\n- With [[ui:desktop.command.importFolder]], the original files stay where they are.\n- Files in the inbox folder are moved to the system Trash or Recycle Bin once imported; files that fail stay. Images are accepted here too, except HEIC and TIFF.",
    "title": "Import a folder"
  },
  {
    "group": "Sources",
    "id": "sources.clipboard",
    "keywords": "clipboard, copied text, paste url",
    "platforms": "all",
    "text": "Turns what you just copied into a topic.\n\n- **Where**: [[ui:desktop.command.importClipboard]] on a computer, also in the left toolbar. On the phone, tap [[ui:companion.capture.title]], choose [[ui:companion.capture.paste]], then [[ui:companion.capture.save]].\n- A computer accepts text, images, and files.\n- If you copied only a web link, the content of the page is imported.",
    "title": "Paste as a topic"
  },
  {
    "group": "Sources",
    "id": "sources.quick-capture",
    "keywords": "jot down, idea, write a thought, new note, memo",
    "platforms": "all",
    "text": "Type a few lines and save them as a new topic.\n\n- **Where**: on a computer, choose [[ui:settings.capture.sectionTitle]] in the left toolbar and write in the box. On the phone, tap [[ui:companion.capture.title]] and write at [[ui:companion.capture.placeholder]].\n- It goes to the Inbox by default. When you capture from inside a folder on the phone, it is saved in that folder.",
    "title": "Quick capture"
  },
  {
    "group": "Sources",
    "id": "sources.global-clip",
    "keywords": "clip from other apps, system shortcut, save selection, shortcut not working, accessibility",
    "platforms": "desktop",
    "text": "Select something in another app and press a shortcut to save it to the Foliole Inbox.\n\n- **Where**: see and change the shortcut in settings → [[ui:settings.category.intake.label]] → [[ui:settings.capture.sectionTitle]]. Available on Mac and Windows.\n- With nothing selected, the shortcut opens a text box. Write something and save it, enter only a web link to import the article, or press Enter with the box empty to import the clipboard.\n- On Mac, first give Foliole the [[ui:settings.capture.accessibility.title]] in System Settings.\n\n**Questions**\n\n- **Nothing happens when I press the shortcut?** Foliole must be running. On Mac, also check the Accessibility permission. Make sure no other app uses the same shortcut.",
    "title": "Global capture"
  },
  {
    "group": "Sources",
    "id": "sources.share",
    "keywords": "share to foliole, share sheet, save from browser, send to app",
    "platforms": "mobile",
    "text": "Choose share in another phone app and pick Foliole to save the content to the Inbox.\n\n- **Where**: the share sheet of the system.\n- Text and web links can be shared, files and images cannot.\n- Sharing a single web link imports the text of the page. If it cannot be fetched, only the link is saved.\n- On iPhone, shared content enters the library when you open Foliole.",
    "title": "System share"
  },
  {
    "group": "Sources",
    "id": "sources.web-link",
    "keywords": "url, save web page, article, arxiv, paper, only link saved, youtube, video subtitles, transcript",
    "platforms": "all",
    "status": "preview",
    "text": "Give Foliole a link to save the text and images of the page as a topic.\n\n- **Where**: on a computer, copy the link and use [[ui:desktop.command.importClipboard]]. On the phone, share the link to Foliole or paste it in [[ui:companion.capture.title]].\n- A link to an arXiv paper imports the full paper.\n- If the page is already in the library, the existing topic opens instead of a second import. If that topic is in Trash, it is restored first.\n- A link to a YouTube video saves its description and its subtitles, with a time you can select to open the video at that moment. If no subtitles can be read, only the description is saved.\n\n**Questions**\n\n- **Why was only the link saved?** That happens when the page needs a login or verification, cannot be opened, or has no recognizable main text. Copy the text in the browser and paste it instead.",
    "title": "Import a web link"
  },
  {
    "group": "Sources",
    "id": "sources.web-rules",
    "keywords": "wrong content captured, missing text, ads included, css selector, fix capture",
    "platforms": "desktop",
    "status": "preview",
    "text": "When a website is always captured wrongly, tell Foliole which part is the text or title and what to leave out.\n\n- **Where**: [[ui:settings.import.webRules.title]] under [[ui:settings.category.intake.label]] in settings, then [[ui:settings.import.webRules.add]]. Or use [[ui:desktop.webPageRepair.action]] on the affected topic.\n- Rules apply to a site or path and use CSS selectors. Rules for subscribing to article lists on web pages are managed here too.\n- Rules apply only to pages captured from then on. Existing topics do not change.\n- Rules sync to the phone but cannot be edited there.",
    "title": "Web page rules"
  },
  {
    "group": "Sources",
    "id": "sources.clipper",
    "keywords": "browser extension, plugin, chrome, save page, web highlight, copy page as markdown, copy youtube transcript",
    "platforms": "desktop",
    "text": "Save the web page you are viewing to Foliole with a browser extension.\n\n- **Where**: install it from [[ui:settings.import.clipper.title]] under [[ui:settings.category.intake.label]] in settings, then use the extension's icon in the browser.\n- Select a passage first to save it as a highlight in the article at the same time.\n- Foliole must be open on the computer. Allow the extension in Foliole the first time.\n- If the page is already in your library, the extension offers to open it or update it. Updating replaces the article's text with the page as it is now, including any changes you made to it. Highlights stay with their text.\n- In a ChatGPT or Gemini conversation, every message loaded in the page is saved, in order. Scroll up first if earlier messages have not loaded; an ellipsis at the top marks where they are missing.\n- To use a page's text elsewhere, such as in an AI chat, right-click the extension's icon and choose Copy content. It copies the text as Markdown, following your web page rules, and saves nothing. For a YouTube video it copies the transcript. The browser asks once to allow the clipboard.",
    "title": "Browser clipper"
  },
  {
    "group": "Sources",
    "id": "sources.watched-folders",
    "keywords": "auto import, obsidian notes, monitor folder, sync directory",
    "platforms": "desktop",
    "related": [
      "rule.watched-files",
      "rule.source-updates"
    ],
    "text": "Choose a folder, and new documents in it are imported as topics automatically.\n\n- **Where**: [[ui:settings.category.import.label]] in settings. Choose [[ui:desktop.importSource.add]], preview, then turn it on.\n- Only Markdown and HTML are imported, including from subfolders. For TXT, EPUB, and PDF, use the inbox folder or [[ui:desktop.command.importFiles]].\n- Choose whether to [[ui:desktop.readwise.cleanup.keep]] the original files or delete them. When deleting, originals are moved to the system Trash or Recycle Bin after a successful import.\n- A folder belongs to the computer that added it, and that computer does the importing.\n\n**Questions**\n\n- **If I change the original file, does the topic change too?** Not automatically. [[ui:desktop.command.reviewSourceUpdate]] appears on the topic. There you compare the two, then choose [[ui:desktop.sourceUpdate.accept]] or Dismiss.\n- **What if I delete the original or stop watching?** Imported topics stay. Likewise, topics you delete in Foliole are not imported again automatically.",
    "title": "Watched folders"
  },
  {
    "group": "Sources",
    "id": "sources.external-folders",
    "keywords": "view without importing, reference folder, read-only, outside documents",
    "platforms": "all",
    "related": [
      "rule.live-files"
    ],
    "text": "Browse and search folders outside the library without turning their contents into topics.\n\n- **Where**: on a computer, [[ui:settings.category.externalSearch.label]] in settings, or right-click [[ui:desktop.externalLibrary.rootTitle]] in the sidebar and choose [[ui:desktop.externalLibrary.menu.settings]] to go there. For the first folder, the sidebar also offers [[ui:desktop.externalLibrary.menu.connectFolder]] under [[ui:desktop.externalLibrary.rootTitle]] until you have clicked it once. On the phone, [[ui:companion.directory.section.external]] in the directory shows connected sources; new folders cannot be connected there.\n- Shows Markdown and TXT files only, as a read-only preview.\n- To clear out files you do not want, right-click a document in the list and choose [[ui:desktop.externalLibrary.menu.trashFile]], or press Delete. After you confirm, the original file goes to the system Trash or Recycle Bin. This works only on the computer the folder is connected on.\n- To study a document, choose [[ui:desktop.externalLibrary.preview.importToFoliole]] and a topic is created in the library.\n- On Windows, folders above a connected folder may not be renamable or movable. Quit Foliole completely first if you need to.\n\n**Questions**\n\n- **How is this different from importing?** External files cannot be edited here and are not scheduled for reading or review. Only imported ones are topics in the library.",
    "title": "External folders"
  },
  {
    "group": "Sources",
    "id": "sources.local-markdown",
    "keywords": "md editor, default app, edit file directly, double-click file, opened files, clear list",
    "platforms": "desktop",
    "related": [
      "rule.live-files"
    ],
    "text": "Open Markdown files on disk to read and edit them without importing.\n\n- **Where**: [[ui:desktop.command.openFile]] in the left toolbar. Settings → [[ui:settings.category.general.label]] → [[ui:settings.markdownAssociation.title]] explains how to make Foliole the default app.\n- Changes are saved to the original file. If another app changed it at the same time, choose [[ui:desktop.externalLibrary.localFile.saveMine]] or [[ui:desktop.externalLibrary.localFile.reload]].\n- Opened files stay listed under [[ui:desktop.externalLibrary.rootTitle]] in the sidebar. [[ui:desktop.externalLibrary.menu.removeFromList]] and [[ui:desktop.externalLibrary.menu.clearList]] in the right-click menu do not delete the files.\n- TXT files can be opened too.",
    "title": "Open Markdown files on the computer"
  },
  {
    "group": "Sources",
    "id": "sources.feed-reading",
    "keywords": "rss reader, subscribed articles, news, unread, old articles removed, feed shortcuts, mark as read",
    "platforms": "all",
    "related": [
      "rule.feed-kept"
    ],
    "status": "preview",
    "text": "Read the articles you subscribe to in one place and save the ones worth studying. Read state and progress sync between devices.\n\n- **Where**: Feed in the left toolbar on a computer, in the bottom bar or directory on the phone.\n- [[ui:desktop.feed.save]] puts an article in the Inbox. Highlighting, annotating, or making a cloze in an unsaved article saves it first.\n- On a computer, J and K go to the next and previous article, and Shift+J and Shift+K to the next and previous subscription or folder. M marks an article as read or unread, and Shift+M marks the articles below it as read. Press ? for the full list.\n- The phone can read, search, save, and mark articles, but not add or manage subscriptions.\n\n**Questions**\n\n- **Are unsaved articles removed?** They stay in the list. Unread and saved articles keep their full text. Read articles older than [[ui:desktop.feed.fetch.retention]] keep only the beginning and are fetched again when opened. Articles without a web page always keep their full text. Unsubscribing removes the unsaved articles of that subscription.",
    "title": "Reading in Feed"
  },
  {
    "group": "Sources",
    "id": "sources.feed-subscriptions",
    "keywords": "add rss, follow website, opml, migrate subscriptions, no rss, refresh, update",
    "platforms": "desktop",
    "text": "Add and organize subscriptions.\n\n- **Where**: [[ui:desktop.feed.add]] and [[ui:desktop.feed.manage]] in Feed.\n- Enter a feed address or a website address. If a page has no RSS, preview its list of articles and choose [[ui:desktop.feed.webList.subscribe]].\n- Subscriptions can be imported and exported as OPML.\n- Each subscription is fetched by one computer, which checks for updates while Foliole is running. For one that belongs to another computer, choose [[ui:desktop.feed.takeOver]].\n\n**Questions**\n\n- **Do subscriptions update while the computer is off?** Only with [[ui:desktop.feed.cloudFetching.title]], which uses your own Cloudflare account. Without it, checking resumes the next time Foliole runs.",
    "title": "Feed subscriptions"
  },
  {
    "group": "Sources",
    "id": "sources.cloud-fetching",
    "keywords": "computer turned off, cloudflare, fetch while offline, server",
    "platforms": "desktop",
    "text": "Lets your own Cloudflare service check subscriptions on a schedule, even when the computer is off.\n\n- **Where**: settings → Feed → [[ui:desktop.feed.cloudFetching.title]], on the computer that fetches the subscriptions.\n- You need your own Cloudflare account; the free plan is usually enough. Choose [[ui:desktop.feed.cloudFetching.connect]] and authorize it in the browser.\n- For subscription addresses with a private token, or sites the cloud cannot reach, choose [[ui:desktop.feed.cloudFetching.localOnly]].\n- Articles not collected from the cloud within 365 days are deleted.\n\n**Questions**\n\n- **How do I stop using it?** [[ui:desktop.feed.cloudFetching.disconnect]] only disconnects this computer; the cloud service keeps running. To remove it completely, choose [[ui:desktop.feed.cloudFetching.deleteResources]]. Articles not collected yet are permanently deleted with it.",
    "title": "Cloud Fetching"
  },
  {
    "group": "Sources",
    "id": "sources.readwise-reader",
    "keywords": "read later, sync reader, token, resync, import from readwise",
    "platforms": "desktop",
    "related": [
      "rule.readwise-sync"
    ],
    "text": "Connect your Readwise account and bring in what you have in Reader.\n\n- **Where**: Readwise Reader in settings. Copy your Readwise token, choose [[ui:desktop.readwise.api.connection.connect]], check the import rules, and turn it on.\n- Choose a destination by content type and by whether there are highlights: the Inbox, the external library ([[ui:desktop.externalLibrary.rootTitle]] in the sidebar), or do not import.\n- It syncs automatically while Foliole is running, or use [[ui:desktop.readwise.sync.action]]. With several computers, only one does the importing.\n- Get an original PDF later with [[ui:desktop.nodeList.readwisePdf.get]] in the right-click menu of the topic. For EPUBs, use [[ui:desktop.nodeList.menu.useOriginalEpub]].\n\n**Questions**\n\n- **Does syncing again overwrite my edits?** Regular syncing does not change the text or title of imported topics. It only adds new highlights, and deleted topics do not come back by themselves. [[ui:desktop.nodeList.menu.readwiseResync]], which you run yourself, overwrites edits to the text but keeps highlights, clozes, and annotations.",
    "title": "Readwise Reader"
  },
  {
    "group": "Sources",
    "id": "sources.readwise-highlights",
    "keywords": "import highlights, reader notes, book highlights",
    "platforms": "desktop",
    "related": [
      "sources.kindle-highlights"
    ],
    "text": "Highlights and notes made in Reader are imported together with their documents.\n\n- **Where**: the same connection as Readwise Reader in settings. Nothing else to turn on.\n- Highlights are placed at their original position in the text where possible.\n- New highlights are added when syncing, and existing ones are not repeated.\n\n**Questions**\n\n- **Can I import highlights from other sources?** This connection only brings in highlights that belong to Reader documents. For Kindle, see Kindle highlights below.",
    "title": "Readwise highlights"
  },
  {
    "group": "Sources",
    "id": "sources.kindle-highlights",
    "keywords": "import highlights, kindle, my clippings, clippings.txt, book notes",
    "platforms": "desktop",
    "text": "Bring the highlights and notes you made on a Kindle into Foliole, with or without the original book. Both ways use `My Clippings.txt` from the `documents` folder of the Kindle.\n\n- **Many books at once**: choose [[ui:desktop.command.importFiles]] and select `My Clippings.txt`. Select the books you want. Each becomes a topic of its own in the “Kindle” folder, named after the book with “(Kindle)” at the end. You can annotate, cloze and review its highlights right away.\n- **Link the original later**: right-click such a topic → [[ui:desktop.kindleLink.action]]. Choose the book, or import its file there, and check how many highlights match. They move to their place in the original together with your notes, clozes and review history. The Kindle topic goes to Trash unless you added something of your own to it.\n- **One book that is already in Foliole**: right-click the topic that holds it → [[ui:desktop.highlightImport.action]], or open the topic and use the same command in the command palette. Pick the book for this topic if it is not selected yet, and check how many highlights were found in the text. Nothing is written until you choose to import.\n- Highlights are placed where their text is found. The ones not found can still be imported; they go after the others.\n- The Kindle keeps the old copy in the file when you adjust a highlight. Where one highlight lies inside another, only the longer one is added.\n- In a book split into chapters, use it on the book itself: each highlight goes into the chapter it belongs to. The ones not found go to the end of the book.\n- A sentence that occurs more than once is placed by its position on the Kindle. If that does not settle it, it counts as not found.\n- It is not offered on PDFs or on single chapters.\n\n**Questions**\n\n- **Can I import again after highlighting more?** Yes. The list then shows only the books with new highlights, and they go where the book's earlier ones are. Only new highlights are added. Existing ones stay as they are, the ones in Trash are skipped, and a note is added only where you have none.\n- **Why were many highlights not found?** The text in Foliole may be a different edition from the one on your Kindle, or another book may be selected.\n- **Why was my book not linked by itself?** Books with the same title can be different editions, so you choose the original yourself.",
    "title": "Kindle highlights"
  },
  {
    "group": "Sources",
    "id": "sources.supermemo",
    "keywords": "migrate collection, sm, review history, incremental reading migration, xml",
    "platforms": "desktop",
    "status": "preview",
    "text": "Bring over a SuperMemo collection with its structure, priorities, and learning history.\n\n- **Where**: settings → [[ui:settings.category.intake.label]] → [[ui:settings.general.dataMigration.superMemo]], or search for [[ui:desktop.command.importSuperMemo]] in the command palette. First export everything in SuperMemo as XML, up to 128 MiB.\n- Also point to the original collection folder to include local images and more learning history.\n- Before importing, preview the structure, priority mapping, first due dates, and grade mapping step by step.\n- Audio is not imported. Empty elements and unsupported types are skipped and listed.\n\n**Questions**\n\n- **Can I import again after adding more in SuperMemo?** Yes. Choose the earlier batch to update it, with a preview before you confirm. What you moved, deleted, or edited in Foliole takes precedence, and items you have reviewed keep their schedule.",
    "title": "Import from SuperMemo"
  },
  {
    "group": "Sources",
    "id": "sources.updates",
    "keywords": "original changed, compare versions, accept update, file changed",
    "platforms": "desktop",
    "related": [
      "rule.source-updates"
    ],
    "text": "When an original file changes, you decide whether to use the change.\n\n- **Where**: [[ui:desktop.command.reviewSourceUpdate]] on a topic with an update.\n- For a file put into the inbox folder again, choose [[ui:desktop.sourceUpdate.accept]], Dismiss, or [[ui:desktop.sourceUpdate.importAsNew]] after comparing. For a watched folder, choose [[ui:desktop.sourceUpdate.accept]] or Dismiss. Updates never apply by themselves.\n- Topics imported from a watched folder or Readwise and then deleted can be restored from Trash.",
    "title": "Source updates"
  },
  {
    "group": "AI and automation",
    "id": "ai.aide",
    "keywords": "ai assistant, chatgpt, codex, chat, summarize, ask questions, connect",
    "platforms": "desktop",
    "text": "Talk with AI inside the app and have it answer questions and organize content using your material.\n\n- **Where**: Aide in the right sidebar. Choose a model in settings → [[ui:settings.category.general.label]] → [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.models.nav]].\n- **With a ChatGPT plan**: the Mac version includes the Codex it needs. On Windows, install Codex first. Choose [[ui:settings.models.chatgpt.connect]] in the [[ui:settings.models.chatgpt.plan]] row and sign in in the browser. Usage counts toward the Codex allowance of your plan.\n- Without a plan, or to use another service, add a [[ui:settings.models.custom]].\n- In a conversation you can [[ui:desktop.rightPanel.assistant.materialTag.add]] and add images.\n- A conversation started while reading is linked to the open material. This includes the article open in Feed, even if it is not saved to the library.\n- What you write in [[ui:settings.aide.instructions.section]] applies to every reply.\n\n**Questions**\n\n- **It says the Codex used to connect ChatGPT cannot be found?** On Windows, install Codex and choose [[ui:settings.models.chatgpt.retry]].",
    "title": "Aide"
  },
  {
    "group": "AI and automation",
    "id": "ai.permissions",
    "keywords": "privacy, what can ai read, confirm changes, limit tokens, undo ai change",
    "platforms": "desktop",
    "text": "Decide what Aide may read and change, and what is sent along with a question.\n\n- **Where**: [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.permissions.nav]] and [[ui:settings.aideDialog.context.nav]].\n- **Reading**: turn areas on or off, such as [[ui:settings.aideDialog.permissions.read.current.title]], [[ui:settings.aideDialog.permissions.read.folder.title]], and [[ui:settings.aideDialog.permissions.read.trash.title]]. You can also limit how much is read per reply.\n- **Changing**: turn actions on or off, such as [[ui:settings.aideDialog.permissions.write.createExcerpt.title]], [[ui:settings.aideDialog.permissions.write.editContent.title]], and [[ui:settings.aideDialog.permissions.write.moveAndOrder.title]]. Aide cannot do what is turned off.\n- With [[ui:settings.aideDialog.permissions.askBeforeWrite.title]] on, Aide lists the changes first and makes them only after you choose [[ui:desktop.rightPanel.assistant.writeApproval.allow]]. With it off, changes are made right away. By default everything is allowed and confirmation is on.\n- [[ui:settings.aideDialog.context.nav]] decides what is sent automatically for linked material. Turning something off only stops it from being sent automatically; Aide may still read it if the permissions allow.\n\n**Questions**\n\n- **Can I undo a mistake by Aide?** Material moved to Trash can be restored. Other changes, such as edits to text, are written straight into the library, so keep [[ui:settings.aideDialog.permissions.askBeforeWrite.title]] on and check before allowing.",
    "title": "Aide permissions and attached content"
  },
  {
    "group": "AI and automation",
    "id": "ai.skills",
    "keywords": "prompt, saved instructions, template, fixed format, reuse request",
    "platforms": "desktop",
    "text": "Save requests you make often as skills, so you do not have to explain them each time.\n\n- **Where**: just tell Aide, for example \"always summarize articles in this format from now on\".\n- Matching requests use the skill automatically, or you can ask for it by name. The reply shows which skill was used.\n- Ask Aide to list, change, turn off, turn on, or delete skills. Deleted skills go to the system Trash or Recycle Bin.\n- A new skill works from the next reply on.\n- Each skill is a `SKILL.md` file in `Widgets/Foliole Aide/Skills` in the [[ui:settings.search.libraryHome.title]] of the library. Aide only reads this file and does not run scripts in the folder.",
    "title": "Aide skills"
  },
  {
    "group": "AI and automation",
    "id": "ai.custom-model",
    "keywords": "own api key, deepseek, local model, ollama, third-party, openai compatible",
    "platforms": "desktop",
    "text": "Let Aide use other model services with an OpenAI-compatible interface.\n\n- **Where**: [[ui:settings.general.aide.settingsRow]] → [[ui:settings.aideDialog.models.nav]] → [[ui:settings.models.add]].\n- Enter the model name, [[ui:settings.models.header.endpoint]], and [[ui:settings.models.header.key]], and choose [[ui:settings.models.test]]. Once it passes, select the model to use it.\n- The model must be able to call tools; chat-only models do not work, and the test checks this. The service must support the OpenAI Chat Completions interface.\n- The address must use https. Only a service running on this computer may use http.\n- Costs depend on the service you use.\n\n**Questions**\n\n- **Why do I have to enter the key again after changing the address?** The old key is not used for a new address automatically. Enter it again and test.",
    "title": "Custom models"
  },
  {
    "group": "AI and automation",
    "id": "ai.command-line",
    "keywords": "cli, terminal, script, claude code, automation, external tools",
    "platforms": "desktop",
    "text": "Let a terminal, a script, or another AI agent read, create, and organize content in the library.\n\n- **Where**: settings → [[ui:settings.category.general.label]] → [[ui:settings.general.externalAccess.section]] → [[ui:settings.search.aboutCli.title]]. In the Mac App Store version, choose [[ui:settings.about.cli.action.install]] and pick a directory for commands. The Windows installer and Linux packages include it.\n- Then run `foliole --help` in a terminal to see what it can do. Foliole must be open; `foliole open` starts it.\n- It can search and read material, create and edit, move, move to Trash and restore, and manage Virtuals and web page rules.\n- Changes from the command line take effect immediately, without Aide's permissions or confirmation. Use it only with tools you trust.\n- To set schedules and priorities, for example when migrating learning progress, first turn on [[ui:settings.general.agentControl.learningImport]] in the same place.",
    "title": "Command line and agents"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.sync-timing",
    "keywords": "does the phone sync in the background, how often does it sync, not arrived yet, automatic sync",
    "kind": "rule",
    "platforms": "all",
    "text": "Syncing runs while the apps are running. It is not a permanent live connection.\n\n- On the local network the phone syncs on its own when you return to the app, when it has changes, and when the computer reports changes.\n- The phone stops syncing when the app leaves the screen, apart from finishing what it had started.\n- WebDAV sends about 60 seconds after a change and receives when the app starts or returns to the screen. It does not check on a fixed timer, so an app left open may not yet have the other device's latest changes.\n- Attachments arrive when you open material that uses them.",
    "title": "When devices sync"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.sync-webdav",
    "keywords": "only WebDAV, reading schedule over WebDAV, dismissed still shows on other device, reading position away from home, manual order over WebDAV",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.sync-timing"
    ],
    "text": "WebDAV carries the same library content and state as local network sync.\n\n- Carried: topics, items, and folders with their text, title, location, shelving, and deletion; item review grades; alternative versions; Feed; reading schedules (Read, Later, postponed), Dismiss, and reading position; the manual order you set by dragging; the settings that follow you (see Which settings follow you); and attachments as your limits allow.",
    "title": "What WebDAV carries"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.sync-conflict",
    "keywords": "both devices changed the same article, which version wins, no alternative button on a card, lost edit",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.delete-devices"
    ],
    "text": "Title, location, and deletion merge separately, so a change made on only one side is kept. When both sides changed the text of a topic:\n\n1. A version you chose with \"set as body\" wins.\n2. Otherwise the version with more highlights and clozes under it wins.\n3. If that is equal, the longer text wins.\n4. If that is equal too, the later one wins.\n\n- The other text of a topic is kept as an alternative version.\n- Alternative versions exist only for topics. When both sides changed the text of an item or a folder, one is chosen and the other cannot be brought back in the interface.",
    "title": "Edits to the same material on two devices"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.sync-settings",
    "keywords": "settings on phone change too, do preferences sync, backup settings per device, AI key sync",
    "kind": "rule",
    "platforms": "all",
    "text": "Most settings belong to one device.\n\n- Carried with the library: review scheduling, search aliases, names of system entries, folder sorting and views, Readwise sources, Dive destinations, and web page rules.\n- Kept on each device: general app settings, backups, import and publishing settings, and AI keys.",
    "title": "Which settings follow you"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.backup-kept",
    "keywords": "are manual backups deleted, how often automatic backup, keep a backup forever, backup at a set time, retention",
    "kind": "rule",
    "platforms": "desktop",
    "text": "Manual and automatic backups are thinned by the same rules.\n\n- By default Foliole keeps up to 8 hourly, 5 daily, 1 weekly, and 0 monthly backups within 2 GB. The newest one is always kept. Others go to the system Trash or Recycle Bin.\n- To keep one for good, copy it somewhere else.\n- Automatic backups follow the finest level in use (hourly by default), only while Foliole is running. No new file is made if nothing changed. Setting all four levels to 0 stops them. There is no way to pick a time of day.\n- Safety snapshots made before a restore are kept separately, 2 by default.",
    "title": "Which computer backups are kept"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.backup-phone",
    "keywords": "restore phone to three days ago, older phone backup, phone backup history",
    "kind": "rule",
    "platforms": "mobile",
    "related": [
      "rule.backup-contents"
    ],
    "text": "The backup folder on the phone holds one backup of the library, which is overwritten as the library changes.\n\n- With automatic backup on, it is written shortly after changes, while the app is open.\n- You cannot go back a number of days with it. A mistake, including a deletion, is carried into it. Copy the file elsewhere to keep a point in time.",
    "title": "The phone keeps one backup"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.backup-contents",
    "keywords": "are feeds backed up, RSS subscriptions in backup, does backup include images and PDF",
    "kind": "rule",
    "platforms": "all",
    "text": "A backup holds the library: material, history, and settings.\n\n- RSS subscriptions and feed articles you have not saved are kept separately and are in no backup, on the computer or the phone. Articles saved as topics are included.\n- Computer backups leave out attachments. Phone backups include the attachments on the phone.",
    "title": "What a backup does not contain"
  },
  {
    "group": "Sync and backup rules",
    "id": "rule.merge-scope",
    "keywords": "merge keeps reading progress, merge settings subscriptions, merge again",
    "kind": "rule",
    "platforms": "desktop",
    "text": "Merging another library brings in material and review history, with attachments where needed.\n\n- It does not bring reading progress, Dismiss or other reading state, earlier versions, settings, or RSS subscriptions.\n- A different text of the same topic is kept as an alternative version for 30 days, at most 3 per topic.\n- Merging the same source again adds nothing twice.",
    "title": "What merging a library brings in"
  },
  {
    "group": "Flow rules",
    "id": "rule.flow",
    "keywords": "flow list, daily list, session, order, mixing topics and items, different order on another device, two devices, progress sync, never ends",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.queue",
      "rule.due",
      "rule.priority",
      "rule.soon",
      "rule.learning-day"
    ],
    "text": "Flow is one list for the current learning day. It holds the items to review and the topics to read that are due that day. The Queue is the part of it with an end; Flow itself goes on after that end while anything is available.\n\n- The list is made when Flow is first opened in a learning day. A new learning day makes a new list.\n- In [[ui:desktop.reviewSession.mode.recommended]], items and topics are interleaved: by default 5 items, then 1 topic. [[ui:settings.search.reviewMix.title]] changes the ratio. The other two modes give only items or only topics.\n- An item with a short waiting time, for example after Again, is shown when its time comes, ahead of the rest.\n- When material is added, removed, or becomes available during the day, the list is updated. What was already in it keeps its place, and new material joins at the end.\n- After the last entry, Flow goes through the list again for whatever is still available.\n\n**Devices**\n\n- Each device keeps its own list, order, and place in it, so the order can differ between a computer and a phone.\n- With local network sync, what was handled syncs: grades, reading choices, Soon, undo, and the day's totals. Work done on one device does not have to be done again on the other once both have synced.\n\n**Not the same as**\n\n- Queue: only the first part of this list.\n- A Dive: its Flow has parts of its own and covers only the material in that Dive.",
    "title": "How Flow builds and orders the day's list"
  },
  {
    "group": "Flow rules",
    "id": "rule.queue",
    "keywords": "queue clear, cleared, continue after clear, queue contents, end of queue, due topics left, mode switch, clear again after sync, reopened, again, round",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.flow",
      "rule.due",
      "rule.soon",
      "rule.sequential-release"
    ],
    "text": "The Queue is the part of the day's Flow that has an end. It is set when the day's list is made. Passing its end is “Queue clear”; Flow can continue afterwards. It is one part per day, not a series of rounds.\n\n**What is in it**, by the mode in use when the list is made:\n\n- [[ui:desktop.reviewSession.mode.recommended]] with items due: all due items, plus the topics interleaved among them, up to the last due item. Other due topics are still in Flow, but not in the Queue.\n- [[ui:desktop.reviewSession.mode.recommended]] with no items due: all topics available to read.\n- [[ui:desktop.reviewSession.mode.reviewFirst]]: the due items only.\n- [[ui:desktop.reviewSession.mode.readingOnly]]: all topics available to read. This mode has a Queue too.\n\nMaterial that becomes due later the same day is not in the Queue when it is set.\n\n**When it is clear**\n\n- Clear means Flow has moved past the end of that part. It does not mean every topic is read, and due topics can remain.\n- A topic given Soon and an item graded Again move behind and no longer hold the Queue open, however often that happens. Deleted or shelved material drops out.\n- Changing the mode during the day does not set the Queue again. After a change to [[ui:desktop.reviewSession.mode.reviewFirst]], topics left in it are passed over, so it can become clear without them.\n\n**When it stops being clear**\n\n- If new material arrives, for example by sync or import, and belongs in the Queue by the rules above, such as a newly due item, the Queue is open again until that is done. Material already handled does not return because of this.\n- The next topic released by sequential reading does not join that day's Queue.",
    "title": "What the Queue contains and when it is clear"
  },
  {
    "group": "Flow rules",
    "id": "rule.due",
    "keywords": "due time, available today, tomorrow, exact time, not appearing, missing from flow, overdue, new item, one day interval",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.learning-day",
      "rule.reading-interval",
      "rule.queue",
      "rule.sequential-release",
      "rule.new-item"
    ],
    "text": "Due means the material may appear in Flow. It stays due until it is handled; overdue material is not lost.\n\n**Items**\n\n- An interval of one day or longer: due from the start of the learning day it falls on, not at the exact hour.\n- A shorter interval, such as a learning step or Again: due at the exact time.\n- A newly made item is first due on a later learning day, not at once. An item without any schedule, for example after Relearn, is due at once.\n\n**Topics**\n\n- If the scheduled time falls in a later learning day than the last time the topic was handled, it is due from the start of that day. A topic read at 15:00 with a one-day interval is available from the start of the next learning day, 04:00 by default, not only from 15:00.\n- Within the same learning day, it is due at the exact time.\n- A topic never handled is due from its creation.\n\n**What does not appear even when due**\n\n- Material in Trash, and material with no content.\n- Topics that are dismissed, shelved (or inside something shelved), or waiting in sequential reading.\n- Shelving a topic does not stop its items; they are still reviewed.",
    "title": "When an item or topic becomes due"
  },
  {
    "group": "Flow rules",
    "id": "rule.learning-day",
    "keywords": "day boundary, midnight, after midnight, 4 am, 2 am, new day, day starts, late night, tomorrow's items, time zone",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.due",
      "rule.flow",
      "rule.queue"
    ],
    "text": "A learning day runs from the hour in [[ui:settings.search.reviewDayStart.title]] to the same hour the next calendar day. The default is 04:00, local time; any full hour from 0 to 23 can be set.\n\n- Work before that hour belongs to the previous day. At 02:00 it is still yesterday, in Flow and in the statistics.\n- Items and topics scheduled for the next day become available at that hour, not at midnight, so they do not appear at 02:00.\n- A new learning day makes a new Flow list with a new Queue.\n- Waiting times shorter than a day, such as after Again, follow the clock and are not tied to this hour.\n\n**Devices**\n\n- The device that opens the day's Flow first fixes when that day starts and ends, and synced devices share it until it ends. This keeps two devices in different time zones on the same day.",
    "title": "When a learning day starts and ends"
  },
  {
    "group": "Flow rules",
    "id": "rule.priority",
    "keywords": "P0, P1, P5, P9, P0 vs P1, weight, chance, probability, lower priority first, default priority, inherit, enforce, always first",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.flow",
      "rule.reading-interval",
      "rule.queue"
    ],
    "text": "Priority goes from P0 to P9; a smaller number is more important. It orders material that is due. It does not make anything due earlier or later by itself.\n\n- **P0** is absolute: due P0 topics come before all other topics, and due P0 items before all other items.\n- **P1 to P9** are chances, not a fixed order. A smaller number is picked more often, but a P7 can come before a P1. By default P1 is 5 times as likely to be picked as P9. [[ui:settings.search.reviewPriorityWeight.title]] changes this; 1 gives all of them the same chance.\n- Topics and items are ordered separately and then interleaved. In [[ui:desktop.reviewSession.mode.recommended]] a P0 topic therefore waits for its place among the items, and may come after several of them.\n- At the same priority, items more likely to be forgotten come first, and topics from different sources are spread out.\n\n**Where a priority comes from**\n\n- The material's own setting, else the nearest topic or folder above that has one, else [[ui:settings.search.reviewDefaultPriority.title]], P5 unless changed.\n- A folder with [[ui:desktop.nodeReview.priority.enforce]] on overrides the settings of everything inside. The nearest such folder wins.\n\n**Effect on reading intervals**\n\n- For topics, priority also sets how fast the interval grows: higher priority grows more slowly, so the topic returns more often. Item intervals come from grades and do not depend on priority.",
    "title": "How priority decides what comes first"
  },
  {
    "group": "Flow rules",
    "id": "rule.reading-interval",
    "keywords": "reading interval, read again, later vs read, growth factor, initial interval, how many days, next reading, formula, calculation",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.due",
      "rule.priority",
      "rule.soon",
      "rule.sequential-release"
    ],
    "text": "Read and Later both schedule a topic to return after an interval counted from now.\n\n- **First time**: both use [[ui:settings.search.reviewInitialInterval.title]], 1 day by default.\n- **Read, after that**: the previous interval times a growth factor. The factor depends on priority, evenly from 1.1 at P1 to 1.5 at P9, so 1.3 at the default P5; P0 uses the P1 factor. For P5: about 1 day, 1.3 days, 1.7 days, 2.2 days. [[ui:settings.search.reviewIntervalGrowth.title]] changes the range.\n- **Later, after that**: the previous interval times the square root of that factor, about 1.14 at P5. It is somewhat shorter than Read, not a fixed number of days less.\n- Neither gives less than the initial interval.\n- The day a topic returns follows the rules for due topics: it is available from the start of that learning day.\n\n**Exceptions**\n\n- With a number of days in [[ui:settings.review.later.title]], Later always waits that many days, the first time included. It then leaves the interval used by the next Read unchanged. 0 returns to the calculation above.\n- Soon does not use or change the interval. Dismiss ends the schedule.\n\n**Not the same as**\n\n- Item intervals. Those come from the grades and the desired retention, not from these factors.",
    "title": "How long until a topic returns"
  },
  {
    "group": "Flow rules",
    "id": "rule.soon",
    "keywords": "soon again, comes back today, skip for now, not now, end of list, soon and schedule, no other topics",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.queue",
      "rule.flow",
      "rule.reading-interval"
    ],
    "text": "Soon puts the current topic off within the same day. It is for topics only.\n\n- The topic moves to the end of the day's list and comes back in the same Flow after the rest.\n- Its reading schedule does not change: no new interval, and it does not count as another pass. It stays due.\n- It no longer holds the Queue open. The Queue can be clear while Soon topics are still waiting, and they are one reason Flow continues after that.\n- Soon can be chosen again when it comes back. If nothing else is available, the topic stays and Foliole says there are no other topics.\n- If it is still not read when the learning day ends, it is due the next day like any other due topic.\n\n**Not the same as**\n\n- Later: sets a new interval, normally a day or more.",
    "title": "What Soon does"
  },
  {
    "group": "Flow rules",
    "id": "rule.sequential-release",
    "keywords": "next chapter, released, locked, waiting chapter, excerpts in a book, read in order, folder order, unfinished excerpts, list stays the same length",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.queue",
      "rule.due",
      "rule.reading-interval"
    ],
    "text": "With sequential reading on, one topic of a book or folder is available and the ones after it wait. Waiting topics do not appear in Flow.\n\n**What releases the next one**\n\n- Read chosen at or near the end of the topic. Read in the middle only schedules that topic to return.\n- Dismiss, anywhere in the topic, or moving the topic to Trash.\n- Later and Soon do not release anything.\n\n**Order**\n\n- A book follows its own order, including its nested sections. A folder follows its manual order.\n- In a book or another topic, only chapters take turns: sections of an imported book, parts of a split topic, and topics added by hand. Excerpts, and anything under them, are available at once and follow their own schedule. They neither hold back the next chapter nor release it.\n- Topics that are dismissed, shelved, or in Trash are skipped.\n- With sequential reading on a folder, a topic dismissed while excerpts under it are still unfinished keeps its place, and the next one waits until those are dismissed too. Read at the end is not held back by excerpts.\n\n**Effect on Flow**\n\n- The released topic is available at once and joins the end of the day's list, but not that day's Queue. The list can therefore stay the same length while you read, and a Queue that is clear stays clear.\n- Read & Next Topic and Dismiss & Next Topic open the next one immediately instead.\n- Turning sequential reading off, or moving a waiting topic out of the book or folder, makes it available as usual.",
    "title": "When sequential reading releases the next topic"
  },
  {
    "group": "Import rules",
    "id": "rule.import-files",
    "keywords": "supported formats, file types, word docx, zip contents, pdf in zip",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-folders",
      "rule.import-originals"
    ],
    "text": "Foliole imports TXT, Markdown, HTML, EPUB, and PDF files. Each becomes a topic; an EPUB can become a topic with its chapters under it.\n\n- Word and other office formats are not imported.\n- A ZIP package brings in only its Markdown and HTML files, each as its own topic, with the images they use from the package. PDFs, EPUBs, and other files inside it are ignored.\n- On a computer, a ZIP package is imported whole or not at all.",
    "title": "Which files can be imported"
  },
  {
    "group": "Import rules",
    "id": "rule.import-folders",
    "keywords": "import a folder, directory structure, subfolders, flatten, library import directory, automatic import, inbox directory, original files after import",
    "kind": "rule",
    "platforms": "desktop",
    "related": [
      "rule.import-files",
      "rule.import-target"
    ],
    "text": "Only the Import directory inside the library turns subfolders into library folders.\n\n- [[ui:desktop.command.importFolder]] imports only the Markdown and HTML files of a folder, including those in its subfolders. All topics go into the Inbox, without folders. The original files stay.\n- The inbox directory set in settings also puts everything into the Inbox.\n- In the library's Import directory, a file in a subfolder goes into a folder of the same name. Files directly in it go to the Inbox.\n- The two watched directories accept TXT, Markdown, HTML, EPUB, PDF, and images. A file imported from them is moved to the system Trash or Recycle Bin. A file that fails stays.",
    "title": "Folders, subfolders, and watched import directories"
  },
  {
    "group": "Import rules",
    "id": "rule.import-target",
    "keywords": "imported to inbox, wrong folder, import into current folder, share to foliole",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-folders"
    ],
    "text": "Most imports go to the Inbox.\n\n- On a computer, [[ui:desktop.command.importFiles]] puts files in the Inbox, whatever folder is open.\n- Importing the clipboard from a folder's menu in the tree puts it in that folder. From the left toolbar it goes to the Inbox. An EPUB goes to the Inbox either way.\n- On the phone, writing, pasting, or uploading from capture opened inside a folder saves into that folder. Material shared from another app goes to the Inbox.",
    "title": "Where imported material goes"
  },
  {
    "group": "Import rules",
    "id": "rule.import-duplicates",
    "keywords": "imported twice, duplicate, overwrite, skip, same file again, same link with utm",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-target"
    ],
    "text": "Files, folders, ZIP packages, clipboard text, and quick notes are not checked for duplicates. Importing again makes another topic and leaves the earlier one as it is.\n\n- If the title is already taken, a number is added to it.\n- A web link is different. If the page is already in the library, its topic opens instead, and is restored first if it was in Trash.\n- The same page means the same address apart from tracking parameters such as utm and the part after #. The different addresses of one arXiv paper or YouTube video also count as one.\n- A link saved only as a note, because its page could not be read, does not count.\n- In the library's Import directory, a file placed again at the path it was imported from is offered as an update to that topic.",
    "title": "Importing the same thing again"
  },
  {
    "group": "Import rules",
    "id": "rule.import-title",
    "keywords": "title not file name, wrong title, naming, heading, frontmatter title",
    "kind": "rule",
    "platforms": "all",
    "text": "A topic takes its title from the text first and from the file name only if the text gives none.\n\n- The order is: the title in frontmatter, then the only level-one heading, then the file name.\n- With no level-one heading or more than one, the file name is used. From a folder import, it includes the subfolder names.\n- Pasted text and quick notes without a heading take the first 48 characters or so.\n- An EPUB takes the book's title. A PDF takes its file name; a paper imported from arXiv takes the paper's title.\n- A title is at most 100 characters.",
    "title": "Where a title comes from"
  },
  {
    "group": "Import rules",
    "id": "rule.import-web",
    "keywords": "typed url, paste link, quick capture address, only link saved, text with a link",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-duplicates"
    ],
    "text": "Foliole fetches the page when what you give it is a web address and nothing else.\n\n- On a computer this works for a link copied to the clipboard and for one typed into quick capture.\n- On the phone it works for a shared link and for a pasted one. An address typed by hand in capture is saved as text.\n- Text that contains a link among other words is saved as text.\n- If the page cannot be read, the link is saved as a note.",
    "title": "When a link brings in the page"
  },
  {
    "group": "Import rules",
    "id": "rule.import-split",
    "keywords": "very large file, long text, numbered parts, epub split, chapters all at once, size limit",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-files",
      "rule.sequential-release"
    ],
    "text": "One topic holds at most 1 MiB of text. Longer text is split into numbered topics under the original, whose own text is left empty.\n\n- Importing an EPUB with a table of contents on a computer by hand asks whether to keep it whole or split it by levels, and whether to read in order. Cancelling imports nothing.\n- An EPUB that arrives through a watched directory is split the default way without asking, and Sequential Reading is not set.",
    "title": "How long material is split"
  },
  {
    "group": "Import rules",
    "id": "rule.import-originals",
    "keywords": "delete the source file, keep the epub, pdf copy, original not stored",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.import-folders"
    ],
    "text": "Only a PDF is kept as a file in the library.\n\n- A PDF is copied into the library, so the original outside can be deleted.\n- EPUB, HTML, Markdown, and TXT files are converted into topics, with images saved alongside. The original file is not stored, so keep it if you may want it again.\n- Importing by hand leaves the original where it was. The watched directories move it to the system Trash or Recycle Bin.",
    "title": "What happens to the original files"
  },
  {
    "group": "Item rules",
    "id": "rule.new-item",
    "keywords": "new item, new card, cloze made today, not in today's flow, first review, load balancing, spread out, many clozes, same day, tomorrow",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.due",
      "rule.learning-day",
      "rule.item-grading"
    ],
    "text": "A new item, whether a cloze or one made by hand, is not due on the day it is made. Foliole schedules its first review on one of the next learning days.\n\n- It picks the day with the fewest items already due among the next few learning days, 7 by default.\n- Many items made at once are spread over those days, not put on one.\n- [[ui:settings.review.newItemLoadBalancing.title]] sets the number of days, from 1 to 99. 1 puts every new item on the next learning day.\n- An item made inside a Dive with a target date is scheduled no later than the start of its preparation period. If no later day is left before that, it is due today.\n\n**Not the same as**\n\n- An excerpt. It is a topic, not an item, and can be read as soon as it is made.",
    "title": "When a new item first appears"
  },
  {
    "group": "Item rules",
    "id": "rule.item-grading",
    "keywords": "again not coming back, grade, next interval, fsrs, days later, short-term learning steps, desired retention changed, existing due dates, edit card resets progress",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.due",
      "rule.new-item",
      "rule.queue"
    ],
    "text": "Each grade schedules the next review from how well the item is remembered. The interval is calculated by the FSRS algorithm.\n\n- [[ui:desktop.reviewActions.grade.again]] does not always bring the item straight back. By default it may come back at once, within minutes or hours, or days later: the better the item was known, the longer. It stays in today's list only if it is still due.\n- With [[ui:desktop.nodeReview.shortTerm]] on for the item, or for a topic or folder above it, Again brings it back after about 1 minute for a new item and about 10 minutes for an item already in review. It is off by default.\n- An interval of one day or longer makes the item due from the start of that learning day.\n- A change to [[ui:desktop.nodeReview.desiredRetention]] does not move dates already set. It applies from each item's next grade. A higher value then gives shorter intervals.\n- Editing the question or answer does not reset progress.",
    "title": "When an item comes back after a grade"
  },
  {
    "group": "Item rules",
    "id": "rule.item-stop",
    "keywords": "stop reviewing a card, suspend item, pause card, dismiss item, shelve item, postpone item, remove from review, dismissed book cards still appear",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.item-grading",
      "rule.relearn"
    ],
    "text": "Items cannot be dismissed, shelved, or postponed, and there is no way to suspend one for a while.\n\n- Dismiss and Shelve apply to topics. The items made from a dismissed or shelved topic keep appearing.\n- To stop an item, move it to Trash. Moving a topic or folder to Trash takes the items inside it along, so they stop too. Restoring brings them back.\n- [[ui:desktop.nodeList.menu.relearn]] does not stop an item; it only clears its progress.",
    "title": "How to stop an item from appearing"
  },
  {
    "group": "Item rules",
    "id": "rule.relearn",
    "keywords": "relearn, start over, reset progress, forget history, restart a card, delete and recreate",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.item-stop",
      "rule.due",
      "rule.new-item"
    ],
    "text": "Relearn clears the learning progress of one item or topic, so it starts again as never studied. There is no need to delete and recreate it.\n\n- The content stays unchanged.\n- An item is due again at once. It is not spread over later days like a newly made item.\n- A topic loses its reading schedule, so it is due again at once.\n- Relearn also removes a topic's own shelved state.\n- It affects only the chosen material, not the topics or items made from it.",
    "title": "What Relearn does"
  },
  {
    "group": "Item rules",
    "id": "rule.postpone",
    "keywords": "postpone, delay, two weeks later, 0 weeks, undo postpone, never read topic",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.reading-interval",
      "rule.due",
      "rule.item-stop"
    ],
    "text": "Postpone sets when a topic returns. It is for topics only.\n\n- The weeks or days are counted from now, not added to the date the topic was already due.\n- 0 cancels a postpone: the topic goes back to the date its last reading interval gives, or is due now if that date has passed.\n- A topic never read can be postponed. It then enters the reading schedule.\n- A dismissed topic cannot be postponed.\n- Postpone does not change the length of the reading interval.",
    "title": "How Postpone sets the date"
  },
  {
    "group": "Organizing and linking rules",
    "id": "rule.move-inherit",
    "keywords": "move to another folder, priority after move, progress after move, settings inherited",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.priority",
      "rule.sequential-release"
    ],
    "text": "Moving changes where material is kept. It keeps its own settings, review schedule, and reading progress.\n\n- What it has not set itself, it now takes from the new place.\n- A destination with priority enforcement on overrides its priority.\n- With sequential reading in the old or new place, which topic is waiting is worked out again.",
    "title": "What moving material changes"
  },
  {
    "group": "Organizing and linking rules",
    "id": "rule.dive-members",
    "keywords": "add a chapter to a dive, add one excerpt or item to a dive, does a dive include cards, dive contents change",
    "kind": "rule",
    "platforms": "all",
    "text": "What you add to a Dive is a folder, or a topic that sits directly in a folder or at the top level.\n\n- Sections of a book, excerpts, and items cannot be added on their own.\n- Flow in a Dive covers every topic and item under what you added, including excerpts and cards.\n- Membership follows the folders: material added to a source folder joins, and material moved out leaves.",
    "title": "What belongs to a Dive"
  },
  {
    "group": "Organizing and linking rules",
    "id": "rule.virtual-members",
    "keywords": "add a card to a virtual, add a folder to a virtual, favorites list contents, items in virtual",
    "kind": "rule",
    "platforms": "all",
    "text": "You can add topics, including sections and excerpts, and folders. Items cannot be added.\n\n- A folder contributes the topics in it and in its subfolders, and follows later changes to them.\n- What sits under an added topic is not listed automatically. Add it separately.",
    "title": "What a hand-picked Virtual holds"
  },
  {
    "group": "Organizing and linking rules",
    "id": "rule.link-rename",
    "keywords": "rename breaks links, backlinks disappeared, link to deleted topic, two topics with the same title",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.trash-restore"
    ],
    "text": "A link written as a title in double square brackets finds its target by that title, ignoring letter case.\n\n- Renaming a topic does not rewrite such links, so they stop pointing to it.\n- Material in Trash is ignored. Selecting a title link to it on a computer creates a new topic with that title, so restoring the old one later leaves two.\n- With several topics of the same title, a link opens one of them, and all of them count its backlink.\n- Links that Foliole made with an internal ID during import are not affected by renaming. If the target was deleted, they say it no longer exists.",
    "title": "Links after renaming or deleting"
  },
  {
    "group": "Processing rules",
    "id": "rule.kinds",
    "keywords": "highlight cloze item, highlight inside an item, cloze in a card, difference between topic and item, cloze inside a card, highlight a card, add child, split a card, excerpt of an excerpt, new idea during review",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.excerpt",
      "rule.item-stop",
      "sources.quick-capture",
      "sources.global-clip"
    ],
    "text": "A folder organizes material, a topic is something to read, and an item is something to recall.\n\n- A folder can hold folders, topics, and items.\n- A topic can have topics and items under it. An excerpt is a topic, so it can be highlighted, annotated, and turned into clozes again.\n- Nothing can be put under an item. Text in an item cannot be highlighted, annotated, or turned into a cloze, and an item cannot be split. Items stay simple so that recall stays quick. For an idea that comes up during review, use Quick capture or Global capture to save it as a new topic.",
    "title": "What folders, topics, and items can do"
  },
  {
    "group": "Processing rules",
    "id": "rule.excerpt",
    "keywords": "priority of excerpt, retention of cards, new excerpt schedule, inherits from book, progress shared with original",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.priority",
      "rule.new-item"
    ],
    "text": "A highlight makes an excerpt under the source topic; a cloze makes an item under it.\n\n- They have no priority or desired retention of their own. They follow the source topic and the folders above it, so a later change there applies to them too, until one is set on them.\n- Their reading or review progress is separate from the source's.\n- A new excerpt can be read at once. A new item is first due on a later learning day.\n- Highlighting exactly the same passage a second time removes that highlight and its excerpt.",
    "title": "What an excerpt or item inherits"
  },
  {
    "group": "Processing rules",
    "id": "rule.cloze-count",
    "keywords": "several boxes on a picture, one card or three, image occlusion count, formula boxes",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.new-item"
    ],
    "text": "Each confirmation makes one item, except for formulas on the phone.\n\n- A text cloze makes one item from the selected words.\n- An image cloze makes one item from all the boxes drawn before confirming. To get separate items, confirm after each box.\n- For a formula, each drag on a computer makes one item, and on the phone each box makes one item.",
    "title": "How many items a cloze makes"
  },
  {
    "group": "Processing rules",
    "id": "rule.edit-source",
    "keywords": "fixed a typo card not updated, edit original update cards, drag the ends of a cloze mark, adjust cloze range, changes question and answer, excerpt text follows",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.excerpt",
      "rule.item-grading"
    ],
    "text": "Editing the original does not rewrite the excerpts and items already made from it. Their marks move with the text.\n\n- Dragging the ends of a highlight changes the excerpt's text too, unless you have edited the excerpt yourself.\n- Dragging the ends of a cloze mark changes the answer. The question and title follow only if you have not edited them yourself.\n- Editing a question or answer does not reset its review progress.",
    "title": "What changes when you edit the original text"
  },
  {
    "group": "Processing rules",
    "id": "rule.split",
    "keywords": "split topic lost highlights, cards after split, priority after split, reading progress after split",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.kinds"
    ],
    "text": "Splitting makes new topics from parts of the text. What happens to existing excerpts and items depends on whether the original is kept or replaced.\n\n- If the original is kept, everything stays under it, and the new parts go under it too.\n- If it is replaced, the original goes to Trash. A text highlight or cloze whose passage falls entirely inside one part moves to that part.\n- One that crosses two parts, or whose place cannot be told, and image excerpts, image clozes, formula clozes, and material added by hand under the topic stay with the original.\n- New parts start unread, so they are due at once. They do not take the original topic's own priority, desired retention, or reading progress.",
    "title": "What happens to highlights and clozes when a topic is split"
  },
  {
    "group": "Removal rules",
    "id": "rule.removal-choices",
    "keywords": "finished a book but keep cards, difference dismiss shelve delete, stop reading keep reviewing, set aside",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.item-stop",
      "rule.trash-scope"
    ],
    "text": "Dismiss and Shelve stop reading; only deleting stops review.\n\n| | The topic | Excerpts under it | Items under it |\n| --- | --- | --- | --- |\n| Dismiss | stops appearing | keep appearing | keep appearing |\n| Dismiss entire topic | stops appearing | stop appearing | keep appearing |\n| Shelve | stops, keeps progress | stop, keep progress | keep appearing |\n| Delete | goes to Trash | go to Trash | go to Trash |\n\n- To finish a book and keep reviewing its cards, dismiss it. Do not delete it.\n- Dismissed and shelved material stays where it is and can be opened. Excerpts cannot be shelved on their own.",
    "title": "Dismiss, Shelve, or delete"
  },
  {
    "group": "Removal rules",
    "id": "rule.trash-scope",
    "keywords": "delete article what happens to cards, delete a book with excerpts, delete one excerpt, highlight mark removed",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.removal-choices",
      "rule.trash-restore"
    ],
    "text": "Deleting moves the material and everything under it to Trash: sections, excerpts, items, and notes added by hand.\n\n- Nothing in Trash appears in Flow. Its review and reading history is kept while it is there.\n- Deleting an excerpt or a cloze item also removes its mark in the original. Deleting an image cloze or image excerpt removes its area on the picture.\n- Trash is not emptied automatically. It keeps using space, and images used by trashed material are not cleaned up.",
    "title": "What deleting takes with it"
  },
  {
    "group": "Removal rules",
    "id": "rule.trash-restore",
    "keywords": "undelete, recover, restore cards with article, parent folder also deleted",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.trash-scope"
    ],
    "text": "Restoring brings back what was deleted together with the chosen entry.\n\n- Trash lists the top of each deleted branch. Restore and permanent delete act on the whole branch.\n- Something under it that was deleted earlier, on its own, stays in Trash.\n- If a folder above it is also in Trash, it can be restored along with that path. Material that can be moved may instead go to the Inbox. Excerpts and cloze items can only return along their path.",
    "title": "Restoring from Trash"
  },
  {
    "group": "Removal rules",
    "id": "rule.permanent-delete",
    "keywords": "delete forever, empty trash, statistics dropped, review history gone, attachments still take space",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.trash-scope"
    ],
    "text": "Permanent deletion cannot be undone.\n\n- The material's review history, schedule, and reading progress are deleted with it. Past counts of reviewed items go down as a result. Past counts of topics stay.\n- Images and PDF files are not deleted at once. A file no topic uses can be removed in the attachment settings. Automatic cleanup is off unless you turn it on, and then waits 30 days on which Foliole was opened, unless you set another number.\n- The phone can permanently delete only material that has synced and is not published.",
    "title": "What permanent deletion removes"
  },
  {
    "group": "Removal rules",
    "id": "rule.delete-devices",
    "keywords": "deleted on phone still on computer, edited on one device deleted on another, deleted cards on other device, sync deletion",
    "kind": "rule",
    "platforms": "all",
    "related": [
      "rule.trash-scope",
      "rule.permanent-delete"
    ],
    "text": "A deletion reaches your other devices when they sync.\n\n- Moving to Trash wins over an edit made on another device at the same time: the material ends up in Trash, with the edit kept.\n- Permanent deletion also wins over an edit elsewhere. Material that another device had put under the deleted entry moves to the Inbox.\n- A deleted folder comes back if another device has since put new material into it.",
    "title": "Deletion and your other devices"
  },
  {
    "group": "Connected source rules",
    "id": "rule.source-updates",
    "keywords": "file changed on disk, accept update, same file in the inbox folder again, Readwise text changed, no update prompt",
    "kind": "rule",
    "platforms": "desktop",
    "related": [
      "rule.watched-files",
      "rule.readwise-sync"
    ],
    "text": "Foliole never replaces a topic's text with a changed original on its own.\n\n- **Watched folder**: the topic shows that its source changed. In the comparison view you can accept the update or dismiss it, also when the topic has highlights or clozes. Accepting replaces the whole text with what the comparison shows; highlight marks added to the file do not become new highlights. Dismissing keeps your text. Either way the notice stays away until the file changes again. It also clears when your text already matches the file.\n- **Inbox folder**: when the same file is put there again and its topic has no highlights or clozes yet, you can accept the update, dismiss it, or import it as new. Accepting replaces the whole text and keeps the title. If the topic already has highlights or clozes, the file is imported in the usual way instead.\n- **Web page saved with the browser extension**: saving a page already in the library offers Update. Nothing is checked beforehand and nothing is compared: choosing Update replaces the whole text with the page as it is now, including your own edits. Highlights and clozes stay.\n- **No notice**: topics from import commands or from an external folder are independent copies. Text changed in Readwise Reader is not reported either.",
    "title": "When an original changes"
  },
  {
    "group": "Connected source rules",
    "id": "rule.watched-files",
    "keywords": "rename file in watched folder, moved note imported twice, switch to delete originals, deleted topic comes back",
    "kind": "rule",
    "platforms": "desktop",
    "related": [
      "rule.source-updates"
    ],
    "text": "A watched folder recognizes a file by its path inside the folder.\n\n- A renamed or moved file is imported as new, and the earlier topic stays.\n- A topic you deleted is not imported again, even if the file changes. Restoring it reads the file as it is now, so the file must still be there.\n- With deleting originals on, files imported earlier and unchanged since are removed too on the next run, not only new ones. They go to the system Trash or Recycle Bin. Files changed since import, and files whose topic you deleted, are left.",
    "title": "How watched folders follow files"
  },
  {
    "group": "Connected source rules",
    "id": "rule.readwise-sync",
    "keywords": "edited highlight in Reader, deleted in Reader still in Foliole, archived article, sync frequency, deleted highlight comes back",
    "kind": "rule",
    "platforms": "desktop",
    "related": [
      "rule.source-updates"
    ],
    "text": "Syncing only adds. It runs hourly by default, while Foliole is running.\n\n- New documents, highlights, and notes are added. The text and title you have in Foliole stay as they are.\n- Editing or deleting a highlight or note in Reader does not change what was already imported.\n- Deleting or archiving a document in Reader does not remove its topic.\n- A highlight or topic you deleted in Foliole does not come back.",
    "title": "What syncing Readwise changes"
  },
  {
    "group": "Connected source rules",
    "id": "rule.live-files",
    "keywords": "auto save markdown, edited by another program, how fast does an external folder update",
    "kind": "rule",
    "platforms": "desktop",
    "text": "- A Markdown or TXT file you open directly is written back about a second after you stop typing. When you return to the window it is read again, unless you have unsaved changes; if both sides changed, you choose.\n- Documents in external folders cannot be edited in Foliole. On the computer a folder is connected on, a file can be moved to the system trash after confirmation; Topics imported from it stay. Other devices only hold a copy and cannot remove files.\n- External folders follow changes on disk, usually at once. Some locations, such as network drives, can take about 15 minutes.",
    "title": "Files opened without importing"
  },
  {
    "group": "Connected source rules",
    "id": "rule.feed-kept",
    "keywords": "only 20 articles after subscribing, author edited article, save an article twice, unsubscribe keeps saved",
    "kind": "rule",
    "platforms": "all",
    "status": "preview",
    "text": "- A new subscription brings in the newest 20 articles. Later checks take up to 50 new ones each; older ones beyond that are not shown later either.\n- An article already received is not updated if its author edits it.\n- A saved article is an independent topic. It stays when you unsubscribe. Saving something already in the library opens that topic, restoring it from Trash if needed.",
    "title": "What Feed keeps"
  }
];
