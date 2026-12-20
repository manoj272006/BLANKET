import EmptyState from './EmptyState';

export default function DataTable({
  columns,
  rows,
  rowKey = 'id',
  emptyTitle = 'No records found',
  emptyMessage = 'Items will appear here once they are created.',
  emptyAction,
}) {
  if (!rows || rows.length === 0) {
    return (
      <div className="card p-6">
        <EmptyState title={emptyTitle} message={emptyMessage} action={emptyAction} />
      </div>
    );
  }

  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-cream-200 text-left text-sm">
          <thead className="bg-cream-50">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`whitespace-nowrap px-5 py-3.5 text-xs font-semibold uppercase tracking-wider text-ink-500 ${col.className || ''}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-cream-200/70 bg-white">
            {rows.map((row, idx) => (
              <tr key={row[rowKey] || idx} className="transition hover:bg-cream-50/70">
                {columns.map((col) => (
                  <td key={col.key} className={`px-5 py-3.5 text-ink-700 ${col.cellClassName || ''}`}>
                    {col.render ? col.render(row) : row[col.key] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
