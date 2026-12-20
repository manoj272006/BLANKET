import DashboardLayout from '../../components/DashboardLayout';
import ProfileEditor from '../../components/ProfileEditor';

export default function VolunteerProfile() {
  return (
    <DashboardLayout title="Volunteer Profile" subtitle="Keep your contact info and availability up to date.">
      <ProfileEditor extraField="availability_note" />
    </DashboardLayout>
  );
}
