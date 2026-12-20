import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import LoadingSpinner from './components/LoadingSpinner';
import { ROLES } from './constants/domain';

// Public pages (eagerly loaded for instant landing & login)
import LandingPage from './pages/public/LandingPage';
import AboutPage from './pages/public/AboutPage';
import HowItWorksPage from './pages/public/HowItWorksPage';
import ContactPage from './pages/public/ContactPage';
import LoginPage from './pages/public/LoginPage';
import RegisterPage from './pages/public/RegisterPage';

// Donor pages (lazy-loaded chunks)
const DonorDashboard = lazy(() => import('./pages/donor/DonorDashboard'));
const CreateDonation = lazy(() => import('./pages/donor/CreateDonation'));
const MyDonations = lazy(() => import('./pages/donor/MyDonations'));
const DonationDetails = lazy(() => import('./pages/donor/DonationDetails'));
const DonorProfile = lazy(() => import('./pages/donor/DonorProfile'));

// Volunteer pages (lazy-loaded chunks)
const VolunteerDashboard = lazy(() => import('./pages/volunteer/VolunteerDashboard'));
const AvailableTasks = lazy(() => import('./pages/volunteer/AvailableTasks'));
const AssignedTasks = lazy(() => import('./pages/volunteer/AssignedTasks'));
const TaskDetails = lazy(() => import('./pages/volunteer/TaskDetails'));
const VolunteerProfile = lazy(() => import('./pages/volunteer/VolunteerProfile'));

// Shelter pages (lazy-loaded chunks)
const ShelterDashboard = lazy(() => import('./pages/shelter/ShelterDashboard'));
const CreateRequest = lazy(() => import('./pages/shelter/CreateRequest'));
const MyRequests = lazy(() => import('./pages/shelter/MyRequests'));
const RequestDetails = lazy(() => import('./pages/shelter/RequestDetails'));
const ShelterProfile = lazy(() => import('./pages/shelter/ShelterProfile'));

// Admin pages (lazy-loaded chunks — isolates Recharts bundle to /admin/analytics)
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const DonationManagement = lazy(() => import('./pages/admin/DonationManagement'));
const InventoryManagement = lazy(() => import('./pages/admin/InventoryManagement'));
const ShelterRequests = lazy(() => import('./pages/admin/ShelterRequests'));
const VolunteerManagement = lazy(() => import('./pages/admin/VolunteerManagement'));
const DeliveryManagement = lazy(() => import('./pages/admin/DeliveryManagement'));
const UserManagement = lazy(() => import('./pages/admin/UserManagement'));
const Analytics = lazy(() => import('./pages/admin/Analytics'));
const ActivityLogs = lazy(() => import('./pages/admin/ActivityLogs'));

export default function App() {
  return (
    <Suspense fallback={<LoadingSpinner fullScreen label="Loading page..." />}>
      <Routes>
        {/* PUBLIC */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/how-it-works" element={<HowItWorksPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        {/* DONOR */}
        <Route path="/donor" element={<ProtectedRoute allowedRoles={[ROLES.DONOR]}><DonorDashboard /></ProtectedRoute>} />
        <Route path="/donor/donate" element={<ProtectedRoute allowedRoles={[ROLES.DONOR]}><CreateDonation /></ProtectedRoute>} />
        <Route path="/donor/donations" element={<ProtectedRoute allowedRoles={[ROLES.DONOR]}><MyDonations /></ProtectedRoute>} />
        <Route path="/donor/donations/:id" element={<ProtectedRoute allowedRoles={[ROLES.DONOR]}><DonationDetails /></ProtectedRoute>} />
        <Route path="/donor/profile" element={<ProtectedRoute allowedRoles={[ROLES.DONOR]}><DonorProfile /></ProtectedRoute>} />

        {/* VOLUNTEER */}
        <Route path="/volunteer" element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]}><VolunteerDashboard /></ProtectedRoute>} />
        <Route path="/volunteer/available" element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]}><AvailableTasks /></ProtectedRoute>} />
        <Route path="/volunteer/assigned" element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]}><AssignedTasks /></ProtectedRoute>} />
        <Route path="/volunteer/tasks/:id" element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]}><TaskDetails /></ProtectedRoute>} />
        <Route path="/volunteer/profile" element={<ProtectedRoute allowedRoles={[ROLES.VOLUNTEER]}><VolunteerProfile /></ProtectedRoute>} />

        {/* SHELTER */}
        <Route path="/shelter" element={<ProtectedRoute allowedRoles={[ROLES.SHELTER]}><ShelterDashboard /></ProtectedRoute>} />
        <Route path="/shelter/request" element={<ProtectedRoute allowedRoles={[ROLES.SHELTER]}><CreateRequest /></ProtectedRoute>} />
        <Route path="/shelter/requests" element={<ProtectedRoute allowedRoles={[ROLES.SHELTER]}><MyRequests /></ProtectedRoute>} />
        <Route path="/shelter/requests/:id" element={<ProtectedRoute allowedRoles={[ROLES.SHELTER]}><RequestDetails /></ProtectedRoute>} />
        <Route path="/shelter/profile" element={<ProtectedRoute allowedRoles={[ROLES.SHELTER]}><ShelterProfile /></ProtectedRoute>} />

        {/* ADMIN */}
        <Route path="/admin" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/donations" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><DonationManagement /></ProtectedRoute>} />
        <Route path="/admin/inventory" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><InventoryManagement /></ProtectedRoute>} />
        <Route path="/admin/requests" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><ShelterRequests /></ProtectedRoute>} />
        <Route path="/admin/volunteers" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><VolunteerManagement /></ProtectedRoute>} />
        <Route path="/admin/deliveries" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><DeliveryManagement /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><UserManagement /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><Analytics /></ProtectedRoute>} />
        <Route path="/admin/activity" element={<ProtectedRoute allowedRoles={[ROLES.ADMIN]}><ActivityLogs /></ProtectedRoute>} />

        {/* FALLBACK */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
