import Link from "next/link";
import { PageFrame } from "@/components/site-layout";

const STEPS = [
  {
    title: "Get matched",
    text: "We look for someone who lifts about what you lift, about as often. Until one turns up, you fight the ghost of you from 12 weeks ago.",
  },
  {
    title: "Fight your own normal",
    text: "Every week is scored against your own last eight weeks. 100 is a normal week for you, so a beginner can flatten a veteran.",
  },
  {
    title: "Take the abuse",
    text: "The winner of each week, month and year gets the last word. The loser gets a free excuse.",
  },
];

export default function Home() {
  return (
    <PageFrame>
      <main className="shell">
        <section className="poster mt-3 px-5 py-12 text-center sm:px-10 sm:py-16">
          <p className="font-bold">Every week. No rematch until Monday.</p>
          <h1 className="display mt-4 text-[clamp(3.2rem,12vw,8.5rem)]">
            <span className="text-red">You</span>
            <span className="mx-[0.18em] align-middle text-[0.4em]">versus</span>
            <span className="text-blue">someone just like you</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg">
            Gym Nemesis reads your Hevy log, finds you a rival your size, and tells you
            who won. Rudely.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link className="button" href="/connect">
              Find my nemesis
            </Link>
            <Link className="button button-plain" href="/arena?sample=1">
              Watch a sample fight
            </Link>
          </div>
        </section>

        <ol className="mt-14 grid gap-8 md:grid-cols-3">
          {STEPS.map((step) => (
            <li key={step.title}>
              <h2 className="display text-2xl">{step.title}</h2>
              <p className="mt-2 text-ink-soft">{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
    </PageFrame>
  );
}
