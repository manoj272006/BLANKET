import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Truck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatCard from '../../components/StatCard';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { claimTask, listTasks } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/format';

export default function VolunteerDashboard() {
  const toast = useToast();
  const [available, setAvailable] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [claimingId, setClaimingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [availRes, mineRes] = await Promise.all([
        listTasks({ status: 'Available', limit: 50 }),
        listTasks({ mine: 'true', limit: 50 }),
      ]);
      setAvailable(availRes.data || []);
      setMine(mineRes.data || []);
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
      toast.success('Task claimed! Check "Assigned Tasks" to update progress.');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
      await load();
    } finally {
      setClaimingId('');
    }
  };

  const activeCount = mine.filter((t) => ['Assigned', 'In Progress', 'Collected'].includes(t.status)).length;
  const completedCount = mine.filter((t) => t.status === 'Delivered').length;

  const columns = [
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
    { key: 'quantity', label: 'Items', render: (r) => `${r.quantity} ${r.category}` },
    { key: 'dropoff_address', label: 'Destination', cellClassName: 'max-w-[200px] truncate' },
    {
      key: 'action',
      label: '',
      render: (r) => (
        <button
          onClick={() => handleClaim(r.task_id)}
          disabled={claimingId === r.task_id}
          className="btn-accent px-3.5 py-1.5 text-xs"
        >
          {claimingId === r.task_id ? 'Claiming...' : 'Claim Task'}
        </button>
      ),
    },
  ];

  return (
    <DashboardLayout
      title="Volunteer Dashboard"
      subtitle="Claim open winter relief runs and keep deliveries moving."
      actions={
        <Link to="/volunteer/available" className="btn-primary py-2">
          Browse Tasks
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading volunteer tasks..." />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Available Tasks" value={available.length} icon={ClipboardList} tone="forest" />
            <StatCard label="My Active Tasks" value={activeCount} icon={Truck} tone="blue" />
            <StatCard label="Completed Runs" value={completedCount} icon={CheckCircle2} tone="ember" />
          </div>

          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-ink-900">Open Tasks Ready to Claim</h2>
              <Link to="/volunteer/available" className="text-sm font-semibold text-forest-700 hover:underline">
                View all
              </Link>
            </div>
            <DataTable
              columns={columns}
              rows={available.slice(0, 5)}
              rowKey="task_id"
              emptyTitle="All caught up!"
              emptyMessage="No open tasks are waiting right now. Check back soon."
            />
          </section>

          {mine.length > 0 && (
            <section>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-bold text-ink-900">My Recent Tasks</h2>
                <Link to="/volunteer/assigned" className="text-sm font-semibold text-forest-700 hover:underline">
                  Manage all
                </Link>
              </div>
              <DataTable
                rowKey="task_id"
                rows={mine.slice(0, 4)}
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
                  { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                ]}
              />
            </section>
          )}
        </div>
      )}
    </DashboardLayout>
  );
}
