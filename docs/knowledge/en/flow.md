# Flow rules

## [rule.flow] How Flow builds and orders the day's list
<!-- platforms: all -->
<!-- keywords: flow list, daily list, session, order, mixing topics and items, different order on another device, two devices, progress sync, never ends -->
<!-- related: rule.queue, rule.due, rule.priority, rule.soon, rule.learning-day -->

Flow is one list for the current learning day. It holds the items to review and the topics to read that are due that day. The Queue is the part of it with an end; Flow itself goes on after that end while anything is available.

- The list is made when Flow is first opened in a learning day. A new learning day makes a new list.
- In [[ui:desktop.reviewSession.mode.recommended]], items and topics are interleaved: by default 5 items, then 1 topic. [[ui:settings.search.reviewMix.title]] changes the ratio. The other two modes give only items or only topics.
- An item with a short waiting time, for example after Again, is shown when its time comes, ahead of the rest.
- When material is added, removed, or becomes available during the day, the list is updated. What was already in it keeps its place, and new material joins at the end.
- After the last entry, Flow goes through the list again for whatever is still available.

**Devices**

- Each device keeps its own list, order, and place in it, so the order can differ between a computer and a phone.
- With local network sync, what was handled syncs: grades, reading choices, Soon, undo, and the day's totals. Work done on one device does not have to be done again on the other once both have synced.

**Not the same as**

- Queue: only the first part of this list.
- A Dive: its Flow has parts of its own and covers only the material in that Dive.

## [rule.queue] What the Queue contains and when it is clear
<!-- platforms: all -->
<!-- keywords: queue clear, cleared, continue after clear, queue contents, end of queue, due topics left, mode switch, clear again after sync, reopened, again, round -->
<!-- related: rule.flow, rule.due, rule.soon, rule.sequential-release -->

The Queue is the part of the day's Flow that has an end. It is set when the day's list is made. Passing its end is “Queue clear”; Flow can continue afterwards. It is one part per day, not a series of rounds.

**What is in it**, by the mode in use when the list is made:

- [[ui:desktop.reviewSession.mode.recommended]] with items due: all due items, plus the topics interleaved among them, up to the last due item. Other due topics are still in Flow, but not in the Queue.
- [[ui:desktop.reviewSession.mode.recommended]] with no items due: all topics available to read.
- [[ui:desktop.reviewSession.mode.reviewFirst]]: the due items only.
- [[ui:desktop.reviewSession.mode.readingOnly]]: all topics available to read. This mode has a Queue too.

Material that becomes due later the same day is not in the Queue when it is set.

**When it is clear**

- Clear means Flow has moved past the end of that part. It does not mean every topic is read, and due topics can remain.
- A topic given Soon and an item graded Again move behind and no longer hold the Queue open, however often that happens. Deleted or shelved material drops out.
- Changing the mode during the day does not set the Queue again. After a change to [[ui:desktop.reviewSession.mode.reviewFirst]], topics left in it are passed over, so it can become clear without them.

**When it stops being clear**

- If new material arrives, for example by sync or import, and belongs in the Queue by the rules above, such as a newly due item, the Queue is open again until that is done. Material already handled does not return because of this.
- The next topic released by sequential reading does not join that day's Queue.

## [rule.due] When an item or topic becomes due
<!-- platforms: all -->
<!-- keywords: due time, available today, tomorrow, exact time, not appearing, missing from flow, overdue, new item, one day interval -->
<!-- related: rule.learning-day, rule.reading-interval, rule.queue, rule.sequential-release, rule.new-item -->

Due means the material may appear in Flow. It stays due until it is handled; overdue material is not lost.

**Items**

- An interval of one day or longer: due from the start of the learning day it falls on, not at the exact hour.
- A shorter interval, such as a learning step or Again: due at the exact time.
- A newly made item is first due on a later learning day, not at once. An item without any schedule, for example after Relearn, is due at once.

**Topics**

- If the scheduled time falls in a later learning day than the last time the topic was handled, it is due from the start of that day. A topic read at 15:00 with a one-day interval is available from the start of the next learning day, 04:00 by default, not only from 15:00.
- Within the same learning day, it is due at the exact time.
- A topic never handled is due from its creation.

**What does not appear even when due**

- Material in Trash, and material with no content.
- Topics that are dismissed, shelved (or inside something shelved), or waiting in sequential reading.
- Shelving a topic does not stop its items; they are still reviewed.

## [rule.learning-day] When a learning day starts and ends
<!-- platforms: all -->
<!-- keywords: day boundary, midnight, after midnight, 4 am, 2 am, new day, day starts, late night, tomorrow's items, time zone -->
<!-- related: rule.due, rule.flow, rule.queue -->

A learning day runs from the hour in [[ui:settings.search.reviewDayStart.title]] to the same hour the next calendar day. The default is 04:00, local time; any full hour from 0 to 23 can be set.

- Work before that hour belongs to the previous day. At 02:00 it is still yesterday, in Flow and in the statistics.
- Items and topics scheduled for the next day become available at that hour, not at midnight, so they do not appear at 02:00.
- A new learning day makes a new Flow list with a new Queue.
- Waiting times shorter than a day, such as after Again, follow the clock and are not tied to this hour.

**Devices**

- The device that opens the day's Flow first fixes when that day starts and ends, and synced devices share it until it ends. This keeps two devices in different time zones on the same day.

## [rule.priority] How priority decides what comes first
<!-- platforms: all -->
<!-- keywords: P0, P1, P5, P9, P0 vs P1, weight, chance, probability, lower priority first, default priority, inherit, enforce, always first -->
<!-- related: rule.flow, rule.reading-interval, rule.queue -->

Priority goes from P0 to P9; a smaller number is more important. It orders material that is due. It does not make anything due earlier or later by itself.

- **P0** is absolute: due P0 topics come before all other topics, and due P0 items before all other items.
- **P1 to P9** are chances, not a fixed order. A smaller number is picked more often, but a P7 can come before a P1. By default P1 is 5 times as likely to be picked as P9. [[ui:settings.search.reviewPriorityWeight.title]] changes this; 1 gives all of them the same chance.
- Topics and items are ordered separately and then interleaved. In [[ui:desktop.reviewSession.mode.recommended]] a P0 topic therefore waits for its place among the items, and may come after several of them.
- At the same priority, items more likely to be forgotten come first, and topics from different sources are spread out.

**Where a priority comes from**

- The material's own setting, else the nearest topic or folder above that has one, else [[ui:settings.search.reviewDefaultPriority.title]], P5 unless changed.
- A folder with [[ui:desktop.nodeReview.priority.enforce]] on overrides the settings of everything inside. The nearest such folder wins.

**Effect on reading intervals**

- For topics, priority also sets how fast the interval grows: higher priority grows more slowly, so the topic returns more often. Item intervals come from grades and do not depend on priority.

## [rule.reading-interval] How long until a topic returns
<!-- platforms: all -->
<!-- keywords: reading interval, read again, later vs read, growth factor, initial interval, how many days, next reading, formula, calculation -->
<!-- related: rule.due, rule.priority, rule.soon, rule.sequential-release -->

Read and Later both schedule a topic to return after an interval counted from now.

- **First time**: both use [[ui:settings.search.reviewInitialInterval.title]], 1 day by default.
- **Read, after that**: the previous interval times a growth factor. The factor depends on priority, evenly from 1.1 at P1 to 1.5 at P9, so 1.3 at the default P5; P0 uses the P1 factor. For P5: about 1 day, 1.3 days, 1.7 days, 2.2 days. [[ui:settings.search.reviewIntervalGrowth.title]] changes the range.
- **Later, after that**: the previous interval times the square root of that factor, about 1.14 at P5. It is somewhat shorter than Read, not a fixed number of days less.
- Neither gives less than the initial interval.
- The day a topic returns follows the rules for due topics: it is available from the start of that learning day.

**Exceptions**

- With a number of days in [[ui:settings.review.later.title]], Later always waits that many days, the first time included. It then leaves the interval used by the next Read unchanged. 0 returns to the calculation above.
- Soon does not use or change the interval. Dismiss ends the schedule.

**Not the same as**

- Item intervals. Those come from the grades and the desired retention, not from these factors.

## [rule.soon] What Soon does
<!-- platforms: all -->
<!-- keywords: soon again, comes back today, skip for now, not now, end of list, soon and schedule, no other topics -->
<!-- related: rule.queue, rule.flow, rule.reading-interval -->

Soon puts the current topic off within the same day. It is for topics only.

- The topic moves to the end of the day's list and comes back in the same Flow after the rest.
- Its reading schedule does not change: no new interval, and it does not count as another pass. It stays due.
- It no longer holds the Queue open. The Queue can be clear while Soon topics are still waiting, and they are one reason Flow continues after that.
- Soon can be chosen again when it comes back. If nothing else is available, the topic stays and Foliole says there are no other topics.
- If it is still not read when the learning day ends, it is due the next day like any other due topic.

**Not the same as**

- Later: sets a new interval, normally a day or more.

## [rule.sequential-release] When sequential reading releases the next topic
<!-- platforms: all -->
<!-- keywords: next chapter, released, locked, waiting chapter, excerpts in a book, read in order, folder order, unfinished excerpts, list stays the same length -->
<!-- related: rule.queue, rule.due, rule.reading-interval -->

With sequential reading on, one topic of a book or folder is available and the ones after it wait. Waiting topics do not appear in Flow.

**What releases the next one**

- Read chosen at or near the end of the topic. Read in the middle only schedules that topic to return.
- Dismiss, anywhere in the topic, or moving the topic to Trash.
- Later and Soon do not release anything.

**Order**

- A book follows its own order, including its nested sections. A folder follows its manual order.
- In a book or another topic, only chapters take turns: sections of an imported book, parts of a split topic, and topics added by hand. Excerpts, and anything under them, are available at once and follow their own schedule. They neither hold back the next chapter nor release it.
- Topics that are dismissed, shelved, or in Trash are skipped.
- With sequential reading on a folder, a topic dismissed while excerpts under it are still unfinished keeps its place, and the next one waits until those are dismissed too. Read at the end is not held back by excerpts.

**Effect on Flow**

- The released topic is available at once and joins the end of the day's list, but not that day's Queue. The list can therefore stay the same length while you read, and a Queue that is clear stays clear.
- Read & Next Topic and Dismiss & Next Topic open the next one immediately instead.
- Turning sequential reading off, or moving a waiting topic out of the book or folder, makes it available as usual.
