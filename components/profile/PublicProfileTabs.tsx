"use client";

import { useEffect, useState } from "react";
import ShareButton from "@/components/writing/ShareButton";
import TradeCard from "@/components/trading/TradeCard";
import CommunityCard from "@/components/community/CommunityCard";
import AirdropCard from "@/components/airdrops/AirdropCard";
import PlatformLogo from "@/components/ui/PlatformLogo";
import TradeImageCarousel from "@/components/trading/TradeImageCarousel";
import CredentialThumb from "@/components/profile/CredentialThumb";
import OnchainSection from "@/components/profile/OnchainSection";
import type {
  Writing, Trade, TradeUpdate, CommunityItem, Airdrop, Collectible, Credential, Skill, WorkExperience, Education, TradingPlatform,
} from "@/types/database";

const ABOUT_LIMIT = 435;

function AboutCopy({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.trim().length > ABOUT_LIMIT;
  const preview = long ? text.trim().slice(0, ABOUT_LIMIT).trimEnd() : text;
  return (
    <div>
      <h3 className={HEADING}>About</h3>
      <p className="whitespace-pre-wrap text-sm leading-relaxed break-words text-foreground">
        {open || !long ? text : preview}
        {!open && long ? "..." : ""}
        {long && (
          <button type="button" className="ml-1 inline-flex h-5 w-5 items-center justify-center align-middle text-foreground-muted" aria-expanded={open} aria-label={open ? "Collapse about" : "Expand about"} onClick={() => setOpen((v) => !v)}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" className={open ? "rotate-180" : ""}><path d="m6 9 6 6 6-6" /></svg>
          </button>
        )}
      </p>
    </div>
  );
}

function Mark({ src, fallback }: { src?: string | null; fallback: string }) {
  return (
    <span className="brand-mark">
      {src ? <img src={src} alt="" /> : <span>{fallback.slice(0, 1)}</span>}
    </span>
  );
}

function achievementLines(raw: string | null | undefined) {
  return (raw || "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function siteLogo(url: string | null | undefined) {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host ? `https://www.google.com/s2/favicons?domain=${host}&sz=128` : null;
  } catch {
    return null;
  }
}

type TabId = "about" | "projects" | "writing" | "trading" | "airdrops" | "onchain";

const HEADING = "section-heading text-sm font-extrabold tracking-wide text-amber-700/90 dark:text-amber-400/75";

type Props = {
  profileUrl: string;
  longBio: string | null;
  skills: Skill[];
  workExperience: WorkExperience[];
  education: Education[];
  tradingPlatforms: TradingPlatform[];
  credentials: Credential[];
  writings: Writing[];
  trades: Trade[];
  updatesByTrade: Record<string, TradeUpdate[]>;
  community: CommunityItem[];
  airdrops: Airdrop[];
  nfts: Collectible[];
  walletAddress: string | null;
  ensName: string | null;
  arkhamUrl: string | null;
  showWriting: boolean;
  showTrading: boolean;
  showCommunity: boolean;
  showAirdrops: boolean;
  showOnchain: boolean;
  showDustTokens?: boolean;
};

export default function PublicProfileTabs({
  profileUrl, longBio, skills, workExperience, education, tradingPlatforms, credentials, writings, trades, updatesByTrade, community, airdrops, nfts, walletAddress, ensName, arkhamUrl, showWriting, showTrading, showCommunity, showAirdrops, showOnchain, showDustTokens = false,
}: Props) {
  const allTabs: { id: TabId; label: string; show: boolean }[] = [
    { id: "about", label: "Profile", show: true },
    { id: "projects", label: "Projects", show: showCommunity },
    { id: "writing", label: "Research", show: showWriting },
    { id: "trading", label: "Trading", show: showTrading },
    { id: "onchain", label: "Onchain", show: showOnchain },
    { id: "airdrops", label: "Ecosystem", show: showAirdrops },
  ];
  const tabs = allTabs.filter((t) => t.show);
  const [active, setActive] = useState<TabId>("about");
  const [animKey, setAnimKey] = useState(0);
  const [skillPopup, setSkillPopup] = useState<Skill | null>(null);

  useEffect(() => {
    if (!skillPopup) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [skillPopup]);

  function selectTab(id: TabId) {
    if (id === active) return;
    setActive(id);
    setAnimKey((k) => k + 1);
  }

  return (
    <div className="mt-5 sm:mt-6">
      <div className="sticky top-0 z-20 -mx-1 border-b border-border/80 bg-background/95 backdrop-blur-sm">
        <div className="flex gap-0 overflow-x-auto scrollbar-none px-1" style={{ WebkitOverflowScrolling: "touch" }} role="tablist">
          {tabs.map((t) => {
            const isActive = active === t.id;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={isActive} onClick={() => selectTab(t.id)} className={`relative shrink-0 px-3.5 py-3 text-sm font-medium transition-colors whitespace-nowrap ${isActive ? "text-foreground" : "text-foreground-muted hover:text-foreground"}`}>
                {t.label}
                {isActive && <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-primary" />}
              </button>
            );
          })}
        </div>
      </div>

      <div key={animKey} className="tab-panel-enter pt-4 pb-8">
        {active === "about" && (
          <div className="space-y-5">
            <p className="text-xs sm:text-sm text-foreground-muted leading-relaxed rounded-lg border border-border/60 bg-surface/40 px-3 py-2.5">
              Skills, background, work history, education and credentials. Tap a skill chip to read the full brief. Company links on experience open the project or employer page.
            </p>
            {skills.length > 0 && (
              <div>
                <h3 className={HEADING}>Skills / Service pillars</h3>
                <div className="flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <button key={skill.name} type="button" onClick={() => setSkillPopup(skill)} className="inline-flex items-center rounded-full border border-primary bg-transparent px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 transition-colors">
                      {skill.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {longBio && <AboutCopy text={longBio} />}
            {workExperience.length > 0 && (
              <div>
                <h3 className={HEADING}>Work experience</h3>
                <div className="space-y-4">
                  {workExperience.map((w, i) => {
                    const achievements = achievementLines(w.achievements);
                    return (
                    <div key={w.id} className={i > 0 ? "pt-3 border-t border-border/50" : ""}>
                      <div className="min-w-0">
                        {w.url ? <a href={w.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-medium text-sm hover:text-primary"><span className="mr-2"><Mark src={w.logo_url || siteLogo(w.url)} fallback={w.company} /></span>{w.company}</a> : <span className="inline-flex items-center font-medium text-sm"><span className="mr-2"><Mark fallback={w.company} /></span>{w.company}</span>}
                        <p className="text-xs text-foreground-muted mt-0.5">{w.role} · {w.employment_type === "full-time" ? "Full-time" : "Part-time"}</p>
                        <p className="text-xs text-foreground-subtle mt-0.5">{w.start_date}{w.end_date ? ` → ${w.end_date}` : " → Present"}</p>
                        {w.description && <p className="mt-1 text-xs text-foreground-muted leading-relaxed">{w.description}</p>}
                        {achievements.length > 0 && (
                          <div className="mt-2.5">
                            <div className="h-px bg-border/80" aria-hidden />
                            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-subtle">Achievements</p>
                            <ul className="mt-1.5 space-y-1.5">
                              {achievements.map((line, index) => (
                                <li key={`${w.id}-ach-${index}`} className="flex items-start gap-2 text-xs leading-relaxed text-foreground">
                                  <span className="mt-px shrink-0 text-primary" aria-hidden>•</span>
                                  <span className="min-w-0">{line}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
            )}
            {education.length > 0 && (
              <div>
                <h3 className={HEADING}>Education</h3>
                <div className="space-y-4">
                  {education.map((e, i) => (
                    <div key={e.id} className={i > 0 ? "pt-3 border-t border-border/50" : ""}>
                      {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center font-medium text-sm hover:text-primary"><span className="mr-2"><Mark src={e.logo_url || siteLogo(e.url)} fallback={e.institution} /></span>{e.institution}</a> : <span className="inline-flex items-center font-medium text-sm"><span className="mr-2"><Mark fallback={e.institution} /></span>{e.institution}</span>}
                      <p className="text-xs text-foreground-muted mt-0.5">{[e.degree, e.field_of_study].filter(Boolean).join(" · ")}</p>
                      <p className="text-xs text-foreground-subtle mt-0.5">{[e.country, e.start_year && e.end_year ? `${e.start_year} - ${e.end_year}` : e.start_year || e.end_year].filter(Boolean).join(" · ")}</p>
                      {e.description && <p className="mt-1 text-xs text-foreground-muted">{e.description}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {credentials.length > 0 && (
              <div>
                <h3 className={HEADING}>Docs & credentials</h3>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {credentials.map((doc) => (
                    <a key={doc.id} href={doc.file_url} target="_blank" rel="noopener noreferrer" className="group flex flex-col items-center gap-2">
                      <CredentialThumb doc={doc} className="h-36 w-full" />
                      <div className="w-full text-center">
                        <p className="text-xs font-medium text-foreground line-clamp-2 break-words">{doc.title}</p>
                        {(doc.issuer || doc.file_name) && <p className="mt-0.5 text-[10px] text-foreground-subtle line-clamp-1">{[doc.issuer, doc.file_name].filter(Boolean).join(" · ")}</p>}
                      </div>
                    </a>
                  ))}
                </div>
              </div>
            )}
            {skills.length === 0 && !longBio && workExperience.length === 0 && education.length === 0 && credentials.length === 0 && (
              <div className="text-sm text-foreground-subtle">No about details yet.</div>
            )}
          </div>
        )}

        {active === "projects" && (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-foreground-muted leading-relaxed rounded-lg border border-border/60 bg-surface/40 px-3 py-2.5">
              This section showcases personal builds, partnerships and community work. Every card is something this talent shipped, co-built or ran.
            </p>
            {community.length === 0 ? <div className="card text-sm text-foreground-subtle">No projects or collaborations yet.</div> : (
              <div className="tight-cards tight-cards-4">{community.map((c) => <CommunityCard key={c.id} item={c} profileUrl={profileUrl} />)}</div>
            )}
          </div>
        )}

        {active === "writing" && (
          <div>
            {writings.length === 0 ? <div className="card text-sm text-foreground-subtle">No technical writing or research yet.</div> : (
              <div className="tight-cards tight-cards-3">
                {writings.map((w) => {
                  const href = w.url ?? undefined;
                  const imgs = [w.thumbnail_url, w.image_url_2, siteLogo(w.url)].filter((u): u is string => !!u);
                  return (
                    <article key={w.id} className="card flex h-auto w-full flex-col overflow-hidden p-0 transition-all duration-200 hover:border-primary/40 hover:-translate-y-0.5 hover:shadow-md">
                      {imgs.length > 0 && <TradeImageCarousel images={imgs} href={href} hideEmpty className="aspect-[16/10] w-full" />}
                      <div className="flex flex-col p-2.5 sm:p-3">
                        {href ? (
                          <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary hover:underline line-clamp-2 text-xs sm:text-sm">{w.title}</a>
                        ) : (
                          <span className="font-medium line-clamp-2 text-xs sm:text-sm">{w.title}</span>
                        )}
                        {w.description && <p className="mt-1 text-[11px] sm:text-xs text-foreground-muted line-clamp-2">{w.description}</p>}
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap gap-1 text-[10px] text-foreground-subtle">{w.published_at && <span>{w.published_at}</span>}</div>
                          {href && <ShareButton title={w.title} url={href} />}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {active === "trading" && (
          <div className="space-y-4">
            {tradingPlatforms.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tradingPlatforms.map((p) => (
                  <a key={p.id} href={p.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-elevated pl-1 pr-2.5 py-1 text-xs font-medium transition-all hover:border-primary/40 hover:text-primary">
                    <PlatformLogo name={p.name} size={18} className="h-[18px] w-[18px]" />
                    {p.name}
                  </a>
                ))}
              </div>
            )}
            {trades.length === 0 ? <div className="card text-sm text-foreground-subtle">No trades yet.</div> : (
              <div className="tight-cards tight-cards-3">{trades.map((t) => <TradeCard key={t.id} trade={t} updates={updatesByTrade[t.id] ?? []} profileUrl={profileUrl} />)}</div>
            )}
          </div>
        )}

        {active === "airdrops" && (
          <div>
            {airdrops.length === 0 ? <div className="card text-sm text-foreground-subtle">No airdrops yet.</div> : (
              <div className="tight-cards tight-cards-3">{airdrops.map((a) => <AirdropCard key={a.id} item={a} profileUrl={profileUrl} />)}</div>
            )}
          </div>
        )}

        {active === "onchain" && (
          <OnchainSection profileUrl={profileUrl} nfts={nfts} walletAddress={walletAddress} ensName={ensName} arkhamUrl={arkhamUrl} showDustTokens={showDustTokens} />
        )}
      </div>

      {skillPopup && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm" onClick={() => setSkillPopup(null)} role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-2xl border border-border bg-background p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex rounded-full border border-primary px-2.5 py-1 text-xs font-semibold text-primary">{skillPopup.name}</span>
              <button type="button" className="btn-ghost text-sm px-2" onClick={() => setSkillPopup(null)} aria-label="Close">×</button>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-foreground-muted whitespace-pre-wrap">{skillPopup.description?.trim() || "No description added for this skill yet."}</p>
          </div>
        </div>
      )}
    </div>
  );
}
