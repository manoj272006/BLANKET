import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { claimTask, listTasks } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/format';

export default function AvailableTasks() {
  const toast = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claimingId, setClaimingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listTasks({ status: 'Available', limit: 100 });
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

  const handleClaim = async (taskId) => {
    setClaimingId(taskId);
    try {
      await claimTask(taskId);
      toast.success('Task assigned to you! Safe travels.');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
      await load();
    } finally {
      setClaimingId('');
    }
  };

  return (
    <DashboardLayout
      title="Available Tasks"
      subtitle="Claim pickup or delivery runs safely—each task can only be claimed once."
    >
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="task_id"
          rows={tasks}
          emptyTitle="No open tasks available"
          emptyMessage="New pickup and delivery tasks appear automatically when donations or allocations are approved."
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
            { key: 'pickup_address', label: 'Pickup', cellClassName: 'max-w-[180px] truncate' },
            { key: 'dropoff_address', label: 'Dropoff', cellClassName: 'max-w-[180px] truncate' },
            { key: 'quantity', label: 'Quantity', render: (r) => `${r.quantity} ${r.category}` },
            {
              key: 'claim',
              label: '',
              render: (r) => (
                <button
                  onClick={() => handleClaim(r.task_id)}
                  disabled={claimingId === r.task_id}
                  className="btn-accent px-3.5 py-1.5 text-xs"
                >
                  {claimingId === r.task_id ? 'Claiming...' : 'Claim'}
                </button>
              ),
            },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
