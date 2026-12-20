import { useCallback, useEffect, useState } from 'react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { getAdminUsers, updateAdminUser } from '../../api/endpoints';
import { ROLE_LABELS } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function UserManagement() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getAdminUsers({ role: roleFilter || undefined, limit: 100 });
      setUsers(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [roleFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleStatus = async (u) => {
    const next = u.status === 'Active' ? 'Disabled' : 'Active';
    setBusyId(u.user_id);
    try {
      await updateAdminUser(u.user_id, { status: next });
      toast.success(`${u.name} marked as ${next}.`);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardLayout title="User Management" subtitle="Manage donors, volunteers, shelters, and coordinators.">
      <div className="mb-4">
        <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="input-field w-56">
          <option value="">All Roles</option>
          <option value="DONOR">Donors</option>
          <option value="VOLUNTEER">Volunteers</option>
          <option value="SHELTER">Shelters</option>
          <option value="ADMIN">Coordinators</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="user_id"
          rows={users}
          emptyTitle="No users found"
          columns={[
            {
              key: 'name',
              label: 'User',
              render: (r) => (
                <div>
                  <p className="font-semibold text-ink-900">{r.name}</p>
                  <p className="text-xs text-ink-500">{r.email}</p>
                </div>
              ),
            },
            { key: 'role', label: 'Role', render: (r) => <span className="font-semibold text-forest-700">{ROLE_LABELS[r.role] || r.role}</span> },
            { key: 'city', label: 'City', render: (r) => r.city || '—' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'created_at', label: 'Joined', render: (r) => formatDate(r.created_at) },
            {
              key: 'action',
              label: '',
              render: (r) =>
                r.role !== 'ADMIN' ? (
                  <button
                    onClick={() => toggleStatus(r)}
                    disabled={busyId === r.user_id}
                    className={r.status === 'Active' ? 'btn-secondary px-3 py-1 text-xs' : 'btn-primary px-3 py-1 text-xs'}
                  >
                    {r.status === 'Active' ? 'Disable' : 'Activate'}
                  </button>
                ) : null,
            },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
