import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createIpApp } from '../src/server/app';

const mockFetch = (async (url: string) => {
  if (url.startsWith('https://ipwho.is/')) {
    return new Response(
      JSON.stringify({
        success: true,
        ip: '8.8.8.8',
        country: 'United States',
        country_code: 'US',
        region: 'California',
        city: 'Mountain View',
        latitude: 37.386,
        longitude: -122.0838,
        postal: '94035',
        timezone: { id: 'America/Los_Angeles' },
        connection: { asn: 15169, org: 'Google LLC', isp: 'Google LLC' },
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  }
  if (url.startsWith('https://ip-api.com/json/')) {
    return new Response(
      JSON.stringify({
        status: 'success',
        country: 'United States',
        countryCode: 'US',
        regionName: 'California',
        city: 'Mountain View',
        zip: '94035',
        lat: 37.386,
        lon: -122.0838,
        timezone: 'America/Los_Angeles',
        isp: 'Google LLC',
        org: 'Google LLC',
        as: 'AS15169 Google LLC',
        proxy: false,
        hosting: true,
        mobile: false,
        query: '8.8.8.8',
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  }
  return new Response('{}', { status: 404 });
}) as unknown as typeof fetch;

describe('toolbox /api routes', () => {
  const app = createIpApp({ providerName: 'test', fetchFn: mockFetch });

  it('GET /api/lookup returns geo + risk for an IP', async () => {
    const res = await app.request('https://ip.example.com/api/lookup?ip=8.8.8.8');
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal(data.ip, '8.8.8.8');
    assert.equal((data.geo as Record<string, unknown>).city, 'Mountain View');
    assert.equal((data.geo as Record<string, unknown>).asn, 'AS15169');
    assert.equal((data.risk as Record<string, unknown>).hosting, true);
    assert.equal((data.risk as Record<string, unknown>).score, 35);
    assert.equal(data.type, 'IDC 机房');
  });

  it('GET /api/geo returns just the geo object', async () => {
    const res = await app.request('https://ip.example.com/api/geo?ip=8.8.8.8');
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal(data.country, 'United States');
  });

  it('GET /api/ip uses CF-Connecting-IP', async () => {
    const res = await app.request('https://ip.example.com/api/ip', {
      headers: { 'cf-connecting-ip': '8.8.8.8' },
    });
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal(data.ip, '8.8.8.8');
    assert.equal(data.detectedVia, 'cf-connecting-ip');
  });

  it('GET /api/lookup rejects an invalid target', async () => {
    const res = await app.request('https://ip.example.com/api/lookup?ip=not an ip!!');
    assert.equal(res.status, 400);
  });

  it('GET /api/enrich includes source attribution', async () => {
    const res = await app.request('https://ip.example.com/api/enrich?ip=8.8.8.8');
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal((data.sources as Record<string, unknown>).geo, 'ipwho.is');
    assert.equal((data.sources as Record<string, unknown>).risk, 'ip-api.com');
  });
});

// Regression: 2026-12-23 — ip-api.com rate-limited from the Worker egress, so
// /api/lookup fell back to Cloudflare edge geo and scored a Google Cloud IP 0.
// ipwho.is connection.type='hosting' must still flag it as IDC 机房.
const mockFetchIpApiDown = (async (url: string) => {
  if (url.startsWith('https://ipwho.is/')) {
    return new Response(
      JSON.stringify({
        success: true,
        ip: '34.80.124.91',
        country: 'Taiwan',
        country_code: 'TW',
        region: 'Taipei',
        city: 'Taipei',
        latitude: 25.053,
        longitude: 121.526,
        postal: '110',
        timezone: { id: 'Asia/Taipei' },
        connection: { asn: 396982, org: 'Google LLC', isp: 'Google LLC', type: 'hosting' },
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  }
  // ip-api.com down / rate-limited, ipapi.co empty
  return new Response('{}', { status: 429 });
}) as unknown as typeof fetch;

describe('lookup with ip-api.com unavailable', () => {
  const app = createIpApp({ providerName: 'test', fetchFn: mockFetchIpApiDown });

  it('flags ipwho.is hosting type as IDC 机房 instead of scoring 0', async () => {
    const res = await app.request('https://ip.example.com/api/lookup?ip=34.80.124.91');
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal((data.geo as Record<string, unknown>).city, 'Taipei');
    assert.equal((data.geo as Record<string, unknown>).asn, 'AS396982');
    assert.equal((data.risk as Record<string, unknown>).hosting, true);
    assert.equal((data.risk as Record<string, unknown>).score, 35);
    assert.equal(data.type, 'IDC 机房');
    assert.equal((data.sources as Record<string, unknown>).risk, 'ipwho.is');
  });
});

// All three primary sources down — ipinfo.io org (AS396982 Google LLC) must
// still flag the IP as hosting, and geo must not collapse to {}.
const mockFetchOnlyIpinfo = (async (url: string) => {
  if (url.startsWith('https://ipinfo.io/')) {
    return new Response(
      JSON.stringify({
        ip: '34.80.124.91',
        city: 'Taipei',
        region: 'Taipei',
        country: 'TW',
        loc: '25.0530,121.5264',
        org: 'AS396982 Google LLC',
        postal: '110',
        timezone: 'Asia/Taipei',
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  }
  return new Response('{}', { status: 429 });
}) as unknown as typeof fetch;

describe('lookup with only ipinfo.io reachable', () => {
  const app = createIpApp({ providerName: 'test', fetchFn: mockFetchOnlyIpinfo });

  it('flags a cloud org as IDC 机房 and keeps real geo', async () => {
    const res = await app.request('https://ip.example.com/api/lookup?ip=34.80.124.91');
    assert.equal(res.status, 200);
    const data = (await res.json()) as Record<string, unknown>;
    assert.equal((data.geo as Record<string, unknown>).city, 'Taipei');
    assert.equal((data.geo as Record<string, unknown>).asn, 'AS396982');
    assert.equal((data.risk as Record<string, unknown>).hosting, true);
    assert.equal((data.risk as Record<string, unknown>).score, 35);
    assert.equal(data.type, 'IDC 机房');
    assert.equal((data.sources as Record<string, unknown>).risk, 'ipinfo.io');
  });
});
