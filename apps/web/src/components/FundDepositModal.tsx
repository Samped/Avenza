"use client";

import { useEffect, useState } from "react";
import { api, getOrgId } from "@/lib/api";
import { DashModal } from "@/components/dash";
import { useI18n } from "@/lib/i18n/LocaleProvider";

type TreasurySummary = {
  onChainOrgId: string | null;
  chainId: number;
  vaultAddress: string | null;
  fundingWalletAddress: string | null;
  depositAddress?: string | null;
  balances: {
    fundingWalletUsdcMinor: string;
    fundingWalletOkbWei: string;
    vaultAvailableUsdcMinor: string;
    pendingUsdcMinor?: string;
  };
  instructions: { fund: string; deposit: string; settle: string };
};

const EXPLORER =
  process.env.NEXT_PUBLIC_EXPLORER_ADDRESS_BASE ||
  (Number(process.env.NEXT_PUBLIC_XLAYER_CHAIN_ID || 196) === 196
    ? "https://www.oklink.com/xlayer/address/"
    : "https://www.oklink.com/xlayer-test/address/");

function formatUsdc(minor: string) {
  const n = Number(minor) / 1e6;
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function shortAddr(addr: string) {
  if (addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function FundDepositModal({
  open,
  onClose,
  onDeposited,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  onDeposited?: () => void;
  initial?: Partial<TreasurySummary> | null;
}) {
  const { t } = useI18n();
  const [summary, setSummary] = useState<TreasurySummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  async function load() {
    const orgId = getOrgId();
    if (!orgId) return;
    const data = await api<TreasurySummary>(`/organizations/${orgId}/treasury`, { orgId });
    setSummary(data);
  }

  useEffect(() => {
    if (!open) return;
    setMsg("");
    setErr("");
    if (initial?.fundingWalletAddress || initial?.depositAddress) {
      setSummary((prev) => ({
        onChainOrgId: initial.onChainOrgId ?? prev?.onChainOrgId ?? null,
        chainId: initial.chainId ?? prev?.chainId ?? Number(process.env.NEXT_PUBLIC_XLAYER_CHAIN_ID || 196),
        vaultAddress: initial.vaultAddress ?? prev?.vaultAddress ?? null,
        fundingWalletAddress: initial.fundingWalletAddress ?? prev?.fundingWalletAddress ?? null,
        depositAddress:
          initial.depositAddress ??
          initial.fundingWalletAddress ??
          prev?.depositAddress ??
          null,
        balances: initial.balances ??
          prev?.balances ?? {
            fundingWalletUsdcMinor: "0",
            fundingWalletOkbWei: "0",
            vaultAvailableUsdcMinor: "0",
          },
        instructions: initial.instructions ??
          prev?.instructions ?? {
            fund: "",
            deposit: "",
            settle: "",
          },
      }));
    }
    load().catch((e) => setErr((e as Error).message));
  }, [open]);

  const depositAddr =
    summary?.depositAddress || summary?.fundingWalletAddress || null;
  const pendingUsdc =
    summary?.balances.pendingUsdcMinor || summary?.balances.fundingWalletUsdcMinor || "0";
  const vaultUsdc = summary?.balances.vaultAvailableUsdcMinor || "0";
  const hasPending = Number(pendingUsdc) > 0;

  async function copyWallet() {
    if (!depositAddr) return;
    await navigator.clipboard.writeText(depositAddr);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  async function creditVault() {
    const orgId = getOrgId();
    if (!orgId) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await api<{ amountMinor: string; depositHash: string }>(
        `/organizations/${orgId}/treasury/deposit`,
        { method: "POST", orgId, body: JSON.stringify({}) },
      );
      setMsg(
        t("fund.deposited", {
          amount: formatUsdc(res.amountMinor),
          hash: shortAddr(res.depositHash),
        }),
      );
      await load();
      onDeposited?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <DashModal open={open} onClose={onClose} title={t("fund.title")}>
      <div className="fund-modal">
        <div className="fund-step">
          <span className="fund-step-num">1</span>
          <div>
            <strong>{t("fund.step1Title")}</strong>
            <p>{t("fund.step1Lead")}</p>
          </div>
        </div>

        <div className="fund-wallet-card">
          <p className="home-kicker">{t("fund.vaultAddress")}</p>
          <p className="fund-addr">{depositAddr ? shortAddr(depositAddr) : t("fund.provisioning")}</p>
          <p className="fund-addr-full">{depositAddr || t("common.empty")}</p>
          <div className="fund-actions">
            <button type="button" className="home-chip" disabled={!depositAddr} onClick={copyWallet}>
              {copied ? t("common.copied") : t("common.copyAddress")}
            </button>
            {depositAddr ? (
              <a className="home-chip" href={`${EXPLORER}${depositAddr}`} target="_blank" rel="noreferrer">
                {t("common.explorer")}
              </a>
            ) : null}
          </div>
        </div>

        <div className="fund-bals">
          <div>
            <span>{t("fund.available")}</span>
            <strong>{summary ? formatUsdc(vaultUsdc) : t("common.empty")}</strong>
          </div>
          <div>
            <span>{t("fund.pending")}</span>
            <strong>{summary ? formatUsdc(pendingUsdc) : t("common.empty")}</strong>
          </div>
        </div>

        <div className="fund-step">
          <span className="fund-step-num">2</span>
          <div>
            <strong>{t("fund.step2Title")}</strong>
            <p>{t("fund.step2Lead")}</p>
          </div>
        </div>

        <div className="fund-deposit-row">
          <button
            type="button"
            className="btn-dark"
            disabled={busy || !hasPending}
            onClick={() => creditVault()}
          >
            {busy ? t("common.working") : t("fund.creditVault")}
          </button>
        </div>

        {!hasPending && summary ? <p className="fund-hint">{t("fund.emptyHint")}</p> : null}
        {hasPending ? <p className="fund-hint">{t("fund.pendingHint")}</p> : null}
        {msg ? <p className="fund-ok">{msg}</p> : null}
        {err ? <p className="fund-err">{err}</p> : null}
      </div>
    </DashModal>
  );
}
