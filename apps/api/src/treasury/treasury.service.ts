import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  businessTreasuryAbi,
  createXLayerPublicClient,
  createXLayerWalletClient,
  erc20Abi,
  type Hex,
} from "@avenza/chain";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../audit/audit.service";
import { decryptSecret } from "../crypto/secrets";
import { provisionOrgWallet } from "./org-wallet";

/** Minimum OKB wei on the org deposit wallet before approve+deposit (~0.001 OKB). */
const MIN_DEPOSIT_GAS_WEI = 1_000_000_000_000_000n;
/** Relayer tops the deposit wallet up to this when sponsoring gas (~0.003 OKB). */
const SPONSOR_TOPUP_WEI = 3_000_000_000_000_000n;

@Injectable()
export class TreasuryService {
  private readonly log = new Logger(TreasuryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Ensure workspace has a funding wallet + vault binding (idempotent). */
  async ensureWallet(orgId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      include: { treasuryConfig: true },
    });
    if (!org) throw new NotFoundException("Organization not found");

    let cfg = org.treasuryConfig;
    if (!cfg) {
      const wallet = provisionOrgWallet();
      cfg = await this.prisma.treasuryConfig.create({
        data: {
          organizationId: orgId,
          onChainOrgId: org.onChainOrgId,
          ...wallet,
        },
      });
    } else if (!cfg.fundingWalletAddress || !cfg.fundingWalletKeyEnc) {
      const wallet = provisionOrgWallet();
      cfg = await this.prisma.treasuryConfig.update({
        where: { id: cfg.id },
        data: {
          fundingWalletAddress: wallet.fundingWalletAddress,
          fundingWalletKeyEnc: wallet.fundingWalletKeyEnc,
          vaultAddress: cfg.vaultAddress || wallet.vaultAddress,
          chainId: cfg.chainId || wallet.chainId,
          onChainOrgId: cfg.onChainOrgId || org.onChainOrgId,
        },
      });
    } else if (!cfg.vaultAddress && process.env.TREASURY_ADDRESS) {
      cfg = await this.prisma.treasuryConfig.update({
        where: { id: cfg.id },
        data: { vaultAddress: process.env.TREASURY_ADDRESS },
      });
    }

    return cfg;
  }

  async getSummary(orgId: string) {
    const cfg = await this.ensureWallet(orgId);
    const chainId = cfg.chainId || Number(process.env.XLAYER_CHAIN_ID || 196);
    const rpc = process.env.XLAYER_RPC_URL;
    const usdc = (process.env.USDC_TOKEN_ADDRESS || "") as `0x${string}`;
    const vault = (cfg.vaultAddress || process.env.TREASURY_ADDRESS || null) as `0x${string}` | null;
    const funding = cfg.fundingWalletAddress as `0x${string}` | null;
    const onChainOrgId = (cfg.onChainOrgId || "") as Hex;

    let fundingUsdc = "0";
    let fundingOkb = "0";
    let vaultAvailable = "0";

    try {
      if (funding && usdc) {
        const publicClient = createXLayerPublicClient(chainId, rpc);
        const [usdcBal, okbBal] = await Promise.all([
          publicClient.readContract({
            address: usdc,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [funding],
          }),
          publicClient.getBalance({ address: funding }),
        ]);
        fundingUsdc = usdcBal.toString();
        fundingOkb = okbBal.toString();

        if (vault && onChainOrgId && onChainOrgId.startsWith("0x") && onChainOrgId.length === 66) {
          const avail = await publicClient.readContract({
            address: vault,
            abi: businessTreasuryAbi,
            functionName: "available",
            args: [onChainOrgId],
          });
          vaultAvailable = avail.toString();
        }
      }
    } catch {
      // RPC optional for local/dev — still return addresses
    }

    // Per-org deposit address (EOA). BusinessTreasury is shared and cannot attribute
    // bare ERC-20 transfers — exchanges must send to this unique address.
    const depositAddress = funding;

    return {
      organizationId: orgId,
      onChainOrgId: cfg.onChainOrgId,
      chainId,
      usdcToken: usdc || null,
      vaultAddress: vault,
      fundingWalletAddress: funding,
      /** Address to show users / exchanges — unique per org. */
      depositAddress,
      balances: {
        fundingWalletUsdcMinor: fundingUsdc,
        fundingWalletOkbWei: fundingOkb,
        vaultAvailableUsdcMinor: vaultAvailable,
        /** Spendable for settlement after auto-sweep. */
        availableUsdcMinor: vaultAvailable,
        pendingUsdcMinor: fundingUsdc,
      },
      instructions: {
        fund: "Send native USDC on X Layer to your business vault address. Gas is sponsored automatically when funds are credited.",
        deposit:
          "Inbound USDC is credited to your settlement balance automatically — no manual gas or second transfer.",
        settle: "Payments settle from your credited vault balance after TapeOut authorization.",
      },
    };
  }

  /** Top up the org deposit wallet with OKB from the relayer when gas is too low. */
  private async sponsorDepositGas(to: `0x${string}`, chainId: number, rpc?: string) {
    const relayerPk = process.env.RELAYER_PRIVATE_KEY as Hex | undefined;
    if (!relayerPk) {
      throw new ServiceUnavailableException(
        "RELAYER_PRIVATE_KEY required to sponsor gas for vault deposits",
      );
    }
    const publicClient = createXLayerPublicClient(chainId, rpc);
    const bal = await publicClient.getBalance({ address: to });
    if (bal >= MIN_DEPOSIT_GAS_WEI) return { sponsored: false as const, balance: bal };

    const need = SPONSOR_TOPUP_WEI - bal;
    const relayer = createXLayerWalletClient(chainId, relayerPk, rpc);
    if (!relayer.account) throw new ServiceUnavailableException("Relayer wallet missing");

    const relayerBal = await publicClient.getBalance({ address: relayer.account.address });
    if (relayerBal < need + MIN_DEPOSIT_GAS_WEI) {
      throw new BadRequestException(
        "Platform gas sponsor is low on OKB — try again shortly or contact support.",
      );
    }

    const hash = await relayer.sendTransaction({
      to,
      value: need,
    });
    await publicClient.waitForTransactionReceipt({ hash });
    this.log.log(`Sponsored ${need.toString()} wei OKB → ${to} (${hash})`);
    return { sponsored: true as const, hash, amountWei: need.toString() };
  }

  /**
   * Move USDC from the org deposit wallet into BusinessTreasury for this org.
   * Sponsors OKB gas automatically so users only send USDC from an exchange.
   */
  async depositToVault(orgId: string, actorId: string, amountMinor?: string) {
    const cfg = await this.ensureWallet(orgId);
    if (!cfg.fundingWalletAddress || !cfg.fundingWalletKeyEnc) {
      throw new BadRequestException("Vault deposit address not provisioned");
    }
    const vault = (cfg.vaultAddress || process.env.TREASURY_ADDRESS) as `0x${string}` | undefined;
    const usdc = process.env.USDC_TOKEN_ADDRESS as `0x${string}` | undefined;
    if (!vault || !usdc) {
      throw new ServiceUnavailableException("TREASURY_ADDRESS / USDC_TOKEN_ADDRESS not configured");
    }
    const onChainOrgId = (cfg.onChainOrgId || "") as Hex;
    if (!onChainOrgId.startsWith("0x") || onChainOrgId.length !== 66) {
      throw new BadRequestException("Invalid on-chain organization id");
    }

    const pk = decryptSecret(cfg.fundingWalletKeyEnc) as Hex;
    const chainId = cfg.chainId || Number(process.env.XLAYER_CHAIN_ID || 196);
    const rpc = process.env.XLAYER_RPC_URL;
    const publicClient = createXLayerPublicClient(chainId, rpc);
    const wallet = createXLayerWalletClient(chainId, pk, rpc);
    const account = wallet.account;
    if (!account) throw new BadRequestException("Vault deposit wallet missing");

    const balance = await publicClient.readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [account.address],
    });

    const amount = amountMinor ? BigInt(amountMinor) : balance;
    if (amount <= 0n) throw new BadRequestException("No USDC to credit — send native USDC to your vault address first");
    if (amount > balance) throw new BadRequestException("Amount exceeds inbound USDC on vault address");

    await this.sponsorDepositGas(account.address, chainId, rpc);

    try {
      const approveHash = await wallet.writeContract({
        address: usdc,
        abi: erc20Abi,
        functionName: "approve",
        args: [vault, amount],
      });
      await publicClient.waitForTransactionReceipt({ hash: approveHash });

      const depositHash = await wallet.writeContract({
        address: vault,
        abi: businessTreasuryAbi,
        functionName: "deposit",
        args: [onChainOrgId, amount],
      });
      await publicClient.waitForTransactionReceipt({ hash: depositHash });

      await this.audit.record({
        organizationId: orgId,
        actorId,
        eventType: "treasury.deposit",
        entityType: "treasury",
        entityId: cfg.id,
        eventPayload: {
          amount: amount.toString(),
          approveHash,
          depositHash,
          fundingWallet: account.address,
          vault,
          gasSponsored: true,
        },
      });

      return {
        amountMinor: amount.toString(),
        approveHash,
        depositHash,
        fundingWalletAddress: account.address,
        depositAddress: account.address,
        vaultAddress: vault,
      };
    } catch (e) {
      if (e instanceof BadRequestException || e instanceof ServiceUnavailableException) throw e;
      const msg = (e as Error).message || String(e);
      throw new BadRequestException(`Vault credit failed: ${msg}`);
    }
  }

  /**
   * If inbound USDC is sitting on the deposit address, credit it into the org vault.
   * No-op when empty. Used before settle so users can pay right after an exchange send.
   */
  async sweepInboundUsdc(orgId: string, actorId: string) {
    const cfg = await this.ensureWallet(orgId);
    if (!cfg.fundingWalletAddress || !cfg.fundingWalletKeyEnc) {
      return { swept: false as const, reason: "no_wallet" };
    }
    const usdc = process.env.USDC_TOKEN_ADDRESS as `0x${string}` | undefined;
    if (!usdc) return { swept: false as const, reason: "no_usdc" };

    const chainId = cfg.chainId || Number(process.env.XLAYER_CHAIN_ID || 196);
    const rpc = process.env.XLAYER_RPC_URL;
    const publicClient = createXLayerPublicClient(chainId, rpc);
    const bal = await publicClient.readContract({
      address: usdc,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [cfg.fundingWalletAddress as `0x${string}`],
    });
    if (bal <= 0n) return { swept: false as const, reason: "empty" };

    const result = await this.depositToVault(orgId, actorId);
    return { swept: true as const, ...result };
  }
}
