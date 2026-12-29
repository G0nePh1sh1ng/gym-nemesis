import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { PageFrame } from "@/components/site-layout";
import { TimeZoneField } from "@/components/time-zone-field";
import { isDemoMode } from "@/lib/hevy/config";
import { getCurrentMember } from "@/lib/nemesis/arena";
import { WEIGHT_CLASSES } from "@/lib/nemesis/matching";
import { RING_FIRST, RING_LAST } from "@/lib/nemesis/ring-names";
import { deleteEverything, enterRing, findNewRival, stopSharing } from "./actions";

export const metadata: Metadata = { title: "Your corner" };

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

          <label className="flex gap-3 border-2 border-ink p-4">
            <input
              className="mt-1 size-5 shrink-0"
              defaultChecked={member?.sharing ?? false}
              name="sharing"
              type="checkbox"
              value="yes"
            />
            <span>
              <strong className="block">Match me with a real lifter</strong>I agree that
              one matched rival can see my ring name and, for each week we fight: my
              score, how many workouts and sets I did and usually do, the name and
              percentage change of my best lift, and whether I trained legs. They can
              save it as an image. Never my weights, workouts or username.
            </span>
          </label>
          <p className="text-sm text-ink-soft">
            Leave the box empty to fight only your own ghost. You can stop sharing here
            at any time.
          </p>

          <TimeZoneField fallback={member?.timeZone ?? "UTC"} />
          <button className="button" disabled={isSample} type="submit">
            {member?.ringName ? "Save" : "Enter the ring"}
          </button>
        </form>

        {member?.ringName ? (
          <section className="mt-14 space-y-6 border-t border-rule pt-8">
            {member.sharing ? (
              <>
                <form action={findNewRival}>
                  <button className="button button-plain" type="submit">
                    Leave this rival and find another
                  </button>
                  <p className="mt-1 text-sm text-ink-soft">
                    You will not be matched with the same lifter again.
                  </p>
                </form>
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
