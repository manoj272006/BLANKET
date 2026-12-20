import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Boxes,
  CheckCircle2,
  ClipboardList,
  Clock,
  HeartHandshake,
  Home,
  Shirt,
  Truck,
  Users,
} from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatCard from '../../components/StatCard';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { getAdminDashboard } from '../../api/endpoints';
import { formatRelativeTime, getApiErrorMessage } from '../../utils/format';

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getAdminDashboard());
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const m = data?.metrics || {};
  const activity = data?.recent_activity || [];

  return (
    <DashboardLayout
      title="Coordinator Dashboard"
      subtitle="Live system overview powered by BlanketRun API & DynamoDB."
      actions={
        <Link to="/admin/analytics" className="btn-primary py-2">
          View Analytics
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner label="Loading dashboard metrics..." />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <StatCard label="Total Donations" value={m.total_donations} icon={HeartHandshake} tone="forest" />
            <StatCard label="Pending Donations" value={m.pending_donations} icon={Clock} tone="amber" />
            <StatCard label="Available Blankets" value={m.available_blankets} icon={Boxes} tone="forest" />
            <StatCard label="Available Jackets" value={m.available_jackets} icon={Shirt} tone="blue" />
            <StatCard label="Registered Shelters" value={m.registered_shelters} icon={Home} tone="ember" />
            <StatCard label="Registered Volunteers" value={m.registered_volunteers} icon={Users} tone="forest" />
            <StatCard label="Pending Requests" value={m.pending_requests} icon={ClipboardList} tone="amber" />
            <StatCard label="Active Deliveries" value={m.active_deliveries} icon={Truck} tone="blue" />
            <StatCard label="Completed Deliveries" value={m.completed_deliveries} icon={CheckCircle2} tone="ember" />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="card p-6 lg:col-span-7">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-ink-900">Recent Activity</h2>
                <Link to="/admin/activity" className="text-sm font-semibold text-forest-700 hover:underline">
                  Full audit log
                </Link>
              </div>
              {activity.length === 0 ? (
                <p className="text-sm text-ink-500">No activity recorded yet.</p>
              ) : (
                <ul className="divide-y divide-cream-200/70">
                  {activity.map((log) => (
                    <li key={log.log_id} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-900">{log.summary}</p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {log.actor_name} · {log.entity_type}
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-xs text-ink-400">
                        {formatRelativeTime(log.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card p-6 lg:col-span-5">
              <h2 className="mb-4 text-base font-bold text-ink-900">Quick Coordinator Actions</h2>
              <div className="space-y-2.5">
                {[
                  { to: '/admin/donations', label: 'Review Pending Donations', count: m.pending_donations },
                  { to: '/admin/requests', label: 'Allocate Shelter Requests', count: m.pending_requests },
                  { to: '/admin/inventory', label: 'Manage Central Inventory', count: m.total_available_inventory },
                  { to: '/admin/deliveries', label: 'Monitor Active Deliveries', count: m.active_deliveries },
                ].map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    className="flex items-center justify-between rounded-xl border border-cream-200 bg-cream-50 px-4 py-3 text-sm font-semibold text-ink-900 transition hover:border-forest-200 hover:bg-forest-50"
                  >
                    <span>{item.label}</span>
                    <StatusBadge status={String(item.count ?? 0)} />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
