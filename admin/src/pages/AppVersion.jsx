import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { LastSaved, Loading, Switch, toNumber } from './common.jsx';

const DEFAULT_PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.rehabiphy.axiyo';
const VERSION_NAME_RE = /^\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.-]+)?$/;
const PLAY_URL_RE = /^(https:\/\/play\.google\.com\/store\/apps\/details\?id=[A-Za-z0-9._]+|market:\/\/details\?id=[A-Za-z0-9._]+)/;

function toDraft(cfg) {
  const a = cfg?.android || {};
  return {
    versionCode: String(a.versionCode ?? 1),
    versionName: a.versionName || '1.0.0',
    mandatory: !!a.mandatory,
    playStoreUrl: a.playStoreUrl || DEFAULT_PLAY_STORE_URL,
  };
}

function fromDraft(d) {
  return {
    android: {
      versionCode: toNumber(d.versionCode),
      versionName: d.versionName.trim(),
      mandatory: !!d.mandatory,
      playStoreUrl: d.playStoreUrl.trim(),
    },
  };
}

function errorsOf(payload) {
  const a = payload.android;
  const e = {};
  if (!(Number.isInteger(a.versionCode) && a.versionCode >= 1 && a.versionCode <= 2147483647)) {
    e.versionCode = 'Enter a whole number (1 or higher)';
  }
  if (!a.versionName) {
    e.versionName = 'Enter a versionName';
  } else if (!VERSION_NAME_RE.test(a.versionName)) {
    e.versionName = 'Use a version like 1.0.3';
  }
  if (a.playStoreUrl && !PLAY_URL_RE.test(a.playStoreUrl)) {
    e.playStoreUrl = 'Use a Google Play Store link (https://play.google.com/store/apps/details?id=...)';
  }
  return e;
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <span className="error-text">{error}</span> : hint ? <span className="muted small">{hint}</span> : null}
    </div>
  );
}

export default function AppVersion({ notify }) {
  const [data, setData] = useState(null); // { config, defaults, meta }
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await api.appVersion();
      setData(res);
      setDraft(toDraft(res.config));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const dirty = useMemo(() => data && draft && JSON.stringify(toDraft(data.config)) !== JSON.stringify(draft), [data, draft]);

  if (!data || !draft) {
    return <Loading error={error} onRetry={load} />;
  }

  const payload = fromDraft(draft);
  const errors = errorsOf(payload);
  const set = key => e => setDraft(d => ({ ...d, [key]: e.target.value }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.saveAppVersion(payload);
      setData(d => ({ ...d, config: res.config, meta: res.meta }));
      setDraft(toDraft(res.config));
      notify('Saved — the app checks this as soon as it opens.');
    } catch (err) {
      notify(err.message, false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>App version</h1>
          <p>Set the latest Android version and choose whether members must update on launch.</p>
        </div>
        <div className="actions">
          <LastSaved meta={data.meta} />
          <button className="btn" disabled={!dirty || saving} onClick={() => setDraft(toDraft(data.config))}>
            Discard
          </button>
          <button className="btn primary" disabled={!dirty || saving || Object.keys(errors).length > 0} onClick={save}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div>
          <div className="card">
            <h2 style={{ marginBottom: 14 }}>Android</h2>
            <div className="grid-2">
              <Field
                id="av-code"
                label="versionCode"
                error={errors.versionCode}
                hint="Integer build code from build.gradle (e.g. 5)">
                <input
                  id="av-code"
                  className={`input num ${errors.versionCode ? 'invalid' : ''}`}
                  type="number"
                  min="1"
                  step="1"
                  value={draft.versionCode}
                  onChange={set('versionCode')}
                />
              </Field>
              <Field
                id="av-name"
                label="versionName"
                error={errors.versionName}
                hint="Display version (e.g. 1.0.4)">
                <input
                  id="av-name"
                  className={`input ${errors.versionName ? 'invalid' : ''}`}
                  maxLength={40}
                  value={draft.versionName}
                  onChange={set('versionName')}
                />
              </Field>
            </div>

            <div className="toggle" style={{ marginTop: 14 }}>
              <div>
                <div className="habit-name">Mandatory</div>
                <div className="muted small">
                  On blocks the app until updated on Google Play. Off lets members tap “Remind me later”.
                </div>
              </div>
              <Switch label="Mandatory" on={draft.mandatory} onChange={v => setDraft(d => ({ ...d, mandatory: v }))} />
            </div>

            <div style={{ marginTop: 14 }}>
              <Field
                id="av-url"
                label="Google Play Store URL"
                error={errors.playStoreUrl}
                hint="Leave default to open the axyio Play Store listing">
                <input
                  id="av-url"
                  className={`input ${errors.playStoreUrl ? 'invalid' : ''}`}
                  maxLength={300}
                  placeholder={DEFAULT_PLAY_STORE_URL}
                  value={draft.playStoreUrl}
                  onChange={set('playStoreUrl')}
                />
              </Field>
            </div>
          </div>

          <div className="notice" style={{ marginTop: 16 }}>
            When the app opens, it sends its dynamic Android <b>versionCode</b> and <b>versionName</b>. The update pop-up
            shows whenever the configured <b>versionCode</b> is higher (or equal with a higher <b>versionName</b>).
          </div>
        </div>

        <div style={{ position: 'sticky', top: 24 }}>
          <p className="label-text" style={{ marginBottom: 8 }}>
            Popup preview
          </p>
          <div className="preview">
            <span className="badge" style={{ background: 'rgba(0,0,0,0.25)', color: draft.mandatory ? '#FFD86B' : '#34F5B4' }}>
              {draft.mandatory ? 'MANDATORY UPDATE' : 'UPDATE AVAILABLE'}
            </span>
            <h3>{draft.mandatory ? 'Update Required' : 'New Version Available'}</h3>
            <p style={{ opacity: 0.9, marginTop: 6 }}>
              axyio {payload.android.versionName || '1.0.0'} (build {Number.isInteger(payload.android.versionCode) ? payload.android.versionCode : '—'}) is available on Google Play.
              {draft.mandatory
                ? ' Please update to keep using the app.'
                : ' Update now for the latest improvements.'}
            </p>
            <div style={{ display: 'grid', gap: 8, marginTop: 18 }}>
              <div
                style={{
                  textAlign: 'center',
                  padding: '11px 16px',
                  borderRadius: 999,
                  background: '#fff',
                  color: '#0B1120',
                  fontWeight: 800,
                }}>
                Update now
              </div>
              {!draft.mandatory ? (
                <div
                  style={{
                    textAlign: 'center',
                    padding: '10px 16px',
                    borderRadius: 999,
                    background: 'rgba(0,0,0,0.22)',
                    color: '#fff',
                    fontWeight: 700,
                  }}>
                  Remind me later
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
