import React, { useState } from 'react';
import {
  Button,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Key20Regular, SignOut20Regular } from '@fluentui/react-icons';
import { useAuth } from '../context/AuthContext';
import { changeAccountPassword } from '../services/authApi';

const useStyles = makeStyles({
  page: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    maxWidth: '720px',
  },
  card: {
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusLarge,
    padding: '20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
});

export const ProfilePage: React.FC = () => {
  const styles = useStyles();
  const { user, logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user) return null;

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!currentPassword || !newPassword) {
      setError('Please fill in all password fields.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await changeAccountPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Password updated. Other active sessions have been revoked.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${styles.page} ds-page-enter`}>
      <div>
        <Text size={600} weight="semibold" block>
          Account Profile
        </Text>
        <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
          Manage your DocuSense Spend account and session security.
        </Text>
      </div>

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          Account Details
        </Text>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
          <div>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} block>
              Name
            </Text>
            <Text weight="semibold" size={300}>
              {user.name || 'Not specified'}
            </Text>
          </div>
          <div>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} block>
              Email
            </Text>
            <Text weight="semibold" size={300}>
              {user.email}
            </Text>
          </div>
          <div>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }} block>
              Member Since
            </Text>
            <Text weight="semibold" size={300}>
              {new Date(user.createdAt).toLocaleDateString()}
            </Text>
          </div>
        </div>

        <div>
          <Button appearance="outline" icon={<SignOut20Regular />} onClick={() => void logout()}>
            Sign out
          </Button>
        </div>
      </div>

      <div className={styles.card}>
        <Text weight="semibold" size={400}>
          Change Password
        </Text>
        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}
        {success && (
          <MessageBar intent="success">
            <MessageBarBody>{success}</MessageBarBody>
          </MessageBar>
        )}

        <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxWidth: '400px' }}>
          <Field label="Current Password" required>
            <Input
              type="password"
              value={currentPassword}
              onChange={(_, d) => setCurrentPassword(d.value)}
            />
          </Field>
          <Field label="New Password" hint="8+ chars, at least 1 letter and 1 number" required>
            <Input
              type="password"
              value={newPassword}
              onChange={(_, d) => setNewPassword(d.value)}
            />
          </Field>
          <Field label="Confirm New Password" required>
            <Input
              type="password"
              value={confirmPassword}
              onChange={(_, d) => setConfirmPassword(d.value)}
            />
          </Field>
          <div>
            <Button appearance="primary" type="submit" icon={<Key20Regular />} disabled={saving}>
              {saving ? 'Updating...' : 'Update Password'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
