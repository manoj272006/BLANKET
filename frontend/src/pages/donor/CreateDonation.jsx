import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Send } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import FormInput from '../../components/FormInput';
import CameraGeoCapture from '../../components/CameraGeoCapture';
import { createDonation, createDonationUploadUrl } from '../../api/endpoints';
import { ITEM_CATEGORIES, ITEM_CONDITIONS } from '../../constants/domain';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../utils/format';

export default function CreateDonation() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    category: 'Blankets',
    quantity: 5,
    condition: 'Good',
    pickup_address: user?.address || '',
    city: user?.city || '',
    preferred_pickup_date: '',
    description: '',
  });
  const [capture, setCapture] = useState(null); // { file, previewUrl, geoTag }
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!capture?.file || !capture?.geoTag) {
      setError('Please capture a live geo-tagged camera photo of the items before submitting.');
      return;
    }

    setSubmitting(true);
    try {
      const upload = await createDonationUploadUrl({
        filename: capture.file.name,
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
          throw new Error('Failed to upload captured donation photo to S3.');
        }
      }
      const imageKeys = upload?.object_key ? [upload.object_key] : [];

      const created = await createDonation({
        ...form,
        quantity: Number(form.quantity),
        image_keys: imageKeys,
        geo_tag: capture.geoTag,
      });
      toast.success('Donation submitted with GPS-verified photo!');
      navigate(`/donor/donations/${created.donation_id}`);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout
      title="Create Donation"
      subtitle="Submit winter essentials with a live GPS-tagged camera photo."
    >
      <div className="mx-auto max-w-2xl">
        <form onSubmit={handleSubmit} className="card space-y-5 p-6 sm:p-8">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput
              label="Category"
              name="category"
              type="select"
              required
              options={ITEM_CATEGORIES}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <FormInput
              label="Quantity"
              name="quantity"
              type="number"
              min={1}
              max={10000}
              required
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
            />
            <FormInput
              label="Condition"
              name="condition"
              type="select"
              required
              options={ITEM_CONDITIONS}
              value={form.condition}
              onChange={(e) => setForm({ ...form, condition: e.target.value })}
            />
          </div>

          <FormInput
            label="Pickup Address"
            name="pickup_address"
            required
            value={form.pickup_address}
            onChange={(e) => setForm({ ...form, pickup_address: e.target.value })}
            placeholder="House/Flat no., Street, Landmark"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              label="City"
              name="city"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              placeholder="Chennai"
            />
            <FormInput
              label="Preferred Pickup Date"
              name="preferred_pickup_date"
              type="date"
              value={form.preferred_pickup_date}
              onChange={(e) => setForm({ ...form, preferred_pickup_date: e.target.value })}
            />
          </div>

          <FormInput
            label="Notes / Item Description"
            name="description"
            type="textarea"
            rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Sizes, fabric type, best pickup hours..."
          />

          <CameraGeoCapture
            label="Donation Item Photo"
            contextTag="DONOR-ITEM"
            privacyTip="Capture the folded blankets or winter clothing clearly."
            value={capture}
            onCapture={(res) => {
              setCapture(res);
              setError('');
            }}
            onClear={() => setCapture(null)}
          />

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => navigate('/donor')} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={submitting || !capture} className="btn-accent">
              <Send className="h-4 w-4" />
              {submitting ? 'Submitting...' : 'Submit Donation'}
            </button>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
