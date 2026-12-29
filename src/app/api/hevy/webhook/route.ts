import { after } from "next/server";
import {
  getMissingOAuthConfiguration,
  getOAuthConfiguration,
  isDemoMode,
} from "@/lib/hevy/config";
import { isSignedByHevy } from "@/lib/hevy/webhook";
import { syncMember } from "@/lib/nemesis/members";
import { getStore } from "@/lib/nemesis/store";

/** Hevy calls this when a connected lifter saves a workout, and wants a 200 in 5 seconds. */
export async function POST(request: Request) {
  if (isDemoMode() || getMissingOAuthConfiguration().length > 0) {
    return new Response(null, { status: 404 });
  }
  const body = await request.text();
  const { clientSecret } = getOAuthConfiguration();
  if (!isSignedByHevy(body, request.headers.get("hevy-signature"), clientSecret)) {
    return new Response(null, { status: 401 });
  }

  const userId = readUserId(body);
  if (userId) {
    after(async () => {
      try {
        await syncMember(getStore(), userId, { force: true });
      } catch (error) {
        console.error(
          "Webhook sync failed:",
          error instanceof Error ? error.name : "unknown",
        );
      }
    });
  }
  return new Response(null, { status: 200 });
}

function readUserId(body: string): string | null {
  try {
    const event = JSON.parse(body) as { type?: unknown; userId?: unknown };
    return event.type === "workout.created" && typeof event.userId === "string"
      ? event.userId
      : null;
  } catch {
    return null;
  }
}
