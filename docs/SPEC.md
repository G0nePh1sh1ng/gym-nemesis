# Roast Agent product spec

## Status

Scaffolding only. AI generation, weekly cards, and Hevy write operations are
planned, not implemented.

## User

An athlete who enjoys playful gym humor and wants to opt in to jokes about
their own training without surprise edits or public sharing.

## Core flow

1. Review the data and AI-processing disclosures and connect Hevy.
2. Explicitly enable roasts and choose a tone and excluded topics.
3. Generate a draft from selected workout sets and review it.
4. Approve an individual draft before writing it to a workout description.
5. Optionally review a weekly recap card and choose whether to share it.

## Must-have features

- Explicit, revocable opt-in before workout data is sent for AI processing.
- User-controlled tone and boundaries, with respectful-output safeguards.
- A draft preview and affirmative approval for each Hevy description write.
- Clear indication of which workout will be changed and a recoverable error
  state if the write fails.
- Optional weekly card that is private by default and never shared automatically.
- Transparent provider/data-retention disclosures; never train models on user
  workout data.

## Hevy scopes needed

The concept needs read access to selected workouts and write permission for
workout descriptions only after explicit user approval. The published API spec
does not define OAuth scope names or confirm this write capability; verify
availability and exact minimum scope names in current official Hevy
documentation before configuring an app. Do not request write access until the
provider confirms it is supported.

## Out of scope

- Unprompted or bulk edits to workout descriptions.
- Public posting, contacting others, or sharing without a separate user action.
- Using Hevy data to train or fine-tune AI models.
- Insults about protected or sensitive personal traits.
- Implementing the AI provider or Hevy writes in this scaffold.

## Open questions

- Which AI provider and retention terms meet Hevy and user privacy requirements?
- Which tone controls and excluded topics should be available?
- Does the Hevy API support updating workout descriptions, and under which
  exact approved OAuth scope?
- How should users undo or remove an approved description edit?
- What should the weekly card include, and which export/share options are safe?
- How does the one-app-per-developer Labs rule affect the competition plan?
