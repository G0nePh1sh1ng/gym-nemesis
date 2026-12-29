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

| Variable                 | Purpose                                                       |
| ------------------------ | ------------------------------------------------------------- |
| `DEMO_MODE`              | `false` turns on real accounts. Anything else is sample mode. |
| `APP_URL`                | Site origin, without a path.                                  |
| `HEVY_CLIENT_ID`         | From the Hevy developer portal.                               |
| `HEVY_CLIENT_SECRET`     | From the Hevy developer portal. Server only.                  |
| `SESSION_ENCRYPTION_KEY` | 32 random bytes in base64. Encrypts tokens and the cookie.    |
| `DATABASE_PATH`          | Optional. Defaults to `./data/nemesis.db`.                    |

Make an encryption key:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Try the live mode without credentials

`node scripts/mock-hevy.mjs` runs a stand-in for Hevy's login and workout API with three
made-up users, and prints the three `HEVY_*` URLs to set.

## Hosting

Members and scores live in one SQLite file, so the app needs **one server process with a
disk that persists**. It will lose members on hosts that wipe the disk between requests,
such as serverless platforms. Moving to a hosted database means replacing
`src/lib/nemesis/store.ts` only.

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

## Limits worth knowing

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
