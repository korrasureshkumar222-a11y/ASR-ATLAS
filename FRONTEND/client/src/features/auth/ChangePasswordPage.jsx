import { useState } from 'react';
import { useChangePassword } from '../../api/hooks';
import PageHeader from '../../components/PageHeader';

export default function ChangePasswordPage() {
  const changePassword = useChangePassword();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    if (newPassword !== confirmPassword) {
      setMessage('New passwords do not match.');
      return;
    }
    try {
      await changePassword.mutateAsync({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setMessage('Password changed successfully.');
    } catch (error) {
      setMessage(error.message);
    }
  }

  return (
    <>
      <PageHeader title="Change password" subtitle="Update your account password" />
      <form className="admin-form" onSubmit={submit}>
        {message && <div className="notice">{message}</div>}
        <label>Current password<input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required autoComplete="current-password" /></label>
        <label>New password<input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required autoComplete="new-password" /></label>
        <label>Confirm new password<input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required autoComplete="new-password" /></label>
        <button className="button primary" disabled={changePassword.isPending}>{changePassword.isPending ? 'Saving...' : 'Change password'}</button>
      </form>
    </>
  );
}
