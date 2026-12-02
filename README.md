# Powfolio

**Web3 Native Portfolio & Proof-of-Work Platform**

One clean, shareable link for crypto professionals: traders, community managers, researchers, airdrop hunters, and builders.

Show your **work**, not a resume. Powfolio is a public proof-of-work profile with on-chain footprint, writing, trades, community roles, and a Builder Score — so people can verify what you have actually done.

**Live:** [https://www.powfolio.xyz](https://www.powfolio.xyz)  
**Create a profile:** [https://www.powfolio.xyz/signup](https://www.powfolio.xyz/signup)  
**FAQ:** [https://www.powfolio.xyz/faq](https://www.powfolio.xyz/faq)

> Formerly referred to as Pow3Folio in early builds. The product and brand are **Powfolio**.

---

## What it is

Powfolio is **not** a talent marketplace and does not sell bookings. It is a self-serve public profile with two scores:

| Score | What it measures |
|--------|------------------|
| **Profile Score (0–100)** | Completeness and polish of the profile itself |
| **Builder Score (0–100)** | Density of real evidence — writing, trades, community roles, airdrops, on-chain activity, work history |

Public profile URL pattern: `https://www.powfolio.xyz/{username}`

---

## Who it is for

- Traders who want a verifiable track record and on-chain activity in one place  
- Community managers and contributors who need proof of roles and campaigns  
- Researchers and writers who ship public work  
- Airdrop hunters and testnet contributors building a reputation  
- Builders who want a Web3-native CV instead of a PDF resume  

---

## Product surface (current)

- Public talent profiles (username-based)
- On-chain footprint aggregation (multi-chain, cached snapshots for public viewers)
- Collectibles / NFT layout (OpenSea-style cards)
- Writing, trades, community roles, airdrops as proof sections
- Auth (email OTP) + dashboard for profile ownership
- Ops MFA with rate-limited lockout
- Dark-first UI, mobile-ready

---

## Stack

| Layer | Choice |
|--------|--------|
| App | Next.js 15 (App Router), TypeScript |
| UI | Tailwind CSS, dark theme, brand palette |
| Data / Auth | Supabase (Auth, Postgres, Storage, RLS) |
| Hosting | Vercel |
| Mail | Resend (transactional) |
| On-chain | Explorer APIs + RPC (Blockscout-style hosts, custom chains) |

---

## Status

- [x] Project structure, dark theme, brand palette  
- [x] Supabase client + middleware session refresh  
- [x] Landing + auth (login / signup / OTP)  
- [x] Dashboard shell + profile editing  
- [x] Public profiles + on-chain footprint (cache-first for public)  
- [x] Collectibles layout (OpenSea-style)  
- [x] Ops MFA + 3-strike / 3-hour lockout  
- [x] SEO basics (canonical, OG, robots, sitemap, `llms.txt`)  
- [ ] Broader social proof / first 10 public profiles  
- [ ] Shareable “work score” or leaderboard surface  

---

## Local development

```bash
npm install
cp .env.local.example .env.local
# Fill Supabase URL + anon key (and Resend / other secrets as needed)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Deploy

Push to `main`. Vercel builds and deploys automatically.

Canonical production host: **https://www.powfolio.xyz**  
(Do not treat legacy `pow3folio.vercel.app` as the product URL; redirect it to the canonical domain if it still exists.)

---

## Brand & discovery notes

- Product name: **Powfolio** (not Pow3Folio)  
- Prefer consistent wording: “proof-of-work portfolio”, “Web3 identity”, “on-chain resume”  
- Repo description (GitHub Settings → General):  
  `Web3 Native Portfolio and Proof-of-Work Platform for crypto professionals`  
- For AI/search: structured data and this README should stay aligned with `lib/site.ts` and `public/llms.txt`

---

## License / contact

Private product repository.  
Site: [powfolio.xyz](https://www.powfolio.xyz)  
Support: support@powfolio.xyz
