# Flow and review

## [flow.daily-practice] Learning with Foliole day by day
<!-- platforms: all -->
<!-- keywords: incremental reading, method, workflow, daily routine, getting started, how to learn, why it works, spaced repetition, active recall -->
<!-- related: rule.queue, rule.kinds -->

Read many things a little at a time, and turn what matters into questions that come back for review.

- Import what you want to read, highlight the passages worth keeping, and turn their key points into cloze items.
- Each day, open Flow and work through what it brings: articles, excerpts, and items, mixed together.
- Make a real attempt to recall each item before showing the answer. Reading can be looser: a chapter, a paragraph, or skip it for now.
- When time is short, switch to [[ui:desktop.reviewSession.mode.reviewFirst]] and only review items.

**Questions**

- **Why does this work?** Recalling an answer strengthens memory more than seeing it again, and reviews help most around the time you begin to forget. Mixing materials and spreading them over several days, with sleep in between, also tends to work better than finishing one thing in a single sitting.

## [flow.flow] Flow
<!-- platforms: all -->
<!-- keywords: study, what to do today, review queue, start reviewing, backlog, queue clear, overdue -->
<!-- related: rule.flow, rule.queue -->

Presents the topics to read and the items to review in order, so you do not have to decide what comes next.

- **Where**: the left toolbar on a computer, the bottom bar on the phone.
- Read a topic, then choose when to see it again. For an item, recall first, then show the answer and grade it.
- Stop at any time and continue later.

**Questions**

- **Does Queue clear mean everything is finished?** It means the Queue, the part of today's Flow with an end, is done. Other topics, and those you chose Soon for, can still follow; stop whenever you like.
- **What if a lot has piled up?** You do not need to clear it all at once. Higher priority tends to come first, so do as much as your time allows.

## [flow.reading-schedule] Reading schedule (Soon, Later, Read, Dismiss)
<!-- platforms: all -->
<!-- keywords: finished reading, read again, not now, stop showing, difference between later and read, custom interval -->
<!-- related: rule.reading-interval, rule.soon -->

After reading a topic, decide when it comes back.

- **Where**: the action bar while reading a topic in Flow.
- **Soon**: not now. It returns later the same day, after the rest of the list.
- **Later**: you read part of it and want to continue after a somewhat shorter interval.
- **Read**: you read part of it and want to continue after the normal interval. It does not mean "finished"; the topic will appear again.
- **Dismiss**: you are done with it or no longer want to read it. It stops appearing automatically.

**Questions**

- **Why do Later and Read give the same interval?** The first time you handle a topic, both use the same initial interval. From the second time on, Later is shorter than Read.
- **Can Later always wait a fixed number of days?** Yes. Enter the days in the [[ui:settings.review.later.title]] setting.

## [flow.grading] Grading items
<!-- platforms: all -->
<!-- keywords: score, rating, remember, forgot, again hard good easy, repeats immediately, undo grade -->
<!-- related: rule.item-grading -->

After seeing the answer, grade how hard it was to recall. Foliole schedules the next review from that.

- **Where**: the action bar in Flow once the answer is shown.
- [[ui:desktop.reviewActions.grade.again]]: you could not recall the answer.
- [[ui:desktop.reviewActions.grade.hard]]: you recalled it, with effort.
- [[ui:desktop.reviewActions.grade.good]]: you recalled it.
- [[ui:desktop.reviewActions.grade.easy]]: the answer was obvious.

Grade only how well you recalled it before seeing the answer. Do not choose by how soon you want to see it again.

**Questions**

- **I chose Again and the same item came straight back?** That is normal when it is due again very soon: it repeats when nothing else is due. If you recall it this time, grade it accordingly.
- **I chose Again and the item did not come back today?** A well-known item can be scheduled days later even after Again.
- **I chose the wrong grade?** Use [[ui:desktop.command.undo]] and grade it again. On the phone, the undo button is at the top of the item page.

## [flow.mode] Flow mode
<!-- platforms: all -->
<!-- keywords: only review, only reading, no review today, mode resets -->

Choose what Flow gives you: [[ui:desktop.reviewSession.mode.recommended]] (recommended), [[ui:desktop.reviewSession.mode.reviewFirst]], or [[ui:desktop.reviewSession.mode.readingOnly]].

- **Where**: the mode button in the Flow action bar on a computer; the ⋯ menu in Flow on the phone.
- [[ui:desktop.reviewSession.mode.reviewFirst]] gives items only and does not continue with topics when they are done. To read, switch back to [[ui:desktop.reviewSession.mode.recommended]].
- [[ui:desktop.reviewSession.mode.readingOnly]] gives topics only, for times when you do not want to review.

**Questions**

- **Why did the mode change back the next day?** On a computer the other two modes are temporary, and a new day returns to [[ui:desktop.reviewSession.mode.recommended]]. The phone keeps the mode you chose.

## [flow.dive-session] Flow within a Dive
<!-- platforms: all -->
<!-- keywords: study one subject, focus on one topic, study one folder, limit flow -->

Study only the material in one Dive and leave the rest alone for now.

- **Where**: the menu of the Dive → [[ui:desktop.nodeList.dive.startFlow]].
- Due material in the Dive comes first. After that you can go on to its unread material.
- It stops at the end of each part, where you can continue, switch to another Dive, or return to the whole library.

**Questions**

- **Can I study just a folder or a Virtual?** Not directly. Add the folder to a Dive, or convert the Virtual to a Dive, and start from there.

## [flow.priority] Priority
<!-- platforms: all -->
<!-- keywords: importance, what comes first, P0, order, enforce priority -->
<!-- related: rule.priority -->

Decides what comes first among due material, from P0 to P9. A smaller number means higher priority.

- **Where**: the menu of the material or folder → [[ui:desktop.nodeReview.title]].
- Due P0 topics always come before other topics, and due P0 items before other items. P1 to P9 are mixed: smaller numbers come up more often, but larger ones still get a turn.
- Material without its own setting uses the priority of the topic or folder above it. Set priorities mainly on folders rather than one by one.
- Turn on [[ui:desktop.nodeReview.priority.enforce]] for a folder to apply its priority to everything inside. Priorities set on the material itself are kept but not used meanwhile. If an inner folder also has it on, the one closest to the material wins.

**Questions**

- **Are ten levels enough for thousands of topics?** Usually, because even a large library tends to have only a few dozen folders to set. Finer values are hard to tell apart consistently and take effort to maintain, while changing little about what you see each day.

## [flow.postpone] Postpone a topic
<!-- platforms: all -->
<!-- keywords: delay, push back, read in a few weeks, snooze -->
<!-- related: rule.postpone -->

Have a topic appear again after a number of days or weeks, for example when the next chapter depends on something you have not learned yet.

- **Where**: the right-click menu of a topic on a computer, also available in Flow. On the phone, long-press a topic while browsing, or use the ⋯ menu of the reading page.
- Choose a number of weeks or enter the days, counted from now. 0 cancels a postpone.
- For topics only. Items are scheduled by their grades.

**Questions**

- **How is it different from Later?** Later means you read part of it, and Foliole decides when to continue. With Postpone you choose the time yourself. Flow on the phone has only Later.

## [flow.dismiss-relearn] Dismiss and Relearn
<!-- platforms: all -->
<!-- keywords: ignore, stop showing, stop appearing, finish reading, reset progress, start over, bring back dismissed, resume ignored topic reading -->
<!-- related: rule.item-stop, rule.relearn -->

Dismiss stops a topic from appearing automatically. Relearn clears its progress and starts over.

- **Where**: the menu of the topic. Dismiss is also in the Flow action bar.
- Dismiss does not delete the topic. It stays where it is and can be opened at any time. Excerpts and items made from it keep appearing.
- [[ui:desktop.nodeList.menu.dismissTopic]] in the menu also stops the sections and excerpts under it, while items continue to be reviewed. The phone also has [[ui:companion.workspace.dismissEntireTopic]], which starts from the outermost book or article.
- Relearn works for topics and items and does not affect material made from them.
- Items cannot be dismissed. To stop one from appearing, move it to Trash.

**Questions**

- **How do I continue reading something I dismissed?** Right after a mistake, just undo. Later, find the topic and choose [[ui:desktop.nodeList.menu.relearn]] in its menu, on a computer or the phone.

## [flow.shelve] Shelve
<!-- platforms: all -->
<!-- keywords: set aside, pause reading, hide for now, read later, unshelve -->

Set material aside for now and continue later from the same progress.

- **Where**: the menu of the topic: [[ui:desktop.nodeList.menu.shelveTopic]] on a computer, [[ui:companion.workspace.shelve]] on the phone.
- The topic and the topics made from it stop appearing, and each keeps its reading state. Items continue to be reviewed.
- Excerpts cannot be shelved on their own. On a computer, only outermost topics can be shelved, such as a whole book or article.
- [[sys:shelved]] under Virtual lists every shelved topic. Unshelve them there.

**Questions**

- **Shelve or Dismiss?** Shelve what you mean to continue later. Dismiss what is finished or no longer interesting.

## [flow.sequential] Sequential reading
<!-- platforms: all -->
<!-- keywords: read in order, chapter by chapter, start to finish, series, next chapter does not appear -->
<!-- related: rule.sequential-release, rule.queue -->

Presents a book or folder one topic at a time in order, for material meant to be read from start to finish.

- **Where**: the menu of a folder, or of a topic directly in a folder such as a book → [[ui:desktop.nodeList.menu.enableSequentialReading]]. You can also choose it when importing an EPUB.
- Only the first topic appears at the start. Read to the end and choose Read, and the next one appears later in Flow. Dismiss works too.
- To stay with the same book or folder, use [[ui:companion.reading.readNextTopic]] or [[ui:companion.reading.dismissNextTopic]] at the end of the topic. The next one opens right away.
- Topics still waiting do not appear in Flow. They return when sequential reading is turned off.
- Excerpts you make in a book do not wait for their turn. They appear in Flow on their own schedule.

**Questions**

- **I chose Read, so why did the next one not appear?** Choose Read at the end of the topic. In the middle, Read only schedules this topic to be continued.
- **I used Dismiss and the next one still did not appear?** With sequential reading on a folder, excerpts of the topic that are not finished come first. Use [[ui:desktop.nodeList.menu.dismissTopic]] to stop the topic together with its excerpts.
- **Why does the Flow list never get shorter?** Finishing a topic makes the next one available right away. It is not part of today's Queue. On a computer, a line in the list on the right marks where the Queue ends, and a small sprout next to the heading means it is clear. You can stop there and continue another day.

## [flow.deep-dive] Deep Dive (experimental)
<!-- platforms: all -->
<!-- keywords: exam, test preparation, cram, target date, extra review -->

Give a Dive a target date and get extra review before it, for example before an exam.

- **Where**: the menu of the Dive → [[ui:desktop.nodeList.dive.settings]]. Turn it on and set the target date and the number of days to prepare.
- During the preparation period, finish the Dive's regular work for the day, then choose [[ui:desktop.diveCheckpoint.enterDeep]] to review upcoming items early.
- You can finish the extra review or stop at any time. You do not have to finish all the material before starting.
- The target date itself still counts. It ends automatically afterwards; set a new date to continue.

**Questions**

- **Why do I not see the option to start?** Check that the preparation period has begun and that the mode is not [[ui:desktop.reviewSession.mode.readingOnly]]. If you are at [[ui:desktop.nodeList.dive.initialDone]], choose [[ui:desktop.diveCheckpoint.continue]] and finish the rest of today's work first.

## [flow.review-options] Separate review settings
<!-- platforms: all -->
<!-- keywords: retention, per folder settings, remember better, short-term steps -->

Set review requirements for one folder, topic, or item without affecting anything else.

- **Where**: the menu of the material → [[ui:desktop.nodeReview.title]].
- **Desired retention**: the share you want to recall when reviewing. A higher value means better memory and more reviews.
- **Short-term learning steps** (experimental): extra reviews for new items. Use them only for material that needs more practice at the start.
- Without its own settings, material uses those of the topic or folder above it, then the global ones.

## [flow.navigate] Look back and move around
<!-- platforms: all -->
<!-- keywords: previous, back to source, see context, undo, parent topic -->

While in Flow, visit the material above or next to the current one, or return to what you just saw.

- **Up**: to see the context of an excerpt, go up to the topic it came from. On the phone, tap the path on the page.
- **Back and forward**: on a computer, move between things you have viewed. This does not undo grades or reading choices. A computer can also go down and sideways in the tree; the phone cannot.
- **Undo**: go back one step and choose again. On the phone, use [[ui:desktop.command.undo]] in the ⋯ menu or swipe in from the left edge of the screen.

## [flow.stats] Study statistics
<!-- platforms: all -->
<!-- keywords: time spent, number of reviews, heatmap, workload, day starts at 4 -->

See by date how many topics and items you handled, how many are coming due, and how long you spent.

- **Where**: the command [[ui:desktop.command.openReviewCalendar]] on a computer, [[ui:desktop.reviewCalendar.title]] in settings on the phone.
- A computer totals active time by month. The phone shows the overall active time.
- For the current Flow only, use the clock icon in the action bar on a computer or the ⋯ menu in Flow on the phone.

**Questions**

- **Why does work after midnight count for the day before?** A new day starts at 4 a.m. by default. You can change this in settings.
