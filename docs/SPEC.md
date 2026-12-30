# Gym Nemesis product spec

## User

Someone who logs in Hevy, trains regularly, and would train harder out of spite.

## Core flow

1. Connect Hevy with read-only access to workouts.
2. Pick a ring name from lists, and choose whether to be matched with a real person.
3. Fight a ghost straight away. Fight a rival once a fair one joins.
4. Read who won the week, month and year, then share the card.

## Decisions

- **Score against your own baseline.** Raw totals would always favor the stronger lifter.
- **One rival, no leaderboard.** Hevy's terms (5 and 6d) restrict sharing scores and
  combining data across users. A pair who both agreed is the smallest version of this.
- **Ratings are absolute, winning is not.** The spider chart uses fixed scales for
  bragging. The week still goes to progress against your own normal.
- **A season is agreed, not assigned.** Rules lock once both accept. A change needs both
  and starts the next Monday, so points already won stay as they were.
- **Typed forfeits are only for lifters who invited each other.** Matched rivals pick
  from a list. Money is refused.
- **Invite links** are random, work once, last a week and can be cancelled. Making one
  stops matching. The guest sees the sharing list before accepting.
- **New sharing means asking again.** People who joined before ratings share only what
  they agreed to until they save the new list.
- **Areas come from exercise names.** `read-exercise` would give real muscle groups, and
  is the better choice if custom exercises turn out to be common.
- **Ring names are picked, not typed.** Rivals are strangers, so there is nothing to
  moderate and no real name to leak.
- **Weekly cards are stored, workouts are not.** The cards are all a rivalry needs.
- **Weight class is asked for, not read.** Reading body measurements from Hevy would need
  another permission and can count as health data.
- **Jokes are a fixed list.** No cost, no data sent to an AI provider, and nothing cruel
  can slip out.

## Needs Hevy's approval

Terms clause 5 says sharing a score with another user needs Hevy's approval, the user's
authorization, and a way to stop. That now includes ratings, season points and forfeits. The app has the last two. Ask for the first in the app
review, and describe the matching plainly.

## Privacy

- Permission: `read-workout` only.
- Disconnecting here deletes every row at once.
- Removing the app in Hevy deletes the data on the next sync or webhook that is refused.
- A rival only sees weeks from the match onwards.

## Out of scope

- Writing to Hevy, chat between rivals, leaderboards, email digests.

## Open questions

- Hosting: needs a server with a persistent disk, or a hosted database.
- The privacy page needs a contact address before real users join.
