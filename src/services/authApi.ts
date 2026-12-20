export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
  role: string;
  createdAt: string;
}

let inMemoryCsrfToken = '';

export function getCsrfToken(): string {
  if (typeof document !== 'undefined' && document.cookie) {
    for (const part of document.cookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0 && part.slice(0, idx).trim() === 'ds_csrf') {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
  }
  return inMemoryCsrfToken;
}

export function setInMemoryCsrfToken(token?: string): void {
  if (token) inMemoryCsrfToken = token;
}

export function notifyUnauthorized(): void {
  inMemoryCsrfToken = '';
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ds:unauthorized'));
  }
}

export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const res = await fetch('/api/auth/me', {
    method: 'GET',
    credentials: 'include',
  });
  if (res.status === 401) return null;
  const data = (await res.json().catch(() => ({}))) as { user?: AuthUser; csrfToken?: string };
  if (!res.ok || !data.user) return null;
  setInMemoryCsrfToken(data.csrfToken);
  return data.user;
}

export async function loginAccount(params: {
  email: string;
  password: string;
  rememberMe?: boolean;
}): Promise<AuthUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: AuthUser;
    csrfToken?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || `Login failed (${res.status})`);
  }
  setInMemoryCsrfToken(data.csrfToken);
  return data.user;
}

export async function registerAccount(params: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as {
    user?: AuthUser;
    csrfToken?: string;
    error?: string;
  };
  if (!res.ok || !data.user) {
    throw new Error(data.error || `Registration failed (${res.status})`);
  }
  setInMemoryCsrfToken(data.csrfToken);
  return data.user;
}

export async function logoutAccount(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: { 'X-CSRF-Token': getCsrfToken() },
  });
  inMemoryCsrfToken = '';
}

export async function changeAccountPassword(params: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-CSRF-Token': getCsrfToken(),
    },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Failed to change password (${res.status})`);
  }
}
