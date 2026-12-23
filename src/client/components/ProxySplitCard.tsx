import { Activity, RefreshCw } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface Target {
  name: string;
  url: string;
}

const TARGETS: Target[] = [
  { name: 'Google', url: 'https://www.google.com/favicon.ico' },
  { name: 'YouTube', url: 'https://www.youtube.com/favicon.ico' },
  { name: 'GitHub', url: 'https://github.com/favicon.ico' },
  { name: 'Cloudflare', url: 'https://www.cloudflare.com/favicon.ico' },
];

type TargetStatus = 'idle' | 'testing' | 'ok' | 'error';

interface TargetResult {
  status: TargetStatus;
  latencyMs?: number;
  error?: string;
}

/**
 * 代理分流测试：浏览器 no-cors 请求几个知名站点的 favicon，只测可达性与耗时。
 * no-cors 下看不到 HTTP 状态码，能完成请求即视为可达。
 */
export const ProxySplitCard: React.FC = () => {
  const [results, setResults] = useState<Record<string, TargetResult>>({});
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setResults(Object.fromEntries(TARGETS.map((t) => [t.name, { status: 'testing' as const }])));
    for (const t of TARGETS) {
      const start = performance.now();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      fetch(`${t.url}?t=${Date.now()}`, { mode: 'no-cors', signal: ctrl.signal, cache: 'no-store' })
        .then(() => {
          clearTimeout(timer);
          if (!ctrl.signal.aborted) {
            setResults((prev) => ({
              ...prev,
              [t.name]: { status: 'ok', latencyMs: Math.round(performance.now() - start) },
            }));
          }
        })
        .catch(() => {
          clearTimeout(timer);
          if (!ctrl.signal.aborted) {
            setResults((prev) => ({ ...prev, [t.name]: { status: 'error', error: '不可达' } }));
          }
        });
    }
  }, []);

  useEffect(() => {
    run();
    return () => abortRef.current?.abort();
  }, [run]);

  const testing = Object.values(results).some((r) => r.status === 'testing');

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
          <Activity size={18} /> 代理分流测试
        </h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={run} disabled={testing}>
          <RefreshCw size={14} className={testing ? 'spin-anim' : ''} /> 重测
        </button>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.75rem',
          marginTop: '0.75rem',
        }}
      >
        {TARGETS.map((t) => {
          const r = results[t.name] ?? { status: 'idle' as const };
          return (
            <div
              key={t.name}
              style={{
                background: 'var(--bg-panel)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-sm)',
                padding: '0.75rem 1rem',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.875rem' }}>{t.name}</div>
              {r.status === 'testing' && (
                <span className="skeleton" style={{ width: 90, height: 16, marginTop: 6 }} />
              )}
              {r.status === 'ok' && (
                <span className="badge badge-emerald" style={{ marginTop: 6 }}>
                  可达 · {r.latencyMs} ms
                </span>
              )}
              {r.status === 'error' && (
                <span className="badge badge-rose" style={{ marginTop: 6 }}>
                  不可达
                </span>
              )}
              {r.status === 'idle' && (
                <span className="badge badge-slate" style={{ marginTop: 6 }}>
                  待检测
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
        仅证明浏览器当前网络能否连通这些站点、以及往返耗时，不能证明某个域名走了代理还是直连；要确认分流规则请对照代理客户端的连接日志。
      </p>
    </section>
  );
};
