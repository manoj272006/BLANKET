const STYLES = {
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Approved: 'bg-sky-50 text-sky-800 border-sky-200',
  'Pickup Assigned': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  Collected: 'bg-teal-50 text-teal-800 border-teal-200',
  'In Inventory': 'bg-forest-50 text-forest-700 border-forest-200',
  Allocated: 'bg-purple-50 text-purple-800 border-purple-200',
  Delivered: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Confirmed: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  Rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  Cancelled: 'bg-stone-100 text-stone-700 border-stone-200',
  'Partially Fulfilled': 'bg-orange-50 text-orange-800 border-orange-200',
  Fulfilled: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Available: 'bg-forest-50 text-forest-700 border-forest-200',
  Assigned: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'In Progress': 'bg-sky-50 text-sky-800 border-sky-200',
  'In Transit': 'bg-sky-50 text-sky-800 border-sky-200',
  Scheduled: 'bg-amber-50 text-amber-800 border-amber-200',
  Active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  Disabled: 'bg-rose-50 text-rose-800 border-rose-200',
  Low: 'bg-stone-100 text-stone-700 border-stone-200',
  Medium: 'bg-amber-50 text-amber-800 border-amber-200',
  High: 'bg-orange-50 text-orange-800 border-orange-200',
  Critical: 'bg-rose-50 text-rose-800 border-rose-200',
};

export default function StatusBadge({ status }) {
  const style = STYLES[status] || 'bg-cream-100 text-ink-700 border-cream-300';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      {status || 'Unknown'}
    </span>
  );
}
