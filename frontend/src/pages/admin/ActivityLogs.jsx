import { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { getAdminActivity } from '../../api/endpoints';
import { formatDateTime, getApiErrorMessage } from '../../utils/format';

export default function ActivityLogs() {
  const [logs, setLogs] = useState([]);
  const [entityType, setEntityType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getAdminActivity({ entity_type: entityType || undefined, limit: 100 });
      setLogs(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [entityType]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <DashboardLayout title="Activity & Audit Logs" subtitle="Immutable log of important state changes across BlanketRun.">
      <div className="mb-4">
        <select value={entityType} onChange={(e) => setEntityType(e.target.value)} className="input-field w-56">
          <option value="">All Entities</option>
          <option value="Donation">Donations</option>
          <option value="Inventory">Inventory</option>
          <option value="SupplyRequest">Supply Requests</option>
          <option value="VolunteerTask">Volunteer Tasks</option>
          <option value="Delivery">Deliveries</option>
          <option value="Shelter">Shelters</option>
          <option value="User">Users</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="log_id"
          rows={logs}
          emptyTitle="No activity logs yet"
          columns={[
            { key: 'created_at', label: 'Timestamp', render: (r) => <span className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</span> },
            { key: 'actor', label: 'Actor', render: (r) => <div><p className="font-semibold text-ink-900">{r.actor_name}</p><p className="text-xs text-ink-500">{r.actor_role}</p></div> },
            { key: 'entity_type', label: 'Entity', render: (r) => <StatusBadge status={r.entity_type} /> },
            { key: 'summary', label: 'Summary' },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
