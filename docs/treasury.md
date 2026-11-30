# Treasury & business vault

Enterprise custody model for funding settlement on **X Layer mainnet (`196`)** with **native USDC**.

## Executive summary

| Concept | What operators see | What it is on-chain |
|---------|-------------------|---------------------|
| **Business vault address** | Unique deposit address on Overview | Per-org custodial EOA (encrypted key at rest) |
| **Available** | Spendable USDC for pay / settle | `BusinessTreasury.available(organizationId)` |
| **Pending** | Inbound USDC not yet credited | USDC balance on the vault EOA |
| **Settlement contract** | Shared infrastructure (not a deposit target) | `BusinessTreasury` `0x951adC…Ed1` |

**Customer instruction:** send **native X Layer USDC** to the **business vault address** shown in the console. Do **not** send to the shared `BusinessTreasury` contract address — that contract is multi-tenant and cannot attribute a bare ERC-20 transfer to an organization.

Gas for crediting inbound USDC is **sponsored by the platform relayer**. Operators should not need to acquire OKB for routine funding.

---

## Why a per-org address (not the shared treasury)

`BusinessTreasury` is one contract for all organizations. Accounting is `balances[organizationId]`. A plain `transfer(USDC → BusinessTreasury)` increases the contract’s token balance but **does not** credit any org ledger entry, and those tokens cannot be withdrawn through normal org flows.

AVENZA therefore provisions a **unique deposit EOA per workspace**:

1. Exchange / bank-on-ramp / wallet sends native USDC → **vault address** (EOA).  
2. API **sponsors OKB** on that EOA when needed (relayer).  
3. API calls `approve` + `BusinessTreasury.deposit(organizationId, amount)` using the custodial key.  
4. Org **Available** balance increases; settlement may debit it after TapeOut authorization.

This preserves exchange compatibility (send-to-address) while keeping on-chain attribution correct.

---

## Operator workflow

### Fund

1. Open **Overview** → **Business vault** (or **Deposit**).  
2. Copy the **vault address**.  
3. Withdraw / send **native USDC on X Layer** to that address (≥ settlement amount + platform fees).  
4. Wait for the transfer to appear as **Pending**.

### Credit

| Action | When |
|--------|------|
| **Credit vault** in the Deposit modal | Explicit credit of all pending inbound USDC |
| **Automatic sweep on settle / execute** | Pending USDC is credited before authorize/execute when possible |

After credit, **Available** reflects `BusinessTreasury.available`. You can pay clients immediately once Available covers payment + fees.

### Pay

1. Verify payee + destination.  
2. Authorize (TapeOut) → execute.  
3. If execute previously failed after authorize, **retry execute on the same payment** — do not create a new payment.

---

## Balances & fees

| Balance | Meaning |
|---------|---------|
| Pending | USDC on vault EOA; not yet in `BusinessTreasury` accounting |
| Available | Credited vault balance minus reserved; used for settle |

Each settle debits **vendor amount + platform fee (bps/flat) + gas-recovery USDC** when fees are configured. Relayer still pays **OKB** gas for chain txs; fee recovery is in USDC to `PLATFORM_FEE_RECIPIENT`.

Need ≈ `amountMinor + fees` Available before execute succeeds.

---

## API

Prefix: `/organizations/:orgId/treasury`  
Auth: JWT + `x-organization-id`  
Permissions: `treasury:read` / `treasury:manage`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/` | Summary: `depositAddress`, `fundingWalletAddress`, vault contract, balances (`available`, `pending`, legacy wallet fields) |
| `POST` | `/ensure-wallet` | Idempotent provision of vault address + treasury binding |
| `POST` | `/deposit` | Sponsor gas if needed; credit pending (or `amountMinor`) into `BusinessTreasury` |

**Deposit body (optional):** `{ "amountMinor": "<integer string>" }` — omit to credit **all** pending USDC.

Custody private keys are **never** returned on org or treasury GET (`fundingWalletKeyEnc` stripped).

---

## Security & custody controls

| Control | Implementation |
|---------|----------------|
| Key custody | AES-256-GCM under `ENCRYPTION_KEY`; ciphertext only in DB |
| API exposure | Org responses strip `fundingWalletKeyEnc` |
| Gas sponsor | Relayer sends dust OKB to vault EOA; never holds customer USDC |
| Settlement | Relayer can only move credited vault USDC with a fresh, unconsumed `PaymentAuthorization` |
| Attribution | Shared treasury contract never used as customer deposit target |
| Pause | `EmergencyControl` blocks deposit / settle |
| Permissions | `treasury:manage` required to credit |

**Legal / compliance:** the vault EOA is a **platform-custodied** deposit address. Confirm money-transmission / custody posture in each jurisdiction before accepting third-party funds.

---

## Ops requirements (production)

| Key / asset | Role |
|-------------|------|
| `RELAYER_PRIVATE_KEY` | Settlement gas **and** vault-credit gas sponsorship (keep OKB topped up) |
| `REGISTRY_OWNER_PRIVATE_KEY` / `DEPLOYER_PRIVATE_KEY` | Vendor / policy / controls registry sync (Ownable) |
| `TREASURY_ADDRESS` | Shared `BusinessTreasury` |
| `USDC_TOKEN_ADDRESS` | Native USDC on chain 196 |
| `ENCRYPTION_KEY` | Decrypt vault EOA keys for credit |

Monitor:

- Relayer OKB (authorize, execute, gas sponsor)  
- Org Available vs pending inbound  
- Failed deposit / sweep errors in API logs  

---

## Failure modes

| Symptom | Cause | Remedy |
|---------|-------|--------|
| `Insufficient vault balance … available 0` | Nothing credited yet | Send USDC to vault address; Credit vault or retry pay (auto-sweep) |
| Pending &gt; 0 but Available 0 | Credit not run / gas sponsor failed | Credit vault; check relayer OKB |
| Internal error on deposit (legacy) | Missing OKB before sponsorship | Redeploy API with gas sponsor; ensure `RELAYER_PRIVATE_KEY` funded |
| Sent USDC to `0x951adC…` contract | Wrong address | Contact ops — funds are not org-attributed; do not use contract as deposit target |
| Bridged / wrong-chain USDC | Not native X Layer USDC | Use native USDC `0xB6CEce…3061` on chain 196 |

---

## Related docs

- [Product guide](./product-guide.md) — console Deposit UX  
- [Architecture](./architecture.md) — trust boundaries  
- [Smart contracts](./contracts.md) — `BusinessTreasury` surface  
- [Security](./security.md) — custody & encryption  
- [Mainnet go-live](./mainnet-go-live.md) — cutover checklist  
- [Deployments](./deployments.md) — live addresses  
