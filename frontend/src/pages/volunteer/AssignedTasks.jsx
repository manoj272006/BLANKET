import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { listTasks } from '../../api/endpoints';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function AssignedTasks() {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listTasks({ mine: 'true', limit: 100 });
      setTasks(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <DashboardLayout title="Assigned & Completed Tasks" subtitle="Update pickup and delivery progress for your claimed runs.">
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="task_id"
          rows={tasks}
          emptyTitle="You have not claimed any tasks yet"
          emptyMessage="Visit Available Tasks to claim your first winter aid delivery."
          emptyAction={
            <Link to="/volunteer/available" className="btn-primary">
              Browse Available Tasks
            </Link>
          }
          columns={[
            {
              key: 'title',
              label: 'Task',
              render: (r) => (
                <Link to={`/volunteer/tasks/${r.task_id}`} className="font-semibold text-forest-700 hover:underline">
                  {r.title}
                </Link>
              ),
            },
            { key: 'task_type', label: 'Type' },
            { key: 'dropoff_address', label: 'Destination', cellClassName: 'max-w-[200px] truncate' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'updated_at', label: 'Updated', render: (r) => formatDate(r.updated_at) },
            {
              key: 'manage',
              label: '',
              render: (r) => (
                <Link to={`/volunteer/tasks/${r.task_id}`} className="text-xs font-semibold text-forest-700 hover:underline">
                  Update →
                </Link>
              ),
            },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
