import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PlusCircle } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import FormInput from '../../components/FormInput';
import { createSupplyRequest } from '../../api/endpoints';
import { ITEM_CATEGORIES, URGENCY_LEVELS } from '../../constants/domain';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/format';

export default function CreateRequest() {
  const { shelter } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    category: 'Blankets',
    quantity: 20,
    urgency: 'High',
    needed_by: '',
    notes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const created = await createSupplyRequest({
        ...form,
        quantity: Number(form.quantity),
        shelter_id: shelter?.shelter_id,
      });
      toast.success('Supply request submitted for coordinator allocation.');
      navigate(`/shelter/requests/${created.request_id}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout title="Create Supply Request" subtitle="Specify the winter essentials your shelter needs.">
      {!shelter ? (
        <div className="card max-w-xl p-6 text-sm text-ink-700">
          Please register your shelter details in <Link to="/shelter/profile" className="font-bold text-forest-700 underline">Shelter Profile</Link> first.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card mx-auto max-w-2xl space-y-5 p-6 sm:p-8">
          {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">{error}</div>}

          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput label="Category" name="category" type="select" required options={ITEM_CATEGORIES} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <FormInput label="Quantity Needed" name="quantity" type="number" min={1} max={10000} required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
            <FormInput label="Urgency" name="urgency" type="select" required options={URGENCY_LEVELS} value={form.urgency} onChange={(e) => setForm({ ...form, urgency: e.target.value })} />
          </div>

          <FormInput label="Needed By (optional)" name="needed_by" type="date" value={form.needed_by} onChange={(e) => setForm({ ...form, needed_by: e.target.value })} />
          <FormInput label="Notes / Resident Details" name="notes" type="textarea" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Any sizes, priority groups, or delivery access instructions..." />

          <div className="flex items-center gap-3 pt-2">
            <button type="submit" disabled={submitting} className="btn-accent">
              <PlusCircle className="h-4 w-4" />
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
            <button type="button" onClick={() => navigate('/shelter')} className="btn-secondary">Cancel</button>
          </div>
        </form>
      )}
    </DashboardLayout>
  );
}
