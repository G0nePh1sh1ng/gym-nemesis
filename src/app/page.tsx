import Link from "next/link";
import { PageFrame } from "@/components/site-layout";

const STEPS = [
  {
    title: "Get matched",
    text: "We look for someone who lifts about what you lift, about as often. Or send a private link to somebody you already want to beat. Until one turns up, you fight the ghost of you from 12 weeks ago.",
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
          <p className="font-bold">A new fight every Monday</p>
          <h1 className="display mt-4 text-[clamp(3.2rem,12vw,8.5rem)]">
            <span className="text-red">You</span>
            <span className="mx-[0.18em] align-middle text-[0.4em]">versus</span>
            <span className="text-blue">someone just like you</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg">
            Gym Nemesis reads your Hevy log, matches you with someone who lifts about
            what you lift, and insults whoever loses the week.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <Link className="button" href="/connect">
              Find my nemesis
            </Link>
            <Link className="text-link font-bold" href="/arena?sample=1">
              Watch a sample fight
            </Link>
          </div>
        </section>

        <figure className="mt-10 bg-red p-6 text-white sm:p-10">
          <blockquote className="text-2xl leading-snug font-semibold sm:text-4xl">
            Zero workouts. The bar asked about you. I told it you moved to a farm
            upstate.
          </blockquote>
          <figcaption className="mt-5">
            What the winner gets to say when you skip a week, set to unhinged. Every
            line is about something in the log.
          </figcaption>
        </figure>

        <ol className="mt-14 space-y-7">
          {STEPS.map((step) => (
            <li
              className="grid gap-x-10 gap-y-1 md:grid-cols-[2fr_3fr] md:items-baseline"
              key={step.title}
            >
              <h2 className="display text-3xl md:text-4xl">{step.title}</h2>
              <p className="max-w-xl text-lg">{step.text}</p>
            </li>
          ))}
        </ol>
      </main>
    </PageFrame>
  );
}
