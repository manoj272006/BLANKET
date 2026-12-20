import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Boxes,
  CheckSquare,
  ClipboardList,
  HeartHandshake,
  LayoutDashboard,
  Menu,
  PackagePlus,
  PlusCircle,
  Truck,
  User,
  Users,
} from 'lucide-react';
import Sidebar from './Sidebar';
import NotificationBell from './NotificationBell';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, ROLES } from '../constants/domain';

const NAV_BY_ROLE = {
  [ROLES.DONOR]: [
    { to: '/donor', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/donor/donate', label: 'Create Donation', icon: PackagePlus },
    { to: '/donor/donations', label: 'My Donations', icon: HeartHandshake },
    { to: '/donor/profile', label: 'Profile', icon: User },
  ],
  [ROLES.VOLUNTEER]: [
    { to: '/volunteer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/volunteer/available', label: 'Available Tasks', icon: ClipboardList },
    { to: '/volunteer/assigned', label: 'Assigned Tasks', icon: CheckSquare },
    { to: '/volunteer/profile', label: 'Profile', icon: User },
  ],
  [ROLES.SHELTER]: [
    { to: '/shelter', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/shelter/request', label: 'Request Supplies', icon: PlusCircle },
    { to: '/shelter/requests', label: 'My Requests', icon: ClipboardList },
    { to: '/shelter/profile', label: 'Shelter Profile', icon: User },
  ],
  [ROLES.ADMIN]: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/donations', label: 'Donations', icon: HeartHandshake },
    { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
    { to: '/admin/requests', label: 'Shelter Requests', icon: ClipboardList },
    { to: '/admin/volunteers', label: 'Volunteers & Tasks', icon: CheckSquare },
    { to: '/admin/deliveries', label: 'Deliveries', icon: Truck },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { to: '/admin/activity', label: 'Activity Logs', icon: Activity },
  ],
};

export default function DashboardLayout({ title, subtitle, actions, children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = NAV_BY_ROLE[user?.role] || [];

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="flex min-h-screen bg-cream-100">
      <Sidebar
        items={navItems}
        user={user}
        onLogout={handleLogout}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-cream-300/70 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-ink-700 hover:bg-cream-100 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-lg font-bold text-ink-900 sm:text-xl">{title}</h1>
              {subtitle && <p className="hidden text-xs text-ink-500 sm:block">{subtitle}</p>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {actions}
            <NotificationBell />
            <span className="hidden rounded-full bg-forest-50 px-3 py-1 text-xs font-semibold text-forest-700 sm:inline-flex">
              {ROLE_LABELS[user?.role] || user?.role}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
