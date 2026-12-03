import { useState } from 'react';
import { api, useApi, fmtDate } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import ImageUploader from '../../components/ImageUploader.jsx';

const EMPTY = { title: '', titleAm: '', description: '', descriptionAm: '', image: null, amountEtb: 100, endsAt: '', isActive: true };
const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

/**
 * Admin › Gifts: token gifts for an occasion (Christmas, a holiday, an artist's birthday).
 * Every student claims each active gift once from the Dashboard (also students who join later), until it ends or is switched off.
 * Texts and picture can change any time; the amount only until the first claim. After a claim: switch it off instead of deleting.
 */
export default function AdminGifts() {
  const { t, loc } = useI18n();
  const list = useApi('/admin/gifts');
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(null);      // the gift being edited (row from the list)
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const amountLocked = !!editing && editing.claimCount > 0;

  const reset = () => { setForm(EMPTY); setEditing(null); setErr(''); };
  const edit = (g) => {
    setEditing(g); setErr(''); setMsg('');
    setForm({ ...EMPTY, ...g, endsAt: toInputDate(g.endsAt), image: g.image || null });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const save = async (e) => {
    e.preventDefault(); setErr(''); setMsg(''); setSaving(true);
    // an end date means "until the end of that day"
    const body = { ...form, endsAt: form.endsAt ? new Date(`${form.endsAt}T23:59:59`).toISOString() : null, amountEtb: Number(form.amountEtb) };
    if (amountLocked) delete body.amountEtb;
    try {
      await api(editing ? `/admin/gifts/${editing.id}` : '/admin/gifts', { method: editing ? 'PUT' : 'POST', body });
      setMsg(editing ? t('giftAdmin.saved') : t('giftAdmin.published'));
      reset(); list.reload();
    } catch (e2) { setErr(e2.message); }
    setSaving(false);
  };
  const toggle = async (g) => {
    await api(`/admin/gifts/${g.id}`, { method: 'PUT', body: { isActive: !g.isActive } }).catch((e) => setErr(e.message));
    list.reload();
  };
  const remove = async (g) => {
    if (!window.confirm(t('giftAdmin.confirmDelete'))) return;
    try { await api(`/admin/gifts/${g.id}`, { method: 'DELETE' }); if (editing?.id === g.id) reset(); list.reload(); } catch (e) { setErr(e.message); }
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div>
        <h1 className="text-3xl font-semibold">{t('giftAdmin.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('giftAdmin.hint')}</p>
      </div>

      <form onSubmit={save} className="card p-5 flex flex-col gap-4">
        <h2 className="text-lg font-semibold">{editing ? t('giftAdmin.edit') : t('giftAdmin.new')}</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <label className="label">{t('giftAdmin.titleEn')}<input className="input" required maxLength={160} placeholder="Merry Christmas" value={form.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <label className="label">{t('giftAdmin.titleAm')}<input className="input" lang="am" maxLength={160} value={form.titleAm} onChange={(e) => set({ titleAm: e.target.value })} /></label>
          <label className="label">{t('giftAdmin.descEn')}<textarea className="input min-h-24" maxLength={600} value={form.description} onChange={(e) => set({ description: e.target.value })} /></label>
          <label className="label">{t('giftAdmin.descAm')}<textarea className="input min-h-24" lang="am" maxLength={600} value={form.descriptionAm} onChange={(e) => set({ descriptionAm: e.target.value })} /></label>
        </div>
        <div className="flex flex-col gap-2">
          <span className="label">{t('giftAdmin.image')}</span>
          <ImageUploader value={form.image} folder="gifts" onChange={(img) => set({ image: img })} />
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="label">{t('giftAdmin.amount')}
            <input type="number" min="1" step="1" inputMode="numeric" required={!amountLocked} disabled={amountLocked} className="input"
              value={form.amountEtb} onChange={(e) => set({ amountEtb: e.target.value })} />
            {amountLocked && <span className="text-xs text-muted-dim">{t('giftAdmin.amountLocked')}</span>}
          </label>
          <label className="label">{t('giftAdmin.endsAt')}
            <input type="date" className="input" value={form.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
            <span className="text-xs text-muted-dim">{t('giftAdmin.endsHint')}</span>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm min-h-11">
          <input type="checkbox" className="accent-teal w-4 h-4" checked={form.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> {t('giftAdmin.active')}
        </label>
        <p className="text-xs text-muted-dim">{t('giftAdmin.notifyHint')}</p>
        {err && <p className="text-sm text-[#F2A7A0]" role="alert">{err}</p>}
        {msg && <p className="text-sm text-mint" role="status">{msg}</p>}
        <div className="flex gap-2">
          <button className="btn-primary py-2.5" disabled={saving}>{saving ? t('admin.news.saving') : editing ? t('giftAdmin.save') : t('giftAdmin.publish')}</button>
          {editing && <button type="button" className="btn-ghost py-2.5" onClick={reset}>{t('admin.news.cancel')}</button>}
        </div>
      </form>

      <section className="flex flex-col gap-3" aria-label={t('giftAdmin.list')}>
        <h2 className="text-lg font-semibold">{t('giftAdmin.list')}</h2>
        {list.data?.length === 0 && <div className="card p-5 text-muted-soft">{t('giftAdmin.empty')}</div>}
        {list.data?.map((g) => (
          <article key={g.id} className="card p-4 flex flex-wrap items-center gap-4">
            {g.image?.url
              ? <img src={g.image.url} alt="" loading="lazy" className="w-20 h-14 rounded-lg object-cover border border-line shrink-0" />
              : <span className="w-20 h-14 rounded-lg border border-dashed border-line-strong shrink-0" />}
            <div className="min-w-0 flex-1">
              <p className="font-medium break-words">{loc(g, 'title')}</p>
              <p className="text-xs text-muted mt-0.5">
                {t('tokens.count', { n: g.amountEtb.toLocaleString('en-US') })} · {t('giftAdmin.claims', { n: g.claimCount })} · {t('giftAdmin.given', { n: g.claimedEtb.toLocaleString('en-US') })}
              </p>
              <p className="text-xs text-muted-dim mt-0.5">
                <span className={g.status === 'active' ? 'text-mint' : 'text-[#F2D98A]'}>{t(`giftAdmin.status.${g.status}`)}</span>
                {g.endsAt ? ` · ${t('giftAdmin.until', { d: fmtDate(g.endsAt, false) })}` : ''} · {fmtDate(g.createdAt, false)}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="px-3 py-2 rounded-lg text-xs border border-line-strong text-muted" aria-pressed={g.isActive} onClick={() => toggle(g)}>{g.isActive ? t('giftAdmin.switchOff') : t('giftAdmin.switchOn')}</button>
              <button type="button" className="px-3 py-2 rounded-lg text-xs border border-line-strong text-mint" onClick={() => edit(g)}>{t('admin.news.edit')}</button>
              {g.claimCount === 0 && <button type="button" className="px-3 py-2 rounded-lg text-xs border border-[#5A3A37] text-[#F2A7A0]" onClick={() => remove(g)}>{t('admin.news.remove')}</button>}
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
