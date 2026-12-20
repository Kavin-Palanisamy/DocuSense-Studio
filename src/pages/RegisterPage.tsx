import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Badge,
  Button,
  Field,
  Input,
  makeStyles,
  MessageBar,
  MessageBarBody,
  Spinner,
  Text,
  tokens,
} from '@fluentui/react-components';
import { Eye20Regular, EyeOff20Regular, WalletCreditCard24Filled } from '@fluentui/react-icons';
import { useAuth } from '../context/AuthContext';

const useStyles = makeStyles({
  page: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    backgroundColor: tokens.colorNeutralBackground2,
  },
  card: {
    width: '100%',
    maxWidth: '440px',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    padding: '32px',
    boxShadow: tokens.shadow8,
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  reqs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '6px',
  },
});

export const RegisterPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const { register } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const hasMinLen = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const matches = password.length > 0 && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!hasMinLen || !hasLetter || !hasDigit) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (!matches) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await register({ name: name.trim(), email: email.trim(), password });
      setSuccess('Account created! Redirecting to your dashboard...');
      navigate('/overview', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Account creation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={`${styles.card} ds-page-enter`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <WalletCreditCard24Filled style={{ color: tokens.colorBrandForeground1, fontSize: '28px' }} />
          <div>
            <Text size={500} weight="semibold" block>
              DocuSense Spend
            </Text>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
              Create your personal workspace
            </Text>
          </div>
        </div>

        <div>
          <Text size={600} weight="semibold" block>
            Create account
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            Your receipts and expenses are isolated to your account.
          </Text>
        </div>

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

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <Field label="Full Name" required>
            <Input
              autoComplete="name"
              placeholder="Kavin Palanisamy"
              value={name}
              onChange={(_, d) => setName(d.value)}
            />
          </Field>

          <Field label="Email" required>
            <Input
              type="email"
              autoComplete="email"
              placeholder="name@company.com"
              value={email}
              onChange={(_, d) => setEmail(d.value)}
            />
          </Field>

          <Field label="Password" required>
            <Input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a strong password"
              value={password}
              onChange={(_, d) => setPassword(d.value)}
              contentAfter={
                <Button
                  type="button"
                  appearance="subtle"
                  size="small"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  icon={showPassword ? <EyeOff20Regular /> : <Eye20Regular />}
                  onClick={() => setShowPassword((p) => !p)}
                />
              }
            />
          </Field>

          <div className={styles.reqs} aria-label="Password requirements">
            <Badge appearance="tint" color={hasMinLen ? 'success' : 'subtle'}>
              8+ characters
            </Badge>
            <Badge appearance="tint" color={hasLetter ? 'success' : 'subtle'}>
              1 letter
            </Badge>
            <Badge appearance="tint" color={hasDigit ? 'success' : 'subtle'}>
              1 number
            </Badge>
            <Badge appearance="tint" color={matches ? 'success' : 'subtle'}>
              Passwords match
            </Badge>
          </div>

          <Field label="Confirm Password" required>
            <Input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(_, d) => setConfirmPassword(d.value)}
            />
          </Field>

          <Button appearance="primary" size="large" type="submit" disabled={submitting}>
            {submitting ? <Spinner size="tiny" label="Creating account..." /> : 'Create account'}
          </Button>
        </form>

        <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: tokens.colorBrandForeground1, fontWeight: 600 }}>
            Sign in
          </Link>
        </Text>
      </div>
    </div>
  );
};
