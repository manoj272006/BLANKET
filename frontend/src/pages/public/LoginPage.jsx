import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogIn, ShieldAlert } from 'lucide-react';
import Navbar from '../../components/Navbar';
import FormInput from '../../components/FormInput';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ROLE_HOME_ROUTE } from '../../constants/domain';
import { getApiErrorMessage } from '../../utils/format';

const DEV_ACCOUNTS = [
  { label: 'Coordinator (Admin)', email: 'admin@blanketrun.dev' },
  { label: 'Donor', email: 'donor@blanketrun.dev' },
  { label: 'Volunteer', email: 'volunteer@blanketrun.dev' },
  { label: 'Shelter', email: 'shelter@blanketrun.dev' },
];

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      toast.success(`Welcome back, ${user.name}!`);
      const destination = location.state?.from || ROLE_HOME_ROUTE[user.role] || '/';
      navigate(destination, { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-cream-100">
      <Navbar />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
        <div className="text-center">
          <h1 className="font-display text-3xl text-forest-900">Sign in to BlanketRun</h1>
          <p className="mt-2 text-sm text-ink-600">
            Access your donor, volunteer, shelter, or coordinator workspace.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card mt-8 space-y-4 p-6 sm:p-8 shadow-card">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          <FormInput
            label="Email Address"
            name="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />

          <FormInput
            label="Password"
            name="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
          />

          <button type="submit" disabled={submitting} className="btn-primary w-full py-3 text-base">
            <LogIn className="h-4 w-4" />
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>

          <p className="pt-1 text-center text-sm text-ink-500">
            New to BlanketRun?{' '}
            <Link to="/register" className="font-semibold text-forest-700 hover:underline">
              Create an account
            </Link>
          </p>
        </form>

        {/* Dev-only quick-fill helper (local server only) */}
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
          <div className="flex items-center gap-2 font-bold">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Local Dev Server Test Accounts
          </div>
          <p className="mt-1 text-amber-800">
            Available only when running <code>backend/src/local_server.py</code> (password: <code>WinterAid@2026</code>).
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {DEV_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword('WinterAid@2026');
                }}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
