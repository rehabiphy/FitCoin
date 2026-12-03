import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Loading, fmt, fmtDate } from './common.jsx';

const DAY = 86400000;

const PERIODS = [
  ['24h', '24 h'],
  ['7d', '7 days'],
  ['30d', '30 days'],
  ['90d', '90 days'],
  ['all', 'All time'],
  ['custom', 'Dates…'],
];

// Badge colour per source id (see COIN_SOURCES in the backend)
const SOURCE_BADGE = { steps: 'mint', habits: 'cyan', streak: 'primary', challenge: 'primary', referral: 'cyan', admin: 'gold', other: '' };

const SOURCE_LABELS = {
  steps: 'Steps',
  habits: 'Other habits',
  streak: 'Streak bonuses',
  challenge: 'Challenges',
  referral: 'Referrals',
  admin: 'Admin gifts',
  other: 'Other',
};

/** The period as ISO date-times; custom dates are the admin's own local days. */
function periodRange({ period, from, to }, now) {
  const days = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }[period];
  if (days) {
    return { from: new Date(now - days * DAY).toISOString() };
  }
  if (period === 'custom') {
    return {
      ...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
      ...(to ? { to: new Date(`${to}T23:59:59.999`).toISOString() } : {}),
    };
  }
  return {};
}

const pct = (n, total) => (total ? `${Math.round((n / total) * 1000) / 10}%` : '—');
// "2026-12-03" as the admin's own local day (not UTC midnight)
const fmtDay = key => fmtDate(new Date(`${key}T00:00:00`));
const when = d => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function SourceBadge({ id }) {
  return <span className={`badge ${SOURCE_BADGE[id] || ''}`}>{SOURCE_LABELS[id] || id}</span>;
}

export default function CoinsIssued({ goTo }) {
  const [range, setRange] = useState({ period: '30d', from: '', to: '' });
  const [list, setList] = useState({ source: '', q: '', page: 1 });
  const [search, setSearch] = useState('');
  // Reset by Refresh so "last 30 days" is measured from now again
  const [now, setNow] = useState(Date.now);

  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [credits, setCredits] = useState(null);
  const [creditsError, setCreditsError] = useState(null);

  const period = useMemo(() => periodRange(range, now), [range, now]);

  const loadSummary = useCallback(() => {
    setSummaryError(null);
    api.coinSummary(period).then(setSummary, err => setSummaryError(err.message));
  }, [period]);

  const loadCredits = useCallback(() => {
    setCreditsError(null);
    api.coinCredits({ ...period, ...list }).then(setCredits, err => setCreditsError(err.message));
  }, [period, list]);

  useEffect(loadSummary, [loadSummary]);
  useEffect(loadCredits, [loadCredits]);

  // Search as you type, after a short pause
  useEffect(() => {
    const t = setTimeout(() => setList(l => (l.q === search.trim() ? l : { ...l, q: search.trim(), page: 1 })), 300);
    return () => clearTimeout(t);
  }, [search]);

  const setPeriod = changes => {
    setRange(r => ({ ...r, ...changes }));
    setList(l => ({ ...l, page: 1 }));
  };
  const setFilter = changes => setList(l => ({ ...l, ...changes, page: changes.page ?? 1 }));
  const showSource = source => {
    setFilter({ source });
    document.getElementById('coin-credits')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const periodLabel =
    range.period === 'all'
      ? 'all time'
      : range.period === 'custom'
        ? range.from || range.to
          ? `${range.from ? fmtDay(range.from) : 'start'} – ${range.to ? fmtDay(range.to) : 'today'}`
          : 'all time'
        : `last ${PERIODS.find(p => p[0] === range.period)[1]}`;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Coins issued</h1>
          <p>Every axyio credited to members, from habits, bonuses and admin gifts, in one place.</p>
        </div>
        <button className="btn sm" onClick={() => setNow(Date.now())}>
          Refresh
        </button>
      </div>

      <div className="actions filters" style={{ marginBottom: 16 }}>
        <div className="seg" role="group" aria-label="Period">
          {PERIODS.map(([id, label]) => (
            <button key={id} type="button" className={range.period === id ? 'on' : ''} onClick={() => setPeriod({ period: id })}>
              {label}
            </button>
          ))}
        </div>
        {range.period === 'custom' ? (
          <>
            <input className="input" type="date" style={{ maxWidth: 160 }} aria-label="From" value={range.from} max={range.to || undefined} onChange={e => setPeriod({ from: e.target.value })} />
            <input className="input" type="date" style={{ maxWidth: 160 }} aria-label="To" value={range.to} min={range.from || undefined} onChange={e => setPeriod({ to: e.target.value })} />
          </>
        ) : null}
      </div>

      {summary ? (
        <>
          <div className="stats">
            <div className="card stat">
              <div className="label">Issued · {periodLabel}</div>
              <div className="value coin">{fmt(summary.issued)}</div>
              <div className="hint">{fmt(summary.credits)} credits</div>
            </div>
            <div className="card stat">
              <div className="label">By the app</div>
              <div className="value">{fmt(summary.byApp)}</div>
              <div className="hint">Habits, streaks, challenges, referrals</div>
            </div>
            <button type="button" className="card stat stat-btn" onClick={() => showSource('admin')} title="Show admin gifts">
              <div className="label">By admins</div>
              <div className="value" style={{ color: 'var(--gold)' }}>
                {fmt(summary.byAdmins)}
              </div>
              <div className="hint">
                {pct(summary.byAdmins, summary.issued)} of issued · {fmt(summary.sources.find(s => s.id === 'admin')?.members || 0)} members
              </div>
            </button>
            <div className="card stat">
              <div className="label">In wallets now</div>
              <div className="value" style={{ color: 'var(--mint)' }}>
                {fmt(summary.inWallets.coins)}
              </div>
              <div className="hint">Held by {fmt(summary.inWallets.holders)} members · all time</div>
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 16 }}>
            <div className="card">
              <div className="card-head">
                <h2>By source</h2>
                <span className="muted small">{periodLabel}</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Source</th>
                      <th className="num">Coins</th>
                      <th className="num">Credits</th>
                      <th className="num">Members</th>
                      <th className="num">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.sources.map(s => (
                      <tr key={s.id}>
                        <td>
                          <button className="linkish" onClick={() => showSource(s.id)} title={`Show ${s.label.toLowerCase()}`}>
                            {s.label}
                          </button>
                        </td>
                        <td className={`num ${s.id === 'admin' ? 'coin' : ''}`}>{fmt(s.coins)}</td>
                        <td className="num">{fmt(s.credits)}</td>
                        <td className="num">{fmt(s.members)}</td>
                        <td className="num muted">{pct(s.coins, summary.issued)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-head">
                <h2>Given by admins</h2>
                {goTo ? (
                  <button className="btn sm" onClick={() => goTo('giveCoins')}>
                    Give coins
                  </button>
                ) : null}
              </div>
              {summary.admins.length === 0 ? (
                <p className="muted">No admin gave coins in this period.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Admin</th>
                        <th className="num">Sends</th>
                        <th className="num">Members paid</th>
                        <th className="num">Coins</th>
                        <th>Last sent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.admins.map(a => (
                        <tr key={a.id || a.name}>
                          <td className="habit-name">{a.name}</td>
                          <td className="num">{fmt(a.grants)}</td>
                          <td className="num">{fmt(a.paid)}</td>
                          <td className="num coin">{fmt(a.coins)}</td>
                          <td className="num">{fmtDate(a.lastAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="muted small" style={{ marginTop: 12 }}>
                Each send, its message and the members it paid are listed under Give coins → history.
              </p>
            </div>
          </div>
        </>
      ) : (
        <div style={{ marginBottom: 16 }}>
          <Loading error={summaryError} onRetry={loadSummary} />
        </div>
      )}

      <div className="card" id="coin-credits">
        <div className="card-head">
          <h2>Every credit</h2>
          <span className="muted small">{periodLabel}</span>
        </div>
        <div className="actions filters" style={{ marginBottom: 16 }}>
          <input className="input" style={{ maxWidth: 260 }} placeholder="Member name, email or phone" aria-label="Search members" value={search} onChange={e => setSearch(e.target.value)} />
          <select className="input" style={{ maxWidth: 190 }} aria-label="Source" value={list.source} onChange={e => setFilter({ source: e.target.value })}>
            <option value="">All sources</option>
            {Object.entries(SOURCE_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          {list.source || list.q ? (
            <button
              className="btn sm"
              onClick={() => {
                setSearch('');
                setList({ source: '', q: '', page: 1 });
              }}>
              Clear filters
            </button>
          ) : null}
        </div>

        {!credits ? (
          <Loading error={creditsError} onRetry={loadCredits} />
        ) : credits.items.length === 0 ? (
          <p className="muted">No coins were credited{list.source || list.q ? ' that match' : ' in this period'}.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Member</th>
                    <th>Source</th>
                    <th>Details</th>
                    <th className="num">Coins</th>
                  </tr>
                </thead>
                <tbody>
                  {credits.items.map(t => (
                    <tr key={t.id}>
                      <td className="num small">{when(t.createdAt)}</td>
                      <td>
                        <div className="habit-name">{t.member?.name || 'Deleted account'}</div>
                        <div className="muted small">{t.member?.email || ''}</div>
                      </td>
                      <td>
                        <SourceBadge id={t.source} />
                      </td>
                      <td>
                        <div>{t.title}</div>
                        <div className="muted small">
                          {t.by ? `Sent by ${t.by}` : t.subtitle || ''}
                          {t.activityDate && !t.by ? ` · for ${fmtDay(t.activityDate)}` : ''}
                        </div>
                      </td>
                      <td className={`num ${t.source === 'admin' ? 'coin' : ''}`}>+{fmt(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted small">
                {fmt(credits.total)} credit{credits.total === 1 ? '' : 's'} · page {credits.page} of {Math.max(1, Math.ceil(credits.total / credits.limit))}
              </span>
              <div className="actions">
                <button className="btn sm" disabled={credits.page <= 1} onClick={() => setFilter({ page: list.page - 1 })}>
                  Previous
                </button>
                <button className="btn sm" disabled={!credits.hasMore} onClick={() => setFilter({ page: list.page + 1 })}>
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
