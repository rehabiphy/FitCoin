import { useCallback, useEffect, useRef, useState } from 'react';
import { api, apiUrl } from '../api.js';
import { Loading, Switch } from './common.jsx';

// How the app shows a banner: 2 wide × 1 tall (1600 × 800 px recommended)
const RATIO = 2;
const MAX_WIDTH = 1600;

const PLACEMENTS = [
  { id: 'top', label: 'Top', hint: 'Under the balance card' },
  { id: 'bottom', label: 'Bottom', hint: 'Under “This week”' },
];

// Keep in step with LINK_SCREENS in backend/src/services/banner.service.js and app/src/components/HomeBanners.js
const SCREEN_LABELS = {
  premium: 'Premium',
  referral: 'Refer & earn',
  challenges: 'Challenges',
  leaderboard: 'Leaderboard',
  wallet: 'Wallet',
  activity: 'Habits (Activity)',
  steps: 'Walking (steps)',
  badges: 'Achievements',
  notifications: 'Notifications',
  token_rules: 'Token & reward rules',
};

const STATUS = {
  live: { label: 'Live', cls: 'mint' },
  scheduled: { label: 'Scheduled', cls: 'cyan' },
  ended: { label: 'Ended', cls: '' },
  hidden: { label: 'Hidden', cls: '' },
};

const todayIst = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const dateText = d => (d ? new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
const opensText = b => (b.linkType === 'screen' ? SCREEN_LABELS[b.linkTarget] || b.linkTarget : b.linkType === 'url' ? b.linkTarget : 'Nothing');

const emptyForm = placement => ({
  id: null,
  title: '',
  placement,
  imageId: null,
  image: null,
  startDate: todayIst(),
  endDate: '',
  active: true,
  linkType: 'none',
  linkTarget: '',
});

/** Shrinks a picked image to at most 1600 px wide WebP in the browser, so uploads stay small. */
function shrink(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, MAX_WIDTH / img.naturalWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        blob => (blob ? resolve({ blob, width: canvas.width, height: canvas.height }) : reject(new Error('Could not read that image'))),
        'image/webp',
        0.85,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file isn’t an image the browser can open'));
    };
    img.src = url;
  });
}

function Thumb({ src, width = 160 }) {
  return (
    <div
      style={{
        width,
        aspectRatio: `${RATIO}`,
        borderRadius: 10,
        overflow: 'hidden',
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.08)',
        flexShrink: 0,
      }}>
      {src ? <img src={apiUrl(src)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : null}
    </div>
  );
}

function BannerForm({ initial, onCancel, onSaved, notify }) {
  const [form, setForm] = useState(initial);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sizeNote, setSizeNote] = useState('');
  const fileRef = useRef(null);
  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  const pick = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) {
      return;
    }
    setUploading(true);
    try {
      const { blob, width, height } = await shrink(file);
      const r = width / height;
      setSizeNote(
        Math.abs(r - RATIO) / RATIO > 0.08
          ? `This image is ${width} × ${height}. The app shows banners at 2 : 1 (e.g. 1600 × 800), so the edges will be cropped.`
          : '',
      );
      const up = await api.uploadBannerImage(blob);
      setForm(f => ({ ...f, imageId: up.imageId, image: up.image }));
    } catch (err) {
      notify(err.message, false);
    } finally {
      setUploading(false);
    }
  };

  const errors = [];
  if (!form.imageId) errors.push('Upload an image');
  if (!form.title.trim()) errors.push('Give the banner a name');
  if (!form.startDate) errors.push('Choose a start date');
  if (form.endDate && form.endDate < form.startDate) errors.push('The end date can’t be before the start date');
  if (form.linkType === 'screen' && !SCREEN_LABELS[form.linkTarget]) errors.push('Choose the app screen to open');
  if (form.linkType === 'url' && !/^https:\/\/\S+$/.test(form.linkTarget.trim())) errors.push('The link must be a full https:// address');

  const save = async () => {
    setSaving(true);
    const body = {
      title: form.title.trim(),
      placement: form.placement,
      imageId: form.imageId,
      startDate: form.startDate,
      endDate: form.endDate || null,
      active: form.active,
      linkType: form.linkType,
      linkTarget: form.linkType === 'none' ? '' : form.linkTarget.trim(),
    };
    try {
      if (form.id) {
        await api.updateBanner(form.id, body);
      } else {
        await api.createBanner(body);
      }
      notify(form.id ? 'Banner saved' : 'Banner added — members see it the next time Home loads');
      onSaved();
    } catch (err) {
      notify(err.message, false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card" style={{ marginBottom: 20 }}>
      <div className="card-head">
        <h2>{form.id ? 'Edit banner' : 'New banner'}</h2>
      </div>

      <div className="field">
        <label>Image</label>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <Thumb src={form.image} width={320} />
          <div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick} />
            <button className="btn sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
              {uploading ? 'Uploading…' : form.image ? 'Change image' : 'Choose image'}
            </button>
            <p className="muted small" style={{ marginTop: 8, maxWidth: 320 }}>
              JPG, PNG or WebP, 2 : 1 — 1600 × 800 px works best. It is resized here before uploading.
            </p>
            {sizeNote ? <p className="error-text" style={{ maxWidth: 320 }}>{sizeNote}</p> : null}
          </div>
        </div>
      </div>

      <div className="field">
        <label htmlFor="bn-title">Name</label>
        <input id="bn-title" className="input" maxLength={120} value={form.title} onChange={set('title')} placeholder="e.g. Diwali double rewards" />
        <span className="muted small">For you; also read out by screen readers in the app.</span>
      </div>

      <div className="grid-2">
        <div className="field">
          <label>Carousel</label>
          <div className="seg">
            {PLACEMENTS.map(p => (
              <button key={p.id} type="button" className={form.placement === p.id ? 'on' : ''} onClick={() => setForm(f => ({ ...f, placement: p.id }))}>
                {p.label}
              </button>
            ))}
          </div>
          <span className="muted small">{PLACEMENTS.find(p => p.id === form.placement)?.hint}</span>
        </div>
        <div className="field">
          <label>Shown</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 40 }}>
            <Switch label="Shown" on={form.active} onChange={v => setForm(f => ({ ...f, active: v }))} />
            <span className="muted small">{form.active ? 'On — shown between the dates below' : 'Off — hidden in the app'}</span>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="bn-start">Start date</label>
          <input id="bn-start" className="input" type="date" value={form.startDate} onChange={set('startDate')} />
        </div>
        <div className="field">
          <label htmlFor="bn-end">End date (optional)</label>
          <input id="bn-end" className="input" type="date" min={form.startDate} value={form.endDate} onChange={set('endDate')} />
          <span className="muted small">Shown through the end of this day (IST). Leave empty to keep it up.</span>
        </div>
      </div>

      <div className="grid-2">
        <div className="field">
          <label htmlFor="bn-link">When tapped</label>
          <select id="bn-link" className="input" value={form.linkType} onChange={e => setForm(f => ({ ...f, linkType: e.target.value, linkTarget: '' }))}>
            <option value="none">Do nothing</option>
            <option value="screen">Open an app screen</option>
            <option value="url">Open a web page</option>
          </select>
        </div>
        {form.linkType === 'screen' ? (
          <div className="field">
            <label htmlFor="bn-screen">Screen</label>
            <select id="bn-screen" className="input" value={form.linkTarget} onChange={set('linkTarget')}>
              <option value="">Choose…</option>
              {Object.entries(SCREEN_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        ) : form.linkType === 'url' ? (
          <div className="field">
            <label htmlFor="bn-url">Web address</label>
            <input id="bn-url" className="input" maxLength={500} value={form.linkTarget} onChange={set('linkTarget')} placeholder="https://…" />
          </div>
        ) : (
          <div />
        )}
      </div>

      {errors.length ? <p className="muted small">{errors[0]}</p> : null}
      <div className="actions" style={{ justifyContent: 'flex-end' }}>
        <button className="btn" disabled={saving} onClick={onCancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={saving || uploading || errors.length > 0} onClick={save}>
          {saving ? 'Saving…' : form.id ? 'Save banner' : 'Add banner'}
        </button>
      </div>
    </div>
  );
}

/**
 * The app's home-screen banners: two carousels (top and bottom), each in the
 * order shown here. A banner is shown while it is on and between its dates.
 */
export default function Banners({ notify }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // form initial values
  const [busy, setBusy] = useState(null); // banner id being changed

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await api.banners());
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) {
    return <Loading error={error} onRetry={load} />;
  }

  const toggle = async (b, active) => {
    setBusy(b.id);
    try {
      await api.setBannerActive(b.id, active);
      await load();
    } catch (err) {
      notify(err.message, false);
    } finally {
      setBusy(null);
    }
  };

  const move = async (list, index, dir) => {
    const ids = list.map(b => b.id);
    const to = index + dir;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    setBusy(list[index].id);
    try {
      setData(await api.reorderBanners(list[index].placement, ids));
    } catch (err) {
      notify(err.message, false);
      load();
    } finally {
      setBusy(null);
    }
  };

  const remove = async b => {
    if (!window.confirm(`Delete “${b.title}”? This can’t be undone.`)) {
      return;
    }
    setBusy(b.id);
    try {
      await api.deleteBanner(b.id);
      notify('Banner deleted');
      if (editing?.id === b.id) {
        setEditing(null);
      }
      await load();
    } catch (err) {
      notify(err.message, false);
    } finally {
      setBusy(null);
    }
  };

  const edit = b =>
    setEditing({
      id: b.id,
      title: b.title,
      placement: b.placement,
      imageId: b.imageId,
      image: b.image,
      startDate: b.startDate,
      endDate: b.endDate || '',
      active: b.active,
      linkType: b.linkType,
      linkTarget: b.linkTarget || '',
    });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>App banners</h1>
          <p>Image banners on the app’s Home screen. Each carousel slides every 5 seconds; members can swipe it too.</p>
        </div>
        <div className="actions">
          <button className="btn primary" onClick={() => setEditing(emptyForm('top'))} disabled={!!editing && !editing.id}>
            New banner
          </button>
        </div>
      </div>

      {editing ? (
        <BannerForm
          key={editing.id || 'new'}
          initial={editing}
          notify={notify}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      ) : null}

      {PLACEMENTS.map(p => {
        const list = data.banners.filter(b => b.placement === p.id);
        return (
          <div key={p.id} className="card" style={{ marginBottom: 20 }}>
            <div className="card-head">
              <h2>
                {p.label} carousel <span className="muted small">· {p.hint}</span>
              </h2>
              <button className="btn sm" onClick={() => setEditing(emptyForm(p.id))}>
                Add here
              </button>
            </div>
            {list.length === 0 ? (
              <p className="muted">No banners. Nothing is shown in this spot until you add one.</p>
            ) : (
              list.map((b, i) => (
                <div
                  key={b.id}
                  style={{
                    display: 'flex',
                    gap: 16,
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    padding: '12px 0',
                    borderTop: i ? '1px solid rgba(255,255,255,0.06)' : 'none',
                    opacity: busy === b.id ? 0.5 : 1,
                  }}>
                  <Thumb src={b.image} />
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <b>{b.title}</b>
                      <span className={`badge ${STATUS[b.status]?.cls || ''}`}>{STATUS[b.status]?.label || b.status}</span>
                    </div>
                    <div className="muted small" style={{ marginTop: 4 }}>
                      {dateText(b.startDate)} → {b.endDate ? dateText(b.endDate) : 'no end date'}
                    </div>
                    <div className="muted small">Opens: {opensText(b)}</div>
                  </div>
                  <Switch label={`Show ${b.title}`} on={b.active} onChange={v => toggle(b, v)} />
                  <div className="actions">
                    <button className="btn sm" title="Move up" disabled={i === 0 || !!busy} onClick={() => move(list, i, -1)}>
                      ↑
                    </button>
                    <button className="btn sm" title="Move down" disabled={i === list.length - 1 || !!busy} onClick={() => move(list, i, 1)}>
                      ↓
                    </button>
                    <button className="btn sm" onClick={() => edit(b)}>
                      Edit
                    </button>
                    <button className="btn sm danger" disabled={!!busy} onClick={() => remove(b)}>
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        );
      })}
    </>
  );
}
