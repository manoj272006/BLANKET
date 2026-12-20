import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, MapPin, Phone, Truck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatusBadge from '../../components/StatusBadge';
import FormInput from '../../components/FormInput';
import CameraGeoCapture from '../../components/CameraGeoCapture';
import GeoBadge from '../../components/GeoBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { claimTask, createTaskProofUploadUrl, getTask, updateTaskStatus } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, getApiErrorMessage } from '../../utils/format';

const NEXT_ACTIONS = {
  Assigned: ['In Progress', 'Collected'],
  'In Progress': ['Collected', 'Delivered'],
  Collected: ['Delivered'],
};

export default function TaskDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();

  const [task, setTask] = useState(null);
  const [note, setNote] = useState('');
  const [capture, setCapture] = useState(null); // { file, previewUrl, geoTag }
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setTask(await getTask(id));
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleClaim = async () => {
    setBusy(true);
    try {
      setTask(await claimTask(id));
      toast.success('Task claimed successfully.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
      load();
    } finally {
      setBusy(false);
    }
  };

  const uploadProof = async (targetStatus) => {
    if (!capture?.file || !capture?.geoTag) {
      throw new Error(`Please capture a live geo-tagged camera photo before marking as ${targetStatus}.`);
    }
    const proofType = targetStatus === 'Collected' ? 'pickup' : 'delivery';
    const upload = await createTaskProofUploadUrl(id, {
      proof_type: proofType,
      content_type: capture.file.type,
      file_size: capture.file.size,
    });
    if (upload?.upload_url && upload.mode === 's3') {
      const putRes = await fetch(upload.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': capture.file.type },
        body: capture.file,
      });
      if (!putRes.ok) {
        throw new Error('Failed to upload captured proof photo to S3.');
      }
    }
    return {
      proofKey: upload?.object_key || '',
      geoTag: capture.geoTag,
    };
  };

  const handleTransition = async (newStatus) => {
    const needsProof = newStatus === 'Collected' || newStatus === 'Delivered';
    if (needsProof && (!capture?.file || !capture?.geoTag)) {
      toast.error(`Live geo-tagged photo required before marking as ${newStatus}.`);
      return;
    }
    setBusy(true);
    try {
      const payload = { status: newStatus, note };
      if (needsProof) {
        const { proofKey, geoTag } = await uploadProof(newStatus);
        payload.proof_image_key = proofKey;
        payload.geo_tag = geoTag;
      }
      setTask(await updateTaskStatus(id, payload));
      setNote('');
      setCapture(null);
      toast.success(
        needsProof
          ? `Task marked as ${newStatus} with GPS-verified proof!`
          : `Task marked as ${newStatus}.`
      );
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const isMine = task?.assigned_volunteer_id === user?.user_id;
  const actions = isMine ? NEXT_ACTIONS[task?.status] || [] : [];
  const showsProofPicker = actions.includes('Collected') || actions.includes('Delivered');
  const proofLabel = actions.includes('Delivered') && !actions.includes('Collected')
    ? 'Delivery Proof Photo (required at shelter)'
    : 'Pickup / Delivery Proof Photo (required)';

  return (
    <DashboardLayout
      title="Task Details"
      subtitle={`Reference ID: ${id}`}
      actions={
        <Link to="/volunteer/assigned" className="btn-secondary py-2">
          <ArrowLeft className="h-4 w-4" /> Back
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        task && (
          <div className="card max-w-3xl space-y-6 p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-cream-200 pb-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-ember-600">{task.task_type} Task</p>
                <h2 className="mt-1 text-2xl font-extrabold text-forest-900">{task.title}</h2>
                <p className="mt-1 text-sm text-ink-500">
                  {task.quantity} × {task.category} · Updated {formatDateTime(task.updated_at)}
                </p>
              </div>
              <StatusBadge status={task.status} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-cream-50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-ink-500">
                  <MapPin className="h-3.5 w-3.5 text-forest-700" /> Pickup Address
                </div>
                <p className="mt-1.5 text-sm font-medium text-ink-900">{task.pickup_address}</p>
              </div>
              <div className="rounded-xl bg-cream-50 p-4">
                <div className="flex items-center gap-2 text-xs font-bold uppercase text-ink-500">
                  <Truck className="h-3.5 w-3.5 text-ember-500" /> Dropoff Address
                </div>
                <p className="mt-1.5 text-sm font-medium text-ink-900">{task.dropoff_address}</p>
              </div>
            </div>

            {(task.contact_name || task.contact_phone) && (
              <div className="flex items-center gap-3 rounded-xl border border-cream-200 bg-white px-4 py-3 text-sm">
                <Phone className="h-4 w-4 text-forest-700" />
                <span className="font-semibold text-ink-900">{task.contact_name || 'Coordinator'}</span>
                {task.contact_phone && <span className="text-ink-500">· {task.contact_phone}</span>}
              </div>
            )}

            {task.notes && (
              <p className="rounded-xl bg-cream-50 px-4 py-3 text-sm text-ink-700">
                <strong>Notes:</strong> {task.notes}
              </p>
            )}

            {(task.pickup_proof_url || task.delivery_proof_url) && (
              <div className="space-y-3 border-t border-cream-200 pt-5">
                <p className="text-xs font-bold uppercase tracking-wide text-ink-500">Uploaded Proof Photos</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {task.pickup_proof_url && (
                    <div className="space-y-2">
                      <a
                        href={task.pickup_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-cream-50"
                      >
                        <span className="block bg-forest-50 px-3 py-1.5 text-xs font-bold text-forest-800">Pickup Proof</span>
                        <img src={task.pickup_proof_url} alt="Pickup proof" className="max-h-56 w-full object-contain" />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2 py-1 text-[11px] font-medium text-white">
                          <ExternalLink className="h-3 w-3" /> Open
                        </span>
                      </a>
                      <GeoBadge geo={task.pickup_proof_geo} label="Pickup GPS" />
                    </div>
                  )}
                  {task.delivery_proof_url && (
                    <div className="space-y-2">
                      <a
                        href={task.delivery_proof_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group relative block overflow-hidden rounded-xl border border-cream-300 bg-cream-50"
                      >
                        <span className="block bg-ember-50 px-3 py-1.5 text-xs font-bold text-ember-700">Delivery Proof</span>
                        <img src={task.delivery_proof_url} alt="Delivery proof" className="max-h-56 w-full object-contain" />
                        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-ink-900/75 px-2 py-1 text-[11px] font-medium text-white">
                          <ExternalLink className="h-3 w-3" /> Open
                        </span>
                      </a>
                      <GeoBadge geo={task.delivery_proof_geo} label="Delivery GPS" />
                    </div>
                  )}
                </div>
              </div>
            )}

            {task.status === 'Available' && (
              <button onClick={handleClaim} disabled={busy} className="btn-accent">
                {busy ? 'Claiming...' : 'Claim This Task'}
              </button>
            )}

            {actions.length > 0 && (
              <div className="space-y-4 border-t border-cream-200 pt-5">
                {showsProofPicker && (
                  <CameraGeoCapture
                    label={proofLabel}
                    contextTag={task.task_id}
                    value={capture}
                    onCapture={(res) => setCapture(res)}
                    onClear={() => setCapture(null)}
                  />
                )}

                <FormInput
                  label="Progress Note (optional)"
                  name="note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Picked up neatly packed bags, handed over to shelter coordinator."
                />
                <div className="flex flex-wrap gap-3">
                  {actions.map((next) => {
                    const needsProof = next === 'Collected' || next === 'Delivered';
                    return (
                      <button
                        key={next}
                        onClick={() => handleTransition(next)}
                        disabled={busy || (needsProof && !capture)}
                        className={next === 'Delivered' ? 'btn-accent' : 'btn-primary'}
                        title={needsProof && !capture ? 'Capture a live GPS-tagged photo first' : undefined}
                      >
                        {busy ? 'Saving...' : `Mark as ${next}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )
      )}
    </DashboardLayout>
  );
}
