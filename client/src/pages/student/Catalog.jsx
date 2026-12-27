import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi, useAuth, etb } from '../../api.js';
import { useI18n } from '../../i18n/index.jsx';
import CourseCard from '../../components/CourseCard.jsx';
import GroupSlideshow from '../../components/GroupSlideshow.jsx';
import PromoBoard from '../../components/PromoBoard.jsx';
import GroupPurchase from '../../components/GroupPurchase.jsx';
import UpgradePurchase from '../../components/UpgradePurchase.jsx';
import TokenBalanceCard from '../../components/TokenBalanceCard.jsx';
import useTelegramShare from '../../components/TelegramShare.jsx';
import Icon from '../../components/Icon.jsx';
import ArtButtons from '../../components/ArtButtons.jsx';
import { FreeChip } from '../../components/PriceChip.jsx';
import { LessonRow } from '../../components/SearchHits.jsx';
import useSearch from '../../lib/useSearch.js';
import { KIDS_SLUG } from '../../lib/useKidsTheme.js';
import { CatalogSkeleton } from '../../components/Skeleton.jsx';

export default function Catalog() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const catalog = useApi(`/catalog?q=${encodeURIComponent(q)}`);
  const lessonSearch = useSearch(q, { courses: 1, lessons: 12, debounce: 0 }); // lessons that match (the tree shows the courses)

  // The box keeps its own text; the address (?q=) is updated after a short pause so every key does not reload the list
  const [text, setText] = useState(q);
  const pushed = useRef(q);
  const timer = useRef(null);
  useEffect(() => { if (q !== pushed.current) { pushed.current = q; setText(q); } }, [q]); // changed from outside (menu search box)
  useEffect(() => () => clearTimeout(timer.current), []);
  const onType = (value) => {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { pushed.current = value; setParams(value ? { q: value } : {}, { replace: true }); }, 250);
  };
  const promos = useApi('/promos');
  const summary = useApi(user ? '/me/summary' : null, [user?.id]);
  const share = useTelegramShare();
  const [buying, setBuying] = useState(null);
  const [upgrading, setUpgrading] = useState(null);   // { type: 'group', id } — "Add new lessons" to a group already bought
  
  // የትኞቹ ሜጀር ግሩፖች እንደተከፈቱ (expanded) ለመቆጣጠር
  const [expandedGroups, setExpandedGroups] = useState(new Set());

  const toggleGroup = (id) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // While searching, open every group so the matching courses are visible (you can still close them by hand)
  useEffect(() => {
    if (q.trim() && catalog.data) setExpandedGroups(new Set(catalog.data.map((g) => g.id)));
  }, [q, catalog.data]);

  const subscribed = !!summary.data?.subscription;
  const ownedIds = new Set(summary.data?.enrolled?.map((c) => c.id));
  const ownedGroups = new Set(summary.data?.unlockedGroups || []);
  const credit = summary.data?.creditEtb || 0;
  // groups this student bought whose newer lessons are still locked for them → "＋ N new lessons" instead of "Unlocked"
  const upgrades = new Map((summary.data?.upgrades || []).filter((u) => u.type === 'group').map((u) => [u.id, u]));
  const boards = promos.data?.boards || {};
  const groups = catalog.data || [];

  const board = (n) => (
    <PromoBoard key={`board-${n}`} board={n} items={boards[n] || []} telegram={promos.data?.telegram} onShare={share.start} />
  );
  const ctx = { ownedIds, ownedGroups, subscribed, onBuy: setBuying, upgrades, onUpgrade: (u) => setUpgrading(u), openSignal: q.trim() };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">{t('catalog.title')}</h1>
          <p className="text-muted mt-1">{t('catalog.subtitle')}</p>
        </div>
        <label className="label w-full sm:w-80">{t('catalog.filter')}
          <input type="search" className="input" value={text} placeholder={t('catalog.filterPlaceholder')}
            onChange={(e) => onType(e.target.value)} />
        </label>
      </div>
      {user === null && (
        <p className="rounded-xl bg-teal-active/60 border border-line p-4 text-sm text-mint">
          {t('catalog.guestBanner')} <Link to="/login" state={{ from: '/catalog' }} className="font-semibold">{t('nav.signIn')}</Link>
        </p>
      )}
      {user && <TokenBalanceCard balance={summary.data ? credit : null} className="sm:max-w-md" />}
      {!q && <ArtButtons className="sm:max-w-md" />}
      {lessonSearch.active && lessonSearch.data?.lessons.length > 0 && (
        <section className="card p-4 flex flex-col gap-2" aria-labelledby="lesson-hits">
          <h2 id="lesson-hits" className="text-lg font-semibold">{t('search.lessonsFor', { q: q.trim() })}</h2>
          <div className="grid sm:grid-cols-2 gap-1">
            {lessonSearch.data.lessons.map((l) => <LessonRow key={l.id} hit={l} />)}
          </div>
          {lessonSearch.data.lessonTotal > lessonSearch.data.lessons.length && (
            <p className="text-xs text-muted">{t('search.moreLessons', { n: lessonSearch.data.lessonTotal - lessonSearch.data.lessons.length })}</p>
          )}
        </section>
      )}
      {catalog.data?.length === 0 && (
        <p className="text-muted">{t('catalog.noMatch', { q })} {user && <Link to="/request">{t('catalog.requestIt')}</Link>}</p>
      )}

      {!catalog.data && !catalog.error && <CatalogSkeleton />}

      {groups.map((cat, i) => {
        const isExpanded = expandedGroups.has(cat.id);
        const hasSubChildren = cat.children && cat.children.length > 0;
        const hasOwnCourses = cat.ownCourses && cat.ownCourses.length > 0;
        const hasContent = hasSubChildren || hasOwnCourses;
        const kids = cat.slug === KIDS_SLUG;            // Young Artists Club → its own colourful look
        const kctx = kids ? { ...ctx, kids: true } : ctx;

        return (
          <Fragment key={cat.id}>
            <section id={cat.slug} className={`flex flex-col gap-4 scroll-mt-6 ${kids ? 'theme-kids' : ''}`}>
              {/* ሜጀር ግሩፕ ባነር - አሮይቷን እና ኤክስፓንድ ሎጂኩን የያዘ */}
              <GroupSlideshow 
                group={cat} 
                index={i} 
                expanded={isExpanded} 
                onToggle={() => toggleGroup(cat.id)}
                kids={kids}
              >
                <GroupBadge node={cat} {...kctx} />
              </GroupSlideshow>

              {/* ሲከፈት ብቻ ከስሩ የሚዘረጉ ኮርሶች እና ንዑስ ግሩፖች */}
              {isExpanded && hasContent && (
                <div className={kids ? 'kids-panel kids-stagger flex flex-col gap-4' : 'flex flex-col gap-4 pl-2 sm:pl-4 pt-2'}>
                  {hasOwnCourses && (
                    <div className={`grid sm:grid-cols-2 xl:grid-cols-4 gap-4 ${kids ? 'kids-rainbow kids-pop-in' : ''}`}>
                      {cat.ownCourses.map((c) => (
                        <CourseCard key={c.id} kids={kids} course={c} free={!!cat.isFree} owned={ctx.subscribed || ownedGroups.has(cat.id) || ctx.ownedIds.has(c.id)} />
                      ))}
                    </div>
                  )}
                  {hasSubChildren && (
                    <div className={`flex flex-col gap-3 ${kids ? 'kids-rainbow kids-pop-in' : ''}`}>
                      {cat.children.map((ch) => (
                        <SubGroup 
                          key={ch.id} 
                          node={ch} 
                          depth={1} 
                          {...kctx} 
                          freeAbove={!!cat.isFree}
                          ownedGroups={ownedGroups.has(cat.id) ? new Set([...ownedGroups, ch.id]) : ownedGroups} 
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
            {!q && i < 3 && board(i + 1)}
          </Fragment>
        );
      })}

      {!q && catalog.data && [1, 2, 3].filter((n) => n > groups.length).map(board)}

      {buying && (
        <GroupPurchase group={buying} credit={credit} onClose={() => setBuying(null)} onDone={() => { summary.reload(); }} />
      )}
      {upgrading && (
        <UpgradePurchase target={{ type: upgrading.type, id: upgrading.id }} credit={credit}
          onClose={() => setUpgrading(null)} onDone={() => { summary.reload(); }} />
      )}
      {share.modal}
    </div>
  );
}

/**
 * Small status / price pill for a group.
 *  - free group (or inside a free group) → just "Free", never a price
 *  - owned → small "Unlocked" pill
 *  - otherwise a compact, quiet "Buy the whole group · 75 ETB" pill (it never grows into a big button)
 */
function GroupBadge({ node, ownedGroups, subscribed, onBuy, freeAbove, upgrades, onUpgrade }) {
  const { t } = useI18n();
  if (node.isFree || freeAbove) return <FreeChip>{t('common.free')}</FreeChip>;
  const up = upgrades?.get(node.id);
  if (up) {
    return (
      <button type="button" onClick={() => onUpgrade(up)}
        className="inline-flex items-center gap-1 rounded-full border border-teal bg-teal-active/70 hover:bg-teal-active text-mint px-2.5 py-1 min-h-7 text-[11px] leading-4 font-semibold whitespace-nowrap shrink-0 transition-colors">
        <Icon name="plus" size={11} />{t('upgrade.pill', { n: up.count })} · {etb(up.totalEtb)}
      </button>
    );
  }
  if (ownedGroups.has(node.id) || subscribed) return <span className="inline-flex items-center rounded-full bg-teal-active/70 text-mint px-2 py-0.5 text-[11px] leading-4 font-semibold whitespace-nowrap shrink-0">✓ {t('detail.unlocked')}</span>;
  if (!node.groupPriceEtb) return null;
  return (
    <button type="button" onClick={() => onBuy(node)}
      className="inline-flex items-center gap-1 rounded-full border border-teal/50 bg-ink/80 hover:border-teal hover:text-mint px-2.5 py-1 min-h-7 text-[11px] leading-4 font-medium text-teal-soft whitespace-nowrap shrink-0 transition-colors">
      <Icon name="lock" size={11} />{t('detail.buyGroup')} · {etb(node.groupPriceEtb)}
    </button>
  );
}

/** ሪኩርሲቭ ንዑስ ግሩፕ ኮምፖነንት - በውስጡ ሌላ ንዑስ ግሩፕ ወይም ኮርስ ሲኖረው አሮ በመንካት እየከፈተ ይሄዳል */
function SubGroup({ node, depth, ...ctx }) {
  const { t, loc } = useI18n();
  const [open, setOpen] = useState(!!ctx.openSignal);
  useEffect(() => { if (ctx.openSignal) setOpen(true); }, [ctx.openSignal]); // searching → show what matched
  const id = `sg-${node.id}`;
  
  const hasSubChildren = node.children && node.children.length > 0;
  const hasOwnCourses = node.ownCourses && node.ownCourses.length > 0;

  const kids = !!ctx.kids;
  const freeHere = !!(ctx.freeAbove || node.isFree);   // this group, or a group above it, is free
  return (
    <section className={kids ? 'kids-card' : 'rounded-xl border border-line bg-ink-panel/40'} aria-labelledby={`${id}-h`}>
      {/* Title first. The title keeps at least 14rem; if the price pill does not fit beside it, the pill drops to its own row below. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 p-3 sm:p-4">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={id}
          className="flex items-center gap-2 text-left flex-1 basis-[14rem] min-w-0 min-h-11 hover:text-mint transition-colors">
          {kids ? (
            <span className={`w-9 h-9 rounded-full grid place-items-center shrink-0 bg-[rgb(var(--k))] text-[#2A1458] transition-transform duration-300 ${open ? 'rotate-90' : ''}`}>
              <Icon name="chevronRight" size={18} />
            </span>
          ) : (
            <Icon name={open ? 'chevronDown' : 'chevronRight'} size={18} className="text-teal-soft shrink-0" />
          )}
          <span className="min-w-0">
            <span id={`${id}-h`} className={`block font-semibold line-clamp-2 break-words ${kids ? 'font-kids text-lg' : ''}`}>{loc(node, 'title')}</span>
            <span className="block text-xs text-muted">
              {t('explorer.courses', { n: node.courses?.length || node.ownCourses?.length || 0 })}
              {hasSubChildren ? ` · ${t('explorer.subgroups', { n: node.children.length })}` : ''}
            </span>
          </span>
        </button>
        <div className="min-w-0 max-w-full pl-7 sm:pl-0"><GroupBadge node={node} {...ctx} /></div>
      </div>
      
      {open && (
        <div id={id} className={`px-3 sm:px-4 pb-4 flex flex-col gap-4 border-t pt-3 ${kids ? 'border-[rgb(var(--k)/0.35)] kids-stagger' : 'border-line/50'}`}>
          {loc(node, 'description') && <p className="text-sm text-muted-soft">{loc(node, 'description')}</p>}
          
          {hasOwnCourses && (
            <div className={`grid sm:grid-cols-2 xl:grid-cols-4 gap-4 ${kids ? 'kids-rainbow kids-pop-in' : ''}`}>
              {node.ownCourses.map((c) => (
                <CourseCard key={c.id} kids={kids} course={c} free={freeHere} owned={ctx.subscribed || ctx.ownedGroups.has(node.id) || ctx.ownedIds.has(c.id)} />
              ))}
            </div>
          )}

          {hasSubChildren && (
            <div className={`flex flex-col gap-3 pl-3 sm:pl-5 border-l ${kids ? 'border-[rgb(var(--k)/0.4)] kids-rainbow kids-pop-in' : 'border-line/40'}`}>
              {node.children.map((childSub) => (
                <SubGroup 
                  key={childSub.id} 
                  node={childSub} 
                  depth={depth + 1} 
                  {...ctx} 
                  freeAbove={freeHere}
                  ownedGroups={ctx.ownedGroups.has(node.id) ? new Set([...ctx.ownedGroups, childSub.id]) : ctx.ownedGroups} 
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}