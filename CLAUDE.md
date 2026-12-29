# Project guide

## Product direction

An opt-in rival matched only among users of this app, scored on progress against each person's own baseline. See docs/SPEC.md for the decisions and README.md for the scoring.

## Stack and commands

- Next.js App Router, React, strict TypeScript, Tailwind CSS, pnpm
- Run pnpm dev, pnpm lint, pnpm typecheck, pnpm test, and pnpm build

## Privacy and quality

- Never commit .env*, keys, or tokens.
- Hevy's OAuth, scopes, limits and terms are published at https://developers.hevy.com. Check there, never guess.
- Store weekly score cards only, never workouts. Show a rival nothing beyond what the consent text on /join lists.
- Jokes must be true to the log and never about bodies, injuries, food or weight.
- Keep Hevy data access minimized and transparent.
- Preserve demo mode; do not implement writes without explicit approval in the concept scope.
