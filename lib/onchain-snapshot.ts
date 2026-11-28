import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import type { OnchainFootprint } from "@/lib/onchain";

const PREFS = "__pow3_prefs";
const MAX_AGE_MS = 1000 * 60 * 60 * 12; // 12h

export type SnapshotRow = {
  footprint: OnchainFootprint;
  savedAt: string;
  address: string;
};

function isColumnError(err: { message?: string; code?: string } | null) {
  if (!err) return false;
  return err.code === "42703" || /column/i.test(err.message || "");
}

export function isFresh(savedAt: string | null | undefined) {
  if (!savedAt) return false;
  const t = new Date(savedAt).getTime();
  if (!Number.isFinite(t)) return false;
  return Date.now() - t < MAX_AGE_MS;
}

export async function loadSnapshotByWallet(wallet: string): Promise<SnapshotRow | null> {
  const address = wallet.trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(address)) return null;
  try {
    const admin = createServiceClient();
    const { data, error } = await admin
      .from("profiles")
      .select("onchain_snapshot, onchain_snapshot_at, wallet_address, is_public")
      .ilike("wallet_address", address)
      .eq("is_public", true)
      .maybeSingle();
    if (error && !isColumnError(error)) return null;
    if (data?.onchain_snapshot && typeof data.onchain_snapshot === "object") {
      return {
        footprint: data.onchain_snapshot as OnchainFootprint,
        savedAt: data.onchain_snapshot_at || new Date().toISOString(),
        address,
      };
    }
  } catch {
    /* fall through */
  }
  return null;
}

export async function loadSnapshotByProfileId(profileId: string): Promise<SnapshotRow | null> {
  try {
    const admin = createServiceClient();
    const { data, error } = await admin
      .from("profiles")
      .select("onchain_snapshot, onchain_snapshot_at, wallet_address")
      .eq("id", profileId)
      .maybeSingle();
    if (error || !data?.onchain_snapshot) return null;
    return {
      footprint: data.onchain_snapshot as OnchainFootprint,
      savedAt: data.onchain_snapshot_at || new Date().toISOString(),
      address: (data.wallet_address || "").toLowerCase(),
    };
  } catch {
    return null;
  }
}

export async function saveSnapshotForUser(userId: string, footprint: OnchainFootprint) {
  const supabase = await createClient();
  const savedAt = new Date().toISOString();
  const patch = {
    onchain_snapshot: footprint,
    onchain_snapshot_at: savedAt,
    last_wallet_scan_at: savedAt,
  };
  const direct = await supabase.from("profiles").update(patch).eq("id", userId);
  if (!direct.error) return { ok: true as const, stored: "columns" as const, savedAt };
  if (!isColumnError(direct.error)) {
    return { ok: false as const, error: direct.error.message };
  }
  await supabase.from("profiles").update({ last_wallet_scan_at: savedAt }).eq("id", userId);
  return { ok: false as const, error: "onchain_snapshot column missing — run SQL migration" };
}
