export const SITE_NAME = "Powfolio";

// Use one canonical hostname everywhere. Normalize an apex-domain environment
// value so deployment settings cannot accidentally emit non-www SEO URLs.
const configuredSiteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.powfolio.xyz").replace(/\/$/, "");
const normalizedSiteUrl = configuredSiteUrl.replace(/^https:\/\/powfolio\.xyz(?=\/|$)/i, "https://www.powfolio.xyz");
export const SITE_URL = normalizedSiteUrl;

/** ~155 chars — used for meta description, OG, Twitter */
export const SITE_DESCRIPTION =
  "One link to prove your Web3 work. Portfolio for traders, builders, researchers, and community managers. No resume required.";

export const SITE_TAGLINE = "Web3 Proof-of-Work Portfolio";

export function absoluteUrl(path = "/") {
  if (/^https?:\/\//i.test(path)) return path;
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}
