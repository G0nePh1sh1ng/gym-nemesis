import "server-only";
import { cookies } from "next/headers";
import { seal, unseal } from "./crypto";

const SESSION_COOKIE = "nemesis_session";
const STATE_COOKIE = "nemesis_oauth_state";
const STATE_MAX_AGE_SECONDS = 10 * 60;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 60;

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
});

/** The cookie holds an encrypted member id and nothing else. Tokens stay on the server. */
export async function getSessionUserId(): Promise<string | null> {
  const sealed = (await cookies()).get(SESSION_COOKIE)?.value;
  return sealed ? unseal(sealed) : null;
}

export async function saveSession(userId: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, seal(userId), {
    ...cookieOptions(),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

export async function saveOAuthState(state: string): Promise<void> {
  (await cookies()).set(STATE_COOKIE, state, {
    ...cookieOptions(),
    maxAge: STATE_MAX_AGE_SECONDS,
  });
}

export async function consumeOAuthState(): Promise<string | undefined> {
  const store = await cookies();
  const state = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);
  return state;
}
