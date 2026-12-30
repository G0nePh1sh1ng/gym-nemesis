import Link from "next/link";
import { acceptRules, dropRules, offerRules } from "@/app/arena/actions";
import type { Arena, SeasonView } from "@/lib/nemesis/arena";
import { addDays, dayLabel, weekOf } from "@/lib/nemesis/calendar";
import { defaultRules } from "@/lib/nemesis/sample";
import {
  describeRules,
  FORFEITS,
  GOALS,
  MAX_FORFEIT_LENGTH,
  RULE_NUMBERS,
  SEASON_MONTHS,
  seasonEnd,
  type PointItem,
  type RuleNumber,
  type SeasonRules,
  type SeasonScore,
  type SeasonWeek,
} from "@/lib/nemesis/season";

const MESSAGES: Record<string, string> = {
  offered: "Sent. The rules count once your rival accepts them.",
  accepted: "Accepted. The rules are locked in.",
  dropped: "Those rules are off the table.",
  busy: "There are already rules waiting for an answer.",
  gone: "Those rules have changed or been taken back. Read them again below.",
  late: "The start date has passed. Turn this down and send a new one.",
  unavailable: "You both need to agree to share ratings and seasons first.",
  date: "Pick a start date from today to three months ahead, with an end still to come.",
  forfeit: `Pick a forfeit, or write one of up to ${MAX_FORFEIT_LENGTH} characters.`,
  money: "No money in forfeits. Pick something silly instead.",
  invalid: "Some of those rules are out of range. Check the numbers and try again.",
};

export function Season({ arena, message }: { arena: Arena; message?: string }) {
  const { seasons } = arena;
  if (!seasons) {
    return null;
  }
  const { open, last } = seasons;
  const names = { you: arena.you, rival: arena.rival };
  const text = message ? MESSAGES[message] : undefined;
  return (
    <section aria-labelledby="season" className="mt-14 scroll-mt-4">
      <h2 className="display text-3xl" id="season">
        The season
      </h2>
      {text ? (
        <p className="mt-3 border-2 border-ink px-4 py-2" role="status">
          {text}
        </p>
      ) : null}
      {open?.score ? <Scoreboard names={names} score={open.score} view={open} /> : null}
      {open?.pending ? (
        <Offer names={names} pending={open.pending} view={open} />
      ) : null}
      {!open ? (
        <p className="mt-2 max-w-2xl text-lg">
          No season is running. Agree a start, a goal and what the loser has to do, and
          every week will score points until it ends.
        </p>
      ) : null}
      {open?.rules ? (
        <details className="mt-6 border-y border-rule py-4">
          <summary className="font-bold">The rules you both agreed</summary>
          <Rules rules={open.rules} />
        </details>
      ) : null}
      {!open?.pending ? (
        <RulesForm
          canType={seasons.canType}
          isSample={arena.isSample}
          open={open}
          today={seasons.today}
        />
      ) : null}
      {last?.score && last.rules ? <LastSeason names={names} view={last} /> : null}
    </section>
  );
}

type Names = { you: string; rival: string };

function Scoreboard({
  score,
  view,
  names,
}: {
  score: SeasonScore;
  view: SeasonView;
  names: Names;
}) {
  const live = {
    you: score.you.weeks.find((week) => !week.isClosed),
    rival: score.rival.weeks.find((week) => !week.isClosed),
  };
  const closed = score.you.weeks
    .map((week, index) => ({ you: week, rival: score.rival.weeks[index] }))
    .filter(({ you, rival }) => you.isClosed || rival?.isClosed)
    .toReversed();
  return (
    <>
      <div className="poster mt-4 px-4 py-7 sm:px-8">
        <p className="text-center font-bold">{timing(score)}</p>
        <div className="mt-5 grid grid-cols-2 gap-4 text-center">
          <Total color="text-red" name={names.you} total={score.you.total} />
          <Total color="text-blue" name={names.rival} total={score.rival.total} />
        </div>
        <p className="mt-6 text-center text-lg">
          <strong>{verdict(score, names)}</strong> {view.rules?.forfeit}.
        </p>
        {view.talk ? (
          <p className="mx-auto mt-3 max-w-2xl text-center">
            {view.talk.speaker === "judges" ? "The judges" : names[view.talk.speaker]}:
            “{view.talk.line}”
          </p>
        ) : null}
      </div>

      {score.phase === "live" && (live.you || live.rival) ? (
        <div className="mt-8">
          <h3 className="display text-2xl">Still open this week</h3>
          <p className="mt-1 text-ink-soft">
            Nothing here counts until the week closes on Sunday night.
          </p>
          <div className="mt-4 grid gap-6 sm:grid-cols-2">
            <LiveWeek color="text-red" name={names.you} week={live.you} />
            <LiveWeek color="text-blue" name={names.rival} week={live.rival} />
          </div>
        </div>
      ) : null}

      {closed.length > 0 ? (
        <div className="mt-10">
          <h3 className="display text-2xl">Week by week</h3>
          <ol className="mt-3 divide-y divide-rule border-y border-rule">
            {closed.map(({ you, rival }) => (
              <li key={you.week}>
                <details className="py-3">
                  <summary>
                    <span className="inline-flex w-[calc(100%-1.5rem)] flex-wrap items-baseline justify-between gap-x-4">
                      <strong className="text-sm">
                        {dayLabel(you.from)} to {dayLabel(you.to)}
                        {you.isPartial ? ", part week" : ""}
                      </strong>
                      <span className="flex gap-4 tabular-nums">
                        <WeekPoints color="text-red" name={names.you} week={you} />
                        <WeekPoints color="text-blue" name={names.rival} week={rival} />
                      </span>
                    </span>
                  </summary>
                  <div className="mt-3 grid gap-5 sm:grid-cols-2">
                    <Reasons color="text-red" name={names.you} week={you} />
                    <Reasons color="text-blue" name={names.rival} week={rival} />
                  </div>
                </details>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}

function timing(score: SeasonScore): string {
  const dates = `${dayLabel(score.startDay)} to ${dayLabel(score.endDay)}`;
  if (score.phase === "upcoming") return `${dates}. Not started yet`;
  if (score.phase === "final") return `${dates}. Finished`;
  if (score.phase === "checking") {
    return `${dates}. Over, waiting for the last workouts from Hevy`;
  }
  return `${dates}. ${score.daysLeft} ${score.daysLeft === 1 ? "day" : "days"} left`;
}

function verdict(score: SeasonScore, names: Names): string {
  if (score.phase === "upcoming") return "At stake:";
  if (score.phase !== "final") return "On the line:";
  if (score.winner === "draw") return "A draw, so nobody owes:";
  return `${score.winner === "you" ? names.you : names.rival} wins the season.`;
}

function Total({ name, total, color }: { name: string; total: number; color: string }) {
  return (
    <div className={color}>
      <p className="display text-lg sm:text-2xl">{name}</p>
      <p className="display mt-1 text-7xl tabular-nums sm:text-8xl">{signed(total)}</p>
      <p className="text-sm font-bold text-ink">points</p>
    </div>
  );
}

function WeekPoints({
  week,
  name,
  color,
}: {
  week?: SeasonWeek;
  name: string;
  color: string;
}) {
  return (
    <span className={`min-w-9 text-right text-lg font-bold ${color}`}>
      <span className="sr-only">{name} </span>
      {week?.isClosed ? signed(week.points) : "..."}
    </span>
  );
}

function Reasons({
  week,
  name,
  color,
}: {
  week?: SeasonWeek;
  name: string;
  color: string;
}) {
  return (
    <div>
      <p className={`font-bold ${color}`}>{name}</p>
      {week?.isClosed ? (
        <Items items={week.items} />
      ) : (
        <p className="text-sm">Waiting for the last workouts from Hevy</p>
      )}
    </div>
  );
}

function Items({ items }: { items: PointItem[] }) {
  return (
    <ul className="text-sm">
      {items.map((item) => (
        <li className="flex gap-3 py-0.5" key={item.id}>
          <span className="w-6 shrink-0 text-right font-bold tabular-nums">
            {signed(item.points)}
          </span>
          <span>{item.reason}</span>
        </li>
      ))}
    </ul>
  );
}

function LiveWeek({
  week,
  name,
  color,
}: {
  week?: SeasonWeek;
  name: string;
  color: string;
}) {
  if (!week) {
    return null;
  }
  const atRisk = week.items.filter((item) => item.points < 0);
  const other = week.items.filter((item) => item.points >= 0);
  const risk = Math.abs(Math.min(0, week.points));
  return (
    <div>
      <p className={`display text-xl ${color}`}>{name}</p>
      <p className="font-bold">
        {risk > 0
          ? `${risk} ${risk === 1 ? "point" : "points"} at risk`
          : week.points > 0
            ? `On course for +${week.points}`
            : "Nothing at risk"}
      </p>
      {atRisk.length > 0 ? (
        <>
          <p className="mt-2 text-sm font-bold">At risk</p>
          <Items items={atRisk} />
        </>
      ) : null}
      {other.length > 0 ? (
        <>
          <p className="mt-2 text-sm font-bold">So far</p>
          <Items items={other} />
        </>
      ) : null}
    </div>
  );
}

function Rules({ rules }: { rules: SeasonRules }) {
  return (
    <div className="mt-3 max-w-2xl space-y-2">
      <p>
        {dayLabel(rules.startDay)} to {dayLabel(seasonEnd(rules))}.{" "}
        {GOALS[rules.goal].label} goal. Forfeit: {rules.forfeit}.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {describeRules(rules).map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
        <li>
          A week with no training costs the missed workouts
          {rules.goal === "upper" ? "" : " and the missing leg work"}, and nothing else.
          A week you trained in never scores below that.
        </li>
        <li>
          If the season starts or ends mid-week, that part week only counts workouts,
          against a smaller goal.
        </li>
      </ul>
    </div>
  );
}

function Offer({
  pending,
  view,
  names,
}: {
  pending: NonNullable<SeasonView["pending"]>;
  view: SeasonView;
  names: Names;
}) {
  const isChange = view.score !== null;
  const hasBegun = isChange && view.score?.phase !== "upcoming";
  return (
    <div className="mt-6 border-2 border-ink p-5">
      <h3 className="display text-2xl">
        {pending.byYou
          ? `Waiting for ${names.rival}`
          : `${names.rival} wants ${isChange ? "to change the rules" : "a season"}`}
      </h3>
      <Rules rules={pending.rules} />
      {hasBegun ? (
        <p className="mt-3">
          The new rules would count from next Monday. Points up to then stay as they
          are.
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-3">
        {pending.byYou ? null : (
          <form action={acceptRules}>
            <input name="key" type="hidden" value={pending.key} />
            <button className="button" type="submit">
              Accept these rules
            </button>
          </form>
        )}
        <form action={dropRules}>
          <input name="key" type="hidden" value={pending.key} />
          <button className="button button-plain" type="submit">
            {pending.byYou ? "Take it back" : "Turn it down"}
          </button>
        </form>
      </div>
    </div>
  );
}

function RulesForm({
  open,
  today,
  canType,
  isSample,
}: {
  open: SeasonView | null;
  today: string;
  canType: boolean;
  isSample: boolean;
}) {
  const nextMonday = addDays(weekOf(today), 7);
  const rules = open?.rules ?? defaultRules(nextMonday);
  const isLocked = Boolean(open?.score && open.score.phase !== "upcoming");
  const isOwn = !FORFEITS.some((entry) => entry === rules.forfeit);
  return (
    <details className="mt-6 border-y border-rule py-4" open={!open}>
      <summary className="font-bold">
        {open ? "Suggest a change to the rules" : "Set up a season"}
      </summary>
      <form action={offerRules} className="mt-4 max-w-2xl space-y-5">
        {isSample ? (
          <p className="bg-paper-deep px-4 py-2 text-sm">
            This is the sample, so the form cannot be sent.
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          {isLocked ? null : (
            <label className="font-bold">
              Starts
              <input
                className="field mt-1 font-normal"
                defaultValue={rules.startDay}
                max={addDays(today, 92)}
                min={today}
                name="startDay"
                required
                type="date"
              />
            </label>
          )}
          <label className="font-bold">
            Lasts
            <select
              className="field mt-1 font-normal"
              defaultValue={rules.months}
              name="months"
            >
              {SEASON_MONTHS.map((months) => (
                <option key={months} value={months}>
                  {months} {months === 1 ? "month" : "months"}
                </option>
              ))}
            </select>
          </label>
          <NumberField name="workoutGoal" value={rules.workoutGoal} />
          <label className="font-bold">
            Training goal
            <select
              className="field mt-1 font-normal"
              defaultValue={rules.goal}
              name="goal"
            >
              {Object.entries(GOALS).map(([id, { label }]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="block font-bold">
          The loser&apos;s forfeit
          <select
            className="field mt-1 font-normal"
            defaultValue={isOwn ? FORFEITS[0] : rules.forfeit}
            name="forfeit"
          >
            {FORFEITS.map((forfeit) => (
              <option key={forfeit}>{forfeit}</option>
            ))}
          </select>
        </label>
        {canType ? (
          <label className="block font-bold">
            Or write your own
            <input
              className="field mt-1 font-normal"
              defaultValue={isOwn ? rules.forfeit : ""}
              maxLength={MAX_FORFEIT_LENGTH}
              name="ownForfeit"
              type="text"
            />
            <span className="text-sm font-normal text-ink-soft">
              Only the two of you see it. No money.
            </span>
          </label>
        ) : null}
        <details>
          <summary className="font-bold">Change the points</summary>
          <div className="mt-3 grid items-end gap-4 sm:grid-cols-2">
            {(Object.keys(RULE_NUMBERS) as RuleNumber[])
              .filter((name) => name !== "workoutGoal")
              .map((name) => (
                <NumberField key={name} name={name} value={rules[name]} />
              ))}
            <label className="flex items-center gap-3 font-bold">
              <input
                className="size-5"
                defaultChecked={rules.countCore}
                name="countCore"
                type="checkbox"
                value="yes"
              />
              Count core as an area too
            </label>
          </div>
        </details>
        <button className="button" disabled={isSample} type="submit">
          Send to your rival
        </button>
      </form>
    </details>
  );
}

function NumberField({ name, value }: { name: RuleNumber; value: number }) {
  const { label, min, max } = RULE_NUMBERS[name];
  return (
    <label className="font-bold">
      {label}
      <input
        className="field mt-1 font-normal"
        defaultValue={value}
        max={max}
        min={min}
        name={name}
        required
        type="number"
      />
    </label>
  );
}

function LastSeason({ view, names }: { view: SeasonView; names: Names }) {
  const score = view.score!;
  return (
    <div className="mt-8">
      <h3 className="display text-2xl">Last season</h3>
      <p className="mt-1">
        {timing(score)}. {names.you} {signed(score.you.total)}, {names.rival}{" "}
        {signed(score.rival.total)}.{" "}
        {score.phase === "final" ? (
          <>
            <strong>{verdict(score, names)}</strong> {view.rules?.forfeit}.
          </>
        ) : null}
      </p>
    </div>
  );
}

/** Shown when one of the two has not agreed to the longer sharing list yet. */
export function AgreeFirst({ arena }: { arena: Arena }) {
  if (!arena.unagreed) {
    return null;
  }
  return (
    <section className="mt-14">
      <h2 className="display text-3xl">Ratings and seasons</h2>
      <p className="mt-2 max-w-2xl text-lg">
        {arena.unagreed === "you" ? (
          <>
            These show your rival more than you agreed to so far.{" "}
            <Link className="text-link font-bold" href="/join">
              Read what is new and decide
            </Link>
          </>
        ) : (
          `${arena.rival} has not agreed to share these yet. They will be asked the next time they open the app.`
        )}
      </p>
    </section>
  );
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value).replace("-", "−");
}
