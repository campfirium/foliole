# Import rules

## [rule.import-files] Which files can be imported
<!-- platforms: all -->
<!-- keywords: supported formats, file types, word docx, zip contents, pdf in zip -->
<!-- related: rule.import-folders, rule.import-originals -->

Foliole imports TXT, Markdown, HTML, EPUB, and PDF files. Each becomes a topic; an EPUB can become a topic with its chapters under it.

- Word and other office formats are not imported.
- A ZIP package brings in only its Markdown and HTML files, each as its own topic, with the images they use from the package. PDFs, EPUBs, and other files inside it are ignored.
- On a computer, a ZIP package is imported whole or not at all.

## [rule.import-folders] Folders, subfolders, and watched import directories
<!-- platforms: desktop -->
<!-- keywords: import a folder, directory structure, subfolders, flatten, library import directory, automatic import, inbox directory, original files after import -->
<!-- related: rule.import-files, rule.import-target -->

Only the Import directory inside the library turns subfolders into library folders.

- [[ui:desktop.command.importFolder]] imports only the Markdown and HTML files of a folder, including those in its subfolders. All topics go into the Inbox, without folders. The original files stay.
- The inbox directory set in settings also puts everything into the Inbox.
- In the library's Import directory, a file in a subfolder goes into a folder of the same name. Files directly in it go to the Inbox.
- The two watched directories accept TXT, Markdown, HTML, EPUB, PDF, and images. A file imported from them is moved to the system Trash or Recycle Bin. A file that fails stays.

## [rule.import-target] Where imported material goes
<!-- platforms: all -->
<!-- keywords: imported to inbox, wrong folder, import into current folder, share to foliole -->
<!-- related: rule.import-folders -->

Most imports go to the Inbox.

- On a computer, [[ui:desktop.command.importFiles]] puts files in the Inbox, whatever folder is open.
- Importing the clipboard from a folder's menu in the tree puts it in that folder. From the left toolbar it goes to the Inbox. An EPUB goes to the Inbox either way.
- On the phone, writing, pasting, or uploading from capture opened inside a folder saves into that folder. Material shared from another app goes to the Inbox.

## [rule.import-duplicates] Importing the same thing again
<!-- platforms: all -->
<!-- keywords: imported twice, duplicate, overwrite, skip, same file again, same link with utm -->
<!-- related: rule.import-target -->

Files, folders, ZIP packages, clipboard text, and quick notes are not checked for duplicates. Importing again makes another topic and leaves the earlier one as it is.

- If the title is already taken, a number is added to it.
- A web link is different. If the page is already in the library, its topic opens instead, and is restored first if it was in Trash.
- The same page means the same address apart from tracking parameters such as utm and the part after #. The different addresses of one arXiv paper or YouTube video also count as one.
- A link saved only as a note, because its page could not be read, does not count.
- In the library's Import directory, a file placed again at the path it was imported from is offered as an update to that topic.

## [rule.import-title] Where a title comes from
<!-- platforms: all -->
<!-- keywords: title not file name, wrong title, naming, heading, frontmatter title -->

A topic takes its title from the text first and from the file name only if the text gives none.

- The order is: the title in frontmatter, then the only level-one heading, then the file name.
- With no level-one heading or more than one, the file name is used. From a folder import, it includes the subfolder names.
- Pasted text and quick notes without a heading take the first 48 characters or so.
- An EPUB takes the book's title. A PDF takes its file name; a paper imported from arXiv takes the paper's title.
- A title is at most 100 characters.

## [rule.import-web] When a link brings in the page
<!-- platforms: all -->
<!-- keywords: typed url, paste link, quick capture address, only link saved, text with a link -->
<!-- related: rule.import-duplicates -->

Foliole fetches the page when what you give it is a web address and nothing else.

- On a computer this works for a link copied to the clipboard and for one typed into quick capture.
- On the phone it works for a shared link and for a pasted one. An address typed by hand in capture is saved as text.
- Text that contains a link among other words is saved as text.
- If the page cannot be read, the link is saved as a note.

## [rule.import-split] How long material is split
<!-- platforms: all -->
<!-- keywords: very large file, long text, numbered parts, epub split, chapters all at once, size limit -->
<!-- related: rule.import-files, rule.sequential-release -->

One topic holds at most 1 MiB of text. Longer text is split into numbered topics under the original, whose own text is left empty.

- Importing an EPUB with a table of contents on a computer by hand asks whether to keep it whole or split it by levels, and whether to read in order. Cancelling imports nothing.
- An EPUB that arrives through a watched directory is split the default way without asking, and Sequential Reading is not set.

## [rule.import-originals] What happens to the original files
<!-- platforms: all -->
<!-- keywords: delete the source file, keep the epub, pdf copy, original not stored -->
<!-- related: rule.import-folders -->

Only a PDF is kept as a file in the library.

- A PDF is copied into the library, so the original outside can be deleted.
- EPUB, HTML, Markdown, and TXT files are converted into topics, with images saved alongside. The original file is not stored, so keep it if you may want it again.
- Importing by hand leaves the original where it was. The watched directories move it to the system Trash or Recycle Bin.
