const TONE_MAP = {
  forest: 'bg-forest-50 text-forest-700',
  ember: 'bg-ember-50 text-ember-600',
  blue: 'bg-sky-50 text-sky-700',
  rose: 'bg-rose-50 text-rose-700',
  amber: 'bg-amber-50 text-amber-700',
};

export default function StatCard({ label, value, icon: Icon, hint, tone = 'forest' }) {
  return (
    <div className="card p-5 transition hover:border-forest-200 hover:shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-500">{label}</p>
          <p className="mt-2 text-3xl font-extrabold tracking-tight text-ink-900">{value ?? 0}</p>
          {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
        </div>
        {Icon && (
          <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${TONE_MAP[tone] || TONE_MAP.forest}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
