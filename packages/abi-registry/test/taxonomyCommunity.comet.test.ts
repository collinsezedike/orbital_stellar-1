import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { xdr } from "@stellar/stellar-sdk";
import {
  SEP41_TAXONOMY,
  TaxonomyResolver,
  projectTaxonomyParameters,
  resolvableTopicFromXdr,
  validateTaxonomyEntry,
} from "../src/index.js";
import type { TaxonomyEntry } from "../src/taxonomy.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ENTRIES_PATH = resolve(HERE, "../taxonomy/community/comet.json");
const COMET_POOL_ID = "CAS3FL6TLZKDGGSISDBWGGPXT3NRR4DYTZD7YOD3HMYO6LTJUVGRVEAM";
const OTHER_CONTRACT_ID = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";

const entries = JSON.parse(readFileSync(ENTRIES_PATH, "utf-8")) as TaxonomyEntry[];

function sniffDataShape(dataXdr: string): "void" | "scalar" | "map" | "vec" | undefined {
  const val = xdr.ScVal.fromXDR(dataXdr, "base64");
  const sw = val.switch().name;
  if (sw === "scvVoid") return "void";
  if (sw === "scvMap") return "map";
  if (sw === "scvVec") return "vec";
  return "scalar";
}

// Real mainnet Comet POOL/swap (tx 02821840ddb22c5b6b1ed238a96305f1ba89a822d7531aaf80affa219cfd2c58)
const SWAP_1_TOPICS = ["AAAADwAAAARQT09M", "AAAADwAAAARzd2Fw"];
const SWAP_1_DATA =
  "AAAAEQAAAAEAAAAFAAAADwAAAAZjYWxsZXIAAAAAABIAAAAB+j/o/AmP2jb0c8wpq5ZXXJKlCu0gsnF7SsD40hhwBNIAAAAPAAAAD3Rva2VuX2Ftb3VudF9pbgAAAAAKAAAAAAAAAAAAAAAAAABaDQAAAA8AAAAQdG9rZW5fYW1vdW50X291dAAAAAoAAAAAAAAAAAAAAAAAOuCVAAAADwAAAAh0b2tlbl9pbgAAABIAAAABre/OWa7lKWj3YGHUlMJSW3Vln6QpamX0me8p5WR35JYAAAAPAAAACXRva2VuX291dAAAAAAAABIAAAAB9dY2s8jXzG7hE8SbmuCde2oc7rMwUvMBIanSieZmJ1M=";

// Real mainnet Comet POOL/swap (tx a8d8c50bd0ca7ff699fc3af9b16663dc8f1c97cc25483ca1c262b7124e9e5795)
const SWAP_2_TOPICS = ["AAAADwAAAARQT09M", "AAAADwAAAARzd2Fw"];
const SWAP_2_DATA =
  "AAAAEQAAAAEAAAAFAAAADwAAAAZjYWxsZXIAAAAAABIAAAAB+j/o/AmP2jb0c8wpq5ZXXJKlCu0gsnF7SsD40hhwBNIAAAAPAAAAD3Rva2VuX2Ftb3VudF9pbgAAAAAKAAAAAAAAAAAAAAAAAAABxwAAAA8AAAAQdG9rZW5fYW1vdW50X291dAAAAAoAAAAAAAAAAAAAAAAAARGjAAAADwAAAAh0b2tlbl9pbgAAABIAAAABre/OWa7lKWj3YGHUlMJSW3Vln6QpamX0me8p5WR35JYAAAAPAAAACXRva2VuX291dAAAAAAAABIAAAAB9dY2s8jXzG7hE8SbmuCde2oc7rMwUvMBIanSieZmJ1M=";

// Real mainnet CPAL SEP-41 transfer from the same Comet pool contract (tx bd9b454f483d17fd7368da20b0544e1e5148dd6399ac9e38926dd7b7f7731f0f)
const CPAL_TRANSFER_TOPICS = [
  "AAAADwAAAAh0cmFuc2Zlcg==",
  "AAAAEgAAAAEhCPZWDdSDZU8ORn2pnTQ6ak3qD9ICiQ1eQi7a70qibQ==",
  "AAAAEgAAAAAAAAAA6Osv+x66vX4QPP+uUJJ4Vy7NV9/tKM/BYXFtK+hXehM=",
];
const CPAL_TRANSFER_DATA = "AAAACgAAAAAAAAAAAAAA3GmLKs8=";

describe("taxonomy/community/comet.json", () => {
  it("validates every entry and constructs a TaxonomyResolver with SEP41_TAXONOMY", () => {
    expect(entries).toHaveLength(1);
    for (const entry of entries) {
      expect(validateTaxonomyEntry(entry)).toEqual({ valid: true });
    }
    expect(() => new TaxonomyResolver([...SEP41_TAXONOMY, ...entries])).not.toThrow();
  });

  it("resolves two real mainnet POOL/swap events from different txs to swap.executed and projects all 5 parameters", () => {
    const resolver = new TaxonomyResolver([...SEP41_TAXONOMY, ...entries]);
    const swapEntry = entries[0]!;

    const match1 = resolver.resolve({
      contractId: COMET_POOL_ID,
      topics: SWAP_1_TOPICS.map(resolvableTopicFromXdr),
      dataShape: sniffDataShape(SWAP_1_DATA),
    });
    expect(match1?.entryId).toBe("comet-pool-swap");
    expect(match1?.name).toBe("swap.executed");

    const projected1 = projectTaxonomyParameters(swapEntry, {
      topics: SWAP_1_TOPICS,
      data: SWAP_1_DATA,
    });
    expect(projected1).toEqual({
      values: {
        account: "CD5D72H4BGH5UNXUOPGCTK4WK5OJFJIK5UQLE4L3JLAPRUQYOACNFAVG",
        token_in: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
        token_out: "CD25MNVTZDL4Y3XBCPCJXGXATV5WUHHOWMYFF4YBEGU5FCPGMYTVG5JY",
        amount_in: "23053",
        amount_out: "3858581",
      },
    });

    const match2 = resolver.resolve({
      contractId: COMET_POOL_ID,
      topics: SWAP_2_TOPICS.map(resolvableTopicFromXdr),
      dataShape: sniffDataShape(SWAP_2_DATA),
    });
    expect(match2?.entryId).toBe("comet-pool-swap");
    expect(match2?.name).toBe("swap.executed");

    const projected2 = projectTaxonomyParameters(swapEntry, {
      topics: SWAP_2_TOPICS,
      data: SWAP_2_DATA,
    });
    expect(projected2).toEqual({
      values: {
        account: "CD5D72H4BGH5UNXUOPGCTK4WK5OJFJIK5UQLE4L3JLAPRUQYOACNFAVG",
        token_in: "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75",
        token_out: "CD25MNVTZDL4Y3XBCPCJXGXATV5WUHHOWMYFF4YBEGU5FCPGMYTVG5JY",
        amount_in: "455",
        amount_out: "70051",
      },
    });
  });

  it("resolves a captured CPAL transfer from the same contract to null without interfaces and to asset.transferred with SEP-41", () => {
    const resolver = new TaxonomyResolver([...SEP41_TAXONOMY, ...entries]);
    const topics = CPAL_TRANSFER_TOPICS.map(resolvableTopicFromXdr);
    const dataShape = sniffDataShape(CPAL_TRANSFER_DATA);

    const withoutInterfaces = resolver.resolve({
      contractId: COMET_POOL_ID,
      topics,
      dataShape,
    });
    expect(withoutInterfaces).toBeNull();

    const withSep41 = resolver.resolve({
      contractId: COMET_POOL_ID,
      interfaces: ["SEP-41"],
      topics,
      dataShape,
    });
    expect(withSep41?.name).toBe("asset.transferred");
    expect(withSep41?.entryId).not.toBe("comet-pool-swap");
  });

  it("resolves a POOL/swap event from a different contractId to null", () => {
    const resolver = new TaxonomyResolver([...SEP41_TAXONOMY, ...entries]);
    const match = resolver.resolve({
      contractId: OTHER_CONTRACT_ID,
      topics: SWAP_1_TOPICS.map(resolvableTopicFromXdr),
      dataShape: sniffDataShape(SWAP_1_DATA),
    });
    expect(match).toBeNull();
  });
});
