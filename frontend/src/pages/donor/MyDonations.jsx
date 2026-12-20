import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircleHeart, PackagePlus, ShieldCheck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { listDonations } from '../../api/endpoints';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function MyDonations() {
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listDonations({ limit: 100 });
      setDonations(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <DashboardLayout
      title="My Donations"
      subtitle="Full history and tracking status for every item you submitted."
      actions={
        <Link to="/donor/donate" className="btn-accent py-2">
          <PackagePlus className="h-4 w-4" /> New Donation
        </Link>
      }
    >
      {loading ? (
        <LoadingSpinner />
      ) : error ? (
        <ErrorMessage message={error} onRetry={load} />
      ) : (
        <DataTable
          rowKey="donation_id"
          rows={donations}
          emptyTitle="No donations yet"
          emptyMessage="Submit your first winter aid bundle to start tracking its journey."
          columns={[
            {
              key: 'category',
              label: 'Item',
              render: (r) => {
                const hasProof = Boolean(r.pickup_proof_url || r.delivery_proof_url);
                const msgCount = Array.isArray(r.thank_you_messages) ? r.thank_you_messages.length : 0;
                return (
                  <div>
                    <Link to={`/donor/donations/${r.donation_id}`} className="font-semibold text-forest-700 hover:underline">
                      {r.quantity} × {r.category}
                    </Link>
                    {(r.delivered_shelter_name || hasProof || msgCount > 0) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
                        {r.delivered_shelter_name && (
                          <span>
                            {r.status === 'Delivered' ? '→ ' : 'Allocated: '}
                            <strong className="text-ink-700">{r.delivered_shelter_name}</strong>
                          </span>
                        )}
                        {hasProof && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                            <ShieldCheck className="h-3 w-3" /> Proof
                          </span>
                        )}
                        {msgCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-ember-50 px-1.5 py-0.5 text-[10px] font-bold text-ember-700">
                            <MessageCircleHeart className="h-3 w-3" /> {msgCount}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              },
            },
            { key: 'condition', label: 'Condition' },
            { key: 'pickup_address', label: 'Pickup Address', cellClassName: 'max-w-[220px] truncate' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'created_at', label: 'Submitted', render: (r) => formatDate(r.created_at) },
          ]}
        />
      )}
    </DashboardLayout>
  );
}
