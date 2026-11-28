import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { saveSnapshotForUser } from "@/lib/onchain-snapshot";
import type { OnchainFootprint } from "@/lib/onchain";

export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { footprint?: OnchainFootprint } = {};
  try {
    body = (await req.json()) as { footprint?: OnchainFootprint };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!body.footprint?.address || !Array.isArray(body.footprint.chains)) {
    return NextResponse.json({ error: "Invalid footprint" }, { status: 400 });
  }

  const { data: prof } = await supabase
    .from("profiles")
    .select("wallet_address, extra_wallets")
    .eq("id", user.id)
    .maybeSingle();
  const primary = (prof?.wallet_address || "").toLowerCase();
  const extras = Array.isArray(prof?.extra_wallets)
    ? prof!.extra_wallets.map((w: { address?: string }) => (w.address || "").toLowerCase())
    : [];
  const allowed = new Set([primary, ...extras].filter(Boolean));
  if (!allowed.has(body.footprint.address.toLowerCase())) {
    return NextResponse.json({ error: "Wallet not linked to this profile" }, { status: 403 });
  }

  const result = await saveSnapshotForUser(user.id, body.footprint);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json(result);
}
