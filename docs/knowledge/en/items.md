# Item rules

## [rule.new-item] When a new item first appears
<!-- platforms: all -->
<!-- keywords: new item, new card, cloze made today, not in today's flow, first review, load balancing, spread out, many clozes, same day, tomorrow -->
<!-- related: rule.due, rule.learning-day, rule.item-grading -->

A new item, whether a cloze or one made by hand, is not due on the day it is made. Foliole schedules its first review on one of the next learning days.

- It picks the day with the fewest items already due among the next few learning days, 7 by default.
- Many items made at once are spread over those days, not put on one.
- [[ui:settings.review.newItemLoadBalancing.title]] sets the number of days, from 1 to 99. 1 puts every new item on the next learning day.
- An item made inside a Dive with a target date is scheduled no later than the start of its preparation period. If no later day is left before that, it is due today.

**Not the same as**

- An excerpt. It is a topic, not an item, and can be read as soon as it is made.

## [rule.item-grading] When an item comes back after a grade
<!-- platforms: all -->
<!-- keywords: again not coming back, grade, next interval, fsrs, days later, short-term learning steps, desired retention changed, existing due dates, edit card resets progress -->
<!-- related: rule.due, rule.new-item, rule.queue -->

Each grade schedules the next review from how well the item is remembered. The interval is calculated by the FSRS algorithm.

- [[ui:desktop.reviewActions.grade.again]] does not always bring the item straight back. By default it may come back at once, within minutes or hours, or days later: the better the item was known, the longer. It stays in today's list only if it is still due.
- With [[ui:desktop.nodeReview.shortTerm]] on for the item, or for a topic or folder above it, Again brings it back after about 1 minute for a new item and about 10 minutes for an item already in review. It is off by default.
- An interval of one day or longer makes the item due from the start of that learning day.
- A change to [[ui:desktop.nodeReview.desiredRetention]] does not move dates already set. It applies from each item's next grade. A higher value then gives shorter intervals.
- Editing the question or answer does not reset progress.

## [rule.item-stop] How to stop an item from appearing
<!-- platforms: all -->
<!-- keywords: stop reviewing a card, suspend item, pause card, dismiss item, shelve item, postpone item, remove from review, dismissed book cards still appear -->
<!-- related: rule.item-grading, rule.relearn -->

Items cannot be dismissed, shelved, or postponed, and there is no way to suspend one for a while.

- Dismiss and Shelve apply to topics. The items made from a dismissed or shelved topic keep appearing.
- To stop an item, move it to Trash. Moving a topic or folder to Trash takes the items inside it along, so they stop too. Restoring brings them back.
- [[ui:desktop.nodeList.menu.relearn]] does not stop an item; it only clears its progress.

## [rule.relearn] What Relearn does
<!-- platforms: all -->
<!-- keywords: relearn, start over, reset progress, forget history, restart a card, delete and recreate -->
<!-- related: rule.item-stop, rule.due, rule.new-item -->

Relearn clears the learning progress of one item or topic, so it starts again as never studied. There is no need to delete and recreate it.

- The content stays unchanged.
- An item is due again at once. It is not spread over later days like a newly made item.
- A topic loses its reading schedule, so it is due again at once.
- Relearn also removes a topic's own shelved state.
- It affects only the chosen material, not the topics or items made from it.

## [rule.postpone] How Postpone sets the date
<!-- platforms: all -->
<!-- keywords: postpone, delay, two weeks later, 0 weeks, undo postpone, never read topic -->
<!-- related: rule.reading-interval, rule.due, rule.item-stop -->

Postpone sets when a topic returns. It is for topics only.

- The weeks or days are counted from now, not added to the date the topic was already due.
- 0 cancels a postpone: the topic goes back to the date its last reading interval gives, or is due now if that date has passed.
- A topic never read can be postponed. It then enters the reading schedule.
- A dismissed topic cannot be postponed.
- Postpone does not change the length of the reading interval.
