import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import FormInput from '../../components/FormInput';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import {
  allocateSupplyRequest,
  listInventory,
  listSupplyRequests,
  updateSupplyRequestStatus,
} from '../../api/endpoints';
import { useToast } from '../../context/ToastContext';
import { formatDate, getApiErrorMessage } from '../../utils/format';

const URGENCY_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

export default function ShelterRequests() {
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [allocTarget, setAllocTarget] = useState(null);
  const [allocForm, setAllocForm] = useState({ inventory_id: '', quantity: 1, notes: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [reqRes, invRes] = await Promise.all([
        listSupplyRequests({ limit: 100 }),
        listInventory({ limit: 100 }),
      ]);
      const sorted = [...(reqRes.data || [])].sort((a, b) => {
        const ra = URGENCY_RANK[a.urgency] ?? 9;
        const rb = URGENCY_RANK[b.urgency] ?? 9;
        if (ra !== rb) return ra - rb;
        return String(b.created_at || '').localeCompare(String(a.created_at || ''));
      });
      setRequests(sorted);
      setInventory(invRes.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAllocate = (req) => {
    const matching = inventory.filter(
      (i) => i.category === req.category && Number(i.available_quantity) > 0
    );
    const remaining = Math.max(1, Number(req.quantity) - Number(req.fulfilled_quantity || 0));
    setAllocTarget(req);
    setAllocForm({
      inventory_id: matching[0]?.inventory_id || '',
      quantity: matching[0] ? Math.min(remaining, Number(matching[0].available_quantity)) : remaining,
      notes: '',
    });
  };

  const handleAllocate = async (e) => {
    e.preventDefault();
    if (!allocTarget) return;
    setBusy(true);
    try {
      await allocateSupplyRequest(allocTarget.request_id, {
        inventory_id: allocForm.inventory_id,
        quantity: Number(allocForm.quantity),
        notes: allocForm.notes,
      });
      toast.success('Inventory allocated atomically! Delivery & volunteer task created.');
      setAllocTarget(null);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (reqId) => {
    try {
      await updateSupplyRequestStatus(reqId, { status: 'Rejected', note: 'Unable to fulfill at this time.' });
      toast.success('Request marked as Rejected.');
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  const matchingInv = allocTarget
    ? inventory.filter((i) => i.category === allocTarget.category && Number(i.available_quantity) > 0)
    : [];

  return (
    <DashboardLayout
      title="Shelter Requests"
      subtitle="Atomically allocate available stock to create deliveries and volunteer tasks."
    >
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="request_id"
          rows={requests}
          emptyTitle="No shelter requests yet"
          emptyMessage="Requests submitted by partner shelters will appear here."
          columns={[
            {
              key: 'shelter',
              label: 'Shelter',
              render: (r) => (
                <div>
                  <p className="font-semibold text-ink-900">{r.shelter_name}</p>
                  <p className="text-xs text-ink-500">{r.quantity} × {r.category}</p>
                </div>
              ),
            },
            { key: 'urgency', label: 'Urgency', render: (r) => <StatusBadge status={r.urgency} /> },
            { key: 'progress', label: 'Allocated', render: (r) => `${r.fulfilled_quantity || 0} / ${r.quantity}` },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'created_at', label: 'Requested', render: (r) => formatDate(r.created_at) },
            {
              key: 'actions',
              label: 'Actions',
              render: (r) =>
                ['Pending', 'Approved', 'Partially Fulfilled'].includes(r.status) ? (
                  <div className="flex gap-1.5">
                    <button onClick={() => openAllocate(r)} className="btn-accent px-2.5 py-1 text-xs">
                      Allocate Stock
                    </button>
                    {r.status === 'Pending' && (
                      <button onClick={() => handleReject(r.request_id)} className="btn-danger px-2.5 py-1 text-xs">
                        Reject
                      </button>
                    )}
                  </div>
                ) : null,
            },
          ]}
        />
      )}

      {allocTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4 backdrop-blur-sm">
          <div className="card w-full max-w-md p-6 shadow-elevated">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-ink-900">Allocate {allocTarget.category}</h3>
                <p className="text-xs text-ink-500">
                  For {allocTarget.shelter_name} · Remaining needed:{' '}
                  {Number(allocTarget.quantity) - Number(allocTarget.fulfilled_quantity || 0)}
                </p>
              </div>
              <button onClick={() => setAllocTarget(null)} className="rounded-lg p-1 text-ink-500 hover:bg-cream-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {matchingInv.length === 0 ? (
              <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                No available <strong>{allocTarget.category}</strong> stock in inventory right now. Approve donations or add stock first.
              </p>
            ) : (
              <form onSubmit={handleAllocate} className="mt-5 space-y-4">
                <FormInput
                  label="Select Inventory Batch"
                  name="inventory_id"
                  type="select"
                  required
                  value={allocForm.inventory_id}
                  onChange={(e) => setAllocForm({ ...allocForm, inventory_id: e.target.value })}
                  options={matchingInv.map((i) => ({
                    value: i.inventory_id,
                    label: `${i.category} (${i.condition}) · ${i.warehouse_location || 'Central Winter Hub'} — ${i.available_quantity} available`,
                  }))}
                />
                <FormInput
                  label="Quantity to Allocate"
                  name="quantity"
                  type="number"
                  min={1}
                  max={Number(allocTarget.quantity) - Number(allocTarget.fulfilled_quantity || 0)}
                  required
                  value={allocForm.quantity}
                  onChange={(e) => setAllocForm({ ...allocForm, quantity: e.target.value })}
                />
                <FormInput
                  label="Delivery Notes (optional)"
                  name="notes"
                  value={allocForm.notes}
                  onChange={(e) => setAllocForm({ ...allocForm, notes: e.target.value })}
                  placeholder="Instructions for volunteer..."
                />
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setAllocTarget(null)} className="btn-secondary py-2">
                    Cancel
                  </button>
                  <button type="submit" disabled={busy} className="btn-primary py-2">
                    {busy ? 'Allocating...' : 'Confirm Allocation'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
