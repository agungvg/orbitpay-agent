/**
 * Thin Stellar layer over Horizon. Testnet by default; mainnet is opt-in via
 * config and never the default anywhere in this codebase.
 */
import {
  Asset,
  Horizon,
  Keypair,
  Memo,
  Networks,
  Operation,
  TransactionBuilder,
} from "@stellar/stellar-sdk";

export interface StellarConfig {
  network: "testnet" | "mainnet";
  horizonUrl: string;
  friendbotUrl?: string;
}

export const TESTNET: StellarConfig = {
  network: "testnet",
  horizonUrl: "https://horizon-testnet.stellar.org",
  friendbotUrl: "https://friendbot.stellar.org",
};

export const MAINNET: StellarConfig = {
  network: "mainnet",
  horizonUrl: "https://horizon.stellar.org",
};

export function passphrase(cfg: StellarConfig): string {
  return cfg.network === "testnet" ? Networks.TESTNET : Networks.PUBLIC;
}

export function server(cfg: StellarConfig): Horizon.Server {
  return new Horizon.Server(cfg.horizonUrl);
}

export async function fundWithFriendbot(cfg: StellarConfig, publicKey: string): Promise<void> {
  if (!cfg.friendbotUrl) throw new Error("friendbot is only available on testnet");
  const res = await fetch(`${cfg.friendbotUrl}/?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok) throw new Error(`friendbot failed: HTTP ${res.status}`);
}

export interface Balance {
  asset: string;
  balance: string;
}

export async function getBalances(cfg: StellarConfig, publicKey: string): Promise<Balance[]> {
  const account = await server(cfg).loadAccount(publicKey);
  return account.balances.map((b) => ({
    asset:
      b.asset_type === "native"
        ? "XLM"
        : b.asset_type === "liquidity_pool_shares"
          ? `LP:${b.liquidity_pool_id}`
          : `${b.asset_code}:${b.asset_issuer}`,
    balance: b.balance,
  }));
}

export interface PaymentResult {
  hash: string;
  ledger: number;
  successful: boolean;
  explorerUrl: string;
}

function parseAsset(asset: string): Asset {
  if (asset === "XLM") return Asset.native();
  const [code, issuer] = asset.split(":");
  if (!code || !issuer) throw new Error(`bad asset spec: ${asset} (want XLM or CODE:ISSUER)`);
  return new Asset(code, issuer);
}

/**
 * Build, sign and submit a payment carrying the intent hash as memo.
 * The secret key is used in-memory only and is never logged.
 */
export async function submitPayment(
  cfg: StellarConfig,
  secretKey: string,
  to: string,
  amountXlm: string,
  asset: string,
  memoHash: Buffer,
): Promise<PaymentResult> {
  const keypair = Keypair.fromSecret(secretKey);
  const srv = server(cfg);
  const account = await srv.loadAccount(keypair.publicKey());
  const fee = await srv.fetchBaseFee();
  const tx = new TransactionBuilder(account, {
    fee: String(fee),
    networkPassphrase: passphrase(cfg),
  })
    .addOperation(
      Operation.payment({ destination: to, asset: parseAsset(asset), amount: amountXlm }),
    )
    .addMemo(Memo.hash(memoHash))
    .setTimeout(120)
    .build();
  tx.sign(keypair);
  const res = await srv.submitTransaction(tx);
  return {
    hash: res.hash,
    ledger: res.ledger,
    successful: res.successful,
    explorerUrl:
      cfg.network === "testnet"
        ? `https://stellar.expert/explorer/testnet/tx/${res.hash}`
        : `https://stellar.expert/explorer/public/tx/${res.hash}`,
  };
}

/** Read a transaction back from Horizon: memo hash + success, for verification. */
export async function fetchTxMemo(
  cfg: StellarConfig,
  hash: string,
): Promise<{ memoType: string; memoHashHex: string | null; successful: boolean; ledger: number }> {
  const res = await fetch(`${cfg.horizonUrl}/transactions/${hash}`);
  if (!res.ok) throw new Error(`horizon tx lookup failed: HTTP ${res.status}`);
  const tx = (await res.json()) as {
    memo_type: string;
    memo?: string;
    successful: boolean;
    ledger: number;
  };
  // Horizon returns hash memos base64-encoded.
  const memoHashHex =
    tx.memo_type === "hash" && tx.memo ? Buffer.from(tx.memo, "base64").toString("hex") : null;
  return { memoType: tx.memo_type, memoHashHex, successful: tx.successful, ledger: tx.ledger };
}
