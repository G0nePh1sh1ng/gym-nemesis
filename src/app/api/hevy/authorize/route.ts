import { NextResponse } from "next/server";
import { getMissingOAuthConfiguration } from "@/lib/hevy/config";
import { createOAuthState, getAuthorizationUrl } from "@/lib/hevy/oauth";
import { saveOAuthState } from "@/lib/hevy/session";

/** A POST, so no link preview or prefetch can start a login. */
export async function POST(request: Request) {
  if (getMissingOAuthConfiguration().length > 0) {
    return NextResponse.redirect(new URL("/connect", request.url), 303);
  }
  const state = createOAuthState();
  await saveOAuthState(state);
  return NextResponse.redirect(getAuthorizationUrl(state), 303);
}
