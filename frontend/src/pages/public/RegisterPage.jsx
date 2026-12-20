import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { HeartHandshake, Home, Truck, UserPlus } from 'lucide-react';
import Navbar from '../../components/Navbar';
import FormInput from '../../components/FormInput';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ROLE_HOME_ROUTE, ROLES } from '../../constants/domain';
import { getApiErrorMessage } from '../../utils/format';

const ROLE_OPTIONS = [
  { value: ROLES.DONOR, label: 'Donor', desc: 'Donate blankets & clothes', icon: HeartHandshake },
  { value: ROLES.VOLUNTEER, label: 'Volunteer', desc: 'Pickup & deliver supplies', icon: Truck },
  { value: ROLES.SHELTER, label: 'Shelter', desc: 'Request winter aid', icon: Home },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initialRole = ['DONOR', 'VOLUNTEER', 'SHELTER'].includes((params.get('role') || '').toUpperCase())
    ? params.get('role').toUpperCase()
    : ROLES.DONOR;

  const [form, setForm] = useState({
    role: initialRole,
    name: '',
    email: '',
    password: '',
    phone: '',
    city: '',
    address: '',
    organization_name: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await register(form);
      toast.success(`Account created! Welcome to BlanketRun, ${user.name}.`);
      navigate(ROLE_HOME_ROUTE[user.role] || '/', { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not complete registration.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-cream-100">
      <Navbar />
      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <div className="card p-7 sm:p-8">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-widest text-ember-600">Join BlanketRun</p>
            <h1 className="mt-1 font-display text-3xl text-ink-900">Create your account</h1>
            <p className="mt-1 text-sm text-ink-500">Choose how you want to participate in winter relief coordination.</p>
          </div>

          {error && (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              {ROLE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = form.role === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setForm({ ...form, role: opt.value })}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-forest-700 bg-forest-50 ring-2 ring-forest-700/15'
                        : 'border-cream-300 bg-white hover:border-forest-200'
                    }`}
                  >
                    <Icon className={`h-5 w-5 ${active ? 'text-forest-700' : 'text-ink-400'}`} />
                    <p className="mt-2 text-xs font-bold text-ink-900">{opt.label}</p>
                    <p className="mt-0.5 hidden text-[10px] leading-tight text-ink-500 sm:block">{opt.desc}</p>
                  </button>
                );
              })}
            </div>

            {form.role === ROLES.SHELTER && (
              <FormInput
                label="Shelter Name"
                name="organization_name"
                required
                value={form.organization_name}
                onChange={(e) => setForm({ ...form, organization_name: e.target.value })}
                placeholder="e.g., Hope Night Shelter"
              />
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                label="Full Name"
                name="name"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Your full name"
              />
              <FormInput
                label="Phone Number"
                name="phone"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98000 00000"
              />
            </div>

            <FormInput
              label="Email Address"
              name="email"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="you@example.com"
            />

            <FormInput
              label="Password"
              name="password"
              type="password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              hint="Min 8 chars with uppercase, lowercase, number, and symbol."
              placeholder="Create a strong password"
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
                label="Address"
                name="address"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Street & neighborhood"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-accent w-full py-3">
              <UserPlus className="h-4 w-4" />
              {submitting ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-ink-500">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-forest-700 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
