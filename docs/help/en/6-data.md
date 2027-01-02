# Data

## [data.storage-location] Storage locations
<!-- platforms: desktop -->
<!-- keywords: where is my library, move library, data folder, other drive, change folder -->

Choose the folders for the library, attachments, and the Markdown mirror.

- **Where**: [[ui:settings.category.library.label]] in settings on a computer. Each item under [[ui:settings.library.title]] has [[ui:settings.library.changeLocation]].
- [[ui:settings.search.libraryHome.title]] holds the database and app data. [[ui:settings.search.libraryAssets.title]] and [[ui:settings.search.libraryMirror.title]] can be set separately.
- Existing content is moved to the new location.
- If the main folder you choose already contains a library, Foliole switches to that library after you confirm. The two are not merged, and the old one is not overwritten.
- The mirror folder must be empty.

## [data.storage-space] Attachment and database space
<!-- platforms: all -->
<!-- keywords: disk usage, free up space, compress pdf, replace pdf, delete attachments, compact database -->

See how much space attachments take and remove unused ones. A computer can also compress files and compact the database.

- **Where**: [[ui:settings.attachments.title]], in settings → [[ui:settings.category.library.label]] on a computer and in settings on the phone.
- With [[ui:settings.attachments.automatic]] on, attachments no topic uses are permanently deleted after the number of days you set. Only days on which Foliole was opened count.
- On a computer, [[ui:settings.attachments.manager.title]] can delete [[ui:settings.attachments.manager.tab.unreferenced]] attachments or [[ui:settings.attachments.manager.compress.start]] PDFs and images that are in use. The files before compression are kept in the "Foliole Original Files" folder in Downloads. The phone has no manual cleanup or compression.
- For a single PDF on a computer, choose [[ui:desktop.pdf.compress.action]] in the right-click menu of the topic and compare the result with the original before applying it. [[ui:desktop.pdf.compress.tier.textOnly]] removes the images and keeps searchable text. After compressing, [[ui:desktop.pdf.replace.action]] in the same menu lets you put back the original or use another file.
- [[ui:settings.backups.database.action]], in [[ui:settings.category.backups.label]] in settings on a computer, reclaims database space and deletes no material.

**Questions**

- **Can cleanup delete attachments still in use?** Attachments the library still refers to are not deleted. References in backups do not count: if you later restore an old backup, images or PDFs in it may be missing and cannot be recovered.

## [data.clear-mobile] Clear data on the phone
<!-- platforms: mobile -->
<!-- keywords: reset, erase, start over, delete everything on phone -->

Permanently deletes the Foliole library and device data on this phone and disconnects it.

- **Where**: [[ui:companion.settings.storage.clear]] under [[ui:companion.settings.section.data]] in settings on the phone.
- Anything that exists only on this phone and has not been synced is lost. This cannot be undone.
- Data already on other devices is not affected.
- To keep a copy, first make a backup under [[ui:companion.settings.storage.databaseBackup]] or make sure syncing is finished.

## [data.mirror] Markdown mirror
<!-- platforms: desktop -->
<!-- keywords: export to md, obsidian, plain text copy, export whole library -->

Continuously writes the library as a set of Markdown files you can view in other software.

- **Where**: [[ui:settings.search.libraryMirror.title]] in settings → [[ui:settings.category.library.label]] on a computer.
- It works in one direction, from the library to the folder. Editing mirror files does not change the library, and they may be overwritten or deleted. Files and folders whose names start with a period are left alone.
- After restoring a backup or moving folders, use [[ui:settings.search.libraryMirrorOutput.title]] or [[ui:settings.search.libraryMirrorLinks.title]] under [[ui:settings.library.mirrorMaintenance.title]].
- Images and attachments stay in the attachments folder, so copying only the mirror folder leaves them out. The mirror does not replace a backup.

## [data.export] Export
<!-- platforms: all -->
<!-- keywords: save as, get pdf out, save image, download original file, markdown file -->

Save a single topic, PDF, or image outside Foliole.

- **Where**: [[ui:desktop.pdf.export.action]] is in the right-click menu of the topic on a computer and in the ⋯ menu of the reading page on the phone. For [[ui:desktop.editor.imageMenu.export]], right-click the image on a computer or long-press it on the phone.
- On a computer, the command [[ui:desktop.command.exportCurrentTopic]] saves a Markdown file.
- For EPUBs imported from Readwise, a computer has [[ui:desktop.nodeList.menu.exportOriginalEpub]].
- The exported PDF is the one Foliole has now. If it was compressed or replaced, you get the processed file.

## [data.lan-sync] Sync on the local network and sync groups
<!-- platforms: all -->
<!-- keywords: sync phone and computer, pair devices, cannot connect, overwrite, merge, wifi, multiple devices -->
<!-- related: rule.sync-timing, rule.sync-settings -->

Syncs devices on the same network with each other, without a cloud server.

- **Where**: [[ui:settings.category.companionSync.label]] in settings, called [[ui:settings.companionSync.webdav.lanCategory]] on Mac. Choose [[ui:settings.companionSync.group.create]] on one device and [[ui:settings.companionSync.group.find]] on the others to ask to join. Syncing starts after approval. Use [[ui:settings.companionSync.group.syncNow.title]] when needed.
- When joining, [[ui:syncGroup.join.mode.merge]] keeps both. Material deleted earlier may come back; what Foliole recognizes goes into a "Merge conflicts" folder. A computer makes a backup before merging, the phone does not.
- [[ui:syncGroup.join.mode.useGroup]] replaces what is on this device after asking you to confirm. A computer makes a backup first, the phone does not, so make one there yourself if you want to keep anything.
- [[ui:syncGroup.join.mode.overwrite]], under [[ui:syncGroup.join.mode.more]], appears only when a computer joins another computer. It replaces the data on every other device in the group, and changes only they had are lost. You must type the name of the sync group to run it.
- Attachments arrive when you open material that uses them. A computer can use [[ui:settings.companionSync.group.remove]] on other devices, and any device can [[ui:settings.companionSync.group.leave]].

**Questions**

- **Can a device that has not synced for a long time keep going?** After more than 90 days without syncing, its data must first be overwritten with the group's data. Changes on it that were never synced are lost.

## [data.webdav] WebDAV sync
<!-- platforms: all -->
<!-- keywords: cloud drive, remote sync, different network, away from home, nextcloud, encrypted -->
<!-- related: rule.sync-webdav, rule.sync-timing -->

When the computer and phone are not on the same network, relays encrypted data through your own WebDAV service.

- **Where**: [[ui:settings.companionSync.webdav.category]] in settings on Mac. For now it supports only one Mac with one Android phone. Windows and iPhone are not supported.
- Finish one sync on the local network first, then [[ui:settings.companionSync.webdav.service]]. On the same network, choose [[ui:settings.companionSync.webdav.connectDevice]] and check that the security code (fingerprint) is the same on both screens.
- It can be used together with local network sync, which is preferred when the devices can reach each other.
- Everything is encrypted before upload. The server cannot see text or attachments, but it can see the number, size, and time of files.
- [[ui:settings.companionSync.webdav.attachments]] can be turned off or limited by size. Skipped attachments can still sync on the local network. WebDAV is only a relay, not a backup.

## [data.backup] Backup and restore
<!-- platforms: all -->
<!-- keywords: recover data, restore library, snapshot, new phone, new computer, lost data, missing pdf after restore, damaged library, cannot open library -->
<!-- related: rule.backup-kept, rule.backup-phone, rule.backup-contents -->

Save a copy of the library and use it to replace the current one when something goes wrong.

- **Where**: [[ui:settings.category.backups.label]] in settings on a computer. Use [[ui:settings.backups.create.title]], view and restore automatic backups, or set [[ui:settings.backups.location.title]], [[ui:settings.backups.extra.title]], and [[ui:settings.backups.rules.title]]. Old backups beyond the rules are moved to the system Trash or Recycle Bin.
- **Backups on a computer do not include attachments**: keep imported PDFs, images, and external originals separately.
- Before restoring, a computer saves a safety snapshot. If neither the current library nor the backup is in a sync group, restoring starts at once without asking again.
- If their sync groups differ, first choose which sync settings to use. If you choose the side with a sync group, also choose between overwriting the whole group now, or pausing sync and restoring only this device. Resuming sync later still overwrites the whole group with this device's data.
- **Phone**: choose a folder under [[ui:companion.settings.storage.databaseBackup]], then use [[ui:companion.settings.storage.backupNow]] or turn on [[ui:companion.settings.storage.automaticBackup]]. Backups include the attachments on the phone. [[ui:companion.settings.storage.restore]] replaces the library on this phone and clears the backup folder setting, so choose the folder again afterwards to continue automatic backups.

**Questions**

- **Can I go back if I restored the wrong backup on the phone?** Yes, with [[ui:companion.settings.storage.revert]]. Only the latest one is kept; another restore deletes the one before.
- **Foliole says my library can’t be opened?** On a computer, if the library file is damaged, choose Restore from Backup in that message and pick a backup. The damaged file is kept.
- **Why are PDFs and images missing after I restored a backup on another computer?** The backup does not contain them. Close Foliole on both computers and copy the contents of the attachments folder to the one on the other computer; files already there can be skipped. The folder is shown in settings → [[ui:settings.category.library.label]]. If you use several computers regularly, use sync instead of moving backups.
- **Can a backup from a computer be restored on the phone?** No. Use a sync group to bring material to the phone. A phone already in a sync group must leave it before restoring a backup.

## [data.merge-library] Merge another library
<!-- platforms: desktop -->
<!-- keywords: combine two libraries, import from backup, old computer, bring phone data to computer -->
<!-- related: rule.merge-scope -->

Adds the contents of another library or backup to the current library instead of replacing it.

- **Where**: [[ui:settings.backups.merge.title]] in settings → [[ui:settings.category.backups.label]] on a computer. Use [[ui:settings.backups.merge.choose]], then [[ui:settings.backups.merge.run]].
- Choose a computer library, a computer backup, or a phone backup.
- New material goes into its own "Merged material" folder together with its review history. Settings are not brought over.
- Existing material is not overwritten. If the other text differs, it is kept as an alternative version. Material you deleted here is not merged back in.
- Whether two pieces are the same depends on their identity, not on title or text. A file imported separately into both libraries will appear twice.
- Make a backup before merging.

## [data.backup-search] Search backup content
<!-- platforms: desktop -->
<!-- keywords: find deleted text, old version, something I wrote before, look inside backup -->

Look for lost or earlier content inside backups without restoring them.

- **Where**: [[ui:settings.backups.search.title]] in settings → [[ui:settings.category.backups.label]] on a computer.
- Searches titles and text. Results can only be previewed and do not change the current library.
- Content that was in Trash at the time is marked [[ui:settings.backups.search.trashed]].
- To get something back, copy it from the preview. There is no need to restore the whole backup.
