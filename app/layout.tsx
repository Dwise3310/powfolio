import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "./ui-polish.css";
import "./landing-motion.css";
import "./accent.css";
import "./palette-lock.css";
import "./ux-refine.css";
import "./auth-ui-preloader.css";
import "./route-loader.css";
import Pow3Bot from "@/components/ai/Pow3Bot";
import { BrandProvider } from "@/components/ui/BrandProvider";
import { loadSiteBrand } from "@/lib/site-brand";
import SkipToContent from "@/components/ui/SkipToContent";
import CookieConsent from "@/components/legal/CookieConsent";
import AppRouteLoader from "@/components/ui/AppRouteLoader";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const FAVICON = "/folio-mark.png?v=20260924";
/** Prefer a dedicated 1200×630 card at /brand/og-default.png when available */
const OG_IMAGE = "/folio-mark.png";
const PAGE_TITLE = `${SITE_NAME} — ${SITE_TAGLINE}`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: PAGE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  keywords: [
    "powfolio",
    "portfolio",
    "proof of work",
    "proof-of-work portfolio",
    "web3",
    "web3 portfolio",
    "web3 cv",
    "web3 resume",
    "web3 identity",
    "crypto portfolio",
    "onchain resume",
    "onchain identity",
    "trader portfolio",
    "airdrop portfolio",
    "writing portfolio",
    "community portfolio",
    "builder score",
    "nft portfolio",
    "talent profile",
  ],
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  alternates: { canonical: SITE_URL },
  icons: {
    icon: [{ url: FAVICON, type: "image/png", sizes: "32x32" }],
    shortcut: FAVICON,
    apple: [{ url: FAVICON, type: "image/png", sizes: "180x180" }],
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: SITE_NAME,
    title: PAGE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "en_US",
    images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: PAGE_TITLE }],
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: SITE_DESCRIPTION,
    images: [OG_IMAGE],
  },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
  category: "technology",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE_NAME,
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Any",
  browserRequirements: "Requires JavaScript",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  featureList: [
    "Public proof-of-work profiles",
    "On-chain footprint aggregation",
    "Builder Score and Profile Score",
    "Writing, trades, community, and airdrop sections",
    "Web3-native portfolio link",
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const brand = await loadSiteBrand();
  const favicon = brand.favicon_url
    ? `${brand.favicon_url}${brand.favicon_url.includes("?") ? "&" : "?"}v=${Date.now()}`
    : FAVICON;
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="icon" href={favicon} type="image/png" sizes="32x32" />
        <link rel="shortcut icon" href={favicon} />
        <link rel="apple-touch-icon" href={favicon} />
        {brand.logo_url && <link rel="preload" as="image" href={brand.logo_url} />}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('powfolio-theme')||localStorage.getItem('pow3folio-theme');if(t==='light')document.documentElement.classList.remove('dark');else document.documentElement.classList.add('dark');}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans`}>
        <BrandProvider value={{ logo_url: brand.logo_url, powbot_url: brand.powbot_url, favicon_url: brand.favicon_url }}>
          <SkipToContent />
          <AppRouteLoader />
          {children}
          <Pow3Bot />
          <CookieConsent />
        </BrandProvider>
      </body>
    </html>
  );
}
