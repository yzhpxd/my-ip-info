import { Globe, RefreshCw } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface StackResult {
  ip?: string;
  latencyMs?: number;
  status: 'idle' | 'testing' | 'ok' | 'error';
  error?: string;
}

async function fetchStack(
  url: string,
  signal: AbortSignal
): Promise<{ ip: string; latencyMs: number }> {
  const start = performance.now();
  const res = await fetch(url, { signal, cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ip = (await res.text()).trim();
  if (!ip) throw new Error('空响应');
  return { ip, latencyMs: Math.round(performance.now() - start) };
}

/** IPv4 / IPv6 双栈出口检测：浏览器直连 icanhazip 的 v4/v6 专属端点。 */
export const DualStackCard: React.FC = () => {
  const [v4, setV4] = useState<StackResult>({ status: 'idle' });
  const [v6, setV6] = useState<StackResult>({ status: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setV4({ status: 'testing' });
    setV6({ status: 'testing' });
    fetchStack('https://ipv4.icanhazip.com', ctrl.signal)
      .then((r) => setV4({ ...r, status: 'ok' }))
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setV4({ status: 'error', error: e instanceof Error ? e.message : '失败' });
      });
    fetchStack('https://ipv6.icanhazip.com', ctrl.signal)
      .then((r) => setV6({ ...r, status: 'ok' }))
      .catch((e) => {
        if (!ctrl.signal.aborted)
          setV6({ status: 'error', error: e instanceof Error ? e.message : '失败' });
      });
  }, []);

  useEffect(() => {
    run();
    return () => abortRef.current?.abort();
  }, [run]);

  const renderRow = (label: string, r: StackResult) => (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        padding: '0.75rem 0.25rem',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <span style={{ fontWeight: 700, fontSize: '0.875rem' }}>{label}</span>
      {r.status === 'testing' && <span className="skeleton" style={{ width: 160, height: 18 }} />}
      {r.status === 'ok' && (
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="mono" style={{ fontSize: '0.875rem', wordBreak: 'break-all' }}>
            {r.ip}
          </span>
          <span className="badge badge-emerald">{r.latencyMs} ms</span>
        </span>
      )}
      {r.status === 'error' && <span className="badge badge-slate">不可达（无此协议出口）</span>}
    </div>
  );

  const summary =
    v4.status === 'ok' && v6.status === 'ok'
      ? '双栈可用'
      : v4.status === 'ok'
        ? '仅 IPv4 出口'
        : v6.status === 'ok'
          ? '仅 IPv6 出口'
          : '检测中…';

  return (
    <section className="glass-card" style={{ padding: 'clamp(1.1rem, 3vw, 1.5rem)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}
      >
        <h2 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Globe size={18} /> IPv4 / IPv6 双栈出口
        </h2>
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span className="badge badge-cyan">{summary}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={run} title="重新检测">
            <RefreshCw size={14} /> 重测
          </button>
        </span>
      </div>
      {renderRow('IPv4 出口', v4)}
      {renderRow('IPv6 出口', v6)}
      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
        从浏览器分别请求 ipv4 / ipv6
        专属端点：能拿到地址即表示该协议出口可用；拿不到通常是没有该协议出口或被拦截，不代表网络故障。
      </p>
    </section>
  );
};
