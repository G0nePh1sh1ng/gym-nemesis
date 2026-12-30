import { timingSafeEqual } from "node:crypto";
import { connection, NextResponse } from "next/server";
import { getMissingOAuthConfiguration, getOAuthConfiguration } from "@/lib/hevy/config";
import { exchangeAuthorizationCode } from "@/lib/hevy/oauth";
import { consumeOAuthState, getOpenedInvite, saveSession } from "@/lib/hevy/session";
import { getStore } from "@/lib/nemesis/store";

export async function GET(request: Request) {
  await connection();
  if (getMissingOAuthConfiguration().length > 0) {
    return new Response(null, { status: 404 });
  }
  const { appUrl } = getOAuthConfiguration();
  const params = new URL(request.url).searchParams;
  const fail = (error: string) =>
    NextResponse.redirect(new URL(`/connect?error=${error}`, appUrl));

  const expected = await consumeOAuthState();
  const received = params.get("state");
  if (!received || !expected || !isSame(received, expected)) {
    return fail("invalid_state");
  }
  if (params.has("error")) {
    return fail(
      params.get("error") === "access_denied" ? "access_denied" : "oauth_error",
    );
  }
  const code = params.get("code");
  if (!code) {
    return fail("oauth_error");
  }

  try {
    const { userId, accessToken, refreshToken, expiresAt } =
      await exchangeAuthorizationCode(code);
    const store = getStore();
    store.saveLogin(userId, { accessToken, refreshToken, expiresAt });
    await saveSession(userId);
    const isEntered = Boolean(store.getMember(userId)?.ringName);
    const invite = await getOpenedInvite();
    const next = !isEntered ? "/join" : invite ? `/invite/${invite}` : "/arena";
    return NextResponse.redirect(new URL(next, appUrl));
  } catch (error) {
    console.error("Login failed:", error instanceof Error ? error.message : "unknown");
    return fail("token_exchange_failed");
  }
}

function isSame(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.byteLength === b.byteLength && timingSafeEqual(a, b);
}
