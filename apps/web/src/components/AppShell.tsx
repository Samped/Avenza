"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { AvenzaLogo } from "@/components/AvenzaLogo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { api, clearToken, getOrgId, getToken, setOrgId } from "@/lib/api";
import { useI18n } from "@/lib/i18n/LocaleProvider";
import type { MessageKey } from "@/lib/i18n/dictionaries";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useI18n();
  const [allowed, setAllowed] = useState(false);
  const [orgName, setOrgName] = useState<string | null>(null);
  const [navOpen, setNavOpen] = useState(false);

  const navGroups = useMemo(
    () => [
      {
        labelKey: "nav.operations" as MessageKey,
        links: [
          { href: "/app", labelKey: "nav.overview" as MessageKey },
          { href: "/app/invoices", labelKey: "nav.invoices" as MessageKey },
          { href: "/app/approvals", labelKey: "nav.approvals" as MessageKey },
          { href: "/app/suppliers", labelKey: "nav.payees" as MessageKey },
        ],
      },
      {
        labelKey: "nav.finance" as MessageKey,
        links: [
          { href: "/app/payments", labelKey: "nav.payments" as MessageKey },
          { href: "/app/policies", labelKey: "nav.controls" as MessageKey },
        ],
      },
      {
        labelKey: "nav.workspace" as MessageKey,
        links: [
          { href: "/app/settings", labelKey: "nav.settings" as MessageKey },
          { href: "/app/docs", labelKey: "nav.docs" as MessageKey },
        ],
      },
    ],
    [],
  );

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }

    api<{ organizations: Array<{ id: string; legalName?: string }> }>("/auth/me")
      .then((me) => {
        if (!me.organizations.length) {
          router.replace("/workspace/new");
          return;
        }
        if (!getOrgId()) setOrgId(me.organizations[0].id);
        const current = me.organizations.find((o) => o.id === getOrgId()) || me.organizations[0];
        setOrgName(current.legalName || null);
        setAllowed(true);
      })
      .catch(() => {
        clearToken();
        router.replace("/login");
      });
  }, [router]);

  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("keydown", onKey);
    };
  }, [navOpen]);

  if (!allowed) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-mute">
        <div className="flex flex-col items-center gap-3">
          <AvenzaLogo tone="dark" size={28} withWordmark />
          <LanguageSwitcher tone="dark" />
          <span className="animate-pulse">{t("chrome.loadingWorkspace")}</span>
        </div>
      </div>
    );
  }

  const nav = (
    <nav>
      {navGroups.map((group) => (
        <div key={group.labelKey} className="shell-nav-group">
          <p className="shell-nav-label">{t(group.labelKey)}</p>
          {group.links.map((l) => {
            const active =
              pathname === l.href || (l.href !== "/app" && pathname.startsWith(l.href));
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`shell-nav-link${active ? " is-active" : ""}`}
                onClick={() => setNavOpen(false)}
              >
                {t(l.labelKey)}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  return (
    <div className={`shell min-h-screen${navOpen ? " is-nav-open" : ""}`}>
      <header className="shell-top">
        <div className="shell-top-inner">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <button
              type="button"
              className="shell-menu-btn"
              aria-expanded={navOpen}
              aria-controls="shell-nav"
              aria-label={navOpen ? t("chrome.closeMenu") : t("chrome.openMenu")}
              onClick={() => setNavOpen((v) => !v)}
            >
              <span className="shell-menu-icon" aria-hidden>
                <span />
                <span />
                <span />
              </span>
            </button>
            <AvenzaLogo
              tone="dark"
              size={26}
              href="/app"
              withWordmark
              wordmarkClassName="font-display text-[1.05rem] font-semibold tracking-[-0.03em]"
            />
            {orgName ? (
              <>
                <span className="hidden h-4 w-px bg-line sm:block" />
                <span className="shell-org hidden sm:inline">{orgName}</span>
              </>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <LanguageSwitcher tone="dark" />
            <button
              type="button"
              className="btn-quiet btn-sm shell-signout"
              onClick={() => {
                clearToken();
                router.push("/login");
              }}
            >
              {t("chrome.signOut")}
            </button>
          </div>
        </div>
      </header>

      <button
        type="button"
        className="shell-nav-backdrop"
        aria-label={t("chrome.closeMenu")}
        hidden={!navOpen}
        onClick={() => setNavOpen(false)}
      />

      <div className="shell-body">
        <aside id="shell-nav" className={`shell-nav${navOpen ? " is-open" : ""}`} aria-label={t("nav.operations")}>
          <div className="shell-nav-mobile-head">
            <p className="shell-nav-mobile-title">{orgName || t("brand")}</p>
            <button type="button" className="shell-nav-close" onClick={() => setNavOpen(false)}>
              {t("common.close")}
            </button>
          </div>
          {nav}
        </aside>
        <main className="shell-main">{children}</main>
      </div>
    </div>
  );
}
