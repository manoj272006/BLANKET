import DashboardLayout from '../../components/DashboardLayout';
import ProfileEditor from '../../components/ProfileEditor';

export default function DonorProfile() {
  return (
    <DashboardLayout title="Donor Profile" subtitle="Manage your contact details and default pickup address.">
      <ProfileEditor />
    </DashboardLayout>
  );
}
