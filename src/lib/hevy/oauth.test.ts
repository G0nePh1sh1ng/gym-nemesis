import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { seal, unseal } from "./crypto";
import {
  ConnectionEndedError,
  exchangeAuthorizationCode,
  getAuthorizationUrl,
  refreshTokens,
} from "./oauth";
import { isSignedByHevy } from "./webhook";

const tokens = {
  access_token: "access",
  refresh_token: "refresh",
  token_type: "Bearer",
  expires_in: 3600,
};

describe("Hevy login", () => {
  beforeEach(() => {
    vi.stubEnv("APP_URL", "https://nemesis.example");
    vi.stubEnv("HEVY_CLIENT_ID", "client-id");
    vi.stubEnv("HEVY_CLIENT_SECRET", "client-secret");
    vi.stubEnv("SESSION_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends people to Hevy's documented login page", () => {
    const url = getAuthorizationUrl("state-value");
    expect(url.origin + url.pathname).toBe("https://hevy.com/oauth/authorize");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: "client-id",
      redirect_uri: "https://nemesis.example/api/hevy/callback",
      state: "state-value",
    });
  });

  it("exchanges a code for tokens and the user id", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ ...tokens, user_id: "user-1", username: "jane" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const login = await exchangeAuthorizationCode("code");

    expect(login).toMatchObject({
      userId: "user-1",
      accessToken: "access",
      refreshToken: "refresh",
    });
    const [url, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe("https://hevy.com/api/token");
    expect(new URLSearchParams(String(init.body)).get("code")).toBe("code");
  });

  it("tells a revoked connection apart from our own bad credentials", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ error: "invalid_grant" }, { status: 400 })),
    );
    await expect(refreshTokens("old")).rejects.toBeInstanceOf(ConnectionEndedError);

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(Response.json({ error: "invalid_client" }, { status: 401 })),
    );
    await expect(refreshTokens("old")).rejects.not.toBeInstanceOf(ConnectionEndedError);
  });

  it("names missing settings", () => {
    vi.stubEnv("HEVY_CLIENT_ID", "");
    expect(() => getAuthorizationUrl("state")).toThrow("HEVY_CLIENT_ID");
  });

  it("seals values and rejects tampering", () => {
    const sealed = seal("secret");
    expect(sealed).not.toContain("secret");
    expect(unseal(sealed)).toBe("secret");
    expect(unseal(`${sealed.slice(0, -2)}AA`)).toBeNull();
    expect(unseal("nonsense")).toBeNull();
  });

  it("accepts only webhooks signed with the client secret", () => {
    const body = '{"type":"workout.created"}';
    const good = `sha256=${createHmac("sha256", "client-secret").update(body).digest("hex")}`;
    expect(isSignedByHevy(body, good, "client-secret")).toBe(true);
    expect(isSignedByHevy(`${body} `, good, "client-secret")).toBe(false);
    expect(isSignedByHevy(body, null, "client-secret")).toBe(false);
  });
});
