import { useI18n } from '../i18n/index.jsx';

const TONE = {
  pending: 'bg-warn-bg text-warn', requested: 'bg-warn-bg text-warn', open: 'bg-warn-bg text-warn', new: 'bg-warn-bg text-warn',
  reviewing: 'bg-line text-mint',
  approved: 'bg-teal-active text-mint', paid: 'bg-teal-active text-mint', completed: 'bg-teal-active text-mint',
  planned: 'bg-teal-active text-mint', done: 'bg-teal-active text-mint', accepted: 'bg-teal-active text-mint',
  rejected: 'bg-danger-pill text-danger', declined: 'bg-danger-pill text-danger',
};

export default function StatusPill({ status }) {
  const { t } = useI18n();
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONE[status] || 'bg-line text-muted-soft'}`}>
      {t(`common.status.${status}`)}
    </span>
  );
}
