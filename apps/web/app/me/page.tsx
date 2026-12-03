import { redirect } from 'next/navigation';

/** Old address of the profile editor; it now lives in the dashboard. */
export default function MyProfilesPage() {
  redirect('/dashboard/player-profile');
}
