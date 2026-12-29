// A stand-in for Hevy's login and workout API, for trying the live mode on your own
// machine without credentials. Never use it for anything public.
//
//   node scripts/mock-hevy.mjs
//
// Then start the app with DEMO_MODE=false and the HEVY_* URLs shown on startup.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.MOCK_PORT ?? 3902);
const DAY = 86_400_000;
const USERS = {
  ann: { scale: 1, days: [0, 2, 4] },
  bob: { scale: 1.08, days: [1, 3, 5] },
  newbie: { scale: 0.6, days: [0, 3], weeks: 2 },
};
const codes = new Map();
const access = new Map();
const refresh = new Map();
const revoked = new Set();

function workoutsFor(name) {
  const { scale, days, weeks = 70 } = USERS[name];
  const now = Date.now();
  const monday = now - ((new Date(now).getUTCDay() + 6) % 7) * DAY;
  const result = [];
  for (let ago = 0; ago < weeks; ago += 1) {
    for (const day of days) {
      const start = monday - ago * 7 * DAY + day * DAY;
      if (start > now || (ago * 7 + day) % 11 === 3) continue;
      const load =
        scale * (1 + (weeks - ago) * 0.002 + Math.sin(ago * scale * 5) * 0.03);
      const time = new Date(start).toISOString();
      const lift = (id, title, weight) => ({
        title,
        exercise_template_id: id,
        sets: Array.from({ length: 4 }, () => ({
          type: "normal",
          weight_kg: Math.round(weight * load * 2) / 2,
          reps: 6,
        })),
      });
      result.push({
        id: `${name}-${time.slice(0, 10)}`,
        title: "Full body",
        start_time: time,
        end_time: time,
        updated_at: time,
        exercises: [
          lift("D04AC939", "Squat (Barbell)", 100),
          lift("79D0BB3A", "Bench Press (Barbell)", 75),
          lift("55E6546F", "Bent Over Row (Barbell)", 65),
        ],
      });
    }
  }
  return result.sort((left, right) => right.updated_at.localeCompare(left.updated_at));
}

function issue(name) {
  const tokens = { access_token: randomUUID(), refresh_token: randomUUID() };
  access.set(tokens.access_token, name);
  refresh.set(tokens.refresh_token, name);
  return { ...tokens, token_type: "Bearer", expires_in: 3600 };
}

createServer(async (request, response) => {
  const url = new URL(request.url, `http://localhost:${PORT}`);
  const json = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };

  if (url.pathname === "/oauth/authorize") {
    const back = (params) => {
      const target = new URL(url.searchParams.get("redirect_uri"));
      target.search = new URLSearchParams({
        ...params,
        state: url.searchParams.get("state"),
      });
      return target.toString().replaceAll("&", "&amp;");
    };
    const links = Object.keys(USERS).map((name) => {
      const code = randomUUID();
      codes.set(code, name);
      return `<p><a href="${back({ code })}">Allow as ${name}</a></p>`;
    });
    response.writeHead(200, { "content-type": "text/html" });
    response.end(
      `<h1>Mock Hevy</h1>${links.join("")}<p><a href="${back({ error: "access_denied" })}">Decline</a></p>`,
    );
    return;
  }

  if (url.pathname === "/api/token") {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = new URLSearchParams(raw);
    const [pool, key] =
      body.get("grant_type") === "refresh_token"
        ? [refresh, body.get("refresh_token")]
        : [codes, body.get("code")];
    const name = pool.get(key);
    pool.delete(key);
    if (!name || (pool === refresh && revoked.has(name))) {
      return json(400, { error: "invalid_grant" });
    }
    revoked.delete(name);
    return json(200, { ...issue(name), user_id: `user-${name}`, username: name });
  }

  // Pretends the user removed the app inside Hevy.
  if (url.pathname === "/revoke") {
    revoked.add(url.searchParams.get("user"));
    return json(200, { revoked: [...revoked] });
  }

  const name = access.get((request.headers.authorization ?? "").replace("Bearer ", ""));
  if (!name || revoked.has(name)) return json(401, {});
  if (url.pathname === "/v1/workouts/events") {
    const page = Number(url.searchParams.get("page") ?? 1);
    const size = Number(url.searchParams.get("pageSize") ?? 5);
    const since = url.searchParams.get("since") ?? "";
    const events = workoutsFor(name)
      .filter((workout) => workout.updated_at >= since)
      .map((workout) => ({ type: "updated", workout }));
    return json(200, {
      page,
      page_count: Math.ceil(events.length / size),
      events: events.slice((page - 1) * size, page * size),
    });
  }
  return json(404, {});
}).listen(PORT, "127.0.0.1", () => {
  const base = `http://localhost:${PORT}`;
  console.log(`HEVY_API_BASE_URL=${base}`);
  console.log(`HEVY_AUTHORIZATION_URL=${base}/oauth/authorize`);
  console.log(`HEVY_TOKEN_URL=${base}/api/token`);
});
