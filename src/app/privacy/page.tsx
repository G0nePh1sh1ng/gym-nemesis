import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/site-layout";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <PageFrame>
      <main className="shell prose max-w-2xl py-6">
        <h1 className="display text-5xl">Privacy</h1>
        <p className="mt-4 text-lg">
          We read your workouts, keep a small score card for each week, and throw the
          workouts away.
        </p>

        <h2>What is stored</h2>
        <ul>
          <li>
            A card per week: score, workouts and sets done and usual, the name and
            percentage change of your best lift, and whether you trained legs.
          </li>
          <li>
            For matching only: a rounded best for up to 12 of your regular lifts, how
            often you train, and your weight class if you gave one.
          </li>
          <li>Your Hevy user ID, ring name, time zone, and encrypted Hevy tokens.</li>
        </ul>

        <h2>What a rival sees</h2>
        <p>
          Only if you agree: your ring name and your weekly cards from the week you were
          matched. Never your weights, workouts, weight class or Hevy username. A rival
          can save a result as an image, and we cannot take back an image they already
          saved.
        </p>

        <h2>Why it is used</h2>
        <p>
          To score your weeks, find a fair rival and write your reports, with your
          consent. It is not sold, used for ads, used to train AI, or sent to an AI
          service. The trash talk comes from a fixed list of jokes.
        </p>

        <h2>How long it is kept</h2>
        <p>
          Until you leave. Use “Disconnect and delete my data” in{" "}
          <Link className="text-link" href="/join">
            your corner
          </Link>{" "}
          and it is removed right away. If you remove the app inside Hevy instead, we
          delete your data the next time we try to read from Hevy and are refused.
        </p>

        <h2>Cookies</h2>
        <p>
          One encrypted cookie keeps you signed in, and one short-lived cookie protects
          the sign-in step. There is no tracking.
        </p>
      </main>
    </PageFrame>
  );
}
