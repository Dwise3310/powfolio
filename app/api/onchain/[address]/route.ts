import { NextResponse } from "next/server";
import { type CustomChainInput, type ImportedTokenRef } from "@/lib/onchain";
import { loadOnchainFootprintFast } from "@/lib/onchain-fast";
import { enrichFootprint, normalizeExtraChains } from "@/lib/chain-enrich";
import { allowRate } from "@/lib/security/rate-limit";
import { isFresh, loadSnapshotByWallet, saveSnapshotForUser } from "@/lib/onchain-snapshot";
import { createClient } from "@/lib/supabase/server";

export const revalidate = 60;
export const maxDuration = 45;

function parseJson<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as T[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const addrKey = address.toLowerCase().slice(0, 42);
  if (!(await allowRate(`onchain-main-ip:${ip}`, 20, 60_000)) || !(await allowRate(`onchain-main-addr:${addrKey}`, 12, 60_000))) {
    return NextResponse.json(
      { error: "Too many lookups. Try again in about 1 minute.", retryAfterSeconds: 60, rateLimit: "onchain" },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  const url = new URL(req.url);
  const preferCache = url.searchParams.get("cache") !== "0";
  const forceLive = url.searchParams.get("live") === "1";
  const extra = normalizeExtraChains(parseJson<CustomChainInput>(url.searchParams.get("chains")));
  const imported = parseJson<ImportedTokenRef>(url.searchParams.get("tokens"));

  let staleSnap: Awaited<ReturnType<typeof loadSnapshotByWallet>> = null;
  if (preferCache && !forceLive) {
    const snap = await loadSnapshotByWallet(address);
    if (snap?.footprint?.chains?.length && isFresh(snap.savedAt)) {
      return NextResponse.json({
        ...snap.footprint,
        _source: "snapshot",
        _savedAt: snap.savedAt,
      });
    }
    staleSnap = snap;
  }

  let data;
  try {
    data = await loadOnchainFootprintFast(address, extra, imported);
  } catch (err) {
    console.error("[onchain] loadOnchainFootprint failed:", err);
    if (staleSnap?.footprint) {
      return NextResponse.json({
        ...staleSnap.footprint,
        _source: "snapshot-stale",
        _savedAt: staleSnap.savedAt,
      });
    }
    return NextResponse.json({ error: "Onchain lookup failed" }, { status: 502 });
  }

  if (!data) {
    if (staleSnap?.footprint) {
      return NextResponse.json({
        ...staleSnap.footprint,
        _source: "snapshot-stale",
        _savedAt: staleSnap.savedAt,
      });
    }
    return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  }

  try {
    await Promise.race([
      enrichFootprint(data, extra, imported),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]);
  } catch (err) {
    console.error("[onchain] enrichFootprint failed:", err);
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: prof } = await supabase
        .from("profiles")
        .select("id, wallet_address")
        .eq("id", user.id)
        .maybeSingle();
      if (prof?.wallet_address && prof.wallet_address.toLowerCase() === addrKey) {
        const hasSignal = (data.chains || []).some(
          (c) => c.txCount > 0 || c.transferCount > 0 || Number(c.balance) > 0 || c.hasHoldings
        );
        if (hasSignal) {
          await saveSnapshotForUser(user.id, data);
        }
      }
    }
  } catch (err) {
    console.error("[onchain] snapshot save skipped:", err);
  }

  return NextResponse.json({ ...data, _source: "live" });
}
