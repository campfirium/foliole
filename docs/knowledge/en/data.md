# Sync and backup rules

## [rule.sync-timing] When devices sync
<!-- platforms: all -->
<!-- keywords: does the phone sync in the background, how often does it sync, not arrived yet, automatic sync -->

Syncing runs while the apps are running. It is not a permanent live connection.

- On the local network the phone syncs on its own when you return to the app, when it has changes, and when the computer reports changes.
- The phone stops syncing when the app leaves the screen, apart from finishing what it had started.
- WebDAV sends about 60 seconds after a change and receives when the app starts or returns to the screen. It does not check on a fixed timer, so an app left open may not yet have the other device's latest changes.
- Attachments arrive when you open material that uses them.

## [rule.sync-webdav] What WebDAV carries
<!-- platforms: all -->
<!-- keywords: only WebDAV, reading schedule not synced, dismissed still shows on other device, reading position away from home, manual order not synced -->
<!-- related: rule.sync-timing -->

WebDAV relays part of what local network sync carries. The rest waits until the devices meet on the same network.

- Carried: topics, items, and folders with their text, title, location, shelving, and deletion; item review grades; alternative versions; Feed; and attachments as your limits allow.
- Not carried: a topic's reading schedule (Read, Later, postponed), Dismiss, reading position, the manual order you set by dragging, and settings.

## [rule.sync-conflict] Edits to the same material on two devices
<!-- platforms: all -->
<!-- keywords: both devices changed the same article, which version wins, no alternative button on a card, lost edit -->
<!-- related: rule.delete-devices -->

Title, location, and deletion merge separately, so a change made on only one side is kept. When both sides changed the text of a topic:

1. A version you chose with "set as body" wins.
2. Otherwise the version with more highlights and clozes under it wins.
3. If that is equal, the longer text wins.
4. If that is equal too, the later one wins.

- The other text of a topic is kept as an alternative version.
- Alternative versions exist only for topics. When both sides changed the text of an item or a folder, one is chosen and the other cannot be brought back in the interface.

## [rule.sync-settings] Which settings follow you
<!-- platforms: all -->
<!-- keywords: settings on phone change too, do preferences sync, backup settings per device, AI key sync -->

Most settings belong to one device.

- Carried with the library: review scheduling, search aliases, names of system entries, folder sorting and views, Readwise sources, Dive destinations, and web page rules.
- Kept on each device: general app settings, backups, import and publishing settings, and AI keys.

## [rule.backup-kept] Which computer backups are kept
<!-- platforms: desktop -->
<!-- keywords: are manual backups deleted, how often automatic backup, keep a backup forever, backup at a set time, retention -->

Manual and automatic backups are thinned by the same rules.

- By default Foliole keeps up to 8 hourly, 5 daily, 1 weekly, and 0 monthly backups within 2 GB. The newest one is always kept. Others go to the system Trash or Recycle Bin.
- To keep one for good, copy it somewhere else.
- Automatic backups follow the finest level in use (hourly by default), only while Foliole is running. No new file is made if nothing changed. Setting all four levels to 0 stops them. There is no way to pick a time of day.
- Safety snapshots made before a restore are kept separately, 2 by default.

## [rule.backup-phone] The phone keeps one backup
<!-- platforms: mobile -->
<!-- keywords: restore phone to three days ago, older phone backup, phone backup history -->
<!-- related: rule.backup-contents -->

The backup folder on the phone holds one backup of the library, which is overwritten as the library changes.

- With automatic backup on, it is written shortly after changes, while the app is open.
- You cannot go back a number of days with it. A mistake, including a deletion, is carried into it. Copy the file elsewhere to keep a point in time.

## [rule.backup-contents] What a backup does not contain
<!-- platforms: all -->
<!-- keywords: are feeds backed up, RSS subscriptions in backup, does backup include images and PDF -->

A backup holds the library: material, history, and settings.

- RSS subscriptions and feed articles you have not saved are kept separately and are in no backup, on the computer or the phone. Articles saved as topics are included.
- Computer backups leave out attachments. Phone backups include the attachments on the phone.

## [rule.merge-scope] What merging a library brings in
<!-- platforms: desktop -->
<!-- keywords: merge keeps reading progress, merge settings subscriptions, merge again -->

Merging another library brings in material and review history, with attachments where needed.

- It does not bring reading progress, Dismiss or other reading state, earlier versions, settings, or RSS subscriptions.
- A different text of the same topic is kept as an alternative version for 30 days, at most 3 per topic.
- Merging the same source again adds nothing twice.
