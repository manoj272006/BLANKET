import { useState } from 'react';
import { Save } from 'lucide-react';
import FormInput from './FormInput';
import { updateMe } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getApiErrorMessage } from '../utils/format';

export default function ProfileEditor({ extraField }) {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    address: user?.address || '',
    city: user?.city || '',
    availability_note: user?.availability_note || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        phone: form.phone,
        address: form.address,
        city: form.city,
      };
      if (extraField === 'availability_note') {
        payload.availability_note = form.availability_note;
      }
      const data = await updateMe(payload);
      setUser(data.user);
      toast.success('Profile updated successfully.');
    } catch (err) {
      toast.error(getApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="card max-w-2xl space-y-4 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormInput
          label="Full Name"
          name="name"
          required
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <FormInput label="Email" name="email" value={user?.email || ''} disabled />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormInput
          label="Phone Number"
          name="phone"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value })}
          placeholder="+91-9800000000"
        />
        <FormInput
          label="City"
          name="city"
          value={form.city}
          onChange={(e) => setForm({ ...form, city: e.target.value })}
        />
      </div>
      <FormInput
        label="Address"
        name="address"
        value={form.address}
        onChange={(e) => setForm({ ...form, address: e.target.value })}
      />
      {extraField === 'availability_note' && (
        <FormInput
          label="Availability / Vehicle Notes"
          name="availability_note"
          type="textarea"
          rows={2}
          value={form.availability_note}
          onChange={(e) => setForm({ ...form, availability_note: e.target.value })}
          placeholder="e.g., Weekends 9am–6pm, hatchback car available"
        />
      )}
      <div className="pt-2">
        <button type="submit" disabled={saving} className="btn-primary">
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
