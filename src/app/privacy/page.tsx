import type { Metadata } from "next";
import Link from "next/link";
import { Contact } from "@/components/contact";
import { SharingTerms } from "@/components/sharing-terms";
import { PageFrame } from "@/components/site-layout";
import { LOST_DAYS } from "@/lib/nemesis/store";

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
            On the same card, for ratings and seasons: six ratings out of 99, the dates
            you trained, total weight moved, sets per area (legs, push, pull, core), and
            how many sets had an RPE and were hard.
          </li>
          <li>
            If you use them: an invite link until it is used, cancelled or a week old,
            and the rules and forfeit of a season.
          </li>
          <li>
            For matching only: a rounded best for up to 12 of your regular lifts, how
            often you train, and your weight class if you gave one.
          </li>
          <li>Your Hevy user ID, ring name, time zone, and encrypted Hevy tokens.</li>
        </ul>

        <h2>What a rival sees</h2>
        <p>
          Only one person, and only if you agree. Someone you invite sees your ring name
          when they open the link, and the rest once they accept.
        </p>
        <SharingTerms />
        <p>We cannot take back an image a rival already saved.</p>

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
          and it is removed right away. If you remove the app inside Hevy instead, the
          next time we try to read and are refused we delete your Hevy tokens, pause
          your fights and hide you from your rival. Everything else is deleted{" "}
          {LOST_DAYS} days later, unless you connect again. The pause is there because
          Hevy can also refuse us by accident.
        </p>
        <p>
          Backup copies are deleted within a week. So that a restored backup cannot
          bring you back, we keep a scrambled code of your Hevy user ID and the time you
          left for 90 days.
        </p>

        <h2>Who else handles it</h2>
        <p>
          Railway hosts the app and its disk, which can be outside your country. It also
          keeps a short log of requests, such as the time and address of a page. Your
          rival sees what is listed above. Nobody else receives anything.
        </p>

        <h2>Your rights</h2>
        <p>
          We use your data only because you agreed: to scoring when you connected, and
          to sharing in your corner. You can withdraw either there at any time. You can
          also ask for a copy, a correction or deletion, or complain to your local data
          protection authority. Write to <Contact />. This app is for people aged 16 or
          over.
        </p>

        <h2>Cookies</h2>
        <p>
          One encrypted cookie keeps you signed in, one short-lived cookie protects the
          sign-in step, and one remembers an invite you opened for an hour. There is no
          tracking.
        </p>
      </main>
    </PageFrame>
  );
}
