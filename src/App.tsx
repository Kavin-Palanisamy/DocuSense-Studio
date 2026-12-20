import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { FluentProvider, Spinner, webDarkTheme, webLightTheme } from '@fluentui/react-components';
import { AppLayout } from './components/Spend/AppLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PwaProvider } from './context/PwaContext';
import { SpendProvider, useSpend } from './context/SpendContext';
import { AddExpensePage } from './pages/AddExpensePage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AnalyzePage } from './pages/AnalyzePage';
import { CategoriesPage } from './pages/CategoriesPage';
import { LoginPage } from './pages/LoginPage';
import { OverviewDashboard } from './pages/OverviewDashboard';
import { ProfilePage } from './pages/ProfilePage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';

const ProtectedAppRoutes: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();
  const { settings } = useSpend();
  const theme = settings.appearance === 'dark' ? webDarkTheme : webLightTheme;

  if (loading) {
    return (
      <FluentProvider theme={theme}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Spinner size="large" label="Restoring session..." />
        </div>
      </FluentProvider>
    );
  }

  return (
    <FluentProvider theme={theme}>
      <BrowserRouter>
        {!isAuthenticated ? (
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        ) : (
          <AppLayout>
            <Routes>
              <Route path="/overview" element={<OverviewDashboard />} />
              <Route path="/add-expense" element={<AddExpensePage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/categories" element={<CategoriesPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/analyze/:analyzerId" element={<AnalyzePage />} />
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Routes>
          </AppLayout>
        )}
      </BrowserRouter>
    </FluentProvider>
  );
};

export function App() {
  return (
    <PwaProvider>
      <AuthProvider>
        <SpendProvider>
          <ProtectedAppRoutes />
        </SpendProvider>
      </AuthProvider>
    </PwaProvider>
  );
}

export default App;
