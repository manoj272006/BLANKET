import { useCallback, useEffect, useState } from 'react';
import { Calendar, ExternalLink, Eye, Image as ImageIcon, Mail, MapPin, Phone, X } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import ConfirmationDialog from '../../components/ConfirmationDialog';
import GeoBadge from '../../components/GeoBadge';
import { listDonations, updateDonationStatus } from '../../api/endpoints';
import { COLLECTION_HUBS, DONATION_STATUS_OPTIONS } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDate, formatDateTime, getApiErrorMessage } from '../../utils/format';

export default function DonationManagement() {
  const toast = useToast();
  const [donations, setDonations] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewHub, setReviewHub] = useState(COLLECTION_HUBS[0]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listDonations({ status: statusFilter || undefined, limit: 100 });
      setDonations(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const openReview = (donation) => {
    setReviewTarget(donation);
    setReviewNote(donation?.admin_note || '');
    setReviewHub(COLLECTION_HUBS[0]);
  };

  const transition = async (donationId, newStatus, note = '', warehouseLocation = '') => {
    setBusyId(donationId);
    try {
      const payload = { status: newStatus, note };
      if (newStatus === 'In Inventory' && warehouseLocation) {
        payload.warehouse_location = warehouseLocation;
      }
      await updateDonationStatus(donationId, payload);
      toast.success(`Donation updated to ${newStatus}.`);
      setReviewTarget(null);
      setReviewNote('');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusyId('');
      setRejectTarget(null);
    }
  };

  return (
    <DashboardLayout title="Donation Management" subtitle="Review submissions, assign pickups, and move items into inventory.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field w-56"
        >
          <option value="">All Statuses</option>
          {DONATION_STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="donation_id"
          rows={donations}
          emptyTitle="No donations matching filter"
          emptyMessage="Submissions from donors will appear here."
          columns={[
            {
              key: 'item',
              label: 'Donation',
              render: (r) => {
                const thumb = r.image_urls?.[0];
                return (
                  <div className="flex items-center gap-3">
                    {thumb ? (
                      <button
                        type="button"
                        onClick={() => openReview(r)}
                        title="Review uploaded photo"
                        className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-cream-300 bg-cream-50 transition hover:ring-2 hover:ring-forest-500/40"
                      >
                        <img
                          src={thumb}
                          alt={`${r.category} donation`}
                          className="h-full w-full object-cover"
                        />
                      </button>
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-cream-300 bg-cream-50 text-ink-300">
                        <ImageIcon className="h-4 w-4" />
                      </div>
                    )}
                    <div>
                      <p className="font-semibold text-ink-900">{r.quantity} × {r.category}</p>
                      <p className="text-xs text-ink-500">
                        {r.condition} · {r.donor_name}
                        {r.image_urls?.length > 0 && (
                          <span className="ml-1.5 font-medium text-forest-700">· {r.image_urls.length} photo</span>
                        )}
                      </p>
                    </div>
                  </div>
                );
              },
            },
            { key: 'pickup_address', label: 'Pickup Address', cellClassName: 'max-w-[200px] truncate' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'created_at', label: 'Submitted', render: (r) => formatDate(r.created_at) },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) => {
                const disabled = busyId === r.donation_id;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => openReview(r)}
                      className="btn-secondary px-2.5 py-1 text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" /> Review
                    </button>
                    {r.status === 'Pending' && (
                      <>
                        <button onClick={() => transition(r.donation_id, 'Approved')} disabled={disabled} className="btn-primary px-2.5 py-1 text-xs">
                          Approve
                        </button>
                        <button onClick={() => setRejectTarget(r)} disabled={disabled} className="btn-danger px-2.5 py-1 text-xs">
                          Reject
                        </button>
                      </>
                    )}
                    {r.status === 'Approved' && (
                      <>
                        <button onClick={() => transition(r.donation_id, 'Pickup Assigned')} disabled={disabled} className="btn-secondary px-2.5 py-1 text-xs">
                          Create Pickup Task
                        </button>
                        <button onClick={() => transition(r.donation_id, 'In Inventory')} disabled={disabled} className="btn-accent px-2.5 py-1 text-xs">
                          Add to Stock
                        </button>
                      </>
                    )}
                    {(r.status === 'Pickup Assigned' || r.status === 'Collected') && (
                      <button onClick={() => transition(r.donation_id, 'In Inventory')} disabled={disabled} className="btn-accent px-2.5 py-1 text-xs">
                        Add to Stock
                      </button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4 backdrop-blur-sm"
          onClick={() => setReviewTarget(null)}
        >
          <div
            className="card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6 shadow-elevated"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-cream-200 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-xl font-extrabold text-forest-900">
                    {reviewTarget.quantity} × {reviewTarget.category}
                  </h3>
                  <StatusBadge status={reviewTarget.status} />
                </div>
                <p className="mt-1 text-xs text-ink-500">
                  ID: {reviewTarget.donation_id} · Condition: {reviewTarget.condition} · Submitted {formatDateTime(reviewTarget.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg p-1.5 text-ink-400 transition hover:bg-cream-100 hover:text-ink-900"
                aria-label="Close review modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-500">Uploaded Photos</p>
              {reviewTarget.image_urls?.length > 0 ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {reviewTarget.image_urls.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-cream-50"
                      >
                        <img
                          src={url}
                          alt={`Donation photo ${idx + 1}`}
                          className="max-h-72 w-full object-contain bg-cream-50"
                        />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2.5 py-1 text-xs font-medium text-white opacity-90 transition group-hover:bg-ink-900">
                          <ExternalLink className="h-3 w-3" /> Open full size
                        </span>
                      </a>
                    ))}
                  </div>
                  <div className="mt-2.5">
                    <GeoBadge geo={reviewTarget.geo_tag} label="Donor Photo GPS" />
                  </div>
                </>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-dashed border-cream-300 bg-cream-50 p-4 text-sm text-ink-500">
                  <ImageIcon className="h-4 w-4 shrink-0 text-ink-400" />
                  No photo was attached to this donation.
                </div>
              )}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-cream-50 p-3.5 text-sm">
                <p className="text-xs font-bold uppercase text-ink-500">Donor</p>
                <p className="mt-1 font-semibold text-ink-900">{reviewTarget.donor_name}</p>
                {reviewTarget.donor_email && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-600">
                    <Mail className="h-3.5 w-3.5 text-forest-700" /> {reviewTarget.donor_email}
                  </p>
                )}
                {reviewTarget.donor_phone && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-600">
                    <Phone className="h-3.5 w-3.5 text-forest-700" /> {reviewTarget.donor_phone}
                  </p>
                )}
              </div>

              <div className="rounded-xl bg-cream-50 p-3.5 text-sm">
                <p className="text-xs font-bold uppercase text-ink-500">Pickup Details</p>
                <p className="mt-1 flex items-start gap-1.5 text-ink-900">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-700" />
                  <span>
                    {reviewTarget.pickup_address}
                    {reviewTarget.city ? `, ${reviewTarget.city}` : ''}
                  </span>
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-600">
                  <Calendar className="h-3.5 w-3.5 text-ember-500" />
                  Preferred date: {reviewTarget.preferred_pickup_date || 'Flexible'}
                </p>
              </div>
            </div>

            {reviewTarget.description && (
              <div className="mt-4 rounded-xl bg-cream-50 p-3.5">
                <p className="text-xs font-bold uppercase text-ink-500">Donor Notes</p>
                <p className="mt-1 text-sm text-ink-700">{reviewTarget.description}</p>
              </div>
            )}

            {(reviewTarget.delivered_shelter_name || reviewTarget.pickup_proof_url || reviewTarget.delivery_proof_url) && (
              <div className="mt-5 rounded-xl border border-forest-200/80 bg-forest-50/40 p-4">
                <p className="text-xs font-bold uppercase tracking-wide text-forest-800">Chain-of-Custody Proof</p>
                {reviewTarget.delivered_shelter_name && (
                  <p className="mt-1 text-sm text-ink-900">
                    <strong>{reviewTarget.status === 'Delivered' ? 'Delivered to:' : 'Allocated to:'}</strong>{' '}
                    {reviewTarget.delivered_shelter_name}
                    {reviewTarget.delivered_shelter_city ? ` · ${reviewTarget.delivered_shelter_city}` : ''}
                  </p>
                )}
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {reviewTarget.pickup_proof_url && (
                    <div className="space-y-2">
                      <a
                        href={reviewTarget.pickup_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-xl border border-cream-300 bg-white"
                      >
                        <span className="block bg-forest-50 px-3 py-1 text-xs font-bold text-forest-800">Pickup Proof</span>
                        <img src={reviewTarget.pickup_proof_url} alt="Pickup proof" className="max-h-48 w-full object-contain" />
                      </a>
                      <GeoBadge geo={reviewTarget.pickup_proof_geo} label="Pickup GPS" />
                    </div>
                  )}
                  {reviewTarget.delivery_proof_url && (
                    <div className="space-y-2">
                      <a
                        href={reviewTarget.delivery_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-xl border border-cream-300 bg-white"
                      >
                        <span className="block bg-ember-50 px-3 py-1 text-xs font-bold text-ember-700">Delivery Proof</span>
                        <img src={reviewTarget.delivery_proof_url} alt="Delivery proof" className="max-h-48 w-full object-contain" />
                      </a>
                      <GeoBadge geo={reviewTarget.delivery_proof_geo} label="Delivery GPS" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {['Pending', 'Approved', 'Pickup Assigned', 'Collected'].includes(reviewTarget.status) && (
              <div className="mt-4 space-y-3">
                {['Approved', 'Pickup Assigned', 'Collected'].includes(reviewTarget.status) && (
                  <div>
                    <label className="mb-1.5 block text-xs font-bold uppercase text-ink-500">
                      Collection Hub (for Add to Stock)
                    </label>
                    <select
                      value={reviewHub}
                      onChange={(e) => setReviewHub(e.target.value)}
                      className="input-field"
                    >
                      {COLLECTION_HUBS.map((h) => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="mb-1.5 block text-xs font-bold uppercase text-ink-500">
                    Coordinator Note (optional)
                  </label>
                  <textarea
                    rows={2}
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Add verification notes, pickup instructions, or rejection reason..."
                    className="input-field"
                  />
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-cream-200 pt-4">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                disabled={busyId === reviewTarget.donation_id}
                className="btn-secondary py-2"
              >
                Close
              </button>
              {reviewTarget.status === 'Pending' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === reviewTarget.donation_id}
                    onClick={() => transition(reviewTarget.donation_id, 'Rejected', reviewNote || 'Rejected by coordinator.')}
                    className="btn-danger py-2"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={busyId === reviewTarget.donation_id}
                    onClick={() => transition(reviewTarget.donation_id, 'Approved', reviewNote)}
                    className="btn-primary py-2"
                  >
                    Approve Donation
                  </button>
                </>
              )}
              {reviewTarget.status === 'Approved' && (
                <>
                  <button
                    type="button"
                    disabled={busyId === reviewTarget.donation_id}
                    onClick={() => transition(reviewTarget.donation_id, 'Pickup Assigned', reviewNote)}
                    className="btn-secondary py-2"
                  >
                    Create Pickup Task
                  </button>
                  <button
                    type="button"
                    disabled={busyId === reviewTarget.donation_id}
                    onClick={() => transition(reviewTarget.donation_id, 'In Inventory', reviewNote, reviewHub)}
                    className="btn-accent py-2"
                  >
                    Add to Stock
                  </button>
                </>
              )}
              {(reviewTarget.status === 'Pickup Assigned' || reviewTarget.status === 'Collected') && (
                <button
                  type="button"
                  disabled={busyId === reviewTarget.donation_id}
                  onClick={() => transition(reviewTarget.donation_id, 'In Inventory', reviewNote, reviewHub)}
                  className="btn-accent py-2"
                >
                  Add to Stock
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(rejectTarget)}
        title="Reject this donation?"
        message={`Are you sure you want to reject ${rejectTarget?.quantity} ${rejectTarget?.category} from ${rejectTarget?.donor_name}?`}
        confirmLabel="Reject Donation"
        danger
        loading={Boolean(busyId)}
        onCancel={() => setRejectTarget(null)}
        onConfirm={() => transition(rejectTarget.donation_id, 'Rejected', 'Rejected by coordinator.')}
      />
    </DashboardLayout>
  );
}
