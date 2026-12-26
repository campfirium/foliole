# Organizing and linking rules

## [rule.move-inherit] What moving material changes
<!-- platforms: all -->
<!-- keywords: move to another folder, priority after move, progress after move, settings inherited -->
<!-- related: rule.priority, rule.sequential-release -->

Moving changes where material is kept. It keeps its own settings, review schedule, and reading progress.

- What it has not set itself, it now takes from the new place.
- A destination with priority enforcement on overrides its priority.
- With sequential reading in the old or new place, which topic is waiting is worked out again.

## [rule.dive-members] What belongs to a Dive
<!-- platforms: all -->
<!-- keywords: add a chapter to a dive, add one excerpt or item to a dive, does a dive include cards, dive contents change -->

What you add to a Dive is a folder, or a topic that sits directly in a folder or at the top level.

- Sections of a book, excerpts, and items cannot be added on their own.
- Flow in a Dive covers every topic and item under what you added, including excerpts and cards.
- Membership follows the folders: material added to a source folder joins, and material moved out leaves.

## [rule.virtual-members] What a hand-picked Virtual holds
<!-- platforms: all -->
<!-- keywords: add a card to a virtual, add a folder to a virtual, favorites list contents, items in virtual -->

You can add topics, including sections and excerpts, and folders. Items cannot be added.

- A folder contributes the topics in it and in its subfolders, and follows later changes to them.
- What sits under an added topic is not listed automatically. Add it separately.

## [rule.link-rename] Links after renaming or deleting
<!-- platforms: all -->
<!-- keywords: rename breaks links, backlinks disappeared, link to deleted topic, two topics with the same title -->
<!-- related: rule.trash-restore -->

A link written as a title in double square brackets finds its target by that title, ignoring letter case.

- Renaming a topic does not rewrite such links, so they stop pointing to it.
- Material in Trash is ignored. Selecting a title link to it on a computer creates a new topic with that title, so restoring the old one later leaves two.
- With several topics of the same title, a link opens one of them, and all of them count its backlink.
- Links that Foliole made with an internal ID during import are not affected by renaming. If the target was deleted, they say it no longer exists.
