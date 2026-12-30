import { NextResponse } from "next/server";
import { getMissingOAuthConfiguration } from "@/lib/hevy/config";
import { createOAuthState, getAuthorizationUrl } from "@/lib/hevy/oauth";
import { isInviteToken, saveOAuthState, saveOpenedInvite } from "@/lib/hevy/session";

/** A POST, so no link preview or prefetch can start a login. */
export async function POST(request: Request) {
  if (getMissingOAuthConfiguration().length > 0) {
    return NextResponse.redirect(new URL("/connect", request.url), 303);
  }
  // Set when signing in from an invite link, so the guest comes back to it.
  const form = await request.formData().catch(() => null);
  const invite = form?.get("invite");
  if (isInviteToken(invite)) {
    await saveOpenedInvite(invite);
  }
  const state = createOAuthState();
  await saveOAuthState(state);
  return NextResponse.redirect(getAuthorizationUrl(state), 303);
}
