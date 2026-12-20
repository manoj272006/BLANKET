import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Clock, PlusCircle, Truck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatCard from '../../components/StatCard';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { listDeliveries, listSupplyRequests, updateDeliveryStatus } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function ShelterDashboard() {
  const { shelter } = useAuth();
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [reqRes, dlvRes] = await Promise.all([
        listSupplyRequests({ limit: 50 }),
        listDeliveries({ limit: 50 }),
      ]);
      setRequests(reqRes.data || []);
      setDeliveries(dlvRes.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleConfirm = async (deliveryId) => {
    setConfirmingId(deliveryId);
    try {
      await updateDeliveryStatus(deliveryId, { status: 'Confirmed', note: 'Supplies received and verified by shelter.' });
      toast.success('Delivery confirmed! Inventory ledger updated.');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setConfirmingId(null);
    }
  };

  const pendingReq = requests.filter((r) => r.status === 'Pending').length;
  const fulfilledReq = requests.filter((r) => r.status === 'Fulfilled').length;
  const awaitingConfirm = deliveries.filter((d) => d.status === 'Delivered');

  return (
    <DashboardLayout
      title={shelter?.name || 'Shelter Dashboard'}
      subtitle="Submit supply requests, track allocations, and confirm received winter aid."
      actions={
        <Link to="/shelter/request" className="btn-accent py-2 text-xs sm:text-sm">
          <PlusCircle className="h-4 w-4" /> Request Supplies
        </Link>
      }
    >
      {!shelter && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Please complete your <Link to="/shelter/profile" className="font-bold underline">Shelter Profile</Link> before submitting supply requests.
        </div>
      )}

      {error && <div className="mb-5"><ErrorMessage message={error} onRetry={load} /></div>}

      {loading ? (
        <LoadingSpinner label="Loading shelter workspace..." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Total Requests" value={requests.length} icon={ClipboardList} tone="forest" />
            <StatCard label="Pending Review" value={pendingReq} icon={Clock} tone="amber" />
            <StatCard label="Incoming / Delivered" value={deliveries.filter((d) => d.status !== 'Confirmed' && d.status !== 'Cancelled').length} icon={Truck} tone="blue" />
            <StatCard label="Fulfilled Requests" value={fulfilledReq} icon={CheckCircle2} tone="ember" />
          </div>

          {awaitingConfirm.length > 0 && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <h2 className="text-sm font-bold text-emerald-900">Deliveries Awaiting Your Confirmation</h2>
              <div className="mt-3 space-y-2.5">
                {awaitingConfirm.map((d) => (
                  <div key={d.delivery_id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-4 shadow-sm">
                    <div>
                      <p className="text-sm font-bold text-ink-900">{d.quantity} × {d.category}</p>
                      <p className="text-xs text-ink-500">Delivery {d.delivery_id} · Volunteer: {d.volunteer_name || 'Assigned'}</p>
                    </div>
                    <button
                      onClick={() => handleConfirm(d.delivery_id)}
                      disabled={confirmingId === d.delivery_id}
                      className="btn-primary py-2 text-xs"
                    >
                      {confirmingId === d.delivery_id ? 'Confirming...' : 'Confirm Received'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-ink-900">Recent Supply Requests</h2>
              <Link to="/shelter/requests" className="text-sm font-semibold text-forest-700 hover:underline">
                View all
              </Link>
            </div>
            <DataTable
              rowKey="request_id"
              rows={requests.slice(0, 6)}
              emptyTitle="No requests yet"
              emptyMessage="Request blankets, jackets, or other essentials whenever your shelter needs winter stock."
              emptyAction={shelter ? <Link to="/shelter/request" className="btn-primary">Create Supply Request</Link> : null}
              columns={[
                { key: 'category', label: 'Category', render: (r) => <span className="font-semibold text-ink-900">{r.category}</span> },
                { key: 'progress', label: 'Fulfilled / Qty', render: (r) => <span className="font-semibold">{r.fulfilled_quantity || 0} / {r.quantity}</span> },
                { key: 'urgency', label: 'Urgency', render: (r) => <StatusBadge status={r.urgency} /> },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'created_at', label: 'Requested', render: (r) => formatDate(r.created_at) },
                {
                  key: 'view',
                  label: '',
                  render: (r) => (
                    <Link to={`/shelter/requests/${r.request_id}`} className="text-xs font-semibold text-forest-700 hover:underline">
                      Track →
                    </Link>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
