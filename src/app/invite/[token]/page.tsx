import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { SharingTerms } from "@/components/sharing-terms";
import { PageFrame } from "@/components/site-layout";
import { isDemoMode } from "@/lib/hevy/config";
import { isInviteToken } from "@/lib/hevy/session";
import { getCurrentMember } from "@/lib/nemesis/arena";
import { getStore } from "@/lib/nemesis/store";
import { acceptInvite, declineInvite } from "./actions";

/** The address is a secret, so it is kept out of search results and referrers. */
export const metadata: Metadata = {
  title: "You have been challenged",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  await connection();
  const { token } = await params;
  const isUsable = !isDemoMode() && isInviteToken(token);
  const inviter = isUsable ? getStore().findInviter(token) : null;
  const member = isUsable ? await getCurrentMember() : null;

  if (!inviter?.ringName) {
    return (
      <Notice title="This invite is over">
        It was used, cancelled or is more than a week old. Ask for a new one.
      </Notice>
    );
  }
  if (inviter.userId === member?.userId) {
    return (
      <Notice title="This is your own invite">
        Send the link to the person you want to fight.
      </Notice>
    );
  }
  if (member && getStore().getRivalry(member.userId)) {
    return (
      <Notice title="You already have a rival">
        Leave them in{" "}
        <Link className="text-link font-bold" href="/join">
          your corner
        </Link>{" "}
        first, then open this link again.
      </Notice>
    );
  }

  return (
    <PageFrame>
      <main className="shell max-w-2xl py-6">
        <div className="poster px-5 py-10 text-center">
          <h1 className="display text-4xl sm:text-6xl">
            <span className="text-blue">{inviter.ringName}</span> wants to fight{" "}
            <span className="text-red">you</span>
          </h1>
          <p className="mx-auto mt-4 max-w-lg text-lg">
            Weekly rounds, ratings side by side, and a season with a forfeit if you both
            want one. All from your Hevy logs.
          </p>
        </div>
        {member?.ringName ? (
          <>
            <div className="mt-8 border-2 border-ink p-5">
              <SharingTerms />
            </div>
            <p className="mt-4">
              Accepting means you agree to share that list with {inviter.ringName}, and
              you see theirs.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <form action={acceptInvite}>
                <input name="token" type="hidden" value={token} />
                <button className="button" type="submit">
                  Agree and accept the fight
                </button>
              </form>
              <form action={declineInvite}>
                <button className="button button-plain" type="submit">
                  No thanks
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className="mt-8">
            <p className="text-lg">
              Sign in with your own Hevy account and pick a ring name. Nothing is shared
              until you have read the list and accepted.
            </p>
            <form action="/api/hevy/authorize" className="mt-5" method="post">
              <input name="invite" type="hidden" value={token} />
              <button className="button" type="submit">
                Continue with Hevy
              </button>
            </form>
          </div>
        )}
      </main>
    </PageFrame>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PageFrame>
      <main className="shell max-w-2xl py-6">
        <h1 className="display text-4xl sm:text-5xl">{title}</h1>
        <p className="mt-4 text-lg">{children}</p>
      </main>
    </PageFrame>
  );
}
