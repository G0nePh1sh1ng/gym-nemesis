import { connection } from "next/server";
import { getMissingOAuthConfiguration, isDemoMode } from "@/lib/hevy/config";
import { getStore } from "@/lib/nemesis/store";

/** For the host's health check. Says only which part is wrong, never a value. */
export async function GET() {
  await connection();
  const problem = findProblem();
  return Response.json(problem ? { status: "error", problem } : { status: "ok" }, {
    status: problem ? 503 : 200,
    headers: { "Cache-Control": "no-store" },
  });
}

function findProblem(): string | null {
  if (isDemoMode()) {
    return null;
  }
  const missing = getMissingOAuthConfiguration();
  if (missing.length > 0) {
    return `Settings to fix: ${missing.join(", ")}`;
  }
  // Without the disk the app would seem fine and lose every member on the next deploy.
  if (process.env.RAILWAY_ENVIRONMENT_ID && !process.env.RAILWAY_VOLUME_MOUNT_PATH) {
    return "No volume is attached, so members would be lost on the next deploy.";
  }
  try {
    getStore().check();
    return null;
  } catch (error) {
    console.error(
      "Database check failed:",
      error instanceof Error ? error.message : "",
    );
    return "The database could not be opened.";
  }
}
