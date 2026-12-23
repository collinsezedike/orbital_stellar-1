#!/usr/bin/env node
import { signWebhookPayload } from "@orbital-stellar/pulse-webhooks";

const url = process.env.WORKER_URL ?? "http://127.0.0.1:8787/hooks/stellar";
const secret = process.env.WEBHOOK_SECRET;

if (!secret) {
  console.error("Set WEBHOOK_SECRET before running scripts/send-test.mjs");
  process.exit(1);
}

const payload = JSON.stringify({
  type: "payment.received",
  id: `evt_${Date.now()}`,
  timestamp: new Date().toISOString(),
  amount: "10.0000000",
  asset: { type: "native", code: "XLM" },
});

const timestamp = String(Date.now());
const signature = signWebhookPayload(payload, timestamp, secret);

const response = await fetch(url, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-orbital-signature": signature,
    "x-orbital-timestamp": timestamp,
  },
  body: payload,
});

console.log(`HTTP ${response.status}:`, await response.text());
