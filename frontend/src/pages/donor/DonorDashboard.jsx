import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Clock, HeartHandshake, PackagePlus, Truck } from 'lucide-react';
import DashboardLayout from '../../components/DashboardLayout';
import StatCard from '../../components/StatCard';
import DataTable from '../../components/DataTable';
import StatusBadge from '../../components/StatusBadge';
import LoadingSpinner from '../../components/LoadingSpinner';
import ErrorMessage from '../../components/ErrorMessage';
import { listDonations } from '../../api/endpoints';
import { formatDate, getApiErrorMessage } from '../../utils/format';

export default function DonorDashboard() {
  const [donations, setDonations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listDonations({ limit: 50 });
      setDonations(res.data || []);
    } catch (err) {
      setError(getApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const totalItems = donations.filter((d) => d.status !== 'Rejected').reduce((s, d) => s + Number(d.quantity || 0), 0);
  const pending = donations.filter((d) => d.status === 'Pending').length;
  const inProgress = donations.filter((d) => ['Approved', 'Pickup Assigned', 'Collected', 'In Inventory', 'Allocated'].includes(d.status)).length;
  const delivered = donations.filter((d) => d.status === 'Delivered').length;

  return (
    <DashboardLayout
      title="Donor Dashboard"
      subtitle="Track your winter aid contributions from submission to delivery."
      actions={
        <Link to="/donor/donate" className="btn-accent py-2 text-xs sm:text-sm">
          <PackagePlus className="h-4 w-4" /> New Donation
        </Link>
      }
    >
      {error && <div className="mb-5"><ErrorMessage message={error} onRetry={load} /></div>}

      {loading ? (
        <LoadingSpinner label="Loading your donations..." />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Items Donated" value={totalItems} icon={HeartHandshake} tone="forest" />
            <StatCard label="Pending Review" value={pending} icon={Clock} tone="amber" />
            <StatCard label="In Coordination" value={inProgress} icon={Truck} tone="blue" />
            <StatCard label="Delivered" value={delivered} icon={CheckCircle2} tone="ember" />
          </div>

          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-ink-900">Recent Donations</h2>
              <Link to="/donor/donations" className="text-sm font-semibold text-forest-700 hover:underline">
                View all
              </Link>
            </div>
            <DataTable
              rowKey="donation_id"
              rows={donations.slice(0, 6)}
              emptyTitle="No donations yet"
              emptyMessage="Share blankets, jackets, or sweaters to help keep shelters warm this winter."
              emptyAction={
                <Link to="/donor/donate" className="btn-primary">
                  Submit Your First Donation
                </Link>
              }
              columns={[
                {
                  key: 'category',
                  label: 'Item',
                  render: (r) => (
                    <div>
                      <p className="font-semibold text-ink-900">{r.category}</p>
                      <p className="text-xs text-ink-500">{r.condition}</p>
                    </div>
                  ),
                },
                { key: 'quantity', label: 'Qty', render: (r) => <span className="font-bold">{r.quantity}</span> },
                { key: 'status', label: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                { key: 'created_at', label: 'Submitted', render: (r) => formatDate(r.created_at) },
                {
                  key: 'actions',
                  label: '',
                  render: (r) => (
                    <Link to={`/donor/donations/${r.donation_id}`} className="text-xs font-semibold text-forest-700 hover:underline">
                      Track →
                    </Link>
                  ),
                },
              ]}
            />
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
