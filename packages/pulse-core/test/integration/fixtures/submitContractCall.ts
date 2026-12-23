import {
  Keypair,
  TransactionBuilder,
  Networks,
  rpc as SorobanRpc,
  type xdr,
} from "@stellar/stellar-sdk";

// Testnet XLM is free, so bid well above the base fee: a BASE_FEE transaction is
// dropped whenever testnet is in surge pricing.
const INCLUSION_FEE = "100000";
const ATTEMPTS = 3;
const POLL_SECONDS = 30;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Submit one contract call and wait for it to be confirmed.
 *
 * The integration accounts are shared, so another run can be holding the next
 * sequence number: the RPC then answers TRY_AGAIN_LATER (never queued) or
 * ERROR. Both are retried with a freshly loaded account. A transaction that was
 * accepted as PENDING is only rebuilt after its time bound has passed, so the
 * same call cannot land twice.
 */
export async function submitContractCall(
  server: SorobanRpc.Server,
  signer: Keypair,
  operation: xdr.Operation,
): Promise<{ txHash: string; ledger: number }> {
  let lastFailure = "";

  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const source = await server.getAccount(signer.publicKey());
    const tx = new TransactionBuilder(source, {
      fee: INCLUSION_FEE,
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(operation)
      .setTimeout(POLL_SECONDS)
      .build();

    const prepared = await server.prepareTransaction(tx);
    prepared.sign(signer);
    const sent = await server.sendTransaction(prepared);

    if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
      lastFailure = `sendTransaction returned ${sent.status} ${JSON.stringify(sent.errorResult ?? "")}`;
      await sleep(6000);
      continue;
    }

    // Poll a little past the time bound, after which it can never be included.
    for (let i = 0; i < POLL_SECONDS + 10; i++) {
      const result = await server.getTransaction(sent.hash);
      if (result.status !== SorobanRpc.Api.GetTransactionStatus.NOT_FOUND) {
        if (result.status !== SorobanRpc.Api.GetTransactionStatus.SUCCESS) {
          throw new Error(`transaction ${sent.hash} failed with status ${result.status}`);
        }
        return { txHash: sent.hash, ledger: result.ledger };
      }
      await sleep(1000);
    }
    lastFailure = `transaction ${sent.hash} not confirmed before its time bound`;
  }

  throw new Error(`gave up after ${ATTEMPTS} attempts: ${lastFailure}`);
}
