import { afterEach, describe, expect, it, vi } from "vitest";
import { EventEngine } from "../src/EventEngine.js";

describe("EventEngine Soroban event format", () => {
  afterEach(() => vi.unstubAllGlobals());

  // A real RPC only sends the `topic` / `value` fields the engine reads when
  // base64 is requested; "json" returns `topicJson` / `valueJson` instead.
  it("asks the RPC for base64 XDR", async () => {
    const formats: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: unknown, init: RequestInit) => {
      const { id, method, params } = JSON.parse(String(init.body));
      if (method === "getEvents") formats.push(params.xdrFormat);
      const result =
        method === "getEvents"
          ? { events: [], latestLedger: 100 }
          : method === "getLatestLedger"
            ? { sequence: 100 }
            : { passphrase: "Test SDF Network ; September 2015" };
      return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }));
    });

    const engine = new EventEngine({
      network: "testnet",
      soroban: { rpcUrl: "https://rpc.example.org", pollIntervalMs: 10 },
      abiRegistry: false,
    });
    engine.subscribeContract("CBGPM7FULEXM2WO4USIPC6XDJXKFUODU3EFAOVUZTJRAW4EJ2ZUA7PBJ");
    engine.start();
    try {
      await vi.waitFor(() => expect(formats.length).toBeGreaterThan(0), { timeout: 5000 });
    } finally {
      await engine.stop();
    }

    expect(new Set(formats)).toEqual(new Set(["base64"]));
  });
});
