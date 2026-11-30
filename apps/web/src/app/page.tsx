"use client";

import Link from "next/link";
import { AvenzaLogo } from "@/components/AvenzaLogo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { OrbitLogos } from "@/components/OrbitLogos";
import { useI18n } from "@/lib/i18n/LocaleProvider";

export default function HomePage() {
  const { t } = useI18n();

  return (
    <main className="hero-bw relative min-h-[100dvh] min-h-screen overflow-hidden text-white">
      <div className="hero-grain pointer-events-none absolute inset-0" />

      <div className="relative z-10 mx-auto flex min-h-[100dvh] min-h-screen max-w-6xl flex-col px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 md:px-10 md:pb-10 md:pt-7">
        <header className="flex items-center justify-between gap-3 animate-rise">
          <AvenzaLogo
            tone="light"
            size={28}
            href={null}
            withWordmark
            wordmarkClassName="text-[1.05rem] font-semibold tracking-[-0.03em]"
          />
          <div className="landing-header-links flex items-center gap-1.5 sm:gap-2 md:gap-3">
            <LanguageSwitcher tone="light" />
            <Link
              href="/docs"
              className="hidden px-2.5 py-2 text-sm text-white/55 transition hover:text-white md:inline"
            >
              {t("chrome.docs")}
            </Link>
            <Link
              href="/login"
              className="hidden px-2.5 py-2 text-sm text-white/55 transition hover:text-white sm:inline sm:px-3"
            >
              {t("chrome.signIn")}
            </Link>
            <Link
              href="/register"
              className="bg-white px-3.5 py-2.5 text-sm font-medium text-black transition hover:bg-white/90 sm:px-4"
            >
              <span className="sm:hidden">{t("chrome.getStarted")}</span>
              <span className="hidden sm:inline">{t("chrome.createAccount")}</span>
            </Link>
          </div>
        </header>

        <section className="grid flex-1 items-center gap-10 py-10 sm:gap-12 sm:py-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-8 lg:py-0">
          <div className="max-w-xl">
            <p className="font-display text-[clamp(1.85rem,8vw,2.75rem)] font-semibold leading-[1.05] tracking-[-0.035em] animate-rise">
              {t("brand")}
            </p>
            <h1 className="mt-5 text-[1.15rem] font-medium leading-snug tracking-[-0.02em] text-white/88 sm:mt-6 sm:text-[1.25rem] md:text-[1.45rem] animate-rise-late">
              {t("landing.headline")}
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-white/48 sm:mt-5 animate-rise-later">
              {t("landing.lead")}
            </p>
            <div className="mt-8 flex w-full flex-col gap-3 sm:mt-10 sm:w-auto sm:flex-row sm:flex-wrap animate-rise-later">
              <Link href="/register" className="btn-light btn-lg w-full justify-center sm:w-auto">
                {t("chrome.getStarted")}
              </Link>
              <Link href="/login" className="btn-invert btn-lg w-full justify-center sm:w-auto">
                {t("chrome.signIn")}
              </Link>
            </div>
          </div>

          <div className="mx-auto w-full max-w-md animate-rise-later lg:max-w-none">
            <OrbitLogos />
          </div>
        </section>

        <footer className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/10 pt-5 font-mono text-[10px] uppercase tracking-[0.16em] text-white/35 sm:gap-x-8 sm:pt-6 sm:tracking-[0.2em]">
          <span>{t("landing.nativeUsdc")}</span>
          <span>{t("landing.xlayer")}</span>
          <span>{t("landing.tapeout")}</span>
          <span className="w-full text-white/20 sm:ml-auto sm:w-auto">{t("landing.footer")}</span>
        </footer>
      </div>
    </main>
  );
}
