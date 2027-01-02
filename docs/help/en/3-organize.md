# Organizing and finding

## [organize.folder] Folders
<!-- platforms: all -->
<!-- keywords: directory, categories, hierarchy, subfolder, difference between folder dive virtual -->

Store material in levels. Each piece of material has one fixed place, and folders can contain folders.

- **Where**: the library tree on the left on a computer, the directory on the phone.
- Open a folder to see what is in it. For the contents of a subfolder, open the subfolder.
- Deleting a folder moves everything in it to Trash.
- To bring material together without moving it, use a Dive or a Virtual.

**Questions**

- **What is the difference between a folder, a Dive, and a Virtual?** A folder decides where material is kept, and material is in only one place. Dives and Virtuals only refer to material, so the same material can be in several of them. A Dive is for concentrated reading and study; a Virtual is for collecting and finding.

## [organize.folder-view] Folder views
<!-- platforms: desktop -->
<!-- status: preview -->
<!-- keywords: table, gallery, list style, custom view, columns, fields, filter -->

Show the contents of a folder as a list, a table, or tiles with images.

- **Where**: open a folder on a computer and choose [[ui:desktop.folderList.view.new]] or [[ui:desktop.folderList.view.edit]] above the contents.
- Choose which fields to show, set a [[ui:desktop.folderList.filter]], and save it all as a view.
- Deleting a view does not delete any material.
- The phone has no views, only sorting.

## [organize.dive] Dives
<!-- platforms: all -->
<!-- keywords: collection, project, exam material, group material, study set -->
<!-- related: rule.dive-members -->

Bring together material from different places to read and study it as one subject. The material stays where it is.

- **Where**: [[ui:desktop.nodeList.dive.create]] on a computer, [[ui:companion.browse.createHere]] in the directory on the phone. To add material, choose [[ui:desktop.nodeList.menu.addToDive]] from its right-click menu on a computer or its menu on the phone.
- Add whole folders, or topics that sit directly in a folder or at the top level. Sections, excerpts, and items cannot be added on their own. Topics added to such a folder later are included automatically.
- The same material can be in several Dives.
- Deleting a Dive deletes only the Dive. The material stays in the library.

**Questions**

- **Can a Dive and a Virtual be converted into each other?** Yes, with [[ui:desktop.nodeList.dive.convertToIndex]] and [[ui:desktop.nodeList.dive.convertToDive]]. A Virtual based on a keyword keeps only what matched at that moment once it becomes a Dive, and no longer collects new material.

## [organize.index] Virtuals
<!-- platforms: all -->
<!-- keywords: smart folder, saved search, collection, favorites, auto collect, virtual folder, index -->
<!-- related: rule.virtual-members -->

Collect material in one list without moving it, picked by hand or gathered automatically by keyword.

- **Where**: on a computer, [[ui:desktop.command.createVirtualFolder]], then [[ui:desktop.nodeList.menu.addToVirtualFolder]] on the material. On the phone, create one in the directory, then choose [[ui:companion.index.addSourcePrompt]] on it.
- Automatic: on a computer, open the root of Virtual, search, and choose [[ui:desktop.virtualSearch.save]]. On the phone, choose [[ui:companion.search.saveAsIndex]] on the search page.
- An automatic Virtual matches one keyword against titles, text, and document properties, and keeps itself up to date. It leaves out excerpts, clozes, folders, and text inside PDFs.
- Three are built in: [[sys:published]], [[sys:shelved]], and [[sys:removed]]. The first two list topics published to a website and shelved. On a computer, [[sys:removed]] lists topics imported from a watched folder that you deleted permanently and whose file is still there; choose [[ui:desktop.removed.preview.reimport]] to bring one back. Deleted topics not yet removed permanently are in [[sys:trash]]. On the phone, [[sys:removed]] lists deleted topics.

**Questions**

- **Does deleting a Virtual delete the material?** No, only the Virtual itself.

## [organize.create] Create topics and items
<!-- platforms: all -->
<!-- keywords: write my own, new note, make flashcards, question and answer, manual card -->

Write something yourself without importing, or make a question and answer directly.

- **Where**: [[ui:desktop.command.createTopic]] and [[ui:desktop.command.createItem]] on a computer. On the phone, open the menu of a folder in the directory and choose [[ui:companion.browse.createHere]].
- A topic is material you can read and excerpt from.
- An item has a question and an answer and is used to test yourself in review.

## [organize.move] Move and organize in bulk
<!-- platforms: all -->
<!-- keywords: change folder, multi-select, batch, drag and drop, relocate -->
<!-- related: rule.move-inherit -->

Move material somewhere else, or handle several pieces at once.

- **Where**: on a computer, right-click and choose [[ui:desktop.nodeList.menu.moveTo]], or drag. On the phone, move from the menu of the material.
- On a computer, [[ui:desktop.palette.move.executeAndGo]] moves the material and opens the destination.
- With several selected on a computer, you can move them, add them to a Virtual or Dive, [[ui:desktop.folderList.pick.priority]], [[ui:desktop.folderList.pick.postpone]], shelve them, or move them to Trash.
- On the phone, choose [[ui:companion.batch.select]] in the menu. The available actions depend on the page; in a folder they are move, add to a Dive, and delete.

## [organize.sort] Sorting
<!-- platforms: all -->
<!-- keywords: order, by date, alphabetical, manual order, newest first, hide dismissed, hide shelved, topic focus -->

Change the order of a list.

- **Where**: the sort button above the list on a computer, [[ui:companion.browse.sort]] in the list menu on the phone.
- Sort by date modified, last opened, date imported, or name, or arrange by hand.
- To leave finished material out of a list, choose [[ui:desktop.nodeList.hideDismissedAndShelvedTopics]] above the topic list on a computer or at the top of a folder on the phone. [[ui:desktop.nodeList.showAllTopics]] brings it back.

## [organize.search] Search the library
<!-- platforms: all -->
<!-- keywords: full text search, find article, cannot find, chinese search, keyword, cjk -->

Searches titles and text across the library, including PDF text, external documents, and Feed articles.

- **Where**: [[ui:desktop.command.openWorkspaceSearch]] on a computer; the search field at the top of the directory or browse page on the phone.
- Results on a computer include material in Trash, listed last. The phone does not search Trash.

**Questions**

- **Search on my computer misses Chinese, Japanese, or Korean text?** In [[ui:settings.category.general.label]] in settings, change [[ui:settings.search.generalSearchEnhancement.title]] to [[ui:settings.general.searchEnhancement.option.cjk]]. It uses more space for search data. The phone needs no setting.

## [organize.alias] Search synonyms
<!-- platforms: desktop -->
<!-- keywords: alias, abbreviation, equivalent words, bilingual terms -->

Define words with the same meaning, so that searching for one also finds the others.

- **Where**: [[ui:settings.category.general.label]] in settings on a computer → [[ui:settings.general.searchAliases.title]] → [[ui:settings.general.searchAliases.openFile]].
- In the file, put words that should find each other on one line, separated by |.
- Search on the phone does not use synonyms.

## [organize.goto] Go to
<!-- platforms: desktop -->
<!-- keywords: quick open, quick switcher, jump to title, find by name -->

Type a title to go straight to a folder, topic, or item.

- **Where**: [[ui:desktop.command.goToNode]] on a computer.
- Use it to open something by name. To look inside the text, use [[ui:desktop.command.openWorkspaceSearch]].

## [organize.history] History panel
<!-- platforms: all -->
<!-- keywords: recently opened, recent, just read, pin, reading history -->

Find material you recently opened, edited, or pinned.

- **Where**: [[ui:desktop.command.openMaterialHistory]] on a computer.
- Pinned material comes first, then the last one you edited, then the rest by when it was opened. The panel can be searched.
- The phone has no history panel. Sort by last opened while browsing instead.

## [organize.links] Links between topics and backlinks
<!-- platforms: all -->
<!-- keywords: wiki links, double brackets, internal links, references, graph -->
<!-- related: rule.link-rename -->

Link to other material from the text, and see what links to the current topic.

- **Where**: put the target title in double square brackets in the text. [[ui:desktop.rightPanel.backlinks]] is in the right sidebar on a computer and in the menu of the reading page on the phone.
- Select a link to open its target.
- Backlinks count only this kind of link.

**Questions**

- **What if the linked title does not exist?** On a computer, selecting the link creates a topic with that title. The phone only says it cannot be found.

## [organize.foliole-link] Foliole links
<!-- platforms: all -->
<!-- keywords: deep link, open from another app, link address, url to topic -->

Create a link to a piece of material that opens it from other apps. An agent can use it too.

- **Where**: [[ui:desktop.command.copyLink]] in the menu of the material.
- The link works only with the library that contains the material. It is not a public web page.

## [organize.split] Split a topic
<!-- platforms: desktop -->
<!-- keywords: divide long text, into chapters, separator, one into many -->

Splits a long topic into several at a separator you choose.

- **Where**: open the topic on a computer and use [[ui:desktop.command.splitTopic]]. You can preview the result before confirming.
- The default separator is `---`. You can change it.
- Replace the original topic with the result, or keep it and place the new topics under it.
- Items, excerpts, and topics in Trash cannot be split.

## [organize.trash] Trash
<!-- platforms: all -->
<!-- keywords: deleted by mistake, recover, undelete, delete forever, recycle bin -->
<!-- related: rule.trash-scope, rule.trash-restore, rule.permanent-delete -->

Deleted material goes here first. It can be restored or deleted permanently.

- **Where**: the left sidebar on a computer, the directory on the phone.
- On a computer, use [[ui:desktop.nodeList.menu.restore]] or [[ui:desktop.nodeList.menu.deletePermanently]] on a deleted entry, which also acts on what was deleted with it, or [[ui:desktop.nodeList.emptyTrash]]. On the phone, use [[ui:companion.batch.emptyTrash]] or select several.
- On the phone, if the folder or topic that contained the material is also in Trash, choose [[ui:companion.reading.restorePlacement.path]] or [[ui:companion.reading.restorePlacement.inbox]] when restoring.
- Permanent deletion cannot be undone. The phone can permanently delete only material that has been synced and is not published.
- If a deleted topic is published to your website, a computer asks you to unpublish it first. On the phone, go to a computer to unpublish it.
