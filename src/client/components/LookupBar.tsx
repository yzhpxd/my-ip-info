import { Search } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import type { LookupResponse } from '../types';

interface LookupBarProps {
  onResult: (query: string, result: LookupResponse) => void;
  onError: (message: string) => void;
  disabled?: boolean;
}

export const LookupBar: React.FC<LookupBarProps> = ({ onResult, onError, disabled }) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/lookup?ip=${encodeURIComponent(q)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `查询失败（HTTP ${res.status}）`);
      onResult(q, data as LookupResponse);
    } catch (err) {
      onError(err instanceof Error ? err.message : '查询失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form
      onSubmit={submit}
      className="glass-card"
      style={{
        padding: '0.9rem 1rem',
        display: 'flex',
        gap: '0.75rem',
        alignItems: 'center',
        flexWrap: 'wrap',
      }}
    >
      <Search size={18} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
      <input
        className="form-input"
        style={{
          flex: 1,
          minWidth: 200,
          border: 'none',
          background: 'transparent',
          boxShadow: 'none',
        }}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="查任意 IP 或域名，例如 8.8.8.8 或 google.com"
        aria-label="IP 或域名查询"
        disabled={disabled || loading}
      />
      <button
        type="submit"
        className="btn btn-primary"
        disabled={disabled || loading || !query.trim()}
      >
        {loading ? '查询中…' : '查询'}
      </button>
    </form>
  );
};
