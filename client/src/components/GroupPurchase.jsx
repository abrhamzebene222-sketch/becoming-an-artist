import { Link, useLocation } from 'react-router-dom';
import { etb, useAuth } from '../api.js';
import { useI18n } from '../i18n/index.jsx';
import ContentPayOptions from './ContentPayOptions.jsx';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';

/**
 * Buy a whole group (sub-group or major group): pay with tokens, by CBE/Telebirr receipt (from the minimum receipt amount),
 * or buy tokens first. The purchase covers the lessons the group has today; lessons added later are offered as "Add new lessons".
 */
export default function GroupPurchase({ group, credit = 0, onClose, onDone }) {
  const { t, loc } = useI18n();
  const { user } = useAuth();
  const location = useLocation();
  const price = group.groupPriceEtb ?? group.priceEtb ?? 0;

  return (
    <Modal labelledBy="gp-title" onClose={onClose} className="max-w-md">
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="eyebrow">{t('detail.buyGroup')}</span>
            <h2 id="gp-title" className="text-lg font-semibold mt-1 break-words">{loc(group, 'title')}</h2>
            <p className="text-2xl font-semibold mt-1 text-teal-soft">{etb(price)}</p>
            <p className="text-xs text-muted mt-1">{t('upgrade.coversToday')}</p>
          </div>
          <button type="button" data-autofocus aria-label={t('guard.cancel')} onClick={onClose} className="w-10 h-10 -m-1.5 grid place-items-center rounded-xl text-muted hover:text-strong shrink-0"><Icon name="x" /></button>
        </div>
        {!user ? (
          <Link to="/login" state={{ from: location.pathname }} className="btn-primary">{t('nav.signIn')}</Link>
        ) : (
          <ContentPayOptions purpose="group" categoryId={group.id} amount={price} credit={credit}
            redeem={{ type: 'group', id: group.id }} onDone={() => onDone?.()} />
        )}
      </div>
    </Modal>
  );
}
