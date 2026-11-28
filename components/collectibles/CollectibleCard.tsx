"use client";

import { useEffect, useMemo, useState } from "react";
import ShareButton from "@/components/writing/ShareButton";
import type { Collectible } from "@/types/database";
import { isTrustedMediaHost, type NftMediaKind } from "@/lib/nft-media";
import NFTMediaRenderer from "@/components/collectibles/NFTMediaRenderer";

type Props = {
  item: Collectible;
  profileUrl: string;
};

type ResolvePayload = {
  image?: string | null;
  image_url?: string | null;
  media?: {
    primary?: { type?: NftMediaKind; url?: string } | null;
    animation?: { type?: NftMediaKind; url?: string } | null;
    posterUrl?: string | null;
  };
};

export default function CollectibleCard({ item, profileUrl }: Props) {
  const shareUrl = item.url || profileUrl;
  const contract = useMemo(() => {
    const tagged = (item.tags || []).find((t) => t.startsWith("ca:"))?.slice(3) || "";
    if (tagged) return tagged;
    const fromUrl = (item.url || "").match(/0x[a-fA-F0-9]{40}/);
    return fromUrl ? fromUrl[0].toLowerCase() : "";
  }, [item.tags, item.url]);

  const tokenId = item.token_id == null ? "" : String(item.token_id);
  const [src, setSrc] = useState<string | null>(item.image_url);
  const [kind, setKind] = useState<NftMediaKind | null>(null);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [lookedUp, setLookedUp] = useState(false);

  useEffect(() => {
    setSrc(item.image_url);
    setKind(null);
    setPosterUrl(null);
    setLookedUp(false);
  }, [item.image_url, item.id]);

  function applyResolved(json: ResolvePayload) {
    const primary =
      json.media?.animation?.url && (json.media.animation.type === "video" || json.media.animation.type === "gif")
        ? json.media.animation
        : json.media?.primary;
    const next = primary?.url || json.image || json.image_url || null;
    if (!next) return false;
    setSrc(next);
    setKind(primary?.type || null);
    setPosterUrl(json.media?.posterUrl || null);
    return true;
  }

  function handleExhausted() {
    if (lookedUp || !contract || tokenId === "") {
      setSrc(null);
      return;
    }
    setLookedUp(true);
    const qs = new URLSearchParams({
      contract,
      tokenId,
      chain: item.chain || "",
    });
    fetch(`/api/onchain/nft-art?${qs.toString()}`)
      .then((res) => res.json())
      .then((json: ResolvePayload) => {
        if (!applyResolved(json)) setSrc(null);
      })
      .catch(() => setSrc(null));
  }

  useEffect(() => {
    if (lookedUp || !contract || tokenId === "") return;
    if (src && isTrustedMediaHost(src)) return;
    if (src && !src.includes("ipfs") && !src.includes("w3s.link")) return;
    let cancelled = false;
    const qs = new URLSearchParams({ contract, tokenId, chain: item.chain || "" });
    fetch(`/api/onchain/nft-art?${qs.toString()}`)
      .then((res) => res.json())
      .then((json: ResolvePayload) => {
        if (cancelled) return;
        applyResolved(json);
        setLookedUp(true);
      })
      .catch(() => {
        if (!cancelled) setLookedUp(true);
      });
    return () => {
      cancelled = true;
    };
  }, [src, contract, tokenId, item.chain, lookedUp]);

  const CardInner = (
    <>
      <div className="aspect-square w-full overflow-hidden rounded-xl bg-surface-elevated">
        <NFTMediaRenderer src={src} type={kind} posterUrl={posterUrl} onExhausted={handleExhausted} />
      </div>
      <div className="mt-2 space-y-0.5">
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 flex-1 text-sm font-semibold leading-snug line-clamp-1">{item.title}</h3>
          <ShareButton title={item.title} url={shareUrl} />
        </div>
        {item.collection_name && (
          <p className="text-[12px] text-foreground-muted line-clamp-1">{item.collection_name}</p>
        )}
        {(item.chain || item.token_id) && (
          <p className="text-[11px] text-foreground-subtle line-clamp-1">
            {[item.chain, item.token_id != null ? `#${item.token_id}` : null].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
    </>
  );

  if (item.url) {
    return (
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex flex-col transition-transform duration-200 hover:-translate-y-0.5"
      >
        {CardInner}
      </a>
    );
  }

  return <article className="flex flex-col">{CardInner}</article>;
}
