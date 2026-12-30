import { ATTRIBUTES, type Attribute, type Ratings } from "@/lib/nemesis/ratings";

const WIDTH = 400;
const HEIGHT = 340;
const CENTER = { x: WIDTH / 2, y: HEIGHT / 2 };
const RADIUS = 118;
const TOP = 99;

interface Names {
  you: string;
  rival: string;
}

/** Both lifters' ratings on one spider chart, with the same numbers in a table. */
export function Tape({
  ratings,
  names,
}: {
  ratings: Record<keyof Names, Ratings>;
  names: Names;
}) {
  const { you, rival } = ratings;
  return (
    <div className="poster grid items-center gap-x-10 gap-y-6 px-4 py-7 sm:px-8 md:grid-cols-2">
      <div>
        <div className="grid grid-cols-2 gap-4 text-center">
          <Overall color="text-red" name={names.you} value={you.overall} />
          <Overall color="text-blue" name={names.rival} value={rival.overall} />
        </div>
        <Spider names={names} ratings={ratings} />
      </div>
      <table className="w-full text-left tabular-nums">
        <caption className="sr-only">
          Ratings from 0 to 99 for {names.you} and {names.rival}
        </caption>
        <thead>
          <tr className="border-b-2 border-ink align-bottom text-sm">
            <th className="py-2 pr-2 font-bold" scope="col">
              Rating
            </th>
            <th className="w-[24%] px-1 py-2 font-bold text-red" scope="col">
              {names.you}
            </th>
            <th className="w-[24%] px-1 py-2 font-bold text-blue" scope="col">
              {names.rival}
            </th>
            <th className="w-[15%] py-2 pl-1 text-right font-bold" scope="col">
              Lead
            </th>
          </tr>
        </thead>
        <tbody>
          {ATTRIBUTES.map(({ id, label }) => (
            <tr className="border-b border-rule" key={id}>
              <th className="py-2 pr-2 font-bold" scope="row">
                {label}
              </th>
              <Value value={you[id]} />
              <Value value={rival[id]} />
              <Lead names={names} rival={rival[id]} you={you[id]} />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Overall({
  name,
  value,
  color,
}: {
  name: string;
  value: number | null;
  color: string;
}) {
  return (
    <div className={color}>
      <p className="display text-lg sm:text-xl">{name}</p>
      {value === null ? (
        <p className="mt-3 text-sm text-ink">Not enough logged for an overall</p>
      ) : (
        <>
          <p className="display mt-1 text-7xl tabular-nums">{value}</p>
          <p className="text-sm font-bold text-ink">overall</p>
        </>
      )}
    </div>
  );
}

function Value({ value }: { value: number | null }) {
  return (
    <td className="px-1 py-2">
      {value === null ? (
        <span className="text-xs leading-tight">Not enough data</span>
      ) : (
        <span className="text-lg font-bold">{value}</span>
      )}
    </td>
  );
}

function Lead({
  you,
  rival,
  names,
}: {
  you: number | null;
  rival: number | null;
  names: Names;
}) {
  if (you === null || rival === null) {
    return <td className="py-2 pl-1" />;
  }
  const gap = you - rival;
  if (gap === 0) {
    return <td className="py-2 pl-1 text-right text-sm">Level</td>;
  }
  return (
    <td
      className={`py-2 pl-1 text-right text-lg font-bold ${gap > 0 ? "text-red" : "text-blue"}`}
    >
      +{Math.abs(gap)}
      <span className="sr-only"> {gap > 0 ? names.you : names.rival}</span>
    </td>
  );
}

function point(index: number, value: number) {
  const angle = (index / ATTRIBUTES.length) * 2 * Math.PI - Math.PI / 2;
  const distance = (value / TOP) * RADIUS;
  // Rounded, so the server and the browser print the same path.
  const at = (center: number, part: number) =>
    Math.round((center + part * distance) * 10) / 10;
  return { x: at(CENTER.x, Math.cos(angle)), y: at(CENTER.y, Math.sin(angle)) };
}

const path = (points: Array<{ x: number; y: number }>) =>
  points.map(({ x, y }) => `${x},${y}`).join(" ");

function Spider({
  ratings,
  names,
}: {
  ratings: Record<keyof Names, Ratings>;
  names: Names;
}) {
  return (
    <svg
      aria-label={`Spider chart of the ratings in the table, ${names.you} in red against ${names.rival} in blue`}
      className="mx-auto mt-2 w-full max-w-md"
      role="img"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    >
      {[33, 66, 99].map((ring) => (
        <polygon
          fill={ring === 99 ? "#fff" : "none"}
          key={ring}
          points={path(ATTRIBUTES.map((_, index) => point(index, ring)))}
          stroke="var(--ink)"
          strokeOpacity={ring === 99 ? 1 : 0.3}
          strokeWidth={ring === 99 ? 2 : 1}
        />
      ))}
      {ATTRIBUTES.map(({ id, label }, index) => {
        const end = point(index, TOP);
        const text = point(index, TOP + 15);
        const side = Math.round(end.x - CENTER.x);
        return (
          <g key={id}>
            <line
              stroke="var(--ink)"
              strokeOpacity={0.3}
              x1={CENTER.x}
              x2={end.x}
              y1={CENTER.y}
              y2={end.y}
            />
            <text
              dominantBaseline="middle"
              fill="var(--ink)"
              fontSize="14"
              fontWeight="700"
              textAnchor={side === 0 ? "middle" : side > 0 ? "start" : "end"}
              x={side === 0 ? text.x : text.x - Math.sign(side) * 8}
              y={text.y}
            >
              {label}
            </text>
          </g>
        );
      })}
      <Shape color="var(--blue)" isDashed ratings={ratings.rival} />
      <Shape color="var(--red)" ratings={ratings.you} />
    </svg>
  );
}

/** A rating that is missing gets no corner, so the shape never invents a zero. */
function Shape({
  ratings,
  color,
  isDashed = false,
}: {
  ratings: Ratings;
  color: string;
  isDashed?: boolean;
}) {
  const points = ATTRIBUTES.flatMap(({ id }: { id: Attribute }, index) => {
    const value = ratings[id];
    return value === null ? [] : [{ id, ...point(index, value) }];
  });
  return (
    <g fill={color} stroke={color}>
      {points.length > 2 ? (
        <polygon
          fillOpacity={0.16}
          points={path(points)}
          strokeDasharray={isDashed ? "7 4" : undefined}
          strokeLinejoin="round"
          strokeWidth={3}
        />
      ) : null}
      {points.map(({ id, x, y }) =>
        isDashed ? (
          <rect height={8} key={id} width={8} x={x - 4} y={y - 4} />
        ) : (
          <circle cx={x} cy={y} key={id} r={4.5} />
        ),
      )}
    </g>
  );
}
