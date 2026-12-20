import { useCallback, useEffect, useState } from 'react';
import { Plus, Boxes } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import FormInput from '../../components/FormInput';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { createInventory, listInventory, updateInventory } from '../../api/endpoints';
import { COLLECTION_HUBS, ITEM_CATEGORIES, ITEM_CONDITIONS } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function InventoryManagement() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [hubFilter, setHubFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    category: 'Blankets',
    condition: 'New',
    quantity: 10,
    warehouse_location: 'Central Winter Hub',
  });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listInventory({ hub: hubFilter || undefined, limit: 100 });
      setItems(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [hubFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createInventory({ ...form, quantity: Number(form.quantity) });
      toast.success('Inventory updated successfully.');
      setShowAdd(false);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const adjust = async (id, delta) => {
    try {
      await updateInventory(id, { adjustment: delta });
      toast.success(`Stock adjusted (${delta > 0 ? `+${delta}` : delta}).`);
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    }
  };

  return (
    <DashboardLayout
      title="Inventory Management"
      subtitle="Live stock ledger with DynamoDB conditional write protection."
      actions={
        <button onClick={() => setShowAdd((v) => !v)} className="btn-accent py-2">
          <Plus className="h-4 w-4" /> Add Stock
        </button>
      }
    >
      {showAdd && (
        <form onSubmit={handleAdd} className="card mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <FormInput label="Category" name="category" type="select" options={ITEM_CATEGORIES} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <FormInput label="Condition" name="condition" type="select" options={ITEM_CONDITIONS} value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })} />
          <FormInput label="Quantity" name="quantity" type="number" min={1} max={50000} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
          <FormInput label="Collection Hub" name="warehouse_location" type="select" options={COLLECTION_HUBS} value={form.warehouse_location} onChange={(e) => setForm({ ...form, warehouse_location: e.target.value })} />
          <button type="submit" disabled={saving} className="btn-primary py-2.5">
            <Boxes className="h-4 w-4" /> {saving ? 'Saving...' : 'Save Stock'}
          </button>
        </form>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={hubFilter}
          onChange={(e) => setHubFilter(e.target.value)}
          className="input-field w-60"
        >
          <option value="">All Collection Hubs</option>
          {COLLECTION_HUBS.map((h) => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="inventory_id"
          rows={items}
          emptyTitle="Inventory is empty"
          emptyMessage="Approve donations into stock or add stock manually above."
          columns={[
            {
              key: 'category',
              label: 'Category',
              render: (r) => (
                <div>
                  <p className="font-semibold text-ink-900">{r.category}</p>
                  <p className="text-xs text-ink-500">{r.condition}</p>
                </div>
              ),
            },
            { key: 'available_quantity', label: 'Available', render: (r) => <span className="font-extrabold text-forest-700">{r.available_quantity}</span> },
            { key: 'allocated_quantity', label: 'Allocated' },
            { key: 'delivered_quantity', label: 'Delivered' },
            { key: 'warehouse_location', label: 'Location' },
            { key: 'updated_at', label: 'Updated', render: (r) => formatDate(r.updated_at) },
            {
              key: 'adjust',
              label: 'Quick Adjust',
              render: (r) => (
                <div className="flex gap-1.5">
                  <button onClick={() => adjust(r.inventory_id, 5)} className="btn-secondary px-2 py-1 text-xs">+5</button>
                  <button onClick={() => adjust(r.inventory_id, -1)} className="btn-secondary px-2 py-1 text-xs">-1</button>
                </div>
              ),
            },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
