import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { arenaHref, loadArena, parseArenaQuery } from "@/lib/nemesis/arena";

const PAPER = "#ffd02e";
const INK = "#1d1712";
const RED = "#b01e10";
const BLUE = "#1d4b86";
const POSTER_FONT = join(process.cwd(), "src/assets/anton.woff");
const BODY_FONT = join(process.cwd(), "src/assets/archivo.woff");

/** A square image of one result. Only ever drawn for the lifter who is signed in. */
export async function GET(request: Request) {
  await connection();
  const url = new URL(request.url);
  const query = parseArenaQuery(Object.fromEntries(url.searchParams));
  const { bout, talk, you, rival } = await loadArena(query);
  if (!bout || !talk) {
    // Relative, because behind a host's proxy this server does not know its own address.
    return new Response(null, {
      status: 303,
      headers: { Location: arenaHref("/arena", query) },
    });
  }

  const isWeek = bout.period === "week";
  const corner = (name: string, figure: number, color: string) => (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        width: 420,
        color,
      }}
    >
      <div
        style={{
          display: "flex",
          fontSize: 44,
          fontFamily: "Anton",
          textAlign: "center",
        }}
      >
        {name.toUpperCase()}
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 180,
          fontFamily: "Anton",
          lineHeight: 1.15,
        }}
      >
        {/* The renderer only accepts text, not numbers. */}
        {String(figure)}
      </div>
    </div>
  );

  const [poster, body] = await Promise.all([
    readFile(POSTER_FONT),
    readFile(BODY_FONT),
  ]);
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        padding: 36,
        background: PAPER,
        color: INK,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          width: "100%",
          padding: "44px 40px",
          border: `6px solid ${INK}`,
        }}
      >
        <div style={{ display: "flex", fontSize: 32 }}>{bout.label}</div>
        <div
          style={{
            display: "flex",
            fontSize: 84,
            fontFamily: "Anton",
            lineHeight: 1.12,
            textAlign: "center",
          }}
        >
          {talk.headline.toUpperCase()}
        </div>
        <div style={{ display: "flex", justifyContent: "center", width: "100%" }}>
          {corner(you, isWeek ? bout.youAverage : bout.youWins, RED)}
          {corner(rival, isWeek ? bout.rivalAverage : bout.rivalWins, BLUE)}
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 36,
            lineHeight: 1.35,
            textAlign: "center",
          }}
        >
          {talk.lines[0]}
        </div>
        <div style={{ display: "flex", fontSize: 26 }}>
          {`Gym Nemesis. ${isWeek ? "100 is a normal week for each lifter." : "Weeks won."}`}
        </div>
      </div>
    </div>,
    {
      width: 1080,
      height: 1080,
      headers: { "Cache-Control": "private, no-store" },
      // Naming one font replaces the built-in one, so body text uses Archivo too.
      fonts: [
        { name: "Archivo", data: body, weight: 400 },
        { name: "Anton", data: poster, weight: 400 },
      ],
    },
  );
}
