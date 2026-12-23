import { verifyWebhookEdge } from "@orbital-stellar/pulse-webhooks/dist/edge.js";

export const SIGNATURE_HEADER = "x-orbital-signature";
export const TIMESTAMP_HEADER = "x-orbital-timestamp";
export const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;

export interface Env {
  /** Shared HMAC secret matching Orbital's `WebhookDelivery` configuration. */
  WEBHOOK_SECRET?: string;
  /** Optional replay window override in milliseconds (defaults to 300000 / 5 minutes). */
  WEBHOOK_MAX_AGE_MS?: string;
}

function jsonResponse(body: Record<string, unknown>, status: number, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function parseMaxAgeMs(raw: string | undefined): number {
  if (!raw) return DEFAULT_MAX_AGE_MS;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MAX_AGE_MS;
}

export async function handleRequest(request: Request, env: Env, nowMs?: number): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === "/healthz") {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    }
    return jsonResponse({ ok: true }, 200);
  }

  if (url.pathname !== "/hooks/stellar") {
    return jsonResponse({ error: "not_found" }, 404);
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  }

  const secret = env.WEBHOOK_SECRET?.trim();
  if (!secret) {
    return jsonResponse({ error: "webhook_secret_not_configured" }, 500);
  }

  const signature = request.headers.get(SIGNATURE_HEADER);
  const timestamp = request.headers.get(TIMESTAMP_HEADER);
  if (!signature || !timestamp) {
    return jsonResponse(
      { error: "missing_headers", required: [SIGNATURE_HEADER, TIMESTAMP_HEADER] },
      400,
    );
  }

  // Always verify against the exact raw UTF-8 body bytes before parsing JSON.
  const rawBody = await request.text();
  const maxAgeMs = parseMaxAgeMs(env.WEBHOOK_MAX_AGE_MS);
  const event = await verifyWebhookEdge(rawBody, signature, secret, timestamp, {
    maxAgeMs,
    ...(nowMs !== undefined ? { nowMs } : {}),
  });

  if (!event) {
    return jsonResponse({ error: "invalid_signature" }, 401);
  }

  return jsonResponse({ ok: true, eventType: event.type }, 200);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    return handleRequest(request, env);
  },
};
