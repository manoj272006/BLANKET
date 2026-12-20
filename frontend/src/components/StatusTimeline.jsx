import { Check } from 'lucide-react';

export default function StatusTimeline({ steps, currentStatus }) {
  if (currentStatus === 'Rejected' || currentStatus === 'Cancelled') {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-800">
        This item is marked as <span className="underline">{currentStatus}</span>.
      </div>
    );
  }

  const currentIdx = steps.indexOf(currentStatus);

  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-[540px] items-center justify-between gap-2">
        {steps.map((step, idx) => {
          const done = currentIdx >= 0 && idx < currentIdx;
          const active = idx === currentIdx;
          return (
            <div key={step} className="flex flex-1 items-center last:flex-none">
              <div className="flex flex-col items-center gap-1.5">
                <div
                  className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold transition ${
                    done
                      ? 'border-forest-700 bg-forest-700 text-white'
                      : active
                      ? 'border-ember-500 bg-ember-500 text-white ring-4 ring-ember-100'
                      : 'border-cream-300 bg-white text-ink-400'
                  }`}
                >
                  {done ? <Check className="h-4 w-4" /> : idx + 1}
                </div>
                <span
                  className={`whitespace-nowrap text-[11px] font-semibold ${
                    active ? 'text-ember-600' : done ? 'text-forest-700' : 'text-ink-400'
                  }`}
                >
                  {step}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <div className={`mx-2 mb-5 h-0.5 flex-1 ${idx < currentIdx ? 'bg-forest-700' : 'bg-cream-300'}`} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
