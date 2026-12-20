import { useState } from 'react';
import { Save } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import FormInput from '../../components/FormInput';
import { createShelter, updateShelter } from '../../api/endpoints';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/format';

export default function ShelterProfile() {
  const { shelter, user, setShelter } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: shelter?.name || user?.organization_name || '',
    contact_person: shelter?.contact_person || user?.name || '',
    phone: shelter?.phone || user?.phone || '',
    address: shelter?.address || user?.address || '',
    city: shelter?.city || user?.city || '',
    capacity: shelter?.capacity ?? 50,
    current_occupancy: shelter?.current_occupancy ?? 0,
    notes: shelter?.notes || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        capacity: Number(form.capacity),
        current_occupancy: Number(form.current_occupancy),
      };
      const updated = shelter
        ? await updateShelter(shelter.shelter_id, payload)
        : await createShelter(payload);
      setShelter(updated);
      toast.success('Shelter profile saved successfully.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout title="Shelter Profile" subtitle="Keep your location, capacity, and contact details updated.">
      <form onSubmit={handleSave} className="card max-w-2xl space-y-4 p-6">
        <FormInput label="Shelter Name" name="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Contact Person" name="contact_person" required value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} />
          <FormInput label="Phone Number" name="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Address" name="address" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
          <FormInput label="City" name="city" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput label="Total Capacity" name="capacity" type="number" min={1} max={5000} value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
          <FormInput label="Current Occupancy" name="current_occupancy" type="number" min={0} max={5000} value={form.current_occupancy} onChange={(e) => setForm({ ...form, current_occupancy: e.target.value })} />
        </div>
        <FormInput label="Notes" name="notes" type="textarea" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Special winter needs or access instructions..." />
        <button type="submit" disabled={saving} className="btn-primary">
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Shelter Profile'}
        </button>
      </form>
    </DashboardLayout>
  );
}
