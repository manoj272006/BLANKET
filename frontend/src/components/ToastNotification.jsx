import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const STYLES = {
  success: { wrap: 'border-emerald-200 bg-white text-ink-900', icon: CheckCircle2, iconCls: 'text-emerald-600' },
  error: { wrap: 'border-rose-200 bg-white text-ink-900', icon: AlertCircle, iconCls: 'text-rose-600' },
  warning: { wrap: 'border-amber-200 bg-white text-ink-900', icon: AlertCircle, iconCls: 'text-amber-600' },
  info: { wrap: 'border-sky-200 bg-white text-ink-900', icon: Info, iconCls: 'text-sky-600' },
};

export default function ToastNotification({ toast, onDismiss }) {
  const cfg = STYLES[toast.type] || STYLES.info;
  const Icon = cfg.icon;

  return (
    <div className={`pointer-events-auto flex items-start gap-3 rounded-2xl border p-4 shadow-elevated ${cfg.wrap}`}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${cfg.iconCls}`} />
      <p className="flex-1 text-sm font-medium">{toast.message}</p>
      <button onClick={onDismiss} className="rounded-lg p-0.5 text-ink-400 hover:bg-cream-100 hover:text-ink-700">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
