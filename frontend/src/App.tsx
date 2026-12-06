import React, { useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PlatformShellLayout } from '@shared/layouts/PlatformShellLayout';
import { ToastViewport } from '@shared/ui/toast/ToastViewport';
import { SubscriptionsAdminPage } from '@features/subscriptions/presentation/pages/SubscriptionsAdminPage';
import { SubscriptionPlansAdminPage } from '@features/subscriptions/presentation/pages/SubscriptionPlansAdminPage';
import { NinjaRemoteTesterPage } from '@features/subscriptions/presentation/pages/NinjaRemoteTesterPage';
import { SocialWallPage } from '@features/social-wall/presentation/pages/SocialWallPage';
import { SocialUserProfilePage } from '@features/social-wall/presentation/pages/SocialUserProfilePage';
import { SocialModerationAdminPage } from '@features/social-wall/presentation/pages/SocialModerationAdminPage';
import {
  LoginPage,
  PasswordRecoveryPage,
  RegisterPage,
} from '@features/auth/presentation/pages/AuthPages';
import {
  BotDetailPage,
  BotsCatalogPage,
  MyBotsPage,
} from '@features/bots-catalog/presentation/pages/BotsCatalogPages';
import {
  BillingHistoryPage,
  MyLicensesPage,
  UserProfilePage,
} from '@features/account/presentation/pages/AccountPages';
import { ClientDashboardPage } from '@features/account/presentation/pages/ClientDashboardPage';
import { MySubscriptionsPage } from '@features/account/presentation/pages/MySubscriptionsPage';
import { LandingPage } from '@features/landing/presentation/pages/LandingPage';
import { NotFoundPage } from '@shared/ui/NotFoundPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const AppRoutes: React.FC = () => {
  const navigate = useNavigate();
  const [selectedLabLicense, setSelectedLabLicense] = useState<string | null>(
    null
  );

  const handleOpenLicenseInLab = (licenseKey: string) => {
    setSelectedLabLicense(licenseKey);
    navigate('/admin/ninja-lab');
  };

  return (
    <Routes>
      {/* Portal Público de Entrada / Landing Page de Alta Conversión */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/landing" element={<LandingPage />} />
      <Route path="/home" element={<LandingPage />} />

      {/* Vistas Públicas de Autenticación (Sin Menú Lateral) */}
      <Route path="/auth/login" element={<LoginPage />} />
      <Route path="/auth/register" element={<RegisterPage />} />
      <Route
        path="/auth/recover-password"
        element={<PasswordRecoveryPage />}
      />
      <Route path="/reset-password" element={<PasswordRecoveryPage />} />

      {/* Alias de rutas comunes para evitar 404 o puntos muertos */}
      <Route path="/login" element={<Navigate to="/auth/login" replace />} />
      <Route path="/register" element={<Navigate to="/auth/register" replace />} />
      <Route path="/recover" element={<Navigate to="/auth/recover-password" replace />} />
      <Route path="/recover-password" element={<Navigate to="/auth/recover-password" replace />} />
      <Route path="/admin" element={<Navigate to="/admin/subscriptions" replace />} />
      <Route path="/admin/dashboard" element={<Navigate to="/admin/subscriptions" replace />} />
      <Route path="/client" element={<Navigate to="/dashboard" replace />} />
      <Route path="/client/dashboard" element={<Navigate to="/dashboard" replace />} />
      <Route path="/mi-panel" element={<Navigate to="/dashboard" replace />} />
      <Route path="/clients" element={<Navigate to="/admin/clients" replace />} />
      <Route path="/clientes" element={<Navigate to="/admin/clients" replace />} />
      <Route path="/gestion-clientes" element={<Navigate to="/admin/clients" replace />} />
      <Route path="/admin/gestion-clientes" element={<Navigate to="/admin/clients" replace />} />
      <Route path="/plans" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/planes" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/admin/planes" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/admin/planes-membresia" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/planes-membresia" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/memberships" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/membresias" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/admin/memberships" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/admin/membresias" element={<Navigate to="/admin/plans" replace />} />
      <Route path="/subscriptions" element={<Navigate to="/admin/subscriptions" replace />} />
      <Route path="/suscripciones" element={<Navigate to="/admin/subscriptions" replace />} />
      <Route path="/admin/suscripciones" element={<Navigate to="/admin/subscriptions" replace />} />
      <Route path="/bots" element={<Navigate to="/catalog" replace />} />
      <Route path="/licenses" element={<Navigate to="/my-memberships" replace />} />
      <Route path="/my-licenses" element={<Navigate to="/my-memberships" replace />} />
      <Route path="/mis-licencias" element={<Navigate to="/my-memberships" replace />} />
      <Route path="/mis-suscripciones" element={<Navigate to="/my-memberships" replace />} />
      <Route path="/mis-bots" element={<Navigate to="/my-bots" replace />} />

      {/* Plantilla Administrativa y Portal Trader con Menú Lateral Colapsable */}
      <Route element={<PlatformShellLayout />}>
        {/* Módulos Fase 2: Panel Admin + Laboratorio Apagado Remoto + Red Social */}
        <Route
          path="/admin/subscriptions"
          element={
            <SubscriptionsAdminPage
              onSelectLicenseForLab={handleOpenLicenseInLab}
            />
          }
        />
        <Route
          path="/admin/clients"
          element={
            <SubscriptionsAdminPage
              onSelectLicenseForLab={handleOpenLicenseInLab}
            />
          }
        />
        <Route
          path="/admin/clientes"
          element={
            <SubscriptionsAdminPage
              onSelectLicenseForLab={handleOpenLicenseInLab}
            />
          }
        />
        <Route path="/admin/plans" element={<SubscriptionPlansAdminPage />} />
        <Route path="/admin/social" element={<SocialModerationAdminPage />} />
        <Route
          path="/admin/ninja-lab"
          element={
            <NinjaRemoteTesterPage initialLicenseKey={selectedLabLicense} />
          }
        />
        <Route path="/social" element={<SocialWallPage />} />
        <Route path="/social/user/:userId" element={<SocialUserProfilePage />} />

        {/* Módulos del Dashboard de Clientes: Resumen, Catálogo, Detalle, Licencias, Pagos y Perfil */}
        <Route path="/dashboard" element={<ClientDashboardPage />} />
        <Route path="/catalog" element={<BotsCatalogPage />} />
        <Route path="/catalog/:botId" element={<BotDetailPage />} />
        <Route path="/my-bots" element={<MyBotsPage />} />
        <Route path="/my-subscriptions" element={<MyLicensesPage />} />
        <Route path="/my-memberships" element={<MySubscriptionsPage />} />
        <Route path="/billing" element={<BillingHistoryPage />} />
        <Route path="/profile" element={<UserProfilePage />} />

        {/* Página 404 estructurada (sin puntos muertos) */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
};

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
        <ToastViewport />
      </BrowserRouter>
    </QueryClientProvider>
  );
};

export default App;
