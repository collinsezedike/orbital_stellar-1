import { describe, it, expect } from "vitest";
import { signWebhookPayload } from "@orbital-stellar/pulse-webhooks";
import worker, {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  handleRequest,
  type Env,
} from "../src/index.js";

const SECRET = "edge-receiver-test-secret-do-not-use-in-prod";
const HOOK_URL = "https://worker.example.com/hooks/stellar";

const SAMPLE_EVENT = {
  type: "payment.received",
  id: "evt_001",
  timestamp: "2026-12-20T00:00:00.000Z",
  from: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  to: "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB",
  amount: "42.5000000",
  asset: { type: "native", code: "XLM" },
};

function makeSignedRequest(
  payload: string,
  timestampMs: number,
  options: { secret?: string; signature?: string; url?: string; method?: string } = {},
): Request {
  const ts = String(timestampMs);
  const sig = options.signature ?? signWebhookPayload(payload, ts, options.secret ?? SECRET);
  return new Request(options.url ?? HOOK_URL, {
    method: options.method ?? "POST",
    headers: {
      "content-type": "application/json",
      [SIGNATURE_HEADER]: sig,
      [TIMESTAMP_HEADER]: ts,
    },
    body: payload,
  });
}

describe("orbital-edge-webhook-receiver Worker", () => {
  const env: Env = { WEBHOOK_SECRET: SECRET };

  it("returns 405 for non-POST requests to /hooks/stellar", async () => {
    const getRes = await worker.fetch(new Request(HOOK_URL, { method: "GET" }), env);
    expect(getRes.status).toBe(405);
    expect(getRes.headers.get("allow")).toBe("POST");

    const putRes = await worker.fetch(new Request(HOOK_URL, { method: "PUT", body: "{}" }), env);
    expect(putRes.status).toBe(405);
  });

  it("returns 400 when x-orbital-signature or x-orbital-timestamp is missing", async () => {
    const noHeaders = await worker.fetch(
      new Request(HOOK_URL, { method: "POST", body: JSON.stringify(SAMPLE_EVENT) }),
      env,
    );
    expect(noHeaders.status).toBe(400);

    const onlySig = await worker.fetch(
      new Request(HOOK_URL, {
        method: "POST",
        headers: { [SIGNATURE_HEADER]: "deadbeef" },
        body: JSON.stringify(SAMPLE_EVENT),
      }),
      env,
    );
    expect(onlySig.status).toBe(400);

    const onlyTs = await worker.fetch(
      new Request(HOOK_URL, {
        method: "POST",
        headers: { [TIMESTAMP_HEADER]: String(Date.now()) },
        body: JSON.stringify(SAMPLE_EVENT),
      }),
      env,
    );
    expect(onlyTs.status).toBe(400);
  });

  it("returns 401 for a bad signature or tampered payload", async () => {
    const body = JSON.stringify(SAMPLE_EVENT);
    const now = Date.now();

    const wrongSecretReq = makeSignedRequest(body, now, { secret: "wrong-secret" });
    const wrongSecretRes = await worker.fetch(wrongSecretReq, env);
    expect(wrongSecretRes.status).toBe(401);

    const validSig = signWebhookPayload(body, String(now), SECRET);
    const tamperedReq = makeSignedRequest(
      JSON.stringify({ ...SAMPLE_EVENT, amount: "9999.0000000" }),
      now,
      { signature: validSig },
    );
    const tamperedRes = await worker.fetch(tamperedReq, env);
    expect(tamperedRes.status).toBe(401);
  });

  it("returns 401 when the signature timestamp is older than maxAgeMs", async () => {
    const body = JSON.stringify(SAMPLE_EVENT);
    const nowMs = 1_797_800_000_000;
    const staleTimestamp = nowMs - 10 * 60 * 1000; // 10 minutes old (> default 5m + clock skew)

    const req = makeSignedRequest(body, staleTimestamp);
    const res = await handleRequest(req, { WEBHOOK_SECRET: SECRET, WEBHOOK_MAX_AGE_MS: "60000" }, nowMs);
    expect(res.status).toBe(401);
  });

  it("accepts a valid signed delivery, returns 200, and exposes the parsed event type", async () => {
    const body = JSON.stringify(SAMPLE_EVENT);
    const req = makeSignedRequest(body, Date.now());

    const res = await worker.fetch(req, env);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; eventType: string };
    expect(json).toEqual({ ok: true, eventType: "payment.received" });
  });

  it("fails closed with 500 when WEBHOOK_SECRET is not configured", async () => {
    const req = makeSignedRequest(JSON.stringify(SAMPLE_EVENT), Date.now());
    const res = await worker.fetch(req, {});
    expect(res.status).toBe(500);
  });
});
