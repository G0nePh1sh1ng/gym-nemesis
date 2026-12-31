import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { CopyTalk } from "@/components/copy-talk";
import { AgreeFirst, Season } from "@/components/season";
import { PageFrame } from "@/components/site-layout";
import { Tape } from "@/components/tape";
import {
  arenaHref,
  loadArena,
  parseArenaQuery,
  type Arena,
  type ArenaQuery,
} from "@/lib/nemesis/arena";
import { weekLabel } from "@/lib/nemesis/calendar";
import type { Bout, Round, Winner } from "@/lib/nemesis/fight";
import { ATTRIBUTES } from "@/lib/nemesis/ratings";
import type { WeekCard } from "@/lib/nemesis/score";
import { decidingFactor, HEATS, talkBeforeFight } from "@/lib/nemesis/trash-talk";

export const metadata: Metadata = { title: "Arena" };

const PERIODS = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
] as const;

export default async function ArenaPage({ searchParams }: PageProps<"/arena">) {
  await connection();
  const params = await searchParams;
  const query = parseArenaQuery(params);
  const arena = await loadArena(query);
  const { bout, talk } = arena;

  return (
    <PageFrame>
      <main className="shell">
        {arena.isSample ? (
          <p className="mb-3 bg-paper-deep px-4 py-2 text-sm">
            Sample fight between two made-up lifters.{" "}
            <Link className="text-link font-bold" href="/connect">
              Connect Hevy to fight your own
            </Link>
          </p>
        ) : null}
        {arena.notice ? (
          <p className="mb-3 border-2 border-red px-4 py-2 text-sm" role="status">
            {arena.notice}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <nav aria-label="Period" className="flex">
            {PERIODS.map((period) => (
              <Link
                aria-current={query.period === period.id}
                className="choice"
                href={arenaHref("/arena", query, { period: period.id, at: null })}
                key={period.id}
                scroll={false}
              >
                {period.label}
              </Link>
            ))}
          </nav>
          {arena.available.length > 1 ? (
            <nav aria-label="Opponent" className="flex">
              {arena.available.map((opponent) => (
                <Link
                  aria-current={arena.opponent === opponent}
                  className="choice"
                  href={arenaHref("/arena", query, { vs: opponent, at: null })}
                  key={opponent}
                  scroll={false}
                >
                  {opponent === "rival" ? "My rival" : "My ghost"}
                </Link>
              ))}
            </nav>
          ) : null}
        </div>

        {bout && talk ? (
          <>
            <Poster arena={arena} bout={bout} headline={talk.headline} />
            <nav
              aria-label="Other results"
              className="mt-4 flex justify-between gap-4 text-sm font-bold"
            >
              {arena.previousKey ? (
                <Link
                  className="text-link"
                  href={arenaHref("/arena", query, { at: arena.previousKey })}
                  scroll={false}
                >
                  Previous {query.period}
                </Link>
              ) : (
                <span />
              )}
              {arena.nextKey ? (
                <Link
                  className="text-link"
                  href={arenaHref("/arena", query, { at: arena.nextKey })}
                  scroll={false}
                >
                  Next {query.period}
                </Link>
              ) : null}
            </nav>

            <section
              aria-labelledby="talk"
              className="mt-10 grid gap-8 md:grid-cols-[1fr_15rem]"
            >
              <div>
                <h2 className="display text-3xl" id="talk">
                  {bout.winner === "draw"
                    ? "From the judges"
                    : bout.winner === "you"
                      ? "What you get to say"
                      : `A word from ${arena.opponent === "ghost" ? "past you" : arena.rival}`}
                </h2>
                <div
                  className={`mt-4 space-y-4 p-6 text-xl leading-snug font-semibold text-white sm:p-8 sm:text-2xl ${speakerFill(bout.winner)}`}
                >
                  {talk.lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
                {talk.excuse ? (
                  <p className="mt-5 text-ink-soft">
                    <strong className="text-ink">
                      {bout.winner === "you"
                        ? "Their excuse:"
                        : "Your excuse, if asked:"}
                    </strong>{" "}
                    {talk.excuse}
                  </p>
                ) : null}
                <div className="mt-6 flex flex-wrap gap-3">
                  <CopyTalk text={[talk.headline, ...talk.lines].join("\n\n")} />
                  <a
                    className="button button-plain"
                    download="gym-nemesis.png"
                    href={arenaHref("/api/card", {
                      ...query,
                      vs: arena.opponent,
                      at: bout.key,
                    })}
                  >
                    Save as image
                  </a>
                </div>
              </div>
              <nav aria-label="Trash talk level">
                <p className="mb-2 text-sm font-bold">How rude?</p>
                <div className="flex md:flex-col">
                  {HEATS.map((heat) => (
                    <Link
                      aria-current={query.heat === heat}
                      className="choice capitalize md:mt-[-2px] md:ml-0"
                      href={arenaHref("/arena", query, { heat, at: bout.key })}
                      key={heat}
                      scroll={false}
                    >
                      {heat}
                    </Link>
                  ))}
                </div>
              </nav>
            </section>
          </>
        ) : (
          <Waiting arena={arena} query={query} />
        )}

        <Season
          arena={arena}
          message={typeof params.season === "string" ? params.season : undefined}
        />
        <AgreeFirst arena={arena} />
        <TaleOfTheTape arena={arena} />
        {arena.live ? <LiveWeek arena={arena} live={arena.live} /> : null}
        {arena.rounds.some((round) => round.winner !== "void") ? (
          <Rounds arena={arena} />
        ) : null}
        <HowItWorks
          ghostLag={arena.opponent === "ghost" ? arena.ghostLagWeeks : null}
        />
      </main>
    </PageFrame>
  );
}

function TaleOfTheTape({ arena }: { arena: Arena }) {
  const { you, rival } = arena.ratings;
  if (!you || !rival) {
    return null;
  }
  return (
    <section aria-labelledby="tape" className="mt-14">
      <h2 className="display text-3xl" id="tape">
        Tale of the tape
      </h2>
      <p className="mt-1 mb-4 max-w-2xl text-ink-soft">
        {arena.opponent === "ghost"
          ? "You now against you then, rated out of 99."
          : "Head to head out of 99."}{" "}
        From the last 12 finished weeks, updated every Monday. These are bragging rights
        and do not change who wins the week.
      </p>
      <Tape names={{ you: arena.you, rival: arena.rival }} ratings={{ you, rival }} />
    </section>
  );
}

function speakerFill(winner: Winner): string {
  return winner === "you" ? "bg-red" : winner === "rival" ? "bg-blue" : "bg-ink";
}

function Poster({
  arena,
  bout,
  headline,
}: {
  arena: Arena;
  bout: Bout;
  headline: string;
}) {
  const isWeek = bout.period === "week";
  const figure = (side: "you" | "rival") =>
    isWeek
      ? side === "you"
        ? bout.youAverage
        : bout.rivalAverage
      : side === "you"
        ? bout.youWins
        : bout.rivalWins;
  const card = bout.rounds[0];
  const badge = bout.isFinal ? "Winner" : "Leading";

  return (
    <section aria-labelledby="result" className="poster px-4 py-8 text-center sm:px-10">
      <p className="font-bold">
        {bout.label}
        {bout.isFinal ? "" : ", still being fought"}
      </p>
      <h1
        className="display mx-auto mt-3 max-w-4xl text-[clamp(2.1rem,6.5vw,4.6rem)]"
        id="result"
      >
        {headline}
      </h1>
      <div className="mt-8 grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8">
        <Corner
          color="text-red"
          facts={isWeek ? weekFacts(card.you) : `Average score ${bout.youAverage}`}
          figure={figure("you")}
          badge={bout.winner === "you" ? badge : null}
          name={arena.you}
        />
        <p className="display text-xl text-ink-soft">vs</p>
        <Corner
          color="text-blue"
          facts={isWeek ? weekFacts(card.rival) : `Average score ${bout.rivalAverage}`}
          figure={figure("rival")}
          badge={bout.winner === "rival" ? badge : null}
          name={arena.rival}
        />
      </div>
      <p className="mt-7 text-sm text-ink-soft">
        {isWeek
          ? `${decidingFactor(card)} 100 is a normal week for each lifter.`
          : `Weeks won${bout.draws ? `, with ${bout.draws} drawn` : ""}. Level on weeks, the better average takes it.`}
      </p>
    </section>
  );
}

function Corner({
  name,
  figure,
  facts,
  color,
  badge,
}: {
  name: string;
  figure: number;
  facts: string;
  color: string;
  badge: string | null;
}) {
  return (
    <div className="min-w-0">
      <p className={`display text-lg sm:text-2xl ${color}`}>{name}</p>
      <p
        className={`display my-2 text-[clamp(3.4rem,13vw,8rem)] tabular-nums ${color}`}
      >
        {figure}
      </p>
      <p className="text-sm">{facts}</p>
      <p className="mt-3 h-9">
        {badge ? <span className="display stamp text-lg">{badge}</span> : null}
      </p>
    </div>
  );
}

function weekFacts(card: WeekCard): string {
  if (card.status === "no_show") {
    return `No workouts, usually ${card.usualSessions}`;
  }
  return `${card.sessions} ${card.sessions === 1 ? "workout" : "workouts"}, usually ${card.usualSessions}`;
}

function Waiting({ arena, query }: { arena: Arena; query: ArenaQuery }) {
  if (arena.opponent === "rival" && arena.live?.rival) {
    return (
      <section className="poster px-6 py-14 text-center">
        <h1 className="display text-4xl sm:text-6xl">
          <span className="text-red">{arena.you}</span> vs{" "}
          <span className="text-blue">{arena.rival}</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-lg">
          You have a nemesis. The first round is being fought now and the result is in
          after Sunday.
        </p>
      </section>
    );
  }
  return (
    <>
      <section className="poster px-6 py-14 text-center">
        <h1 className="display text-4xl sm:text-6xl">Your nemesis is stretching</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg">
          Your first fight needs about a month of regular workouts, so there is a normal
          to beat. Your ghost turns up a few weeks after that. Log in Hevy as usual and
          come back.
        </p>
        <Link className="button mt-6" href="/arena?sample=1">
          Watch a sample fight
        </Link>
      </section>
      <section aria-labelledby="meanwhile" className="mt-10">
        <h2 className="display text-3xl" id="meanwhile">
          Your nemesis has a message
        </h2>
        <div className="mt-4 bg-blue p-6 text-xl leading-snug font-semibold text-white sm:p-8 sm:text-2xl">
          {talkBeforeFight(arena.live?.you ?? null, query.heat).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <nav aria-label="Trash talk level" className="mt-4 flex">
          {HEATS.map((heat) => (
            <Link
              aria-current={query.heat === heat}
              className="choice capitalize"
              href={arenaHref("/arena", query, { heat })}
              key={heat}
              scroll={false}
            >
              {heat}
            </Link>
          ))}
        </nav>
      </section>
    </>
  );
}

function LiveWeek({ arena, live }: { arena: Arena; live: NonNullable<Arena["live"]> }) {
  return (
    <section aria-labelledby="live" className="mt-14">
      <h2 className="display text-3xl" id="live">
        This week so far
      </h2>
      <p className="mt-1 text-ink-soft">
        {weekLabel(live.you.week)}. Judged on the days that have passed, and decided on
        Sunday night.
        {arena.opponent === "ghost" && live.rival
          ? " Your ghost already finished this one."
          : ""}
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <LiveCorner card={live.you} color="text-red" name={arena.you} />
        {live.rival ? (
          <LiveCorner card={live.rival} color="text-blue" name={arena.rival} />
        ) : null}
      </div>
      {!arena.isSample && !arena.available.includes("rival") ? (
        <p className="mt-4">
          {arena.sharing
            ? "No fair match yet. We look again each time you open this page."
            : "You are fighting your ghost only. "}
          {arena.sharing ? null : (
            <Link className="text-link font-bold" href="/join">
              Agree to share scores to get a real rival
            </Link>
          )}
        </p>
      ) : null}
    </section>
  );
}

function LiveCorner({
  card,
  name,
  color,
}: {
  card: WeekCard;
  name: string;
  color: string;
}) {
  const status = {
    scored: String(card.score),
    waiting: "Not started",
    calibrating: "Setting a baseline",
    no_show: "0",
  }[card.status];
  return (
    <div>
      <p className={`display text-xl ${color}`}>{name}</p>
      <p className={`display mt-1 text-5xl ${color}`}>{status}</p>
      <p className="mt-1 text-sm">
        {card.sessions} {card.sessions === 1 ? "workout" : "workouts"}, {card.sets} sets
        {card.topLift
          ? `. ${card.topLift.title} ${signed(card.topLift.changePct)}% on normal`
          : ""}
      </p>
    </div>
  );
}

function Rounds({ arena }: { arena: Arena }) {
  const recent = arena.rounds.filter((round) => round.winner !== "void").slice(-12);
  const top = Math.max(
    ...recent.flatMap((round) => [round.you.score, round.rival.score]),
    100,
  );
  return (
    <section aria-labelledby="rounds" className="mt-14">
      <h2 className="display text-3xl" id="rounds">
        Last {recent.length} {recent.length === 1 ? "round" : "rounds"}
      </h2>
      {arena.streak && arena.streak.weeks > 1 ? (
        <p className="mt-1 text-ink-soft">
          {arena.streak.side === "you" ? arena.you : arena.rival} has won{" "}
          {arena.streak.weeks} in a row.
        </p>
      ) : null}
      <ol className="mt-4 divide-y divide-rule border-y border-rule">
        {recent.toReversed().map((round) => (
          <li
            className="grid gap-x-6 gap-y-2 py-3 sm:grid-cols-[11rem_1fr_13rem] sm:items-center"
            key={round.week}
          >
            <p className="text-sm font-bold">{weekLabel(round.week)}</p>
            <div className="space-y-1">
              <ScoreBar
                color="bg-red"
                name={arena.you}
                score={round.you.score}
                top={top}
              />
              <ScoreBar
                color="bg-blue"
                name={arena.rival}
                score={round.rival.score}
                top={top}
              />
            </div>
            <p className="text-sm">
              <strong>{outcome(round, arena)}</strong> {decidingFactor(round)}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ScoreBar({
  score,
  top,
  color,
  name,
}: {
  score: number;
  top: number;
  color: string;
  name: string;
}) {
  return (
    <div className="flex items-center gap-2 text-sm tabular-nums">
      <span className="sr-only">{name}</span>
      <span className="h-3 grow bg-paper-deep">
        <span
          className={`block h-full ${color}`}
          style={{ width: `${(score / top) * 100}%` }}
        />
      </span>
      <span className="w-12 text-right">{score}</span>
    </div>
  );
}

function outcome(round: Round, arena: Arena): string {
  if (round.winner === "draw") return "Draw.";
  return round.winner === "you" ? `${arena.you} won.` : `${arena.rival} won.`;
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

function HowItWorks({ ghostLag }: { ghostLag: number | null }) {
  return (
    <details className="mt-14 border-y border-rule py-4">
      <summary className="font-bold">How the score works</summary>
      <div className="mt-3 max-w-2xl space-y-3 text-ink-soft">
        <p>
          Your normal is your own last eight weeks. A week scores 100 when it matches
          that. Half the score is strength, a quarter is sets done and a quarter is
          workouts done.
        </p>
        <p>
          Strength compares your best set on each lift with your usual best, using an
          estimated one-rep max from sets of 12 or fewer. It is an estimate, so scores
          within one point count as a draw.
        </p>
        <p>
          Extra sets and extra workouts stop counting a little above your normal, so
          nobody wins by overdoing it. Warm-up sets never count. After a long break you
          get a fresh baseline before anyone can laugh at you.
        </p>
        <h3 className="pt-3 font-bold text-ink">Ratings</h3>
        <p>
          Every lifter is rated on the same fixed scales, whatever their size or
          experience. They cover the last 12 finished weeks and leave out warm-ups. The
          overall is the plain average, and needs four of the six.
        </p>
        <dl className="space-y-2">
          {ATTRIBUTES.map(({ id, label, how }) => (
            <div key={id}>
              <dt className="inline font-bold text-ink">{label}. </dt>
              <dd className="inline">{how}</dd>
            </div>
          ))}
        </dl>
        <h3 className="pt-3 font-bold text-ink">Seasons</h3>
        <p>
          A season scores each calendar week, Monday to Sunday in your own time zone, by
          the rules you both accepted. Volume is compared with the middle of your own
          trained weeks from the last eight, and needs three of them.
        </p>
        <p>
          Legs, push, pull and core are read from exercise names. If a week has an
          exercise we do not recognize, no area counts as skipped that week.
        </p>
        <p>
          Hard sets are those with an RPE of 7 or more, which is three reps in reserve
          or fewer, and sets marked as failure. A set with no RPE is given the benefit
          of the doubt.
        </p>
        {ghostLag ? (
          <p>
            Your ghost brings the scores you really earned {ghostLag} weeks earlier,
            judged against your normal at that time.
          </p>
        ) : null}
      </div>
    </details>
  );
}
