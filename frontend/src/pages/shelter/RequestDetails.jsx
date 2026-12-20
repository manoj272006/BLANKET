import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Ban, CheckCircle2, Edit3, ExternalLink, MessageCircleHeart, Send, Truck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import ConfirmationDialog from '../../components/ConfirmationDialog';
import GeoBadge from '../../components/GeoBadge';
import { getSupplyRequest, sendThankYouMessage, updateDeliveryStatus, updateSupplyRequest } from '../../api/endpoints';
import { URGENCY_LEVELS } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, getApiErrorMessage } from '../../utils/format';

export default function RequestDetails() {
  const { id } = useParams();
  const toast = useToast();
  const [req, setReq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmingId, setConfirmingId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [sendingId, setSendingId] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [editing, setEditing] = useState(false);
  const [editQty, setEditQty] = useState(1);
  const [editUrgency, setEditUrgency] = useState('Medium');
  const [savingEdit, setSavingEdit] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await getSupplyRequest(id);
      setReq(data);
      setEditQty(data?.quantity || 1);
      setEditUrgency(data?.urgency || 'Medium');
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const confirmDelivery = async (deliveryId) => {
    setConfirmingId(deliveryId);
    try {
      await updateDeliveryStatus(deliveryId, { status: 'Confirmed', note: 'Received by shelter staff.' });
      toast.success('Receipt confirmed! You can now send a thank-you note to the donor.');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCancelDelivery = async () => {
    if (!cancelTarget) return;
    setConfirmingId(cancelTarget.delivery_id);
    try {
      await updateDeliveryStatus(cancelTarget.delivery_id, {
        status: 'Cancelled',
        note: 'Shelter cancelled mid-route; stock returned to inventory.',
      });
      toast.success('Delivery cancelled and stock returned to inventory.');
      setCancelTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setConfirmingId(null);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    setSavingEdit(true);
    try {
      await updateSupplyRequest(id, { quantity: Number(editQty), urgency: editUrgency });
      toast.success('Request updated!');
      setEditing(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleSendThankYou = async (e, deliveryId) => {
    e.preventDefault();
    const text = (drafts[deliveryId] || '').trim();
    if (!text) return;
    setSendingId(deliveryId);
    try {
      const res = await sendThankYouMessage(deliveryId, { message: text });
      toast.success(`Thank-you message sent to ${res?.notified_donors || 0} donor(s)!`);
      setDrafts((prev) => ({ ...prev, [deliveryId]: '' }));
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSendingId(null);
    }
  };

  return (
    <DashboardLayout title="Supply Request Details" subtitle={id}>
      <Link to="/shelter/requests" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-forest-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to My Requests
      </Link>

      {error && <ErrorMessage message={error} onRetry={load} />}
      {loading && <LoadingSpinner />}

      {!loading && req && (
        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase text-ink-500">Request {req.request_id}</p>
                <h2 className="mt-1 text-2xl font-bold text-ink-900">
                  {req.quantity} × {req.category}
                </h2>
                <p className="mt-1 text-sm text-ink-600">
                  Fulfilled: <strong>{req.fulfilled_quantity || 0}</strong> of <strong>{req.quantity}</strong> · Created {formatDateTime(req.created_at)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={req.urgency} />
                <StatusBadge status={req.status} />
                {req.status !== 'Rejected' && (
                  <button
                    type="button"
                    onClick={() => setEditing((v) => !v)}
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <Edit3 className="h-3.5 w-3.5" /> Adjust Need
                  </button>
                )}
              </div>
            </div>
            {editing && (
              <form onSubmit={handleSaveEdit} className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-forest-200 bg-forest-50/40 p-4">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink-700">New Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={editQty}
                    onChange={(e) => setEditQty(e.target.value)}
                    className="input-field w-32"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink-700">Urgency</label>
                  <select
                    value={editUrgency}
                    onChange={(e) => setEditUrgency(e.target.value)}
                    className="input-field w-36"
                  >
                    {URGENCY_LEVELS.map((u) => (
                      <option key={u} value={u}>{u}</option>
                    ))}
                  </select>
                </div>
                <button type="submit" disabled={savingEdit} className="btn-primary py-2 text-xs">
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </button>
                <button type="button" onClick={() => setEditing(false)} className="btn-secondary py-2 text-xs">
                  Cancel
                </button>
                <p className="w-full text-[11px] text-ink-500">
                  If lowering below {req.fulfilled_quantity || 0} allocated units, cancel an in-flight delivery below first to return stock safely.
                </p>
              </form>
            )}
            {req.notes && (
              <div className="mt-4 rounded-xl bg-cream-50 p-4 text-sm text-ink-700">
                {req.notes}
              </div>
            )}
          </div>

          <div className="card p-6">
            <div className="flex items-center gap-2">
              <Truck className="h-5 w-5 text-forest-700" />
              <h3 className="text-base font-bold text-ink-900">Linked Deliveries</h3>
            </div>
            {(req.deliveries || []).length === 0 ? (
              <p className="mt-3 text-sm text-ink-500">No inventory allocated yet. Coordinators will assign stock soon.</p>
            ) : (
              <div className="mt-4 space-y-5">
                {req.deliveries.map((d) => {
                  const msgs = Array.isArray(d.thank_you_messages) ? d.thank_you_messages : [];
                  const canThank = d.status === 'Delivered' || d.status === 'Confirmed';
                  return (
                    <div key={d.delivery_id} className="rounded-xl border border-cream-200 bg-cream-50 p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div>
                          <p className="text-sm font-bold text-ink-900">{d.quantity} × {d.category} ({d.delivery_id})</p>
                          <p className="text-xs text-ink-500">Volunteer: {d.volunteer_name || 'Awaiting volunteer claim'}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusBadge status={d.status} />
                          {['Scheduled', 'Assigned', 'In Transit'].includes(d.status) && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(d)}
                              disabled={confirmingId === d.delivery_id}
                              className="btn-danger py-1.5 text-xs"
                            >
                              <Ban className="h-3.5 w-3.5" /> Cancel
                            </button>
                          )}
                          {d.status === 'Delivered' && (
                            <button
                              onClick={() => confirmDelivery(d.delivery_id)}
                              disabled={confirmingId === d.delivery_id}
                              className="btn-primary py-1.5 text-xs"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              {confirmingId === d.delivery_id ? 'Confirming...' : 'Confirm Received'}
                            </button>
                          )}
                        </div>
                      </div>

                      {d.delivery_proof_url && (
                        <div className="space-y-2">
                          <a
                            href={d.delivery_proof_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative inline-block overflow-hidden rounded-xl border border-cream-300 bg-white"
                          >
                            <span className="block bg-ember-50 px-3 py-1 text-[11px] font-bold text-ember-700">
                              Volunteer Delivery Proof
                            </span>
                            <img src={d.delivery_proof_url} alt="Delivery proof" className="max-h-52 w-auto object-contain" />
                            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2 py-0.5 text-[11px] text-white">
                              <ExternalLink className="h-3 w-3" /> Open
                            </span>
                          </a>
                          <div>
                            <GeoBadge geo={d.delivery_proof_geo} label="Delivery GPS" />
                          </div>
                        </div>
                      )}

                      {canThank && (
                        <div className="rounded-xl border border-ember-200/80 bg-white p-4">
                          <div className="mb-3 flex items-center gap-2">
                            <MessageCircleHeart className="h-4 w-4 text-ember-500" />
                            <h4 className="text-xs font-bold uppercase tracking-wide text-ink-700">
                              Thank-You Chat with Donor
                            </h4>
                          </div>

                          {msgs.length > 0 && (
                            <div className="mb-3 space-y-2">
                              {msgs.map((m) => {
                                const isShelter = m.sender_role !== 'DONOR';
                                return (
                                  <div key={m.message_id} className={`flex ${isShelter ? 'justify-end' : 'justify-start'}`}>
                                    <div
                                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs ${
                                        isShelter
                                          ? 'bg-ember-500 text-white'
                                          : 'border border-forest-200 bg-forest-50 text-ink-900'
                                      }`}
                                    >
                                      <p className={`text-[10px] font-bold ${isShelter ? 'text-ember-100' : 'text-forest-700'}`}>
                                        {isShelter ? 'Your Shelter' : m.sender_name} · {formatDateTime(m.created_at)}
                                      </p>
                                      <p className="mt-0.5 whitespace-pre-wrap">{m.message}</p>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <form onSubmit={(e) => handleSendThankYou(e, d.delivery_id)} className="flex gap-2">
                            <input
                              type="text"
                              value={drafts[d.delivery_id] || ''}
                              onChange={(e) => setDrafts((prev) => ({ ...prev, [d.delivery_id]: e.target.value }))}
                              placeholder="Send a thank-you note to the donor (e.g. 'The blankets arrived warm and helped 5 families!')"
                              maxLength={500}
                              className="input-field flex-1 text-sm"
                            />
                            <button
                              type="submit"
                              disabled={sendingId === d.delivery_id || !(drafts[d.delivery_id] || '').trim()}
                              className="btn-accent shrink-0 px-4 py-2 text-xs"
                            >
                              <Send className="h-3.5 w-3.5" />
                              {sendingId === d.delivery_id ? 'Sending...' : 'Send Thanks'}
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(cancelTarget)}
        title="Cancel this delivery?"
        message={`Cancel ${cancelTarget?.quantity} × ${cancelTarget?.category}? Reserved stock will be atomically returned to inventory and the volunteer task cancelled.`}
        confirmLabel="Cancel & Return Stock"
        danger
        loading={Boolean(confirmingId)}
        onCancel={() => setCancelTarget(null)}
        onConfirm={handleCancelDelivery}
      />
    </DashboardLayout>
  );
}
