import { getIpVersion, isBogonIp } from '../shared/ip';
import type { CloudflareCfData, GeoLocationInfo, LookupResponse } from '../shared/types';

const FETCH_TIMEOUT_MS = 6000;

export function isValidLookupTarget(target: string): boolean {
  const t = target.trim();
  if (!t || t.length > 253) return false;
  if (getIpVersion(t) !== 'Unknown') return true;
  // Domain name (no scheme, no path, no port)
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(t);
}

async function fetchJson(
  url: string,
  fetchFn: typeof fetch
): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetchFn(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

const asString = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;
const asNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

function geoFromIpwho(data: Record<string, unknown>): (GeoLocationInfo & { connectionType?: string }) | undefined {
  if (data.success === false) return undefined;
  const conn = (data.connection ?? {}) as Record<string, unknown>;
  return {
    connectionType: asString(conn.type),
    city: asString(data.city),
    region: asString(data.region),
    country: asString(data.country),
    countryCode: asString(data.country_code),
    continent: asString(data.continent),
    latitude: asNumber(data.latitude),
    longitude: asNumber(data.longitude),
    postalCode: asString(data.postal),
    timezone: asString((data.timezone as Record<string, unknown> | undefined)?.id ?? data.timezone),
    asn: asNumber(conn.asn) ? `AS${conn.asn}` : asString(conn.asn),
    asOrganization: asString(conn.org) || asString(conn.isp),
  };
}

interface IpApiResult {
  geo?: GeoLocationInfo;
  proxy?: boolean;
  hosting?: boolean;
  mobile?: boolean;
  isp?: string;
  org?: string;
}

function parseIpApi(data: Record<string, unknown>): IpApiResult | null {
  if (data.status !== 'success') return null;
  return {
    geo: {
      city: asString(data.city),
      region: asString(data.regionName),
      country: asString(data.country),
      countryCode: asString(data.countryCode),
      latitude: asNumber(data.lat),
      longitude: asNumber(data.lon),
      postalCode: asString(data.zip),
      timezone: asString(data.timezone),
      asn: asString(data.as),
      asOrganization: asString(data.org) || asString(data.isp),
    },
    proxy: data.proxy === true,
    hosting: data.hosting === true,
    mobile: data.mobile === true,
    isp: asString(data.isp),
    org: asString(data.org),
  };
}

function parseIpapiCo(data: Record<string, unknown>): { geo: GeoLocationInfo; org?: string; asn?: string } | null {
  if (data.error) return null;
  if (!asString(data.country_name) && !asString(data.city)) return null;
  return {
    geo: {
      city: asString(data.city),
      region: asString(data.region),
      country: asString(data.country_name),
      countryCode: asString(data.country_code),
      latitude: asNumber(data.latitude),
      longitude: asNumber(data.longitude),
      postalCode: asString(data.postal),
      timezone: asString(data.timezone),
      asn: asString(data.asn),
      asOrganization: asString(data.org),
    },
    org: asString(data.org),
    asn: asString(data.asn),
  };
}

function parseIpinfo(data: Record<string, unknown>): { geo: GeoLocationInfo; org?: string } | null {
  if (data.error || data.bogon) return null;
  if (!asString(data.country) && !asString(data.city)) return null;
  const loc = asString(data.loc)?.split(',') ?? [];
  const org = asString(data.org) ?? '';
  const asn = org.match(/^AS(\d+)/)?.[0];
  const asOrganization = org.replace(/^AS\d+\s*/, '') || undefined;
  return {
    geo: {
      city: asString(data.city),
      region: asString(data.region),
      country: asString(data.country),
      countryCode: asString(data.country),
      latitude: loc[0] ? Number(loc[0]) : undefined,
      longitude: loc[1] ? Number(loc[1]) : undefined,
      postalCode: asString(data.postal),
      timezone: asString(data.timezone),
      asn,
      asOrganization,
    },
    org,
  };
}

// Major cloud/hosting providers — an org belonging to one of these is a
// datacenter IP even when ip-api.com / ipwho.is give no hosting flag.
const CLOUD_ORG_RE = /(google|amazon|microsoft|cloudflare|oracle|alibaba|tencent|digitalocean|linode|vultr|hetzner|ovh|akamai|fastly|leaseweb|choopa|kamatera|scaleway)/i;
export function isCloudOrg(org?: string): boolean {
  return !!org && CLOUD_ORG_RE.test(org);
}

export interface RiskInput {
  proxy?: boolean;
  hosting?: boolean;
  mobile?: boolean;
  org?: string;
  isp?: string;
  isBogon?: boolean;
}

export function computeRisk(input: RiskInput): LookupResponse['risk'] {
  const factors: string[] = [];
  let score = 0;
  const haystack = `${input.org ?? ''} ${input.isp ?? ''}`.toLowerCase();

  if (input.hosting) {
    score += 35;
    factors.push('机房托管');
  }
  if (input.proxy) {
    score += 30;
    factors.push('代理特征');
  }
  if (/\btor\b/.test(haystack)) {
    score += 50;
    factors.push('Tor 出口特征');
  }
  if (/(cloud|datacenter|data center|vps|dedicated server|colocation|google cloud|amazon|microsoft azure|alibaba cloud|tencent cloud|oracle cloud|digitalocean|linode|vultr|hetzner|ovh)/.test(haystack)) {
    score += 20;
    factors.push('数据中心特征');
  }
  if (input.mobile) {
    score -= 10;
    factors.push('移动网络');
  }
  if (input.isBogon) {
    factors.push('内网/保留地址');
  }
  score = Math.max(0, Math.min(100, score));
  const level = score >= 60 ? 'high' : score >= 30 ? 'medium' : 'low';
  return {
    score,
    level,
    factors,
    vpn: input.proxy ?? false,
    proxy: input.proxy ?? false,
    tor: /\btor\b/.test(haystack),
    relay: false,
    hosting: input.hosting ?? false,
  };
}

export function classifyType(risk: LookupResponse['risk'], mobile?: boolean): string {
  if (risk.hosting) return 'IDC 机房';
  if (risk.proxy) return '代理 / VPN';
  if (risk.tor) return 'Tor 出口';
  if (mobile) return '移动网络';
  return '住宅 / 宽带';
}

/** Merge ipwho.is (primary geo) with ip-api.com (risk + fallback geo). */
export async function lookupIp(
  target: string,
  fetchFn: typeof fetch,
  cfGeo?: GeoLocationInfo
): Promise<LookupResponse> {
  const ip = target.trim();
  const version = getIpVersion(ip);
  const isBogon = isBogonIp(ip);

  const [ipwho, ipApi, ipapiCo, ipinfo] = await Promise.all([
    fetchJson(`https://ipwho.is/${encodeURIComponent(ip)}`, fetchFn).catch(() => null),
    fetchJson(
      `https://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,countryCode,regionName,city,zip,lat,lon,timezone,isp,org,as,proxy,hosting,mobile,query`,
      fetchFn
    ).catch(() => null),
    fetchJson(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, fetchFn).catch(() => null),
    fetchJson(`https://ipinfo.io/${encodeURIComponent(ip)}/json`, fetchFn).catch(() => null),
  ]);

  const ipwhoGeo = ipwho ? geoFromIpwho(ipwho) : undefined;
  const parsedApi = ipApi ? parseIpApi(ipApi) : null;
  const parsedCo = ipapiCo ? parseIpapiCo(ipapiCo) : null;
  const parsedInfo = ipinfo ? parseIpinfo(ipinfo) : null;
  // ipwho.is reports connection.type: 'hosting' for datacenter IPs — use it
  // when ip-api.com (the usual hosting/proxy source) is rate-limited/unreachable.
  const ipwhoHosting = ipwhoGeo?.connectionType?.toLowerCase() === 'hosting';

  const defined = (g?: GeoLocationInfo): GeoLocationInfo =>
    g ? Object.fromEntries(Object.entries(g).filter(([, v]) => v !== undefined)) : {};
  const { connectionType: _ct, ...ipwhoGeoClean } = ipwhoGeo ?? {};
  const geo: GeoLocationInfo | undefined =
    ipwhoGeo && (ipwhoGeo.country || ipwhoGeo.city)
      ? { ...defined(parsedApi?.geo), ...defined(parsedCo?.geo), ...defined(parsedInfo?.geo), ...defined(ipwhoGeoClean) }
      : parsedApi?.geo || parsedCo?.geo || parsedInfo?.geo || (ipwhoGeo ? ipwhoGeoClean : undefined) || cfGeo;

  const org = ipwhoGeo?.asOrganization || parsedApi?.org || parsedApi?.isp || parsedCo?.org || parsedInfo?.org;
  const risk = computeRisk({
    proxy: parsedApi?.proxy,
    hosting: parsedApi?.hosting || ipwhoHosting || isCloudOrg(org),
    mobile: parsedApi?.mobile,
    org,
    isp: parsedApi?.isp || parsedCo?.org || parsedInfo?.org,
    isBogon,
  });

  return {
    ip: (parsedApi && asString(ipApi?.query)) || ip,
    version,
    isBogon,
    geo,
    risk,
    type: classifyType(risk, parsedApi?.mobile),
    isp: parsedApi?.isp,
    org,
    sources: {
      geo: ipwhoGeo ? 'ipwho.is' : parsedApi ? 'ip-api.com' : parsedCo ? 'ipapi.co' : parsedInfo ? 'ipinfo.io' : cfGeo ? 'cloudflare' : null,
      risk: parsedApi ? 'ip-api.com' : ipwhoHosting ? 'ipwho.is' : isCloudOrg(org) ? 'ipinfo.io' : parsedCo ? 'ipapi.co' : null,
    },
    timestamp: new Date().toISOString(),
  };
}

export type { CloudflareCfData };
