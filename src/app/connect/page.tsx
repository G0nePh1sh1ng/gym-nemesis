import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PageFrame } from "@/components/site-layout";
import { getMissingOAuthConfiguration, isDemoMode } from "@/lib/hevy/config";

export const metadata: Metadata = { title: "Connect Hevy" };

const ERRORS: Record<string, string> = {
  access_denied: "You said no on Hevy's page, so nothing was connected.",
  invalid_state: "That sign-in expired or was opened twice. Try again.",
  oauth_error: "Hevy could not finish the sign-in. Try again.",
  token_exchange_failed: "Hevy did not accept the sign-in. Try again in a minute.",
  connection_ended:
    "Hevy says this connection has ended, so your data here was deleted. Connect again to start over.",
};

export default async function ConnectPage({ searchParams }: PageProps<"/connect">) {
  await connection();
  const { error, done } = await searchParams;
  const message = typeof error === "string" ? ERRORS[error] : undefined;
  const isReady = !isDemoMode() && getMissingOAuthConfiguration().length === 0;

  return (
    <PageFrame>
      <main className="shell max-w-2xl py-6">
        <h1 className="display text-5xl">Connect Hevy</h1>
        {message ? (
          <p className="mt-4 border-2 border-red px-4 py-3" role="alert">
            {message}
          </p>
        ) : null}
        {done === "deleted" ? (
          <p className="mt-4 bg-paper-deep px-4 py-3" role="status">
            Your data is gone from this app. You can also remove Gym Nemesis in Hevy,
            under Settings, then Apps and AI plugins.
          </p>
        ) : null}

        <div className="prose mt-6">
          <p className="text-lg">
            Gym Nemesis reads your workouts to score each week against your own normal.
            It cannot change anything in Hevy.
          </p>
          <h2>What it asks for</h2>
          <ul>
            <li>Permission to read your workouts.</li>
            <li>Hevy also sends your username and profile picture. Neither is kept.</li>
          </ul>
          <h2>Who sees it</h2>
          <p>
            Nobody, unless you agree on the next page to be matched with a rival. No AI
            service receives your data.
          </p>
        </div>

        {isReady ? (
          <form action="/api/hevy/authorize" className="mt-8" method="post">
            <button className="button" type="submit">
              Continue to Hevy
            </button>
          </form>
        ) : (
          <div className="mt-8 bg-paper-deep p-4">
            <p>Hevy login is not switched on in this copy of the app yet.</p>
            <Link className="button mt-3" href="/arena?sample=1">
              Watch a sample fight
            </Link>
          </div>
        )}
      </main>
    </PageFrame>
  );
}
