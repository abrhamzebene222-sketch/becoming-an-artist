// Token gifts for an occasion (Christmas, a holiday, an artist's birthday …).
// Students:  GET  /api/me/gifts             → active, not-ended gifts this student has not opened yet (oldest first)
//            POST /api/me/gifts/:id/claim   → { ok, amountEtb, creditEtb }   (each gift once per account, ever)
// Admins:    GET/POST /api/admin/gifts, PUT/DELETE /api/admin/gifts/:id   (exported below as adminGiftRoutes)
import { Router } from 'express';
import mongoose from 'mongoose';
import { Gift, GiftClaim } from '../models/index.js';
import { requireAuth, requireAdmin } from '../auth.js';
import { fail } from '../i18n.js';
import { ah, creditTokens } from '../lib.js';
import { syncMedia } from '../cloudinary.js';
import { notifyAllStudents } from '../notify.js';

const validId = (id) => mongoose.isValidObjectId(id);
// Only student accounts get gifts (not admins / instructors, and guests have no account)
const isStudent = (user) => String(user?.role || 'student').toLowerCase() === 'student';
const liveFilter = () => ({ isActive: true, $or: [{ endsAt: null }, { endsAt: { $exists: false } }, { endsAt: { $gt: new Date() } }] });

const publicGift = (g) => ({
  id: String(g._id), title: g.title, titleAm: g.titleAm || '', description: g.description || '', descriptionAm: g.descriptionAm || '',
  image: g.image?.url ? { url: g.image.url, publicId: g.image.publicId } : null,
  amountEtb: g.amountEtb, endsAt: g.endsAt || null, createdAt: g.createdAt,
});

// ---------- Student ----------
const router = Router();

router.get('/me/gifts', requireAuth, ah(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!isStudent(req.user)) return res.json([]);
  const claimed = await GiftClaim.distinct('gift', { user: req.user.id });
  const list = await Gift.find({ ...liveFilter(), _id: { $nin: claimed } }).sort({ createdAt: 1 }).limit(20).lean();
  res.json(list.map(publicGift));
}));

router.post('/me/gifts/:id/claim', requireAuth, ah(async (req, res) => {
  if (!isStudent(req.user)) return fail(req, res, 403, 'giftStudentsOnly');
  if (!validId(req.params.id)) return fail(req, res, 404, 'giftNotFound');
  const gift = await Gift.findOne({ _id: req.params.id, ...liveFilter() }).lean();
  if (!gift) return fail(req, res, 404, 'giftNotFound');
  const amount = Math.round(gift.amountEtb);
  // 1) the claim row: unique (user, gift) — a second tap or a second device stops here
  let claim;
  try { claim = await GiftClaim.create({ user: req.user.id, gift: gift._id, amountEtb: amount }); } catch (e) {
    if (e.code === 11000) return fail(req, res, 409, 'giftClaimed');
    throw e;
  }
  // 2) the tokens: ledger row (also unique per user + gift) + atomic balance update; undone if anything fails
  let r;
  try { r = await creditTokens(req.user.id, amount, { reason: 'gift', gift: gift._id }); } catch (e) {
    await GiftClaim.deleteOne({ _id: claim._id }).catch(() => {});
    throw e;
  }
  if (r.error) {
    await GiftClaim.deleteOne({ _id: claim._id }).catch(() => {});
    return fail(req, res, 409, 'giftClaimed');
  }
  await Gift.updateOne({ _id: gift._id }, { $inc: { claimCount: 1, claimedEtb: amount } });
  res.json({ ok: true, amountEtb: amount, creditEtb: r.balance });
}));

export default router;

// ---------- Admin ----------
export const adminGiftRoutes = Router();
adminGiftRoutes.use('/gifts', requireAdmin);

const cleanMedia = (m) => (m?.url && m?.publicId
  ? { url: String(m.url), publicId: String(m.publicId), account: String(m.account || 'env'), resourceType: 'image' } : null);

function giftFields(b) {
  const end = b.endsAt ? new Date(b.endsAt) : null;
  return {
    title: String(b.title || '').trim().slice(0, 160),
    titleAm: String(b.titleAm || '').trim().slice(0, 160),
    description: String(b.description || '').slice(0, 600),
    descriptionAm: String(b.descriptionAm || '').slice(0, 600),
    endsAt: end && !Number.isNaN(end.getTime()) ? end : null,
    isActive: b.isActive !== false,
  };
}
const amountOf = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 1000000 ? n : null; };

// "You have a gift" to every student, once per gift (the first time it is published as active)
async function announce(gift) {
  if (!gift.isActive || gift.notifiedAt) return;
  const r = await Gift.updateOne({ _id: gift._id, notifiedAt: { $exists: false } }, { $set: { notifiedAt: new Date() } });
  if (r.modifiedCount !== 1) return;
  await notifyAllStudents({
    type: 'gift_new', params: { title: gift.title, titleAm: gift.titleAm || '', amount: gift.amountEtb },
    title: 'You have a gift', body: `${gift.title} · ${gift.amountEtb} tokens`, link: '/',
  });
}

adminGiftRoutes.get('/gifts', ah(async (_req, res) => {
  const list = await Gift.find().sort({ createdAt: -1 }).limit(200).lean();
  const now = Date.now();
  res.json(list.map((g) => ({
    ...publicGift(g), image: g.image?.url ? g.image : null, isActive: !!g.isActive,
    claimCount: g.claimCount || 0, claimedEtb: g.claimedEtb || 0,
    status: !g.isActive ? 'off' : g.endsAt && new Date(g.endsAt).getTime() <= now ? 'ended' : 'active',
    notified: !!g.notifiedAt,
  })));
}));

adminGiftRoutes.post('/gifts', ah(async (req, res) => {
  const data = giftFields(req.body || {});
  const amountEtb = amountOf(req.body?.amountEtb);
  if (!data.title || !amountEtb) return fail(req, res, 400, 'giftFields');
  const gift = await Gift.create({ ...data, amountEtb, image: cleanMedia(req.body?.image) });
  await announce(gift);
  res.json({ id: gift.id });
}));

adminGiftRoutes.put('/gifts/:id', ah(async (req, res) => {
  if (!validId(req.params.id)) return fail(req, res, 404, 'giftNotFound');
  const gift = await Gift.findById(req.params.id);
  if (!gift) return fail(req, res, 404, 'giftNotFound');
  const data = giftFields({ ...gift.toObject(), ...req.body });
  if (!data.title) return fail(req, res, 400, 'giftFields');
  if (req.body?.amountEtb !== undefined) {
    const amountEtb = amountOf(req.body.amountEtb);
    if (!amountEtb) return fail(req, res, 400, 'giftFields');
    if (amountEtb !== gift.amountEtb) {
      // the amount is fixed once someone claimed it (everyone must get the same gift)
      if (gift.claimCount > 0 || await GiftClaim.exists({ gift: gift._id })) return fail(req, res, 400, 'giftAmountLocked');
      gift.amountEtb = amountEtb;
    }
  }
  const before = gift.image?.url ? [gift.image.toObject()] : [];
  Object.assign(gift, data);
  if ('image' in (req.body || {})) gift.image = cleanMedia(req.body.image);
  await gift.save();
  if ('image' in (req.body || {})) await syncMedia(before, gift.image?.url ? [gift.image.toObject()] : []);
  await announce(gift);
  res.json({ ok: true });
}));

// Delete only while nobody claimed it; after that, switch it off (the ledger keeps pointing at it)
adminGiftRoutes.delete('/gifts/:id', ah(async (req, res) => {
  if (!validId(req.params.id)) return fail(req, res, 404, 'giftNotFound');
  const gift = await Gift.findById(req.params.id);
  if (!gift) return res.json({ ok: true });
  if (gift.claimCount > 0 || await GiftClaim.exists({ gift: gift._id })) return fail(req, res, 400, 'giftHasClaims');
  await syncMedia(gift.image?.url ? [gift.image.toObject()] : [], []);
  await Gift.deleteOne({ _id: gift._id });
  res.json({ ok: true });
}));
