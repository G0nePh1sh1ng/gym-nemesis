import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));

import { GET } from "./route";

const read = async () => {
  const response = await GET();
  return [response.status, (await response.json()).problem ?? "ok"];
};

beforeEach(() => {
  vi.stubEnv("DEMO_MODE", "false");
  vi.stubEnv("APP_URL", "https://nemesis.example");
  vi.stubEnv("HEVY_CLIENT_ID", "id");
  vi.stubEnv("HEVY_CLIENT_SECRET", "do-not-show");
  vi.stubEnv("SESSION_ENCRYPTION_KEY", Buffer.alloc(32, 3).toString("base64"));
  vi.stubEnv("DATABASE_PATH", ":memory:");
});

afterEach(() => vi.unstubAllEnvs());

it("is well with every setting in place", async () => {
  expect(await read()).toEqual([200, "ok"]);
});

it("names a missing setting without showing any value", async () => {
  vi.stubEnv("SESSION_ENCRYPTION_KEY", "short");
  const [status, problem] = await read();
  expect(status).toBe(503);
  expect(problem).toContain("SESSION_ENCRYPTION_KEY");
  expect(problem).not.toMatch(/short|do-not-show/);
});

it("fails on Railway without a volume", async () => {
  vi.stubEnv("RAILWAY_ENVIRONMENT_ID", "env");
  expect((await read())[0]).toBe(503);
  vi.stubEnv("RAILWAY_VOLUME_MOUNT_PATH", "/data");
  expect(await read()).toEqual([200, "ok"]);
});
