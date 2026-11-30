const APEXES = ["gameforsmart.com", "gameforsmart.my.id", "ubig.my.id", "ubigdev.com"] as const

export function getCookieApex(hostname: string): string | null {
  const host = hostname.toLowerCase().split(":")[0]
  return APEXES.find((a) => host === a || host.endsWith(`.${a}`)) ?? null
}

export function getSharedCookieDomain(hostname: string): string | undefined {
  const apex = getCookieApex(hostname)
  return apex ? `.${apex}` : undefined
}

export function isSecureAuthHost(hostname: string): boolean {
  const host = hostname.toLowerCase().split(":")[0]
  return Boolean(getCookieApex(host) || host.endsWith(".vercel.app") || host.includes("ngrok"))
}

export function getAppStatsUrl(sessionId: string, hostname?: string): string {
  const host = hostname || (typeof window !== "undefined" ? window.location.hostname : "")
  const apex = getCookieApex(host)
  const base = apex && apex !== "gameforsmart.com" ? `https://app.${apex}` : "https://app.gameforsmart.com"
  return `${base}/stat/${sessionId}`
}
