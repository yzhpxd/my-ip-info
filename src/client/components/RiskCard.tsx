import { ExternalLink, ShieldAlert, ShieldCheck, ShieldHalf } from 'lucide-react';
import type React from 'react';
import type { LookupResponse } from '../types';

interface RiskCardProps {
  lookup: LookupResponse;
  label?: string;
}

const LEVEL_META = {
  low: { text: '低风险', badge: 'badge-emerald', Icon: ShieldCheck },
  medium: { text: '中风险', badge: 'badge-amber', Icon: ShieldHalf },
  high: { text: '高风险', badge: 'badge-rose', Icon: ShieldAlert },
} as const;

export const RiskCard: React.FC<RiskCardProps> = ({ lookup, label }) => {
  const { risk } = lookup;
  const meta = LEVEL_META[risk.level];
  const Icon = meta.Icon;
  const barColor =
    risk.level === 'high'
      ? 'var(--accent-rose)'
      : risk.level === 'medium'
        ? 'var(--accent-amber)'
        : 'var(--accent-emerald)';

  return (
    <section className="glass-card" style={{ padding: 'clamp(1.1rem, 3vw, 1.5rem)' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <h2 style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Icon size={18} /> 风险评估
          {label && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>
              {label}
            </span>
          )}
        </h2>
        <span className={`badge ${meta.badge}`}>{meta.text}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginTop: '0.75rem' }}>
        <span className="mono" style={{ fontSize: '2rem', fontWeight: 800, lineHeight: 1 }}>
          {risk.score}
        </span>
        <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>
          / 100 · 分数越高越像机房 / 代理出口
        </span>
      </div>
      <div
        style={{
          height: 8,
          borderRadius: 9999,
          background: 'var(--bg-hover-strong)',
          marginTop: '0.5rem',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${risk.score}%`,
            height: '100%',
            background: barColor,
            transition: 'width 0.4s ease',
          }}
        />
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.75rem' }}>
        {risk.factors.length === 0 && <span className="badge badge-emerald">无明显风险特征</span>}
        {risk.factors.map((f) => (
          <span key={f} className="badge badge-amber">
            {f}
          </span>
        ))}
        <span className="badge badge-slate">类型：{lookup.type ?? '未知'}</span>
        {lookup.isp && <span className="badge badge-slate">{lookup.isp}</span>}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.5rem',
          marginTop: '0.75rem',
          fontSize: '0.8125rem',
          color: 'var(--text-secondary)',
        }}
      >
        <span>VPN：{risk.vpn ? '是' : '否'}</span>
        <span>代理：{risk.proxy ? '是' : '否'}</span>
        <span>Tor：{risk.tor ? '是' : '否'}</span>
        <span>机房托管：{risk.hosting ? '是' : '否'}</span>
        <span>数据来源：{lookup.sources.risk ?? '启发式规则'}</span>
      </div>

      <a
        href={`https://scamalytics.com/ip/${encodeURIComponent(lookup.ip)}`}
        target="_blank"
        rel="noreferrer"
        className="btn btn-ghost btn-sm"
        style={{ marginTop: '1rem', textDecoration: 'none' }}
      >
        在 ScamAlytics 查看详细风险报告 <ExternalLink size={13} />
      </a>
      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
        分数由服务端按机房 / 代理 / Tor 等特征启发式计算，仅供参考，不是官方欺诈评分。
      </p>
    </section>
  );
};
