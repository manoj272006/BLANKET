import { useCallback, useEffect, useState } from 'react';
import { Ban, ExternalLink, Eye, MessageCircleHeart, ShieldCheck, X } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import ConfirmationDialog from '../../components/ConfirmationDialog';
import GeoBadge from '../../components/GeoBadge';
import { listDeliveries, updateDeliveryStatus } from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatDateTime, getApiErrorMessage } from '../../utils/format';

export default function DeliveryManagement() {
  const toast = useToast();
  const [deliveries, setDeliveries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [viewTarget, setViewTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listDeliveries({ limit: 100 });
      setDeliveries(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const setStatus = async (id, status, note = '') => {
    setBusyId(id);
    try {
      await updateDeliveryStatus(id, { status, note });
      toast.success(
        status === 'Cancelled'
          ? 'Delivery cancelled and stock returned atomically to inventory!'
          : `Delivery marked as ${status}.`
      );
      setCancelTarget(null);
      setViewTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusyId('');
    }
  };

  return (
    <DashboardLayout title="Delivery Management" subtitle="Monitor shipments, inspect proof photos, and cancel mid-route to return stock.">
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="delivery_id"
          rows={deliveries}
          emptyTitle="No deliveries scheduled yet"
          emptyMessage="Deliveries are generated atomically when you allocate inventory to a shelter request."
          columns={[
            {
              key: 'shelter',
              label: 'Shelter',
              render: (r) => {
                const msgCount = Array.isArray(r.thank_you_messages) ? r.thank_you_messages.length : 0;
                return (
                  <div>
                    <p className="font-semibold text-ink-900">{r.shelter_name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-ink-500">
                      <span>{r.quantity} × {r.category}</span>
                      {r.delivery_proof_url && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" /> Proof
                        </span>
                      )}
                      {msgCount > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-ember-50 px-1.5 py-0.5 text-[10px] font-bold text-ember-700">
                          <MessageCircleHeart className="h-3 w-3" /> {msgCount}
                        </span>
                      )}
                    </div>
                  </div>
                );
              },
            },
            { key: 'pickup_address', label: 'Origin Hub', render: (r) => r.pickup_address || 'Central Winter Hub' },
            { key: 'volunteer_name', label: 'Volunteer', render: (r) => r.volunteer_name || 'Unassigned' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'updated_at', label: 'Updated', render: (r) => formatDate(r.updated_at) },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewTarget(r)}
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" /> Details
                  </button>
                  {['Scheduled', 'Assigned'].includes(r.status) && (
                    <button onClick={() => setStatus(r.delivery_id, 'In Transit')} disabled={busyId === r.delivery_id} className="btn-secondary px-2.5 py-1 text-xs">
                      In Transit
                    </button>
                  )}
                  {r.status === 'In Transit' && (
                    <button onClick={() => setStatus(r.delivery_id, 'Delivered')} disabled={busyId === r.delivery_id} className="btn-primary px-2.5 py-1 text-xs">
                      Mark Delivered
                    </button>
                  )}
                  {r.status === 'Delivered' && (
                    <button onClick={() => setStatus(r.delivery_id, 'Confirmed')} disabled={busyId === r.delivery_id} className="btn-accent px-2.5 py-1 text-xs">
                      Confirm Receipt
                    </button>
                  )}
                  {['Scheduled', 'Assigned', 'In Transit'].includes(r.status) && (
                    <button
                      type="button"
                      onClick={() => setCancelTarget(r)}
                      disabled={busyId === r.delivery_id}
                      className="btn-danger px-2.5 py-1 text-xs"
                    >
                      <Ban className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      {viewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4 backdrop-blur-sm"
          onClick={() => setViewTarget(null)}
        >
          <div className="card max-h-[90vh] w-full max-w-xl overflow-y-auto p-6 shadow-elevated" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-cream-200 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-forest-900">{viewTarget.shelter_name}</h3>
                  <StatusBadge status={viewTarget.status} />
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  {viewTarget.delivery_id} · {viewTarget.quantity} × {viewTarget.category} · From {viewTarget.pickup_address || 'Central Winter Hub'}
                </p>
              </div>
              <button type="button" onClick={() => setViewTarget(null)} className="rounded-lg p-1 text-ink-400 hover:bg-cream-100 hover:text-ink-900">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">Delivery Proof Photo</p>
              {viewTarget.delivery_proof_url ? (
                <div className="space-y-2">
                  <a
                    href={viewTarget.delivery_proof_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-cream-50"
                  >
                    <img src={viewTarget.delivery_proof_url} alt="Delivery proof" className="max-h-72 w-full object-contain" />
                    <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2.5 py-1 text-xs font-medium text-white">
                      <ExternalLink className="h-3 w-3" /> Open full size
                    </span>
                  </a>
                  <GeoBadge geo={viewTarget.delivery_proof_geo} label="Delivery GPS" />
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-cream-300 bg-cream-50 p-4 text-xs text-ink-500">
                  No delivery proof photo attached yet.
                </p>
              )}
            </div>

            <div className="mt-5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink-500">
                <MessageCircleHeart className="h-3.5 w-3.5 text-ember-500" /> Thank-You Messages
              </p>
              {(viewTarget.thank_you_messages || []).length === 0 ? (
                <p className="rounded-xl bg-cream-50 p-3 text-xs text-ink-500">No messages exchanged yet.</p>
              ) : (
                <div className="space-y-2">
                  {viewTarget.thank_you_messages.map((m) => (
                    <div key={m.message_id} className="rounded-xl bg-cream-50 p-3 text-xs">
                      <p className="font-bold text-forest-900">
                        {m.sender_role === 'DONOR' ? `Donor (${m.sender_name})` : m.shelter_name || m.sender_name}
                        <span className="ml-2 font-normal text-ink-400">{formatDateTime(m.created_at)}</span>
                      </p>
                      <p className="mt-1 text-ink-700">“{m.message}”</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(cancelTarget)}
        title="Cancel delivery & return stock?"
        message={`Cancel ${cancelTarget?.quantity} × ${cancelTarget?.category} to ${cancelTarget?.shelter_name}? Stock will be atomically returned to ${cancelTarget?.pickup_address || 'inventory'}, the volunteer task will be cancelled, and the shelter request will reopen.`}
        confirmLabel="Cancel & Return Stock"
        danger
        loading={Boolean(busyId)}
        onCancel={() => setCancelTarget(null)}
        onConfirm={() => setStatus(cancelTarget.delivery_id, 'Cancelled', 'Cancelled mid-route by coordinator; stock returned.')}
      />
    </DashboardLayout>
  );
}
