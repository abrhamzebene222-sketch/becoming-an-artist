import { useEffect, useState } from 'react';
import { api, useApi, etb } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';

const KINDS = ['email', 'phone', 'telegram', 'address', 'website', 'other'];
const LINK_KINDS = ['telegram', 'email', 'google_form', 'other'];

export default function Settings() {
  const { t } = useI18n();
  const data = useApi('/admin/settings');
  const [s, setS] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [links, setLinks] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!data.data) return;
    setS(data.data.settings); setContacts(data.data.contacts); setLinks(data.data.submissionLinks);
  }, [data.data]);

  if (!s) return <p className="text-muted">{t('common.loading')}</p>;
  const p = data.data.pricing;
  const previewMonthly = Number(s.subscriptionFixedPriceEtb) > 0
    ? Number(s.subscriptionFixedPriceEtb)
    : Math.round(p.allCoursesTotal * (1 - Number(s.subscriptionDiscountPercent || 0) / 100));

  const saveAll = async () => {
    setErr('');
    try {
      await api('/admin/settings', { method: 'PUT', body: s });
      await api('/admin/contacts', { method: 'PUT', body: contacts });
      await api('/admin/submission-links', { method: 'PUT', body: links });
      setMsg(t('admin.settings.saved')); data.reload();
      setTimeout(() => setMsg(''), 3000);
    } catch (e) { setErr(e.message); }
  };
  const field = (k, label, type = 'text', ph = '') => (
    <label className="label">{label}<input type={type} className="input" value={s[k] ?? ''} placeholder={ph} onChange={(e) => setS({ ...s, [k]: e.target.value })} /></label>
  );
  const upd = (arr, setArr, i, patch) => setArr(arr.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const tiers = s.subscriptionTiers || [];
  const setTiers = (list) => setS({ ...s, subscriptionTiers: list });
  const rw = s.rewards;                                   // levels, badges & rewards (see server/src/rewards.js)
  const setRw = (patch) => setS({ ...s, rewards: { ...rw, ...patch } });
  const studyBadge = ['line', 'shade', 'colour'];
  const shareBadge = ['composer', 'master'];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-3xl font-semibold">{t('admin.settings.title')}</h1><p className="text-sm text-muted mt-1">{t('admin.settings.subtitle')}</p></div>
        <div className="flex items-center gap-3">
          {msg && <span className="text-sm text-mint" role="status">{msg}</span>}
          {err && <span className="text-sm text-[#F2A7A0]" role="alert">{err}</span>}
          <button className="btn-primary" onClick={saveAll}>{t('admin.settings.save')}</button>
        </div>
      </div>

      <div className="grid xl:grid-cols-2 gap-6 items-start">
        <section className="card p-6 flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.settings.contacts')}</h2>
          {contacts.map((c, i) => (
            <div key={c.id || `n${i}`} className="grid grid-cols-[1fr_44px] sm:grid-cols-[120px_110px_1fr_44px] gap-2">
              <select aria-label={t('admin.settings.kinds.other')} className="input py-2 hidden sm:block" value={c.kind} onChange={(e) => upd(contacts, setContacts, i, { kind: e.target.value })}>
                {KINDS.map((k) => <option key={k} value={k}>{t(`admin.settings.kinds.${k}`)}</option>)}
              </select>
              <input aria-label={t('admin.settings.label')} className="input py-2 hidden sm:block" value={c.label || ''} onChange={(e) => upd(contacts, setContacts, i, { label: e.target.value })} />
              <input aria-label={t('admin.settings.value')} className="input py-2" value={c.value} onChange={(e) => upd(contacts, setContacts, i, { value: e.target.value })} />
              <button aria-label={t('common.remove')} className="btn-ghost p-0" onClick={() => setContacts(contacts.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          <button className="btn-ghost self-start border-dashed" onClick={() => setContacts([...contacts, { kind: 'address', label: 'Address', value: '' }])}>{t('admin.settings.addContact')}</button>
        </section>

        <section className="card p-6 flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.settings.links')}</h2>
          <p className="text-sm text-muted-soft">{t('admin.settings.linksText')}</p>
          {links.map((l, i) => (
            <div key={l.id || `n${i}`} className="grid grid-cols-[130px_1fr_auto_44px] gap-2 items-center pb-3 border-b border-line last:border-0">
              <select aria-label={t('admin.settings.label')} className="input py-2" value={l.kind} onChange={(e) => upd(links, setLinks, i, { kind: e.target.value })}>
                {LINK_KINDS.map((k) => <option key={k} value={k}>{t(`admin.settings.linkKinds.${k}`)}</option>)}
              </select>
              <input aria-label={t('admin.settings.label')} className="input py-2" value={l.label || ''} onChange={(e) => upd(links, setLinks, i, { label: e.target.value })} />
              <label className="flex items-center gap-1.5 text-xs text-muted"><input type="radio" name="default-link" className="accent-teal" checked={!!l.isDefault}
                onChange={() => setLinks(links.map((x, j) => ({ ...x, isDefault: j === i })))} />{t('admin.settings.default')}</label>
              <button aria-label={t('common.remove')} className="btn-ghost p-0" onClick={() => setLinks(links.filter((_, j) => j !== i))}>×</button>
              <input aria-label={t('admin.settings.url')} className="input py-2 col-span-4 font-mono text-sm" value={l.url} placeholder="https://…" onChange={(e) => upd(links, setLinks, i, { url: e.target.value })} />
            </div>
          ))}
          <button className="btn-ghost self-start" onClick={() => setLinks([...links, { kind: 'google_form', label: 'Google Form', url: '', isDefault: false }])}>{t('admin.settings.addLink')}</button>
        </section>

        <section className="card p-6 flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.settings.accounts')}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {field('cbeAccountName', t('admin.settings.cbeName'))}
            {field('cbeAccountNumber', t('admin.settings.cbeNumber'), 'text', '1000XXXXXXXXX')}
            {field('telebirrName', t('admin.settings.tbName'))}
            {field('telebirrNumber', t('admin.settings.tbNumber'))}
          </div>
        </section>

        <section className="card p-6 flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{t('admin.settings.pricingTitle')}</h2>
          <div className="rounded-xl border border-teal/40 bg-teal-active/20 p-4 flex flex-col gap-3">
            <h3 className="font-semibold">{t('credit.settingsTitle')}</h3>
            <p className="text-sm text-muted-soft leading-relaxed">{t('credit.how')}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="label">{t('credit.rateLabel')}
                <input type="number" min="0" step="1" className="input" value={s.creditHourRateEtb ?? ''} onChange={(e) => setS({ ...s, creditHourRateEtb: e.target.value })} />
              </label>
              <label className="label">{t('credit.defaultLabel')}
                <input type="number" min="0.1" max="10" step="0.1" className="input" value={s.defaultCreditHours ?? ''} onChange={(e) => setS({ ...s, defaultCreditHours: e.target.value })} />
              </label>
            </div>
            <p className={`text-sm ${Number(s.creditHourRateEtb) > 0 ? 'text-mint' : 'text-[#F2D98A]'}`} role="status">
              {Number(s.creditHourRateEtb) > 0 ? t('credit.on') : t('credit.off')}
            </p>
            {Number(s.creditHourRateEtb) > 0 && (
              <p className="text-sm text-teal-soft">{t('credit.example', { h: 1.4, rate: Number(s.creditHourRateEtb), price: Math.round(1.4 * Number(s.creditHourRateEtb)) })}</p>
            )}
          </div>
          <div className="rounded-xl border border-[#5A4A2A] bg-[#241E12]/60 p-4 flex flex-col gap-3">
            <h3 className="font-semibold">{t('minAdmin.title')}</h3>
            <p className="text-sm text-muted-soft leading-relaxed">{t('minAdmin.text')}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="label">{t('minAdmin.content')}
                <input type="number" min="0" step="1" inputMode="numeric" className="input" value={s.minReceiptContentEtb ?? ''} onChange={(e) => setS({ ...s, minReceiptContentEtb: e.target.value })} />
              </label>
              <label className="label">{t('minAdmin.topup')}
                <input type="number" min="1" step="1" inputMode="numeric" className="input" value={s.minTopupEtb ?? ''} onChange={(e) => setS({ ...s, minTopupEtb: e.target.value })} />
              </label>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {field('subscriptionDiscountPercent', t('admin.settings.discount'), 'number')}
            {field('subscriptionFixedPriceEtb', t('admin.settings.fixed'), 'number')}
            {field('sessionPriceOnlineEtb', t('admin.settings.sessionOnline'), 'number')}
            {field('sessionPriceInPersonEtb', t('admin.settings.sessionInPerson'), 'number')}
          </div>
          <div className="bg-ink rounded-xl p-4 text-sm">
            <p className="font-semibold mb-1">{t('admin.settings.sessionTableTitle')}</p>
            <table className="w-full text-left">
              <thead className="text-xs text-muted"><tr>
                <th className="py-1">{t('admin.settings.hoursCol')}</th><th>{t('admin.settings.discountCol')}</th>
                <th>{t('admin.settings.onlineCol')}</th><th>{t('admin.settings.inPersonCol')}</th>
              </tr></thead>
              <tbody>
                {(p.tutoringOptions || []).map((o) => (
                  <tr key={o.hours} className="border-t border-line">
                    <td className="py-1">{t('common.hours', { h: o.hours })}</td><td>{o.discountPercent}%</td>
                    <td>{etb(Math.round(Number(s.sessionPriceOnlineEtb || 0) * o.hours * (1 - o.discountPercent / 100)))}</td>
                    <td>{etb(Math.round(Number(s.sessionPriceInPersonEtb || 0) * o.hours * (1 - o.discountPercent / 100)))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted-soft mt-2">{t('admin.settings.sessionTableNote')}</p>
          </div>
          <div className="bg-ink rounded-xl p-4 text-sm leading-7">
            <span className="text-muted">{t('admin.settings.allSeparately')}</span> {etb(p.allCoursesTotal)}<br />
            <span className="text-muted">{t('admin.settings.monthlyStudents')}</span> <strong className="text-teal-soft">{etb(previewMonthly)}</strong>
          </div>
        </section>

        <section className="card p-6 flex flex-col gap-3 xl:col-span-2">
          <h2 className="text-lg font-semibold">{t('assignFee.title')}</h2>
          <p className="text-sm text-muted-soft">{t('assignFee.text')}</p>
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="label">{t('assignFee.base')}
              <select className="input" value={s.assignmentBaseMode || 'online'} onChange={(e) => setS({ ...s, assignmentBaseMode: e.target.value })}>
                <option value="online">{t('admin.settings.sessionOnline')}</option>
                <option value="in_person">{t('admin.settings.sessionInPerson')}</option>
              </select>
            </label>
            <label className="label">{t('assignFee.video')}
              <input type="number" min="0.01" max="1" step="0.01" className="input" value={s.assignmentRatioVideo ?? ''} onChange={(e) => setS({ ...s, assignmentRatioVideo: e.target.value })} />
            </label>
            <label className="label">{t('assignFee.pdf')}
              <input type="number" min="0.01" max="1" step="0.01" className="input" value={s.assignmentRatioPdf ?? ''} onChange={(e) => setS({ ...s, assignmentRatioPdf: e.target.value })} />
            </label>
          </div>
          {(() => {
            const base = Number((s.assignmentBaseMode === 'in_person' ? s.sessionPriceInPersonEtb : s.sessionPriceOnlineEtb) || 0);
            const rows = [['one_on_one', 1], ['video', Number(s.assignmentRatioVideo)], ['pdf', Number(s.assignmentRatioPdf)]];
            return (
              <div className="bg-ink rounded-xl p-4 text-sm">
                {base > 0 ? (
                  <table className="w-full text-left">
                    <thead className="text-xs text-muted"><tr><th className="py-1">{t('assign.reviewType')}</th><th>{t('assignFee.multiplier')}</th><th>{t('assignFee.fee')}</th></tr></thead>
                    <tbody>{rows.map(([k, r]) => (
                      <tr key={k} className="border-t border-line"><td className="py-1">{t(`assign.type.${k}`)}</td><td>{r || '—'}×</td><td>{etb(Math.round(base * r))}</td></tr>
                    ))}</tbody>
                  </table>
                ) : <p className="text-[#F2D98A]" role="alert">{t('assignFee.noBase')}</p>}
              </div>
            );
          })()}
        </section>

        {rw && (
          <section className="card p-6 flex flex-col gap-4 xl:col-span-2">
            <div>
              <h2 className="text-lg font-semibold">{t('rwAdmin.title')}</h2>
              <p className="text-sm text-muted-soft mt-1">{t('rwAdmin.text')}</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="label">{t('rwAdmin.welcome')}
                <input type="number" min="0" step="1" className="input" value={rw.welcomeGiftEtb ?? ''} onChange={(e) => setRw({ welcomeGiftEtb: e.target.value })} />
              </label>
              <label className="label">{t('rwAdmin.shareTarget')}
                <input type="number" min="1" step="1" className="input" value={rw.shareTargetEtb ?? ''} onChange={(e) => setRw({ shareTargetEtb: e.target.value })} />
              </label>
            </div>

            <h3 className="font-semibold">{t('rwAdmin.studyTitle')}</h3>
            <div className="hidden sm:grid grid-cols-[1.2fr_1fr_1fr_1.6fr] gap-2 text-xs text-muted">
              <span>{t('rwAdmin.colBadge')}</span><span>{t('rwAdmin.colHours')}</span><span>{t('rwAdmin.colTokens')}</span><span>{t('rwAdmin.colCounts')}</span>
            </div>
            {rw.studyTiers.map((tier, i) => (
              <div key={tier.key} className="grid grid-cols-2 sm:grid-cols-[1.2fr_1fr_1fr_1.6fr] gap-2 items-center">
                <span className="font-semibold col-span-2 sm:col-span-1">{t(`levels.${studyBadge[i]}`)}</span>
                <input type="number" min="0.1" step="0.5" aria-label={t('rwAdmin.colHours')} className="input py-2" value={tier.hours}
                  onChange={(e) => setRw({ studyTiers: rw.studyTiers.map((x, j) => (j === i ? { ...x, hours: e.target.value } : x)) })} />
                <input type="number" min="0" step="1" aria-label={t('rwAdmin.colTokens')} className="input py-2" value={tier.tokens}
                  onChange={(e) => setRw({ studyTiers: rw.studyTiers.map((x, j) => (j === i ? { ...x, tokens: e.target.value } : x)) })} />
                <span className="text-xs text-muted col-span-2 sm:col-span-1">{tier.paidOnly ? t('rwAdmin.paidOnly') : t('rwAdmin.allCourses')}</span>
              </div>
            ))}

            <h3 className="font-semibold mt-2">{t('rwAdmin.shareTitle')}</h3>
            <div className="hidden sm:grid grid-cols-[1.2fr_1fr_2.6fr] gap-2 text-xs text-muted">
              <span>{t('rwAdmin.colBadge')}</span><span>{t('rwAdmin.colPercent')}</span><span>{t('rwAdmin.colNeeds')}</span>
            </div>
            {rw.shareLevels.map((lv, i) => (
              <div key={lv.key} className="grid grid-cols-2 sm:grid-cols-[1.2fr_1fr_2.6fr] gap-2 items-center">
                <span className="font-semibold col-span-2 sm:col-span-1">{t(`levels.${shareBadge[i]}`)}</span>
                <input type="number" min="0.1" max="100" step="1" aria-label={t('rwAdmin.colPercent')} className="input py-2" value={lv.percent}
                  onChange={(e) => setRw({ shareLevels: rw.shareLevels.map((x, j) => (j === i ? { ...x, percent: e.target.value } : x)) })} />
                <span className="text-sm text-teal-soft col-span-2 sm:col-span-1">{etb(Math.round((Number(lv.percent) || 0) / 100 * (Number(rw.shareTargetEtb) || 0)))}</span>
              </div>
            ))}
          </section>
        )}

        <section className="card p-6 flex flex-col gap-3 xl:col-span-2">
          <h2 className="text-lg font-semibold">{t('tiersAdmin.title')}</h2>
          <p className="text-sm text-muted-soft">{t('tiersAdmin.text')}</p>
          <div className="hidden sm:grid grid-cols-[1fr_1fr_1fr_44px] gap-2 text-xs text-muted">
            <span>{t('tiersAdmin.min')}</span><span>{t('tiersAdmin.max')}</span><span>{t('tiersAdmin.percent')}</span>
          </div>
          {tiers.map((tier, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_44px] gap-2">
              <input type="number" min="0" aria-label={t('tiersAdmin.min')} className="input py-2" value={tier.minLessons} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, minLessons: Number(e.target.value) } : x)))} />
              <input type="number" min="0" aria-label={t('tiersAdmin.max')} className="input py-2" value={tier.maxLessons} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, maxLessons: Number(e.target.value) } : x)))} />
              <input type="number" min="0" max="100" aria-label={t('tiersAdmin.percent')} className="input py-2" value={tier.percent} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, percent: Number(e.target.value) } : x)))} />
              <button type="button" aria-label={t('common.remove')} className="btn-ghost p-0" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>×</button>
            </div>
          ))}
          <button type="button" className="btn-ghost self-start" onClick={() => setTiers([...tiers, { minLessons: (tiers.at(-1)?.maxLessons || 0) + 1, maxLessons: 0, percent: 10 }])}>{t('tiersAdmin.add')}</button>
        </section>
      </div>
    </div>
  );
}
