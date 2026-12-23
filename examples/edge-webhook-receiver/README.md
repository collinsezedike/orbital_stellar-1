# Orbital Edge Webhook Receiver (Cloudflare Worker)

A minimal, tested Cloudflare Worker that accepts `POST /hooks/stellar`, verifies Orbital's `x-orbital-signature` and `x-orbital-timestamp` headers with Web Crypto (`verifyWebhookEdge`), and returns structured HTTP status codes (`200`, `400`, `401`, `405`).

## Why `@orbital-stellar/pulse-webhooks/dist/edge.js`?

The package root (`@orbital-stellar/pulse-webhooks`) imports Node built-ins (`node:crypto`, `node:dns/promises`, and `undici`) at module load for server-side webhook delivery and SSRF checks, which fail to bundle for Cloudflare Workers without `nodejs_compat`.

Published `@orbital-stellar/pulse-webhooks@0.2.0` does not define an `exports` map, so importing the edge verifier directly:

```ts
import { verifyWebhookEdge } from "@orbital-stellar/pulse-webhooks/dist/edge.js";
```

resolves only `dist/edge.js` (Web Crypto `crypto.subtle` + types) and zero Node modules. Once a newer release with the `./edge` subpath export is published to npm, consumers can switch to `@orbital-stellar/pulse-webhooks/edge`. As a result, `wrangler deploy --dry-run --outdir dist` bundles cleanly **without** `nodejs_compat` in `wrangler.toml`.

## Run Locally

1. Copy `.dev.vars.example` to `.dev.vars` and set a shared secret:

```bash
cp .dev.vars.example .dev.vars
# edit .dev.vars and set WEBHOOK_SECRET=your-secret
```

2. Start the Worker locally with Wrangler:

```bash
pnpm --filter orbital-edge-webhook-receiver dev
```

3. In another terminal, send a real HMAC-signed webhook payload using the helper script:

```bash
WEBHOOK_SECRET=your-secret node examples/edge-webhook-receiver/scripts/send-test.mjs
```

Expected output:

```text
HTTP 200: {"ok":true,"eventType":"payment.received"}
```

## Test, Typecheck, and Dry-Run Bundle

```bash
pnpm --filter orbital-edge-webhook-receiver test
pnpm --filter orbital-edge-webhook-receiver typecheck
pnpm --filter orbital-edge-webhook-receiver build
```

`build` runs `wrangler deploy --dry-run --outdir dist` without `nodejs_compat`, verifying that the bundled Worker contains no Node-only imports.

## Deploy to Cloudflare Workers

1. Authenticate Wrangler (`npx wrangler login`).
2. Store your webhook signing secret in Cloudflare Workers secrets:

```bash
pnpm --filter orbital-edge-webhook-receiver exec wrangler secret put WEBHOOK_SECRET
```

3. Deploy:

```bash
pnpm --filter orbital-edge-webhook-receiver deploy
```
