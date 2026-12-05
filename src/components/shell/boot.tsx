"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import type { HouseholdData } from "@/lib/domain/types";
import type { MarketSnapshot, Repository } from "@/lib/data/repository";
import { LocalRepository } from "@/lib/data/local-repo";
import { demoMarket } from "@/lib/data/demo-data";
import { CloudRepository } from "@/lib/data/cloud-repo";
import { isSupabaseConfigured } from "@/lib/env";
import { WealthProvider, type WealthState } from "@/components/providers/store";
import { AppShell } from "./app-shell";
import { Onboarding } from "@/components/features/onboarding";
import { Splash } from "./splash";

export function isDemoCookie() {
  return typeof document !== "undefined" && document.cookie.split("; ").includes("fw_demo=1");
}

type BootState = { phase: "loading" } | { phase: "ready"; repo: Repository; data: HouseholdData; market: MarketSnapshot } | { phase: "onboarding"; repo: CloudRepository; existing?: HouseholdData } | { phase: "error"; message: string };

/** Picks the repository (demo vs cloud), loads everything once, shows the splash meanwhile. */
export function Boot({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = React.useState<BootState>({ phase: "loading" });
  const [minDone, setMinDone] = React.useState(false);
  const uiRef = React.useRef<WealthState["ui"]>({ openQuickUpdate: () => {}, openAddAsset: () => {}, celebrate: () => {} });

  const start = React.useCallback(async () => {
    try {
      if (isDemoCookie() || !isSupabaseConfigured()) {
        if (!isDemoCookie()) { router.replace("/login"); return; }
        const repo = new LocalRepository();
        await repo.load();
        // Don't hold the opening on the Bank of Israel request: demo values first, live BOI data
        // replaces them as soon as it arrives (the store reloads the market in the background).
        const market = await Promise.race([repo.loadMarket(), new Promise<MarketSnapshot>((r) => setTimeout(() => r(demoMarket()), 700))]);
        const data = await repo.load();
        setState({ phase: "ready", repo, data, market });
        return;
      }
      const repo = new CloudRepository();
      const hid = await repo.householdOrNull();
      if (!hid) { setState({ phase: "onboarding", repo }); return; }
      const [data, market] = await Promise.all([repo.load(), repo.loadMarket()]);
      // Household exists but setup never finished (e.g. it failed half-way): resume the wizard.
      const finished = typeof localStorage !== "undefined" && localStorage.getItem(`fw_onboarded_${hid}`) === "1";
      if (!finished && data.accounts.length === 0 && data.liabilities.length === 0) { setState({ phase: "onboarding", repo, existing: data }); return; }
      setState({ phase: "ready", repo, data, market });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "not-authenticated") { router.replace("/login"); return; }
      setState({ phase: "error", message: msg });
    }
  }, [router]);

  React.useEffect(() => { start(); const t = setTimeout(() => setMinDone(true), 650); return () => clearTimeout(t); }, [start]);
  // Splash fades out above the already-mounted app (cross-fade instead of a hard cut).
  const [splashGone, setSplashGone] = React.useState(false);
  const appReady = state.phase === "ready" && minDone;
  React.useEffect(() => { if (!appReady) return; const t = setTimeout(() => setSplashGone(true), 520); return () => clearTimeout(t); }, [appReady]);

  if (state.phase === "error") return <Splash error={state.message} onRetry={() => { setState({ phase: "loading" }); start(); }} />;
  if (state.phase === "onboarding") return <Onboarding repo={state.repo} existing={state.existing} onDone={() => { setState({ phase: "loading" }); start(); }} />;
  if (state.phase === "loading" || !minDone) return <Splash />;
  return (
    <>
      <WealthProvider repo={state.repo} initial={state.data} initialMarket={state.market} ui={uiRef.current}>
        <AppShell uiRef={uiRef}>{children}</AppShell>
      </WealthProvider>
      {!splashGone && <Splash leaving />}
    </>
  );
}
