import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CopyTalk } from "@/components/copy-talk";
import { SharingTerms } from "@/components/sharing-terms";
import { PageFrame } from "@/components/site-layout";
import { TimeZoneField } from "@/components/time-zone-field";
import { getOAuthConfiguration, isDemoMode } from "@/lib/hevy/config";
import { getOpenedInvite } from "@/lib/hevy/session";
import { getCurrentMember } from "@/lib/nemesis/arena";
import { WEIGHT_CLASSES } from "@/lib/nemesis/matching";
import { RING_FIRST, RING_LAST } from "@/lib/nemesis/ring-names";
import { getStore } from "@/lib/nemesis/store";
import {
  createInvite,
  deleteEverything,
  enterRing,
  findNewRival,
  revokeInvite,
  stopSharing,
} from "./actions";

export const metadata: Metadata = { title: "Your corner" };

const OPPONENTS = [
  {
    id: "match",
    label: "A stranger who lifts like me",
    text: "We match you with someone of similar strength who trains about as often. You agree that they see the list below.",
  },
  {
    id: "invite",
    label: "Someone I invite",
    text: "Send one person a private link. You agree that they see the list below, and nobody else is matched with you.",
  },
  {
    id: "ghost",
    label: "Only my own ghost",
    text: "Nothing is shared with anyone.",
  },
] as const;

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  await connection();
  const params = await searchParams;
  const isSample = isDemoMode();
  const member = await getCurrentMember();
  if (!member && !isSample) {
    redirect("/connect");
  }
  const first = RING_FIRST.find((entry) => member?.ringName?.startsWith(entry));
  const last = RING_LAST.find((entry) => member?.ringName?.endsWith(entry));
  const opponent = !member?.sharing ? "ghost" : member.matching ? "match" : "invite";
  const hasOpenedInvite = Boolean(await getOpenedInvite());

  return (
    <PageFrame>
      <main className="shell max-w-2xl py-6">
        <h1 className="display text-5xl">Your corner</h1>
        {isSample ? (
          <p className="mt-4 bg-paper-deep px-4 py-3">
            This copy of the app runs on sample data, so nothing here can be saved.
          </p>
        ) : null}
        {params.done === "stopped" ? (
          <p className="mt-4 bg-paper-deep px-4 py-3" role="status">
            You have stopped sharing. Your rival can no longer see your scores.
          </p>
        ) : null}
        {params.done === "revoked" ? (
          <p className="mt-4 bg-paper-deep px-4 py-3" role="status">
            That invite link no longer works.
          </p>
        ) : null}
        {hasOpenedInvite && !member?.ringName ? (
          <p className="mt-4 bg-paper-deep px-4 py-3" role="status">
            Pick a ring name first. Your invite is on the next page.
          </p>
        ) : null}
        {member?.sharing && !member.sharesRatings ? (
          <p className="mt-4 border-2 border-ink px-4 py-3" role="status">
            New since you joined: ratings and seasons. Your rival sees neither until you
            read the list below and save.
          </p>
        ) : null}
        {params.error === "name" ? (
          <p className="mt-4 border-2 border-red px-4 py-3" role="alert">
            Pick both halves of your ring name.
          </p>
        ) : null}

        <form action={enterRing} className="mt-8 space-y-7">
          <fieldset>
            <legend className="font-bold">Ring name</legend>
            <p className="mb-2 text-sm text-ink-soft">
              This is the only name your rival sees. Your Hevy username stays private.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                aria-label="First half"
                className="field"
                defaultValue={first ?? RING_FIRST[0]}
                name="first"
              >
                {RING_FIRST.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <select
                aria-label="Second half"
                className="field"
                defaultValue={last ?? RING_LAST[0]}
                name="last"
              >
                {RING_LAST.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
          </fieldset>

          <div>
            <label className="font-bold" htmlFor="weightClass">
              Weight class, if you want one
            </label>
            <p className="mb-2 text-sm text-ink-soft">
              Helps find someone your size. Never shown to anyone, and not read from
              Hevy.
            </p>
            <select
              className="field"
              defaultValue={member?.weightClass ?? ""}
              id="weightClass"
              name="weightClass"
            >
              <option value="">Skip this</option>
              {WEIGHT_CLASSES.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend className="font-bold">Who do you want to fight?</legend>
            <div className="mt-2 divide-y-2 divide-ink border-2 border-ink">
              {OPPONENTS.map(({ id, label, text }) => (
                <label className="flex gap-3 p-4" key={id}>
                  <input
                    className="mt-1 size-5 shrink-0"
                    defaultChecked={opponent === id}
                    name="opponent"
                    type="radio"
                    value={id}
                  />
                  <span>
                    <strong className="block">{label}</strong>
                    {text}
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-4 text-sm">
              <SharingTerms />
            </div>
          </fieldset>

          <TimeZoneField fallback={member?.timeZone ?? "UTC"} />
          <button className="button" disabled={isSample} type="submit">
            {member?.ringName ? "Save" : "Enter the ring"}
          </button>
        </form>

        {member?.sharesRatings ? <InviteSection userId={member.userId} /> : null}

        {member?.ringName ? (
          <section className="mt-14 space-y-6 border-t border-rule pt-8">
            {member.sharing ? (
              <>
                {getStore().getRivalry(member.userId) ? (
                  <form action={findNewRival}>
                    <button className="button button-plain" type="submit">
                      {member.matching
                        ? "Leave this rival and find another"
                        : "Leave this rival"}
                    </button>
                    <p className="mt-1 text-sm text-ink-soft">
                      Ends any season too. You will not be matched with the same lifter
                      again.
                    </p>
                  </form>
                ) : null}
                <form action={stopSharing}>
                  <button className="button button-plain" type="submit">
                    Stop sharing
                  </button>
                  <p className="mt-1 text-sm text-ink-soft">
                    Ends the rivalry now. Your ghost stays.
                  </p>
                </form>
              </>
            ) : null}
            <details>
              <summary className="font-bold text-red">
                Disconnect and delete my data
              </summary>
              <p className="my-3">
                This removes your Hevy connection, scores, ring name and rivalry from
                this app right away. It cannot be undone. Your Hevy log is not touched.
              </p>
              <form action={deleteEverything}>
                <button className="button" type="submit">
                  Delete everything
                </button>
              </form>
            </details>
          </section>
        ) : null}
        <p className="mt-10">
          <Link className="text-link" href="/privacy">
            Read the full privacy notes
          </Link>
        </p>
      </main>
    </PageFrame>
  );
}

function InviteSection({ userId }: { userId: string }) {
  const store = getStore();
  if (store.getRivalry(userId)) {
    return null;
  }
  const invite = store.getInvite(userId);
  const url = invite
    ? new URL(`/invite/${invite.token}`, getOAuthConfiguration().appUrl).toString()
    : null;
  return (
    <section
      aria-labelledby="invite"
      className="mt-14 space-y-4 border-t border-rule pt-8"
    >
      <h2 className="display text-3xl" id="invite">
        Invite your rival
      </h2>
      {invite && url ? (
        <>
          <p>
            Send this to one person. It works once, until{" "}
            {new Date(invite.expiresAt).toLocaleDateString("en", {
              month: "long",
              day: "numeric",
              timeZone: "UTC",
            })}
            . Whoever opens it sees your ring name.
          </p>
          <input
            aria-label="Invite link"
            className="field"
            readOnly
            type="text"
            value={url}
          />
          <div className="flex flex-wrap gap-3">
            <CopyTalk label="Copy link" text={url} />
            <form action={revokeInvite}>
              <button className="button button-plain" type="submit">
                Cancel this link
              </button>
            </form>
          </div>
        </>
      ) : (
        <form action={createInvite}>
          <p className="mb-4">
            They sign in with their own Hevy account and accept before either of you
            sees anything. Making a link stops us matching you with a stranger.
          </p>
          <button className="button" type="submit">
            Make an invite link
          </button>
        </form>
      )}
    </section>
  );
}
