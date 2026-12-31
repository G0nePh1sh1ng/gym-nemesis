# Gym Nemesis

Get matched with a lifter your size, fight every week on progress, and read the trash
talk. A Hevy Labs entry in the Funniest Idea category.

An independent companion for Hevy. Not made, sponsored or endorsed by Hevy.

![A weekly result in the arena](docs/screenshots/arena.png)

## What it does

- **Matches you with one rival.** Similar strength on the lifts you share, similar
  training frequency, and weight class if you give one. Both people must agree first.
- **Scores each week against your own normal.** 100 is a normal week for you, based on
  your last eight weeks, so a beginner can beat a veteran.
- **Names a winner** for every week, month and year.
- **Writes the trash talk** at three levels. Every joke is about something the logs
  show. No AI is involved, and no joke is about bodies, injuries, food or weight.
- **Rates both of you out of 99.** Six ratings and an overall, side by side on a spider
  chart.
- **Runs a season.** Agree a length, a weekly goal and a forfeit. Every week scores
  points by rules you both accept. No money is involved.
- **Lets you pick your rival.** Send one person a private link, or be matched.
- **Summons your ghost.** With no rival yet, you fight yourself from up to 12 weeks ago.
- **Makes a share card** as a PNG.

## Run it

```powershell
pnpm install
pnpm dev
```

It starts with a sample fight and needs no account. Requires Node 24.

### Use real Hevy accounts

1. Create an OAuth app at [developers.hevy.com/apps](https://developers.hevy.com/apps)
   with only the `read-workout` scope.
2. Set its redirect URI to `${APP_URL}/api/hevy/callback`.
3. Optional: set its webhook URL to `${APP_URL}/api/hevy/webhook`, so scores update when
   a workout is saved. Without it they update when either rival opens the arena.
4. Copy `.env.example` to `.env.local` and fill it in with `DEMO_MODE=false`.

| Variable                 | Purpose                                                                      |
| ------------------------ | ---------------------------------------------------------------------------- |
| `DEMO_MODE`              | `false` turns on real accounts. Anything else is sample mode.                |
| `APP_URL`                | Site origin, without a path.                                                 |
| `HEVY_CLIENT_ID`         | From the Hevy developer portal.                                              |
| `HEVY_CLIENT_SECRET`     | From the Hevy developer portal. Server only.                                 |
| `SESSION_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts tokens and the cookie.                   |
| `DATABASE_PATH`          | Optional. Defaults to `./data/nemesis.db`.                                   |
| `CONTACT_EMAIL`          | Optional. Shown on the privacy page, which links to GitHub Issues without it |

Make an encryption key:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Try the live mode without credentials

`node scripts/mock-hevy.mjs` runs a stand-in for Hevy's login and workout API with three
made-up users, and prints the three `HEVY_*` URLs to set.

## Put it online (Railway Free)

Members and scores live in one SQLite file, so the app needs **exactly one copy running,
with a disk that lasts**. Never raise the number of replicas, and do not use a serverless
host.

1. In Railway, make a project from this repository. It finds the `Dockerfile` by itself.
2. Add a volume to the service, mounted at `/data`. Do this before anyone signs in.
3. Under Settings, set the healthcheck path to `/api/health` and keep replicas at 1.
4. Under Networking, generate a domain.
5. Add these variables:

| Variable                 | Value                                                                        |
| ------------------------ | ---------------------------------------------------------------------------- |
| `DEMO_MODE`              | `false`                                                                      |
| `APP_URL`                | The domain, such as `https://example.up.railway.app`, with no path           |
| `HEVY_CLIENT_ID`         | From the Hevy developer portal                                               |
| `HEVY_CLIENT_SECRET`     | From the Hevy developer portal. Secret                                       |
| `SESSION_ENCRYPTION_KEY` | A new key, not the one from your laptop. Secret, and never change it         |
| `CONTACT_EMAIL`          | Optional. Shown on the privacy page, which links to GitHub Issues without it |

`DATABASE_PATH` is already `/data/nemesis.db` in the `Dockerfile`. Changing the key makes
every stored Hevy token unreadable, so everyone would have to connect again. 6. In the Hevy developer portal, set the redirect address to `<APP_URL>/api/hevy/callback`,
and the webhook, if you use it, to `<APP_URL>/api/hevy/webhook`. 7. Open `<APP_URL>/api/health`. It answers `{"status":"ok"}` when the settings are there, the
volume is attached and the database works.

**What to expect on the free plan.** The service sleeps after some quiet minutes, and the
first visit after that can be slow or show a 502 once. Every deploy is a short outage,
because two copies must never share the volume. Memory is capped at 0.5 GB, and the
`Dockerfile` limits Node's heap to 256 MB to stay inside it.

### Backup and restore

`pnpm backup`, or `node scripts/backup.mjs` inside the container, writes a consistent copy to
`backups/` beside the database while the app keeps running, checks it, and removes copies
older than a week. That copy is on the same volume, so it helps against a bad change and not
against losing the volume. For that, use the volume's own Backups tab in Railway with the
daily schedule, which keeps copies for six days. Do not use the weekly or monthly schedule:
the privacy page promises that backups are gone within a week.

To restore, follow the steps at the top of `scripts/backup.mjs`. Anyone who left after the
copy was made is deleted again when the app starts.

## How a week is scored

| Part       | Share | Measured as                                                 | Range          |
| ---------- | ----- | ----------------------------------------------------------- | -------------- |
| Strength   | 50%   | Best estimated 1RM per lift against your usual session best | 60% to 140%    |
| Work       | 25%   | Working sets against your usual week                        | capped at 120% |
| Turning up | 25%   | Workouts against your usual week                            | capped at 115% |

- Strength counts four times over: 5% stronger than normal gives 120% for that part.
- Estimated 1RM uses the Epley formula on sets of 12 reps or fewer. It is an estimate, so
  scores less than one point apart are a draw.
- The caps mean nobody wins by overtraining.
- A baseline needs three weeks and four workouts. After a long break it starts again.
- A month or year goes to whoever won more weeks, then to the better average.
- Weeks run Monday to Sunday in each lifter's own time zone. Results older than last week
  are final, so later edits in Hevy do not rewrite them.

## Ratings

0 to 99 on fixed scales, from the twelve finished weeks before this one. The scales are
set by hand and never by comparing users, because Hevy's terms do not allow that. The
formulas are in `src/lib/nemesis/ratings.ts` and in "How the score works" in the app. A
rating without enough logged behind it says so, and never shows as zero.

## How a season is scored

Both lifters accept the rules before anything counts. Later changes also need both, and
start the next Monday. These are the defaults, and each number can be changed.

| Rule                         | Points per week                                           |
| ---------------------------- | --------------------------------------------------------- |
| Workouts against a goal of 3 | -1 for each missed, +1 for each extra, up to +2           |
| Volume against own normal    | 0 within 5%, 1 up to 15%, 2 beyond, won or lost           |
| No leg work                  | -5                                                        |
| No push work, no pull work   | -2 each. Only areas in the training goal count            |
| Too few hard sets            | -2 when under half the sets were within 3 reps of failure |

- Two workouts in a day count as one. Warm-up sets never count.
- Normal volume is the median of the trained weeks in the last eight, and needs three.
- A week with no training costs the missed workouts and the leg work, and nothing else.
  A trained week never scores below that.
- A part week at the start or end only counts workouts, against a goal cut to its days.
- Reps in reserve are 10 minus RPE. Sets without an RPE are taken as hard, so they never
  cost points.
- The current week is shown as at risk and counts once it closes on Sunday night in each
  lifter's own time zone. Level totals are a draw.
- Areas are read from exercise names in `src/lib/nemesis/areas.ts`, because the app does
  not ask for Hevy's exercise list. If a week has a name it does not know, no area counts
  as skipped that week.

## Limits worth knowing

- Strength ratings only know five barbell lifts, and do not adjust for body size.
- Volume counts logged weight, so bodyweight sets add nothing to it.

- Lifts are compared by exercise, so machine numbers can differ between gyms. This only
  affects matching. Scores compare you with yourself.
- Hevy allows 10 connected accounts until the app is approved, so real matches will be
  rare before then.

## Code map

- `src/lib/nemesis/` scoring, fights, matching, trash talk, storage and syncing
- `src/lib/hevy/` login, token refresh, API client and webhook signature
- `src/app/` pages, share card and routes

Checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

Fonts: Anton and Archivo, under the SIL Open Font License.
