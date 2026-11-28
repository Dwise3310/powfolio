import { createServiceClient, hasServiceRole } from "@/lib/supabase/admin";
import { allowRate } from "@/lib/security/rate-limit";

/** 3 wrong MFA codes → 3 hour lockout (ops login). */
export const MFA_MAX_FAILS = 3;
export const MFA_LOCK_MS = 3 * 60 * 60 * 1000; // 3 hours

type LockStatus = {
  locked: boolean;
  fails: number;
  remainingMs: number;
  remainingAttempts: number;
};

type MemRow = { fails: number; lockedUntil: number };

const memory = new Map<string, MemRow>();

function keyFor(userId: string) {
  return `mfa-fail:${userId}`;
}

function fromRow(fails: number, resetAtMs: number, now = Date.now()): LockStatus {
  if (resetAtMs > 0 && resetAtMs <= now) {
    return { locked: false, fails: 0, remainingMs: 0, remainingAttempts: MFA_MAX_FAILS };
  }
  const locked = fails >= MFA_MAX_FAILS && resetAtMs > now;
  return {
    locked,
    fails,
    remainingMs: locked ? Math.max(0, resetAtMs - now) : 0,
    remainingAttempts: locked ? 0 : Math.max(0, MFA_MAX_FAILS - fails),
  };
}

function memoryStatus(userId: string): LockStatus {
  const row = memory.get(userId);
  if (!row) return fromRow(0, 0);
  if (row.lockedUntil > 0 && row.lockedUntil <= Date.now()) {
    memory.delete(userId);
    return fromRow(0, 0);
  }
  return fromRow(row.fails, row.lockedUntil);
}

export async function getMfaLockStatus(userId: string): Promise<LockStatus> {
  if (!userId) return fromRow(0, 0);

  if (hasServiceRole()) {
    try {
      const admin = createServiceClient();
      const { data, error } = await admin
        .from("rate_limits")
        .select("count, reset_at")
        .eq("key", keyFor(userId))
        .maybeSingle();
      if (!error && data) {
        const resetAt = new Date(data.reset_at).getTime();
        const status = fromRow(Number(data.count) || 0, resetAt);
        if (status.fails > 0 || status.locked) {
          memory.set(userId, {
            fails: status.fails,
            lockedUntil: status.locked ? resetAt : 0,
          });
        }
        return status;
      }
    } catch {
      /* fall through to memory */
    }
  }

  return memoryStatus(userId);
}

export async function recordMfaFailure(userId: string): Promise<LockStatus> {
  if (!userId) return fromRow(0, 0);

  // Durable counter via existing rate_limits + rate_limit_hit (window = 3h)
  await allowRate(keyFor(userId), MFA_MAX_FAILS, MFA_LOCK_MS);

  // Memory mirror: bump fails; lock when threshold hit
  const cur = memory.get(userId) || { fails: 0, lockedUntil: 0 };
  if (cur.lockedUntil > Date.now()) {
    return fromRow(cur.fails, cur.lockedUntil);
  }
  cur.fails += 1;
  if (cur.fails >= MFA_MAX_FAILS) {
    cur.lockedUntil = Date.now() + MFA_LOCK_MS;
  }
  memory.set(userId, cur);

  return getMfaLockStatus(userId);
}

export async function clearMfaLock(userId: string): Promise<void> {
  if (!userId) return;
  memory.delete(userId);
  if (!hasServiceRole()) return;
  try {
    const admin = createServiceClient();
    await admin.from("rate_limits").delete().eq("key", keyFor(userId));
  } catch {
    /* best-effort */
  }
}

export function formatLockRemaining(ms: number): string {
  const totalSec = Math.max(1, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
