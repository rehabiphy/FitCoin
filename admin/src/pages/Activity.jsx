import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { Loading, fmt, fmtDate } from './common.jsx';

const DAY = 86400000;
const DEFAULT_QUERY = { q: '', status: 'all', inactiveDays: 7, plan: 'all', joined: 'any', from: '', to: '', sort: 'lastSeenDesc', page: 1 };

const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%');

/** "Today", "Yesterday", "5 days ago" */
function ago(days) {
  if (days === null || days === undefined) {
    return 'Never';
  }
  if (days === 0) {
    return 'Today';
  }
  return days === 1 ? 'Yesterday' : `${fmt(days)} days ago`;
}

/** Sign-up window as ISO date-times, using the admin's own local days for custom dates. */
function joinedRange({ joined, from, to }) {
  const now = Date.now();
  const preset = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 }[joined];
  if (preset) {
    return { joinedFrom: new Date(now - preset * DAY).toISOString() };
  }
  if (joined === 'custom') {
    const start = from ? new Date(`${from}T00:00:00`) : null;
    const end = to ? new Date(`${to}T23:59:59.999`) : null;
    return { ...(start ? { joinedFrom: start.toISOString() } : {}), ...(end ? { joinedTo: end.toISOString() } : {}) };
  }
  return {};
}

function StatCard({ label, value, hint, color, onClick, on }) {
  return (
    <button type="button" className={`card stat stat-btn ${on ? 'on' : ''}`} onClick={onClick} title="Show these members">
      <div className="label">{label}</div>
      <div className="value" style={color ? { color } : undefined}>
        {fmt(value)}
      </div>
      <div className="hint">{hint}</div>
    </button>
  );
}

export default function Activity() {
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(null);
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const loadSummary = useCallback(() => {
    setSummaryError(null);
    api.activitySummary().then(setSummary, err => setSummaryError(err.message));
  }, []);

  const params = useMemo(
    () => ({
      q: query.q,
      status: query.status,
      inactiveDays: query.inactiveDays,
      plan: query.plan,
      sort: query.sort,
      page: query.page,
      ...joinedRange(query),
    }),
    [query],
  );

  const loadList = useCallback(() => {
    setError(null);
    api.activity(params).then(setData, err => setError(err.message));
  }, [params]);

  useEffect(loadSummary, [loadSummary]);
  useEffect(loadList, [loadList]);

  // Search as you type, after a short pause
  useEffect(() => {
    const t = setTimeout(() => setQuery(q => (q.q === search.trim() ? q : { ...q, q: search.trim(), page: 1 })), 300);
    return () => clearTimeout(t);
  }, [search]);

  const set = changes => setQuery(q => ({ ...q, ...changes, page: changes.page ?? 1 }));
  const only = changes => {
    setSearch('');
    setQuery({ ...DEFAULT_QUERY, ...changes });
  };
  const filtered = JSON.stringify({ ...query, page: 1 }) !== JSON.stringify(DEFAULT_QUERY);
  const days = summary?.inactiveAfterDays || 7;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Activity</h1>
          <p>Who is using the app. Members who haven’t opened it for {days} days or more are inactive.</p>
        </div>
        <button
          className="btn sm"
          onClick={() => {
            loadSummary();
            loadList();
          }}>
          Refresh
        </button>
      </div>

      {summary ? (
        <>
          <div className="stats">
            <StatCard label="All members" value={summary.total} hint={`${fmt(summary.premium.total)} premium`} onClick={() => only({})} on={!filtered} />
            <StatCard
              label={`Active · ${days} days`}
              value={summary.active}
              color="var(--mint)"
              hint={`${pct(summary.active, summary.total)} of members · ${fmt(summary.active24h)} today`}
              onClick={() => only({ status: 'active' })}
              on={query.status === 'active' && query.joined === 'any'}
            />
            <StatCard
              label="Inactive"
              value={summary.inactive}
              color="var(--danger)"
              hint={`${fmt(summary.inactive30d)} away 30+ days`}
              onClick={() => only({ status: 'inactive', sort: 'lastSeenAsc' })}
              on={query.status === 'inactive' && query.joined === 'any'}
            />
            <StatCard
              label="New · 24 h"
              value={summary.newUsers.last24h}
              color="var(--gold)"
              hint={`${fmt(summary.newUsers.last7d)} this week · ${fmt(summary.newUsers.last30d)} in 30 days`}
              onClick={() => only({ joined: '24h', sort: 'joinedDesc' })}
              on={query.joined === '24h' && query.status === 'all'}
            />
          </div>
          <div className="stats">
            <StatCard label="New · 7 days" value={summary.newUsers.last7d} hint="Sign-ups this week" onClick={() => only({ joined: '7d', sort: 'joinedDesc' })} on={query.joined === '7d' && query.status === 'all'} />
            <StatCard label="New · 30 days" value={summary.newUsers.last30d} hint="Sign-ups this month" onClick={() => only({ joined: '30d', sort: 'joinedDesc' })} on={query.joined === '30d' && query.status === 'all'} />
            <StatCard
              label="Active premium"
              value={summary.premium.active}
              color="var(--gold)"
              hint={`${fmt(summary.premium.inactive)} premium inactive`}
              onClick={() => only({ status: 'active', plan: 'premium' })}
              on={query.status === 'active' && query.plan === 'premium'}
            />
            <StatCard
              label="Away 30+ days"
              value={summary.inactive30d}
              hint={`${pct(summary.inactive30d, summary.total)} of members`}
              onClick={() => only({ status: 'inactive', inactiveDays: 30, sort: 'lastSeenAsc' })}
              on={query.status === 'inactive' && query.inactiveDays === 30}
            />
          </div>
        </>
      ) : (
        <div style={{ marginBottom: 16 }}>
          <Loading error={summaryError} onRetry={loadSummary} />
        </div>
      )}

      <div className="card">
        <div className="actions filters" style={{ marginBottom: 16 }}>
          <input className="input" style={{ maxWidth: 260 }} placeholder="Name, email, phone or code" aria-label="Search members" value={search} onChange={e => setSearch(e.target.value)} />
          <div className="seg" role="group" aria-label="Status">
            {[
              ['all', 'All'],
              ['active', 'Active'],
              ['inactive', 'Inactive'],
            ].map(([id, label]) => (
              <button key={id} type="button" className={query.status === id ? 'on' : ''} onClick={() => set({ status: id })}>
                {label}
              </button>
            ))}
          </div>
          {query.status === 'inactive' ? (
            <select className="input" style={{ maxWidth: 170 }} aria-label="Away for" value={query.inactiveDays} onChange={e => set({ inactiveDays: Number(e.target.value) })}>
              {[7, 14, 30, 60, 90].map(d => (
                <option key={d} value={d}>
                  Away {d}+ days
                </option>
              ))}
            </select>
          ) : null}
          <select className="input" style={{ maxWidth: 140 }} aria-label="Plan" value={query.plan} onChange={e => set({ plan: e.target.value })}>
            <option value="all">Any plan</option>
            <option value="premium">Premium</option>
            <option value="free">Free</option>
          </select>
          <select className="input" style={{ maxWidth: 170 }} aria-label="Joined" value={query.joined} onChange={e => set({ joined: e.target.value })}>
            <option value="any">Joined any time</option>
            <option value="24h">Joined last 24 h</option>
            <option value="7d">Joined last 7 days</option>
            <option value="30d">Joined last 30 days</option>
            <option value="90d">Joined last 90 days</option>
            <option value="custom">Joined between…</option>
          </select>
          {query.joined === 'custom' ? (
            <>
              <input className="input" type="date" style={{ maxWidth: 160 }} aria-label="Joined from" value={query.from} max={query.to || undefined} onChange={e => set({ from: e.target.value })} />
              <input className="input" type="date" style={{ maxWidth: 160 }} aria-label="Joined to" value={query.to} min={query.from || undefined} onChange={e => set({ to: e.target.value })} />
            </>
          ) : null}
          <select className="input" style={{ maxWidth: 190 }} aria-label="Sort" value={query.sort} onChange={e => set({ sort: e.target.value })}>
            <option value="lastSeenDesc">Recently opened</option>
            <option value="lastSeenAsc">Longest away</option>
            <option value="joinedDesc">Newest members</option>
            <option value="joinedAsc">Oldest members</option>
            <option value="streakDesc">Longest streak</option>
          </select>
          {filtered ? (
            <button className="btn sm" onClick={() => only({})}>
              Clear filters
            </button>
          ) : null}
        </div>

        {!data ? (
          <Loading error={error} onRetry={loadList} />
        ) : data.items.length === 0 ? (
          <p className="muted">No members match.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Status</th>
                    <th>Last opened</th>
                    <th>Joined</th>
                    <th>Plan</th>
                    <th className="num">Streak</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map(u => (
                    <tr key={u.id}>
                      <td>
                        <div className="habit-name">
                          {u.name} {u.role === 'admin' ? <span className="badge primary">Admin</span> : null}
                        </div>
                        <div className="muted small">
                          {u.email}
                          {u.phone ? ` · ${u.phone}` : ''}
                        </div>
                      </td>
                      <td>{u.active ? <span className="badge mint">● Active</span> : <span className="badge">○ Inactive</span>}</td>
                      <td className="num">
                        <div>{ago(u.daysAway)}</div>
                        {u.lastSeenAt ? <div className="muted small">{new Date(u.lastSeenAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</div> : null}
                      </td>
                      <td className="num">{fmtDate(u.createdAt)}</td>
                      <td>{u.isPremium ? <span className="badge gold">♛ Premium</span> : <span className="badge">Free</span>}</td>
                      <td className="num">{u.currentStreak ? `${fmt(u.currentStreak)} d` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pager">
              <span className="muted small">
                {fmt(data.total)} member{data.total === 1 ? '' : 's'} match · page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))}
              </span>
              <div className="actions">
                <button className="btn sm" disabled={data.page <= 1} onClick={() => set({ page: query.page - 1 })}>
                  Previous
                </button>
                <button className="btn sm" disabled={!data.hasMore} onClick={() => set({ page: query.page + 1 })}>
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
