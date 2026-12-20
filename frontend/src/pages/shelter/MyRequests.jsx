import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { listSupplyRequests } from '../../api/endpoints';
import { REQUEST_STATUS_OPTIONS } from '../../constants/domain';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function MyRequests() {
  const [requests, setRequests] = useState([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listSupplyRequests({ status: status || undefined, limit: 100 });
      setRequests(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [status]);

  return (
    <DashboardLayout
      title="My Requests"
      subtitle="Monitor every supply request and allocation status."
      actions={
        <Link to="/shelter/request" className="btn-accent py-2 text-xs sm:text-sm">
          <PlusCircle className="h-4 w-4" /> New Request
        </Link>
      }
    >
      <div className="mb-4">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="input-field max-w-xs">
          <option value="">All Statuses</option>
          {REQUEST_STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {error && <div className="mb-4"><ErrorMessage message={error} onRetry={load} /></div>}
      {loading ? (
        <LoadingSpinner />
      ) : (
        <DataTable
          rowKey="request_id"
          rows={requests}
          emptyTitle="No requests found"
          emptyMessage="Submit a supply request to receive winter essentials from BlanketRun."
          columns={[
            { key: 'request_id', label: 'ID', render: (r) => <code className="text-xs text-ink-500">{r.request_id}</code> },
            { key: 'category', label: 'Category', render: (r) => <span className="font-semibold text-ink-900">{r.category}</span> },
            { key: 'qty', label: 'Fulfilled / Requested', render: (r) => <span className="font-semibold">{r.fulfilled_quantity || 0} / {r.quantity}</span> },
            { key: 'urgency', label: 'Urgency', render: (r) => <StatusBadge status={r.urgency} /> },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'created_at', label: 'Created', render: (r) => formatDate(r.created_at) },
            {
              key: 'view',
              label: '',
              render: (r) => (
                <Link to={`/shelter/requests/${r.request_id}`} className="text-xs font-semibold text-forest-700 hover:underline">
                  Details →
                </Link>
              ),
            },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
