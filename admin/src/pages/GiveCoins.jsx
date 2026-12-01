import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { Loading, Switch, fmt, fmtDate, joinedRange, toNumber } from './common.jsx';

const NO_FILTERS = {
  q: '',
  status: 'all',
  inactiveDays: 7,
  plan: 'all',
  joined: 'any',
  from: '',
  to: '',
  minStreak: '',
  maxStreak: '',
  minBalance: '',
  maxBalance: '',
  gifts: 'any',
};
// Text boxes are applied after a short pause in typing
const TYPED = ['q', 'minStreak', 'maxStreak', 'minBalance', 'maxBalance'];
const typedOf = f => Object.fromEntries(TYPED.map(k => [k, f[k].trim()]));

const DEFAULT_FORM = { amount: '', title: 'Gift from axyio', message: '', notify: true };
const PRESETS = [10, 50, 100, 500];
const MAX_PICKED = 300; // same limit as the API
const MAX_AMOUNT = 100000;

const members = n => `${fmt(n)} member${n === 1 ? '' : 's'}`;

/** A unique id per send. crypto.randomUUID only exists on https / localhost. */
const newRequestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

function Pager({ data, unit, onPage }) {
  return (
    <div className="pager">
      <span className="muted small">
        {fmt(data.total)} {unit}
        {data.total === 1 ? '' : 's'} · page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))}
      </span>
      <div className="actions">
        <button type="button" className="btn sm" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
          Previous
        </button>
        <button type="button" className="btn sm" disabled={!data.hasMore} onClick={() => onPage(data.page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}

/** Members a past distribution paid. */
function GrantMembers({ id }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    setError(null);
    api.coinGrantMembers(id, page).then(setData, err => setError(err.message));
  }, [id, page]);
  useEffect(load, [load]);

  if (!data || error) {
    return <Loading error={error} onRetry={load} />;
  }
  return (
    <>
      {data.items.map(m => (
        <div key={m.id} className="gc-paid">
          <span>
            {m.name} <span className="muted small">{m.email}</span>
          </span>
          <span className="coin num">+{fmt(m.amount)}</span>
        </div>
      ))}
      <Pager data={data} unit="member" onPage={setPage} />
    </>
  );
}

function History({ version, notify, onChanged }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(() => {
    setError(null);
    api.coinGrants(page).then(setData, err => setError(err.message));
  }, [page]);
  useEffect(load, [load, version]);

  const finish = async id => {
    setBusy(id);
    try {
      const { grant } = await api.resumeCoins(id);
      notify(`Finished: ${members(grant.credited)} paid`);
      onChanged();
    } catch (err) {
      notify(err.message, false);
    } finally {
      setBusy(null);
      load();
    }
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>History</h2>
        {data ? (
          <span className="muted small">
            <span className="coin">{fmt(data.totals.coins)}</span> axyio given in total
          </span>
        ) : null}
      </div>
      {error || !data ? (
        <Loading error={error} onRetry={load} />
      ) : !data.items.length ? (
        <p className="muted">No coins given yet.</p>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sent</th>
                  <th>Reason</th>
                  <th>Each</th>
                  <th>Members</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              {data.items.map(g => (
                <tbody key={g.id}>
                  <tr>
                    <td className="small">
                      {new Date(g.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}
                      <div className="muted">{g.by}</div>
                    </td>
                    <td>
                      <div className="habit-name">{g.title}</div>
                      {g.message ? <div className="muted small">{g.message}</div> : null}
                    </td>
                    <td className="num coin">{fmt(g.amount)}</td>
                    <td className="num">
                      {fmt(g.credited)}
                      {g.credited !== g.recipientCount ? <span className="muted"> / {fmt(g.recipientCount)}</span> : null}
                    </td>
                    <td className="num coin">{fmt(g.total)}</td>
                    <td>
                      {g.status === 'completed' ? <span className="badge mint">Sent</span> : g.status === 'running' ? <span className="badge cyan">Sending…</span> : <span className="badge gold">Incomplete</span>}
                    </td>
                    <td>
                      <div className="actions">
                        {g.status === 'failed' ? (
                          <button className="btn sm" disabled={busy === g.id} onClick={() => finish(g.id)}>
                            {busy === g.id ? 'Finishing…' : 'Finish'}
                          </button>
                        ) : null}
                        <button className="linkish small" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                          {open === g.id ? 'Hide' : 'Members'}
                        </button>
                      </div>
                    </td>
                  </tr>
                  {open === g.id ? (
                    <tr>
                      <td colSpan={7}>
                        <GrantMembers id={g.id} />
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              ))}
            </table>
          </div>
          <Pager data={data} unit="distribution" onPage={setPage} />
        </>
      )}
    </div>
  );
}

export default function GiveCoins({ notify }) {
  const [filters, setFilters] = useState(NO_FILTERS); // what the inputs show
  const [typed, setTyped] = useState(() => typedOf(NO_FILTERS)); // text inputs after the pause
  const [sort, setSort] = useState('lastSeenDesc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);

  // picked: the members ticked one by one. all: everyone matching the filters, except those in `left`
  const [picked, setPicked] = useState(() => new Map());
  const [all, setAll] = useState(false);
  const [left, setLeft] = useState(() => new Set());

  const [form, setForm] = useState(DEFAULT_FORM);
  const [confirm, setConfirm] = useState(null); // the exact payload being confirmed
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState(null);
  const attempt = useRef(null); // { key, requestId } of a send that may have reached the server
  const latest = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      const next = typedOf(filters);
      setTyped(cur => (JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    }, 300);
    return () => clearTimeout(t);
  }, [filters]);

  const { status, inactiveDays, plan, joined, from, to, gifts } = filters;
  const active = useMemo(
    () =>
      Object.fromEntries(
        Object.entries({ ...typed, status, inactiveDays, plan, gifts, ...joinedRange({ joined, from, to }) }).filter(([, v]) => v !== ''),
      ),
    [typed, status, inactiveDays, plan, gifts, joined, from, to],
  );
  const settled = JSON.stringify(typed) === JSON.stringify(typedOf(filters));

  const load = useCallback(() => {
    const call = ++latest.current;
    setError(null);
    setLoading(true);
    api
      .coinRecipients({ ...active, sort, page })
      .then(
        d => call === latest.current && setData(d),
        err => call === latest.current && setError(err.message),
      )
      .finally(() => call === latest.current && setLoading(false));
  }, [active, sort, page]);
  useEffect(load, [load, version]);

  const selectNone = () => {
    setPicked(new Map());
    setAll(false);
    setLeft(new Set());
  };

  // "Everyone matching" belongs to the filters it was chosen with; ticked members stay ticked
  const changeFilters = changes => {
    setFilters(f => ({ ...f, ...changes }));
    setPage(1);
    setAll(false);
    setLeft(new Set());
  };
  const set = key => e => changeFilters({ [key]: e.target.value });
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const isOn = u => (all ? !left.has(u.id) : picked.has(u.id));
  const toggle = (users, on) => {
    if (all) {
      const next = new Set(left);
      users.forEach(u => (on ? next.delete(u.id) : next.add(u.id)));
      if (next.size > MAX_PICKED) {
        notify(`You can leave out at most ${MAX_PICKED} members. Narrow the filters instead.`, false);
        return;
      }
      setLeft(next);
      return;
    }
    const next = new Map(picked);
    users.forEach(u => (on ? next.set(u.id, u.name) : next.delete(u.id)));
    if (next.size > MAX_PICKED) {
      notify(`Tick at most ${MAX_PICKED} members. For more, filter them and choose “Select all matching”.`, false);
      return;
    }
    setPicked(next);
  };

  const ready = settled && !loading && !error && !!data;
  const count = all ? Math.max(0, (data?.total || 0) - left.size) : picked.size;
  const amount = toNumber(form.amount);
  const amountError =
    form.amount.trim() === ''
      ? null
      : !Number.isFinite(amount) || amount < 0.01
        ? 'Enter a number above 0'
        : amount > MAX_AMOUNT
          ? `At most ${fmt(MAX_AMOUNT)} per member`
          : !/^\d+(\.\d{1,2})?$/.test(form.amount.trim())
            ? 'Use at most 2 decimals'
            : null;
  const titleOk = form.title.trim().length >= 3;
  const tooMany = data && count > data.maxRecipients;
  const canSend = count > 0 && !tooMany && form.amount.trim() !== '' && !amountError && titleOk && (!all || ready);
  const total = canSend ? Math.round(amount * count * 100) / 100 : 0;

  const review = e => {
    e.preventDefault();
    if (!canSend) {
      return;
    }
    setSendError(null);
    setConfirm({
      names: all ? [] : [...picked.values()],
      total,
      body: {
        amount,
        title: form.title.trim(),
        message: form.message.trim(),
        notify: form.notify,
        expectedCount: count,
        ...(all ? { filters: active, excludeIds: [...left] } : { userIds: [...picked.keys()] }),
      },
    });
  };

  const send = async () => {
    // Sending the very same thing again after an unclear failure reuses the id, so nobody is paid twice
    const key = JSON.stringify(confirm.body);
    if (attempt.current?.key !== key) {
      attempt.current = { key, requestId: newRequestId() };
    }
    setSending(true);
    setSendError(null);
    try {
      const { grant } = await api.giveCoins({ ...confirm.body, requestId: attempt.current.requestId });
      attempt.current = null;
      notify(`Gave ${fmt(grant.amount)} axyio to ${members(grant.credited)}`);
      setConfirm(null);
      setForm(DEFAULT_FORM);
      selectNone();
    } catch (err) {
      // Anything but a clear refusal may have gone through
      const refused = err.status >= 400 && err.status < 500;
      setSendError(refused || err.code === 'GRANT_INCOMPLETE' ? err.message : `${err.message} Some coins may have been sent: press “Give coins” again here to finish safely, nobody is paid twice.`);
    } finally {
      setSending(false);
      setVersion(v => v + 1);
    }
  };

  useEffect(() => {
    if (!confirm) {
      return undefined;
    }
    const onKey = e => e.key === 'Escape' && !sending && setConfirm(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm, sending]);

  const items = data?.items || [];
  const pageOn = items.length > 0 && items.every(isOn);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Give coins</h1>
          <p>Choose members, set an amount, and the coins go straight into their app wallets.</p>
        </div>
        <button className="btn sm" onClick={() => setVersion(v => v + 1)}>
          Refresh
        </button>
      </div>

      <div className="card">
        <div className="card-head">
          <h2>1. Select members</h2>
          {filtered ? (
            <button className="btn sm" onClick={() => changeFilters(NO_FILTERS)}>
              Clear filters
            </button>
          ) : null}
        </div>
        <div className="gc-filters">
          <div className="field gc-wide">
            <label htmlFor="gc-q">Search</label>
            <input id="gc-q" className="input" maxLength={80} placeholder="Name, email, phone or referral code" value={filters.q} onChange={set('q')} />
          </div>
          <div className="field">
            <label htmlFor="gc-status">Activity</label>
            <select id="gc-status" className="input" value={status} onChange={set('status')}>
              <option value="all">Any</option>
              <option value="active">Active (last 7 days)</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
          {status === 'inactive' ? (
            <div className="field">
              <label htmlFor="gc-away">Away for</label>
              <select id="gc-away" className="input" value={inactiveDays} onChange={e => changeFilters({ inactiveDays: Number(e.target.value) })}>
                {[7, 14, 30, 60, 90].map(d => (
                  <option key={d} value={d}>
                    {d}+ days
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="field">
            <label htmlFor="gc-plan">Plan</label>
            <select id="gc-plan" className="input" value={plan} onChange={set('plan')}>
              <option value="all">Any</option>
              <option value="premium">Premium</option>
              <option value="free">Free</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="gc-gifts">Coins from admin</label>
            <select id="gc-gifts" className="input" value={gifts} onChange={set('gifts')}>
              <option value="any">Any</option>
              <option value="never">Never received</option>
              <option value="received">Received before</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="gc-joined">Joined</label>
            <select id="gc-joined" className="input" value={joined} onChange={set('joined')}>
              <option value="any">Any time</option>
              <option value="24h">Last 24 hours</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="custom">Between…</option>
            </select>
          </div>
          {joined === 'custom' ? (
            <>
              <div className="field">
                <label htmlFor="gc-from">Joined from</label>
                <input id="gc-from" className="input" type="date" value={from} max={to || undefined} onChange={set('from')} />
              </div>
              <div className="field">
                <label htmlFor="gc-to">Joined to</label>
                <input id="gc-to" className="input" type="date" value={to} min={from || undefined} onChange={set('to')} />
              </div>
            </>
          ) : null}
          {[
            ['Balance', 'minBalance', 'maxBalance', 'any'],
            ['Streak (days)', 'minStreak', 'maxStreak', '1'],
          ].map(([label, min, max, step]) => (
            <div className="field" key={min}>
              <span className="label-text">{label}</span>
              <div className="gc-range">
                <input className="input" type="number" min="0" step={step} placeholder="Min" aria-label={`Lowest ${label}`} value={filters[min]} onChange={set(min)} />
                <input className="input" type="number" min="0" step={step} placeholder="Max" aria-label={`Highest ${label}`} value={filters[max]} onChange={set(max)} />
              </div>
            </div>
          ))}
          <div className="field">
            <label htmlFor="gc-sort">Sort by</label>
            <select
              id="gc-sort"
              className="input"
              value={sort}
              onChange={e => {
                setSort(e.target.value);
                setPage(1);
              }}>
              <option value="lastSeenDesc">Recently opened</option>
              <option value="lastSeenAsc">Longest away</option>
              <option value="joinedDesc">Newest members</option>
              <option value="joinedAsc">Oldest members</option>
              <option value="streakDesc">Longest streak</option>
            </select>
          </div>
        </div>

        <div className="notice gc-selbar">
          <span>
            <b>{count ? `${members(count)} selected` : 'No members selected'}</b>
            {all ? ` · everyone matching the filters${left.size ? `, ${fmt(left.size)} left out` : ''}` : ''}
          </span>
          <div className="actions">
            {!all && ready && data.total > 0 ? (
              <button
                className="btn sm"
                onClick={() => {
                  selectNone();
                  setAll(true);
                }}>
                Select all {fmt(data.total)} matching
              </button>
            ) : null}
            {count || all ? (
              <button className="btn sm" onClick={selectNone}>
                Clear selection
              </button>
            ) : null}
          </div>
        </div>
        {!all && picked.size ? (
          <div className="gc-chips">
            {[...picked].slice(0, 20).map(([id, name]) => (
              <button key={id} type="button" className="badge primary gc-chip" aria-label={`Remove ${name}`} onClick={() => toggle([{ id }], false)}>
                {name} ×
              </button>
            ))}
            {picked.size > 20 ? <span className="muted small">and {fmt(picked.size - 20)} more</span> : null}
          </div>
        ) : null}

        {error || !data ? (
          <Loading error={error} onRetry={load} />
        ) : !items.length ? (
          <p className="muted">No members match.</p>
        ) : (
          <div style={{ opacity: ready ? 1 : 0.5 }}>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>
                      <input type="checkbox" className="gc-check" aria-label="Select this page" checked={pageOn} disabled={!ready} onChange={() => toggle(items, !pageOn)} />
                    </th>
                    <th>Member</th>
                    <th>Balance</th>
                    <th>From admin</th>
                    <th>Plan</th>
                    <th>Streak</th>
                    <th>Last opened</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map(u => (
                    <tr key={u.id} className={isOn(u) ? 'gc-on' : ''}>
                      <td>
                        <input type="checkbox" className="gc-check" aria-label={`Select ${u.name}`} checked={isOn(u)} disabled={!ready} onChange={() => toggle([u], !isOn(u))} />
                      </td>
                      <td>
                        <div className="habit-name">
                          {u.name} {u.role === 'admin' ? <span className="badge primary">Admin</span> : null}
                        </div>
                        <div className="muted small">
                          {u.email}
                          {u.phone ? ` · ${u.phone}` : ''}
                        </div>
                      </td>
                      <td className="num coin">{fmt(u.balance)}</td>
                      <td className="num">{u.gifted ? fmt(u.gifted) : '—'}</td>
                      <td>{u.isPremium ? <span className="badge gold">♛ Premium</span> : <span className="badge">Free</span>}</td>
                      <td className="num">{u.currentStreak ? `${fmt(u.currentStreak)} d` : '—'}</td>
                      <td className="num">{fmtDate(u.lastSeenAt)}</td>
                      <td className="num">{fmtDate(u.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager data={data} unit="member" onPage={setPage} />
          </div>
        )}
      </div>

      <form className="card" onSubmit={review}>
        <div className="card-head">
          <h2>2. Set the amount</h2>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="gc-amount">Coins per member (axyio)</label>
            <input id="gc-amount" className={`input ${amountError ? 'invalid' : ''}`} inputMode="decimal" placeholder="e.g. 50" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
            {amountError ? <span className="error-text">{amountError}</span> : null}
            <div className="actions">
              {PRESETS.map(p => (
                <button key={p} type="button" className="btn sm" onClick={() => setForm(f => ({ ...f, amount: String(p) }))}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label htmlFor="gc-title">Title in their wallet history ({form.title.length}/60)</label>
            <input id="gc-title" className={`input ${titleOk ? '' : 'invalid'}`} maxLength={60} value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
            {titleOk ? null : <span className="error-text">Enter at least 3 characters</span>}
          </div>
        </div>
        <div className="field" style={{ marginTop: 14 }}>
          <label htmlFor="gc-message">Message to members, optional ({form.message.length}/160)</label>
          <input id="gc-message" className="input" maxLength={160} placeholder="Thanks for taking part in our weekend walk!" value={form.message} onChange={e => setForm(f => ({ ...f, message: e.target.value }))} />
        </div>
        <div className="toggle">
          <div>
            <div>Notify members</div>
            <div className="muted small">In the app, and as a push for members who allow reward notifications.</div>
          </div>
          <Switch on={form.notify} label="Notify members" onChange={on => setForm(f => ({ ...f, notify: on }))} />
        </div>
        {tooMany ? <p className="error-text">One distribution can pay at most {members(data.maxRecipients)}. Narrow the filters.</p> : null}
        <div className="actions" style={{ marginTop: 14, justifyContent: 'space-between' }}>
          <span className="muted">
            {canSend ? (
              <>
                {fmt(amount)} × {members(count)} = <span className="coin">{fmt(total)} axyio</span>
              </>
            ) : count ? (
              'Enter how many coins to give'
            ) : (
              'Select at least one member above'
            )}
          </span>
          <button className="btn primary" disabled={!canSend}>
            Review and give
          </button>
        </div>
      </form>

      <History version={version} notify={notify} onChanged={() => setVersion(v => v + 1)} />

      {confirm ? (
        <div className="gc-modal">
          <div className="card gc-dialog" role="dialog" aria-modal="true" aria-labelledby="gc-confirm-title">
            <h2 id="gc-confirm-title">
              Give {fmt(confirm.body.amount)} axyio to {members(confirm.body.expectedCount)}?
            </h2>
            <p>
              Total: <span className="coin">{fmt(confirm.total)} axyio</span>
            </p>
            <p className="muted small gc-names">
              {confirm.names.length
                ? `${confirm.names.slice(0, 8).join(', ')}${confirm.names.length > 8 ? ` and ${fmt(confirm.names.length - 8)} more` : ''}`
                : 'Everyone matching your filters'}
            </p>
            <p className="muted small">
              “{confirm.body.title}” · {confirm.body.notify ? 'members will be notified' : 'no notification'}. This can’t be undone.
            </p>
            {sendError ? (
              <p className="error-text" role="alert">
                {sendError}
              </p>
            ) : null}
            <div className="actions" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" disabled={sending} autoFocus onClick={() => setConfirm(null)}>
                Cancel
              </button>
              <button className="btn primary" disabled={sending} onClick={send}>
                {sending ? 'Sending…' : 'Give coins'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
