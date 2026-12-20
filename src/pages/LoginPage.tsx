import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Checkbox,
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
    maxWidth: '420px',
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    padding: '32px',
    boxShadow: tokens.shadow8,
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
});

export const LoginPage: React.FC = () => {
  const styles = useStyles();
  const navigate = useNavigate();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login({ email: email.trim(), password, rememberMe });
      navigate('/overview', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={`${styles.card} ds-page-enter`}>
        <div className={styles.brand}>
          <WalletCreditCard24Filled style={{ color: tokens.colorBrandForeground1, fontSize: '28px' }} />
          <div>
            <Text size={500} weight="semibold" block>
              DocuSense Spend
            </Text>
            <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>
              Intelligent Expense Management
            </Text>
          </div>
        </div>

        <div>
          <Text size={600} weight="semibold" block>
            Sign in
          </Text>
          <Text size={300} style={{ color: tokens.colorNeutralForeground3 }}>
            Access your private receipts, spending analytics, and budgets.
          </Text>
        </div>

        {error && (
          <MessageBar intent="error">
            <MessageBarBody>{error}</MessageBarBody>
          </MessageBar>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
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
              autoComplete="current-password"
              placeholder="Enter your password"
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

          <Checkbox
            label="Remember session on this device (30 days)"
            checked={rememberMe}
            onChange={(_, d) => setRememberMe(Boolean(d.checked))}
          />

          <Button appearance="primary" size="large" type="submit" disabled={submitting}>
            {submitting ? <Spinner size="tiny" label="Signing in..." /> : 'Sign in'}
          </Button>
        </form>

        <Text size={300} style={{ color: tokens.colorNeutralForeground2 }}>
          New to DocuSense Spend?{' '}
          <Link to="/register" style={{ color: tokens.colorBrandForeground1, fontWeight: 600 }}>
            Create an account
          </Link>
        </Text>
      </div>
    </div>
  );
};
