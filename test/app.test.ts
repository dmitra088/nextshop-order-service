import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createLogger, createPool } from "@dmitra088/nextshop-service-kit";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/config/env.js";
import { createDb } from "../src/db/client.js";

const SESSION_COOKIE = "better-auth.session_token=valid.signature";

const listen = (server: Server) =>
  new Promise<string>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`));
  });

const close = (server: Server) => new Promise<void>((resolve) => server.close(() => resolve()));

describe("order-service skeleton", () => {
  // Stands in for auth-service's get-session: a session for the "valid" cookie, null for anything else.
  const authCalls: { url: string; cookie: string | undefined }[] = [];
  const auth = createServer((req, res) => {
    authCalls.push({ url: req.url ?? "", cookie: req.headers.cookie });
    const signedIn = req.headers.cookie?.includes(SESSION_COOKIE);
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify(
        signedIn
          ? {
              user: { id: "u1", name: "Priya", email: "priya@example.com", emailVerified: true, role: "user", createdAt: "2026-10-01T00:00:00.000Z" },
              session: { id: "s1", userId: "u1", expiresAt: "2026-10-23T00:00:00.000Z" },
            }
          : null
      )
    );
  });

  // Never queried: the pool only connects on first use, and the skeleton answers 501 before touching it.
  const pool = createPool("postgres://order_user:unused@127.0.0.1:1/order_db");
  let server: Server;
  let base = "";

  beforeAll(async () => {
    const authUrl = await listen(auth);
    const env = envSchema.parse({ NODE_ENV: "test", GIT_SHA: "abc1234", PUBLIC_URL: "http://localhost:3000", AUTH_INTERNAL_URL: authUrl });
    const app = createApp({ env, logger: createLogger("order-service", { level: "silent" }), db: createDb(pool) });
    server = createServer(app);
    base = await listen(server);
  });

  afterAll(async () => {
    await close(server);
    await close(auth);
    await pool.end();
  });

  it("serves both health paths with the SHA and no-store", async () => {
    for (const path of ["/healthz", "/api/orders/healthz"]) {
      const response = await fetch(`${base}${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ ok: true, service: "order-service", sha: "abc1234" });
    }
  });

  it("requires a signed-in customer", async () => {
    const anonymous = await fetch(`${base}/api/orders`);
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({ error: { code: "unauthorized", message: "Sign in to continue." } });

    const stale = await fetch(`${base}/api/orders`, { headers: { cookie: "better-auth.session_token=expired.sig" } });
    expect(stale.status).toBe(401);
  });

  it("answers the example route with 501 until Phase 2", async () => {
    authCalls.length = 0;
    const response = await fetch(`${base}/api/orders?limit=5`, {
      headers: { cookie: SESSION_COOKIE, "x-forwarded-for": "203.0.113.7" },
    });
    expect(response.status).toBe(501);
    expect(await response.json()).toEqual({
      error: { code: "not_implemented", message: "Arrives in Phase 2; the zones use web-kit mock data until then." },
    });
    expect(authCalls).toEqual([{ url: "/api/auth/get-session?disableRefresh=true", cookie: SESSION_COOKIE }]);
  });

  it("validates the query once signed in", async () => {
    const response = await fetch(`${base}/api/orders?status=lost`, { headers: { cookie: SESSION_COOKIE } });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("validation_failed");
  });

  it("only accepts JSON writes from the gateway origin", async () => {
    const form = await fetch(`${base}/api/orders`, {
      method: "POST",
      headers: { "content-type": "text/plain", origin: "http://localhost:3000", cookie: SESSION_COOKIE },
      body: "{}",
    });
    expect(form.status).toBe(415);

    const crossSite = await fetch(`${base}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example", cookie: SESSION_COOKIE },
      body: "{}",
    });
    expect(crossSite.status).toBe(403);
  });
});

describe("order-service env", () => {
  it("defaults to the local database and gateway outside production", () => {
    expect(envSchema.parse({})).toMatchObject({
      PORT: 4002,
      DATABASE_URL: "postgres://order_user:order_dev_password@127.0.0.1:55432/order_db",
      AUTH_INTERNAL_URL: "http://localhost:4000",
      PUBLIC_URL: "http://localhost:3000",
    });
  });

  it("requires real values in production", () => {
    const result = envSchema.safeParse({ NODE_ENV: "production" });
    expect(result.success ? [] : result.error.issues.map((issue) => issue.path.join("."))).toEqual([
      "DATABASE_URL",
      "AUTH_INTERNAL_URL",
      "PUBLIC_URL",
    ]);
  });
});
