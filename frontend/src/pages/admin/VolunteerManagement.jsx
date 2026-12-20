import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import FormInput from '../../components/FormInput';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { createTask, getAdminUsers, listTasks } from '../../api/endpoints';
import { ITEM_CATEGORIES } from '../../constants/domain';
import { useToast } from '../../context/ToastContext';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function VolunteerManagement() {
  const toast = useToast();
  const [volunteers, setVolunteers] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    task_type: 'Pickup',
    category: 'Blankets',
    quantity: 10,
    pickup_address: '',
    dropoff_address: 'Central Winter Hub',
    assigned_volunteer_id: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, tRes] = await Promise.all([
        getAdminUsers({ role: 'VOLUNTEER', limit: 100 }),
        listTasks({ limit: 100 }),
      ]);
      setVolunteers(uRes.data || []);
      setTasks(tRes.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await createTask({ ...form, quantity: Number(form.quantity) });
      toast.success('Volunteer task created!');
      setShowCreate(false);
      setForm({
        title: '',
        task_type: 'Pickup',
        category: 'Blankets',
        quantity: 10,
        pickup_address: '',
        dropoff_address: 'Central Winter Hub',
        assigned_volunteer_id: '',
        notes: '',
      });
      await load();
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout
      title="Volunteers & Tasks"
      subtitle="Dispatch pickups, monitor active runs, and manage registered volunteers."
      actions={
        <button onClick={() => setShowCreate((v) => !v)} className="btn-accent py-2">
          <Plus className="h-4 w-4" /> Create Task
        </button>
      }
    >
      {showCreate && (
        <form onSubmit={handleCreate} className="card mb-6 space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormInput label="Title" name="title" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Pickup 15 blankets" className="lg:col-span-2" />
            <FormInput label="Type" name="task_type" type="select" options={['Pickup', 'Delivery']} value={form.task_type} onChange={(e) => setForm({ ...form, task_type: e.target.value })} />
            <FormInput label="Category" name="category" type="select" options={ITEM_CATEGORIES} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormInput label="Quantity" name="quantity" type="number" min={1} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            <FormInput label="Pickup Address" name="pickup_address" required value={form.pickup_address} onChange={(e) => setForm({ ...form, pickup_address: e.target.value })} />
            <FormInput label="Dropoff Address" name="dropoff_address" required value={form.dropoff_address} onChange={(e) => setForm({ ...form, dropoff_address: e.target.value })} />
            <FormInput
              label="Assign Volunteer (optional)"
              name="assigned_volunteer_id"
              type="select"
              placeholder="Leave Open (Available)"
              value={form.assigned_volunteer_id}
              onChange={(e) => setForm({ ...form, assigned_volunteer_id: e.target.value })}
              options={volunteers.map((v) => ({ value: v.user_id, label: v.name }))}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Creating...' : 'Save Task'}</button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <section>
            <h2 className="mb-3 text-base font-bold text-ink-900">All Tasks ({tasks.length})</h2>
            <DataTable
              rowKey="task_id"
              rows={tasks}
              emptyTitle="No tasks created yet"
              emptyMessage="Tasks appear automatically on allocation or when created above."
              columns={[
                { key: 'title', label: 'Task', render: (r) => <span className="font-semibold text-ink-900">{r.title}</span> },
                { key: 'task_type', label: 'Type' },
                { key: 'assigned_volunteer_name', label: 'Volunteer', render: (r) => r.assigned_volunteer_name || 'Unclaimed' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'created_at', label: 'Created', render: (r) => formatDate(r.created_at) },
              ]}
            />
          </section>

          <section>
            <h2 className="mb-3 text-base font-bold text-ink-900">Registered Volunteers ({volunteers.length})</h2>
            <DataTable
              rowKey="user_id"
              rows={volunteers}
              emptyTitle="No volunteers registered"
              emptyMessage="Volunteers who sign up will be listed here."
              columns={[
                { key: 'name', label: 'Name', render: (r) => <span className="font-semibold text-ink-900">{r.name}</span> },
                { key: 'email', label: 'Email' },
                { key: 'phone', label: 'Phone', render: (r) => r.phone || '—' },
                { key: 'city', label: 'City', render: (r) => r.city || '—' },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
              ]}
            />
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}
