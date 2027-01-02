import { lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  Activity, ArrowRight, BarChart3, CalendarDays, Check, FileText, KeyRound,
  Eye, EyeOff, PenLine, Plus, Settings2,
  Stethoscope, Trash2, Users, ClipboardPlus, Package2, ReceiptText,
} from 'lucide-react';
import { Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import {
  getGetAdminSessionQueryKey, getGetClinicSettingsQueryKey,
  getListPatientsQueryKey, getListStaffUsersQueryKey,
  getStoredSessionRole,
  setActiveSessionRole,
  useChangeAdminPassword, useGetAdminSession, useGetClinicSettings,
  useLoginAdmin, useLogoutAdmin, useUpdateClinicSettings, useUpdateClinicServiceCatalog,
  useCreateStaffUser, useListStaffUsers, useUpdateStaffUser, useUpdateAdminProfile,
} from '@workspace/api-client-react';
import type { AdminSession, ClinicModule, ClinicSettings, ClinicService, StaffUser } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { RouteLink as Link } from '@/components/route-link';
import { BackButton } from '@/components/back-button';
import { hasSafeReturnRoute } from '@/lib/navigation';
import { notifySuccess, Select } from '@/components/clinic-ui';
import { StaffUserManagement } from '@/components/staff-user-management';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DIGITAL_WORKSPACE_ENABLED } from '@/lib/feature-flags';
import NotFound from '@/pages/not-found';
import PhoneInvoiceUploadPage from '@/pages/phone-invoice-upload-page';
import skinVedaLogo from '@assets/image_1796997899164.png';
import deskNavIcon from '@assets/dashboard_1796999572589.png';
import patientsNavIcon from '@assets/user_(4)_1796999633419.png';
import appointmentsNavIcon from '@assets/appointment_1796999893237.png';
import prescriptionsNavIcon from '@assets/prescription_1796999977906.png';
import handwrittenNavIcon from '@assets/graphic-tablet_1797963215208.png';
import pharmacyNavIcon from '@assets/drugs_1797000128901.png';
import billingNavIcon from '@assets/bill_1797963291513.png';
import reportsNavIcon from '@assets/analytics_1797962414967.png';
import settingsNavIcon from '@assets/settings_1797000242180.png';
import powerOffIcon from '@assets/power-off_1797000574054.png';
import emailIcon from '@assets/mail_1796998740142.png';
import passwordIcon from '@assets/padlock_1796998762807.png';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 15_000, refetchOnWindowFocus: false } },
});
queryClient.setQueryDefaults(getGetAdminSessionQueryKey(), { staleTime: 0 });
queryClient.setQueryDefaults(getListPatientsQueryKey(), { staleTime: 0, refetchOnWindowFocus: true });

const loadDashboardPage = () => import('@/pages/dashboard-page');
const loadClinicalPages = () => import('@/pages/clinical-pages');
const loadPharmacyPage = () => import('@/pages/pharmacy-page');
const loadBillingPages = () => import('@/pages/billing-reports-page');
const loadHandwrittenPrescriptionsPage = () => import('@/pages/handwritten-prescriptions-page');
const loadPrescriptionReviewPage = () => import('@/pages/prescription-review-page');

const DashboardPage = lazy(() => loadDashboardPage().then(({ DashboardPage }) => ({ default: DashboardPage })));
const AppointmentsPage = lazy(() => loadClinicalPages().then(({ AppointmentsPage }) => ({ default: AppointmentsPage })));
const PatientFormPage = lazy(() => loadClinicalPages().then(({ PatientFormPage }) => ({ default: PatientFormPage })));
const PatientRecordPage = lazy(() => loadClinicalPages().then(({ PatientRecordPage }) => ({ default: PatientRecordPage })));
const PatientsPage = lazy(() => loadClinicalPages().then(({ PatientsPage }) => ({ default: PatientsPage })));
const PrescriptionsPage = lazy(() => loadClinicalPages().then(({ PrescriptionsPage }) => ({ default: PrescriptionsPage })));
const PharmacyPage = lazy(() => loadPharmacyPage().then(({ PharmacyPage }) => ({ default: PharmacyPage })));
const BillingPage = lazy(() => loadBillingPages().then(({ BillingPage }) => ({ default: BillingPage })));
const loadReportsPage = () => import('@/pages/reports-analytics-page');
const ReportsPage = lazy(() => loadReportsPage().then(({ ReportsAnalyticsPage }) => ({ default: ReportsAnalyticsPage })));
const HandwrittenPrescriptionsPage = lazy(() => loadHandwrittenPrescriptionsPage().then(({ HandwrittenPrescriptionsPage }) => ({ default: HandwrittenPrescriptionsPage })));
const PrescriptionReviewPage = lazy(() => loadPrescriptionReviewPage().then(({ PrescriptionReviewPage }) => ({ default: PrescriptionReviewPage })));

function preloadRoute(href: string) {
  const path = href.split("?")[0];
  const loader = path === "/"
    ? loadDashboardPage
    : path === "/patients" || path.startsWith("/patients/") || path === "/appointments" || path === "/prescriptions"
      ? loadClinicalPages
      : path === "/pharmacy/resale-bills"
        ? loadBillingPages
        : path === "/pharmacy"
        ? loadPharmacyPage
        : path === "/reports"
          ? loadReportsPage
        : path === "/billing"
          ? loadBillingPages
          : path === "/handwritten-prescriptions"
            ? loadHandwrittenPrescriptionsPage
            : path === "/prescription-review" || path.startsWith("/prescription-review/")
              ? loadPrescriptionReviewPage
              : null;
  if (loader) void loader().catch(() => undefined);
}

function errorText(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return fallback;
}

function loginRetryAfterSeconds(error: unknown): number | null {
  if (!error || typeof error !== 'object' || !('data' in error)) return null;
  const data = error.data;
  if (!data || typeof data !== 'object' || !('retryAfterSeconds' in data)) return null;
  const seconds = data.retryAfterSeconds;
  return typeof seconds === 'number' && Number.isFinite(seconds)
    ? Math.max(0, Math.ceil(seconds))
    : null;
}

function isUnauthorizedSessionError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'status' in error && error.status === 401);
}

function sessionQueryRetry(failureCount: number, error: unknown): boolean {
  return !isUnauthorizedSessionError(error) && failureCount < 2;
}

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${remainder}`;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
          <AppRoutes />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

function AppRoutes() {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  useEffect(() => {
    const handleSessionExpired = () => {
      setActiveSessionRole(null);
      if (location === "/login" || location === "/receptionist") return;
      queryClient.clear();
      setLocation("/login");
    };
    window.addEventListener("skinveda:session-expired", handleSessionExpired);
    return () => window.removeEventListener("skinveda:session-expired", handleSessionExpired);
  }, [location, queryClient, setLocation]);
  return (
    <RoutedErrorBoundary resetKey={location}>
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route path="/receptionist" component={LoginPage} />
        <Route path="/invoice-phone-upload" component={PhoneInvoiceUploadPage} />
        <Route path="/" component={DeskRoute} />
        <Route path="/settings" component={SettingsRoute} />
        <Route path="/patients" component={PatientsRoute} />
        <Route path="/patients/new" component={PatientNewRoute} />
        <Route path="/patients/:id/edit">{(params) => <ProtectedRoute requiredModule="patients" denyProfile="doctor"><PatientFormPage id={params.id} /></ProtectedRoute>}</Route>
        <Route path="/patients/:id">{(params) => <ProtectedRoute><PatientRecordPage id={params.id} /></ProtectedRoute>}</Route>
        <Route path="/appointments" component={AppointmentsRoute} />
        <Route path="/prescriptions" component={PrescriptionsRoute} />
        <Route path="/prescription-review" component={PrescriptionReviewRoute} />
        <Route path="/prescription-review/:id" component={PrescriptionReviewRoute} />
        {DIGITAL_WORKSPACE_ENABLED && <Route path="/handwritten-prescriptions" component={HandwrittenPrescriptionsRoute} />}
        <Route path="/pharmacy/resale-bills" component={PharmacyResaleBillsRoute} />
        <Route path="/pharmacy" component={PharmacyRoute} />
        <Route path="/billing" component={BillingRoute} />
        <Route path="/reports" component={ReportsRoute} />
        <Route component={NotFound} />
      </Switch>
    </RoutedErrorBoundary>
  );
}

function RoutedErrorBoundary({ children, resetKey }: { children: ReactNode; resetKey: string }) {
  return <ErrorBoundary resetKey={resetKey}>{children}</ErrorBoundary>;
}

function LoginPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const hasStoredSessionRole = getStoredSessionRole() !== null;
  const session = useGetAdminSession({
    query: {
      retry: sessionQueryRetry,
      enabled: hasStoredSessionRole,
      queryKey: getGetAdminSessionQueryKey(),
    },
  });
  const login = useLoginAdmin();
  const [showPassword, setShowPassword] = useState(false);
  const [lockSeconds, setLockSeconds] = useState(0);
  const retryAfterSeconds = loginRetryAfterSeconds(login.error);
  const { register, handleSubmit, formState: { errors } } = useForm<{ identifier: string; password: string }>();
  useEffect(() => {
    if (session.data) setLocation('/');
  }, [session.data, setLocation]);
  useEffect(() => {
    if (retryAfterSeconds !== null) setLockSeconds(retryAfterSeconds);
    else setLockSeconds(0);
  }, [retryAfterSeconds]);
  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setTimeout(() => {
      setLockSeconds((remaining) => Math.max(0, remaining - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [lockSeconds]);

  function submit(values: { identifier: string; password: string }) {
    login.mutate({ data: { identifier: values.identifier.trim(), password: values.password } }, {
      onSuccess: (data) => {
        queryClient.clear();
        queryClient.setQueryData(getGetAdminSessionQueryKey(), data);
        setActiveSessionRole(data.role);
        setLocation('/');
      },
    });
  }

  return (
    <main className="login-page">
      <section className="login-layout fade-in" aria-label="SkinVeda staff sign in">
        <div className="login-form-side">
          <div className="login-form-wrap">
            <img className="login-brand-image" src={skinVedaLogo} alt="SkinVeda Skin, Hair, Laser Clinic" />
            <div className="login-heading">
              <h1>Sign in</h1>
            </div>
            <form onSubmit={handleSubmit(submit)} className="login-form" noValidate>
              <Field label="Email or username" htmlFor="login-identifier">
                <div className="login-input-row">
                  <img className="login-field-icon" src={emailIcon} alt="" aria-hidden="true" />
                  <input id="login-identifier" data-testid="input-email" type="text" autoComplete="username" maxLength={120} {...register('identifier', { required: 'Enter your email or username.', maxLength: 120 })} placeholder="Enter your email or username" className="login-field-control" />
                </div>
              </Field>
              <Field label="Password" htmlFor="login-password">
                <div className="login-input-row">
                  <img className="login-field-icon" src={passwordIcon} alt="" aria-hidden="true" />
                  <input id="login-password" data-testid="input-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" maxLength={200} {...register('password', { required: 'Enter your password.', maxLength: 200 })} placeholder="Enter your password" className="login-field-control login-password-control" />
                  <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((visible) => !visible)} className="login-password-toggle">
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>
              {(errors.identifier || errors.password || login.isError) && <div role="alert" data-testid="status-login-error" className="notice notice-error">{errors.identifier?.message || errors.password?.message || (retryAfterSeconds !== null ? lockSeconds > 0 ? `Sign-in is temporarily locked. Try again in ${formatCountdown(lockSeconds)}.` : 'The sign-in lock has expired. You can try again now.' : errorText(login.error, 'Sign in could not be completed. Check your details and try again.'))}</div>}
              <button data-testid="button-login" type="submit" disabled={login.isPending || lockSeconds > 0} className="button-primary w-full">
                {login.isPending ? <><span className="mini-loader" /> Signing in…</> : lockSeconds > 0 ? <>Try again in {formatCountdown(lockSeconds)}</> : <>Sign in <ArrowRight size={17} /></>}
              </button>
            </form>
            {session.isLoading && <div className="mt-5 h-1 animate-pulse rounded bg-secondary" aria-label="Checking session" />}
          </div>
        </div>
      </section>
    </main>
  );
}

function DeskRoute() {
  const session = useGetAdminSession({ query: { retry: sessionQueryRetry } });
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!session.isLoading && !session.data && isUnauthorizedSessionError(session.error)) setLocation('/login');
    else if (session.data && !hasModule(session.data, 'dashboard')) setLocation(firstAllowedRoute(session.data));
  }, [session.isLoading, session.data, session.error, setLocation]);
  if (session.isLoading) return <LoadingPage label="Opening your desk" />;
  if (session.error && !isUnauthorizedSessionError(session.error)) return <SessionCheckPage onRetry={() => void session.refetch()} />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  if (!hasModule(session.data, 'dashboard')) return <LoadingPage label="Opening your assigned workspace" />;
  return <AppShell session={session.data}><DashboardPage isReceptionist={session.data.profile === 'receptionist'} /></AppShell>;
}

function SettingsRoute() {
  const session = useGetAdminSession({ query: { retry: sessionQueryRetry } });
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!session.isLoading && !session.data && isUnauthorizedSessionError(session.error)) setLocation('/login');
  }, [session.isLoading, session.data, session.error, setLocation]);
  if (session.isLoading) return <LoadingPage label="Loading clinic workspace" />;
  if (session.error && !isUnauthorizedSessionError(session.error)) return <SessionCheckPage onRetry={() => void session.refetch()} />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  return <AppShell session={session.data}>{session.data.role === 'admin' ? <SettingsPage session={session.data} /> : <AccountSettingsPage session={session.data} />}</AppShell>;
}

function ProtectedRoute({ children, requiredModule, profile, denyProfile }: { children: ReactNode; requiredModule?: ClinicModule; profile?: 'receptionist' | 'doctor'; denyProfile?: 'receptionist' | 'doctor' }) {
  const session = useGetAdminSession({ query: { retry: sessionQueryRetry } });
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (session.data && requiredModule && !hasModule(session.data, requiredModule)) {
      setLocation(firstAllowedRoute(session.data));
    } else if (session.data && profile && !matchesProfile(session.data, profile)) {
      setLocation(firstAllowedRoute(session.data));
    } else if (session.data && denyProfile && session.data.profile === denyProfile) {
      setLocation(firstAllowedRoute(session.data));
    }
  }, [requiredModule, profile, denyProfile, session.data, setLocation]);
  useEffect(() => {
    if (!session.isLoading && !session.data && isUnauthorizedSessionError(session.error)) setLocation('/login');
  }, [session.isLoading, session.data, session.error, setLocation]);
  if (session.isLoading) return <LoadingPage label="Loading clinic workspace" />;
  if (session.error && !isUnauthorizedSessionError(session.error)) return <SessionCheckPage onRetry={() => void session.refetch()} />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  if ((requiredModule && !hasModule(session.data, requiredModule)) || (profile && !matchesProfile(session.data, profile)) || (denyProfile && session.data.profile === denyProfile)) return <LoadingPage label="Opening your assigned workspace" />;
  return <AppShell session={session.data}>{children}</AppShell>;
}

function PatientNewRoute() { return <ProtectedRoute requiredModule="patients"><PatientFormPage /></ProtectedRoute>; }
function PatientsRoute() { return <ProtectedRoute requiredModule="patients"><PatientsPage /></ProtectedRoute>; }
function AppointmentsRoute() { return <ProtectedRoute requiredModule="appointments"><AppointmentsPage /></ProtectedRoute>; }
function PrescriptionsRoute() { return <ProtectedRoute requiredModule="prescriptions"><PrescriptionsPage /></ProtectedRoute>; }
function PrescriptionReviewRoute() { return <ProtectedRoute requiredModule="prescriptionReview" denyProfile="doctor"><PrescriptionReviewPage /></ProtectedRoute>; }
function HandwrittenPrescriptionsRoute() { return <ProtectedRoute requiredModule="prescriptions" profile="doctor"><HandwrittenPrescriptionsPage /></ProtectedRoute>; }
function PharmacyRoute() { return <ProtectedRoute requiredModule="pharmacy"><PharmacyPage /></ProtectedRoute>; }
function BillingRoute() { return <ProtectedRoute requiredModule="billing"><BillingPage /></ProtectedRoute>; }
function PharmacyResaleBillsRoute() { return <ProtectedRoute requiredModule="pharmacyResale"><BillingPage pharmacyResaleMode /></ProtectedRoute>; }
function ReportsRoute() { return <ProtectedRoute requiredModule="reports"><ReportsPage /></ProtectedRoute>; }

function hasModule(session: AdminSession, module: ClinicModule): boolean {
  return session.role === 'admin' || session.modules.includes(module);
}

function matchesProfile(session: AdminSession, profile: 'receptionist' | 'doctor'): boolean {
  return session.profile === profile || (profile === 'doctor' && session.role === 'admin');
}

function firstAllowedRoute(session: AdminSession): string {
  if (hasModule(session, 'dashboard')) return '/';
  const routes: [ClinicModule, string][] = [
    ['patients', '/patients'],
    ['appointments', '/appointments'],
    ...(session.profile === 'receptionist'
      ? [
          ['prescriptionReview', '/prescription-review'] as [ClinicModule, string],
          ['prescriptions', '/prescriptions'] as [ClinicModule, string],
        ]
      : [['prescriptions', '/prescriptions'] as [ClinicModule, string]]),
    ['pharmacy', '/pharmacy'],
    ['pharmacyResale', '/pharmacy/resale-bills'],
    ['billing', '/billing'],
    ['reports', '/reports'],
  ];
  return routes.find(([module]) => hasModule(session, module))?.[1] ?? '/settings';
}

function AppShell({ session, children }: { session: AdminSession; children: ReactNode }) {
  const [location] = useLocation();
  const [appointmentFormOpen, setAppointmentFormOpen] = useState(false);
  const [prescriptionFormOpen, setPrescriptionFormOpen] = useState(false);
  const allLinks = [
    { href: '/', label: 'Desk', icon: deskNavIcon },
    { href: '/patients', label: 'Patients', icon: patientsNavIcon },
    { href: '/appointments', label: 'Appointments', icon: appointmentsNavIcon },
    { href: '/prescriptions', label: 'Prescriptions', icon: prescriptionsNavIcon },
    { href: '/prescription-review', label: 'Prescription Review', icon: prescriptionsNavIcon },
    ...(DIGITAL_WORKSPACE_ENABLED ? [{ href: '/handwritten-prescriptions', label: 'Digital', icon: handwrittenNavIcon }] : []),
    { href: '/pharmacy/resale-bills', label: 'Resale Bills', icon: pharmacyNavIcon },
    { href: '/pharmacy', label: 'Pharmacy', icon: pharmacyNavIcon },
    { href: '/billing', label: 'Billing', icon: billingNavIcon },
    { href: '/reports', label: 'Reports', icon: reportsNavIcon },
    { href: '/settings', label: 'Settings', icon: settingsNavIcon },
  ];
  const moduleByRoute: Record<string, ClinicModule> = {
    '/': 'dashboard',
    '/patients': 'patients',
    '/appointments': 'appointments',
    '/prescriptions': 'prescriptions',
    '/prescription-review': 'prescriptionReview',
    '/handwritten-prescriptions': 'prescriptions',
    '/pharmacy/resale-bills': 'pharmacyResale',
    '/pharmacy': 'pharmacy',
    '/billing': 'billing',
    '/reports': 'reports',
  };
  const links = allLinks.filter((item) => {
    if (item.href === '/settings') return true;
    if (!DIGITAL_WORKSPACE_ENABLED && item.href === '/handwritten-prescriptions') return false;
    if (session.profile === 'receptionist' && item.href === '/handwritten-prescriptions') return false;
    if (session.profile === 'doctor' && item.href === '/prescription-review') return false;
    const required = moduleByRoute[item.href];
    return !required || hasModule(session, required);
  });
  const activeLink = links.find((item) => item.href === location || (item.href !== '/' && location.startsWith(item.href + '/')));
  const isPatientSubroute = location.startsWith('/patients/');
  const showHeaderBack = Boolean(activeLink && (
    (location === '/' && hasSafeReturnRoute())
    || isPatientSubroute
    || (location === '/prescription-review' && hasSafeReturnRoute())
    || location.startsWith('/prescription-review/')
    || (location === '/settings' && hasSafeReturnRoute())
    || (location === '/patients' && hasSafeReturnRoute())
    || (location === '/appointments' && hasSafeReturnRoute())
    || (location === '/prescriptions' && hasSafeReturnRoute())
    || (location === '/pharmacy' && hasSafeReturnRoute())
    || (location === '/billing' && hasSafeReturnRoute())
  ));
  useEffect(() => {
    if (location !== '/appointments') setAppointmentFormOpen(false);
  }, [location]);
  useEffect(() => {
    if (location !== '/prescriptions') setPrescriptionFormOpen(false);
  }, [location]);
  useEffect(() => {
    const handleAppointmentFormState = (event: Event) => {
      setAppointmentFormOpen((event as CustomEvent<boolean>).detail);
    };
    window.addEventListener('skinveda:appointment-form-state', handleAppointmentFormState);
    return () => window.removeEventListener('skinveda:appointment-form-state', handleAppointmentFormState);
  }, []);
  useEffect(() => {
    const handlePrescriptionFormState = (event: Event) => {
      setPrescriptionFormOpen((event as CustomEvent<boolean>).detail);
    };
    window.addEventListener('skinveda:prescription-form-state', handlePrescriptionFormState);
    return () => window.removeEventListener('skinveda:prescription-form-state', handlePrescriptionFormState);
  }, []);
  useEffect(() => {
    const activeItem = document.querySelector<HTMLElement>("#clinic-primary-navigation .clinic-bottom-nav-item[aria-current='page']");
    activeItem?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [location]);
  return (
    <div className="app-frame bg-white">
      <aside className="clinic-sidebar">
        <div className="clinic-sidebar-brand"><img src={skinVedaLogo} alt="SkinVeda Skin, Hair, Laser Clinic" /></div>
        <nav id="clinic-sidebar-navigation" className="clinic-sidebar-nav" aria-label="Desktop primary navigation">
          {links.map((item) => {
            const isActive = location === item.href || (item.href !== '/' && location.startsWith(item.href + '/'));
            return <Link
              key={item.href}
              href={item.href}
              captureSource={false}
              onPointerEnter={() => preloadRoute(item.href)}
              onPointerDown={() => preloadRoute(item.href)}
              onFocus={() => preloadRoute(item.href)}
              data-testid={`desktop-link-${item.href === '/' ? 'desk' : item.href.slice(1)}`}
              aria-label={item.label}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`nav-item clinic-nav-item ${isActive ? 'nav-item-active' : ''}`}
            >
              <img className="clinic-nav-icon" src={item.icon} alt="" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>;
          })}
        </nav>
      </aside>
      <main className="clinic-main min-w-0 flex-1 bg-white">
        <header className={`sticky top-0 z-10 flex h-[60px] items-center justify-between border-b border-border bg-white px-6 md:px-10${location === '/settings' ? ' clinic-settings-topbar' : ''}`}>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {showHeaderBack && activeLink && <BackButton fallback={location === '/' ? '/appointments' : location === '/settings' || location === '/billing' ? '/' : activeLink.href} />}
            <div className="clinic-header-breadcrumb flex min-w-0 items-center gap-2 text-sm text-muted-foreground"><span>SkinVeda</span><span className="text-border">/</span><span className="truncate font-medium text-foreground">{activeLink?.label || 'Workspace'}</span></div>
          </div>
          {location === '/patients' && <Link href="/patients/new" className="button-primary"><Users size={16} />Register patient</Link>}
          {location === '/appointments' && session.profile !== 'doctor' && !appointmentFormOpen && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-appointment'))}><CalendarDays size={16} />New appointment</button>}
          {location === '/prescriptions' && session.profile !== 'doctor' && !prescriptionFormOpen && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-prescription'))}><ClipboardPlus size={16} />New prescription</button>}
          {location === '/billing' && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-invoice'))}><Plus size={16} />New invoice</button>}
        </header>
        <Suspense fallback={<RouteLoadingFallback />}>
          <div key={location} className="clinic-route-content">{children}</div>
        </Suspense>
      </main>
      <nav id="clinic-primary-navigation" className="clinic-bottom-nav" aria-label="Primary navigation">
        {links.map((item) => {
          const isActive = location === item.href || (item.href !== '/' && location.startsWith(item.href + '/'));
          return <Link
            key={item.href}
            href={item.href}
            captureSource={false}
            onPointerEnter={() => preloadRoute(item.href)}
            onPointerDown={() => preloadRoute(item.href)}
            onFocus={() => preloadRoute(item.href)}
            data-testid={`link-${item.href === '/' ? 'desk' : item.href.slice(1)}`}
            aria-label={item.label}
            title={item.label}
            aria-current={isActive ? 'page' : undefined}
            className={`clinic-bottom-nav-item${isActive ? ' is-active' : ''}`}
          >
            <img className="clinic-nav-icon" src={item.icon} alt="" aria-hidden="true" />
            <span>{item.label}</span>
          </Link>;
        })}
      </nav>
    </div>
  );
}

function SettingsPage({ session }: { session: AdminSession }) {
  const settingsQuery = useGetClinicSettings();
  const update = useUpdateClinicSettings();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ClinicSettings | null>(null);
  const [serviceDraft, setServiceDraft] = useState<{ name: string; fee: string; category: 'consultation' | 'procedure' }>({ name: '', fee: '', category: 'consultation' });
  const [formError, setFormError] = useState('');
  const [serviceError, setServiceError] = useState('');
  const [assetError, setAssetError] = useState('');
  const [assetBusy, setAssetBusy] = useState<'signature' | 'stamp' | null>(null);
  useEffect(() => {
    if (settingsQuery.data && draft === null) {
      const settings = structuredClone(settingsQuery.data);
      settings.printPreferences.prescriptionPaper = 'A4';
      setDraft(settings);
    }
  }, [settingsQuery.data, draft]);

  const updateGroup = <K extends keyof ClinicSettings>(key: K, value: ClinicSettings[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
  };
  function changeField(group: 'clinic' | 'doctor', key: string, value: string) {
    if (!draft) return;
    setDraft({ ...draft, [group]: { ...draft[group], [key]: value } } as ClinicSettings);
  }
  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setFormError('');
    if (!draft.clinic.name.trim()) {
      setFormError('Add a clinic name before saving.');
      return;
    }
    if (draft.services.some((service) => !service.name.trim() || !Number.isFinite(service.feePaise) || service.feePaise < 0)) {
      setFormError('Each service needs a name and a non-negative fee.');
      return;
    }
    update.mutate({ data: draft }, {
      onSuccess: (data) => {
        setDraft(structuredClone(data));
        queryClient.setQueryData(getGetClinicSettingsQueryKey(), data);
        notifySuccess('Clinic settings saved successfully.');
      },
      onError: (error) => setFormError(errorText(error, 'Settings could not be saved. Please try again.')),
    });
  }

  function updatePrintAsset(kind: 'signature' | 'stamp', dataUrl: string) {
    if (!draft) return;
    const key = kind === 'signature' ? 'signatureImageDataUrl' : 'stampImageDataUrl';
    const printPreferences = { ...draft.printPreferences, [key]: dataUrl };
    updateGroup('printPreferences', printPreferences);
    queryClient.setQueryData<ClinicSettings>(getGetClinicSettingsQueryKey(), (current) =>
      current ? { ...current, printPreferences: { ...current.printPreferences, [key]: dataUrl } } : current,
    );
  }

  async function uploadPrintAsset(kind: 'signature' | 'stamp', file: File) {
    setAssetError('');
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setAssetError('Choose a PNG or JPEG image.');
      return;
    }
    if (file.size > 250 * 1024) {
      setAssetError('Signature and stamp images must be 250 KB or smaller.');
      return;
    }
    setAssetBusy(kind);
    try {
      const formData = new FormData();
      formData.set('file', file);
      const response = await fetch(`/api/settings/assets/${kind}`, {
        method: 'POST',
        headers: { 'x-skinveda-session-role': 'admin' },
        body: formData,
      });
      const result = await response.json() as { dataUrl?: string; error?: string };
      if (!response.ok || !result.dataUrl) throw new Error(result.error || 'Image upload failed.');
      updatePrintAsset(kind, result.dataUrl);
    } catch (error) {
      setAssetError(errorText(error, 'Image upload failed. Please try again.'));
    } finally {
      setAssetBusy(null);
    }
  }

  async function removePrintAsset(kind: 'signature' | 'stamp') {
    setAssetError('');
    setAssetBusy(kind);
    try {
      const response = await fetch(`/api/settings/assets/${kind}`, {
        method: 'DELETE',
        headers: { 'x-skinveda-session-role': 'admin' },
      });
      if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(result.error || 'Image could not be removed.');
      }
      updatePrintAsset(kind, '');
    } catch (error) {
      setAssetError(errorText(error, 'Image could not be removed. Please try again.'));
    } finally {
      setAssetBusy(null);
    }
  }

  const visibleServices = draft?.services.filter((service) => service.active !== false) ?? [];

  function addService() {
    setServiceError('');
    const name = serviceDraft.name.trim();
    const feeRupees = Number(serviceDraft.fee);
    if (!name) return setServiceError('Enter a service name.');
    if (!serviceDraft.fee.trim() || !Number.isFinite(feeRupees) || feeRupees < 0) return setServiceError('Enter a valid non-negative fee.');
    const newService: ClinicService = { id: crypto.randomUUID(), name, category: serviceDraft.category, feePaise: Math.round(feeRupees * 100), active: true };
    updateGroup('services', [...(draft?.services || []), newService]);
    setServiceDraft({ name: '', fee: '', category: 'consultation' });
  }

  if (settingsQuery.isLoading || (!draft && !settingsQuery.isError)) return <SettingsSkeleton />;
  if (settingsQuery.isError || !draft) {
    return <div className="settings-page mx-auto max-w-[920px] px-5 py-12 md:px-9"><section className="panel p-7"><ErrorState title="Settings couldn’t be loaded" message="Your saved clinic details are not available right now." onRetry={() => settingsQuery.refetch()} /></section></div>;
  }

  return (
    <div className="settings-page clinic-settings-page w-full px-4 pb-14 pt-5 sm:px-6 lg:px-10">
      <div className="mb-7 rise-in">
        <div><p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-primary">Workspace configuration</p><h1 className="font-display text-3xl font-bold tracking-[-.04em] md:text-[38px]">Clinic settings</h1><p className="mt-2 text-sm text-muted-foreground">Set your clinic up once. Changes are saved to your admin workspace.</p></div>
      </div>
      <AccountPanel session={session} />
      <AdminProfilePanel session={session} />
      <PasswordPanel />
      <form onSubmit={saveSettings} className="space-y-5">
        <section className="panel p-5 md:p-7">
          <PanelHeading title="Clinic identity" description="The details used across your clinic workspace and printed documents." />
          <div className="mt-6 grid gap-x-5 gap-y-4 md:grid-cols-2">
            <Field label="Clinic name" htmlFor="clinic-name"><input id="clinic-name" data-testid="input-clinic-name" className="input-control" value={draft.clinic.name} onChange={(e) => changeField('clinic', 'name', e.target.value)} placeholder="Clinic name" /></Field>
            <Field label="Phone number" htmlFor="clinic-phone"><input id="clinic-phone" data-testid="input-clinic-phone" className="input-control" type="tel" value={draft.clinic.phone} onChange={(e) => changeField('clinic', 'phone', e.target.value)} placeholder="+91 00000 00000" /></Field>
            <Field label="Clinic address" htmlFor="clinic-address" className="md:col-span-2"><textarea id="clinic-address" data-testid="input-clinic-address" className="input-control address-textarea" value={draft.clinic.address} onChange={(e) => changeField('clinic', 'address', e.target.value)} placeholder="Street, locality, city, PIN code" /></Field>
            <Field label="GSTIN" htmlFor="clinic-gstin"><input id="clinic-gstin" data-testid="input-clinic-gstin" className="input-control" value={draft.clinic.gstin} onChange={(e) => changeField('clinic', 'gstin', e.target.value.toUpperCase())} placeholder="Optional" /></Field>
            <Field label="Drug licence number" htmlFor="clinic-licence"><input id="clinic-licence" data-testid="input-clinic-licence" className="input-control" value={draft.clinic.drugLicenceNumber} onChange={(e) => changeField('clinic', 'drugLicenceNumber', e.target.value)} placeholder="Optional" /></Field>
          </div>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading title="Primary doctor" description="Professional details for your clinic’s principal doctor." />
          <div className="mt-6 grid gap-x-5 gap-y-4 md:grid-cols-2 lg:grid-cols-3">
            <Field label="Doctor name" htmlFor="doctor-name"><input id="doctor-name" data-testid="input-doctor-name" className="input-control" value={draft.doctor.name} onChange={(e) => changeField('doctor', 'name', e.target.value)} placeholder="Full name" /></Field>
            <Field label="Qualification" htmlFor="doctor-qualification"><input id="doctor-qualification" data-testid="input-doctor-qualification" className="input-control" value={draft.doctor.qualification} onChange={(e) => changeField('doctor', 'qualification', e.target.value)} placeholder="e.g. MBBS, MD" /></Field>
            <Field label="Registration number" htmlFor="doctor-registration"><input id="doctor-registration" data-testid="input-doctor-registration" className="input-control" value={draft.doctor.registrationNumber} onChange={(e) => changeField('doctor', 'registrationNumber', e.target.value)} placeholder="Medical council registration" /></Field>
          </div>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading title="Consultation & procedure fees" description="Manage the services and prices available when billing a prescription." />
          <div className="mt-5 overflow-hidden rounded-xl border border-border">
            <div className="hidden grid-cols-[minmax(0,1fr)_140px_110px_40px] gap-2 bg-[#f8f7f3] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground md:grid"><span>Service</span><span>Type</span><span>Fee (₹)</span><span /></div>
            {visibleServices.length ? visibleServices.map((service) => <ServiceRow key={service.id} service={service} onChange={(next) => updateGroup('services', draft.services.map((item) => item.id === service.id ? next : item))} onRemove={() => updateGroup('services', draft.services.filter((item) => item.id !== service.id))} />) : <div className="px-4 py-6 text-center"><p className="text-xs font-semibold">No services added</p><p className="mt-1 text-[11px] text-muted-foreground">Your service list is currently empty. Add only services you offer.</p></div>}
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_140px_110px_auto]">
            <input aria-label="New service name" data-testid="input-service-name" className="input-control" value={serviceDraft.name} onChange={(e) => setServiceDraft({ ...serviceDraft, name: e.target.value })} placeholder="New service name" />
            <Select aria-label="New service type" className="service-category-select" value={serviceDraft.category} onChange={(value) => setServiceDraft({ ...serviceDraft, category: value as 'consultation' | 'procedure' })}><option value="consultation">Consultation</option><option value="procedure">Procedure</option></Select>
            <input aria-label="New service fee in rupees" data-testid="input-service-fee" className="input-control" type="number" min="0" step="0.01" value={serviceDraft.fee} onChange={(e) => setServiceDraft({ ...serviceDraft, fee: e.target.value })} placeholder="Fee in ₹" />
            <button type="button" data-testid="button-add-service" onClick={addService} className="button-secondary justify-center"><Plus size={15} /><span className="md:hidden">Add service</span></button>
          </div>
          {serviceError && <p role="alert" className="mt-2 text-xs text-destructive">{serviceError}</p>}
          <p className="mt-2 text-[11px] text-muted-foreground">Fees are entered in rupees and saved as paise.</p>
        </section>
        <section className="panel p-5 md:p-7">
          <div className="flex flex-wrap gap-3">
            <div className="paper-option paper-option-active" role="status" aria-label="A4 paper is selected">
              <span className="flex h-8 w-7 items-center justify-center border border-current/20 text-[9px] font-bold">A4</span>
              <span><b className="block text-xs">A4 paper</b><small className="mt-0.5 block text-[10px] text-muted-foreground">Standard full-size</small></span>
              <Check size={15} className="ml-2 text-primary" />
            </div>
          </div>
          <div className="mt-6 border-t border-border pt-5">
            <div className="mb-4">
              <h3 className="text-sm font-semibold">Prescription signature and clinic stamp</h3>
              <p className="mt-1 text-xs text-muted-foreground">Uploaded images are saved immediately and appear automatically on prescriptions. Use PNG or JPEG files up to 250 KB.</p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {([
                { kind: 'signature', key: 'signatureImageDataUrl', title: 'Doctor signature', alt: 'Saved doctor signature' },
                { kind: 'stamp', key: 'stampImageDataUrl', title: 'Clinic stamp', alt: 'Saved clinic stamp' },
              ] as const).map((asset) => {
                const imageUrl = draft.printPreferences[asset.key] || '';
                return <div key={asset.kind} className="grid min-h-[124px] grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border border-border p-4">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold">{asset.title}</p>
                    {imageUrl
                      ? <img src={imageUrl} alt={asset.alt} className="mt-2 h-14 max-w-full border border-border object-contain p-1" />
                      : <p className="mt-2 text-xs text-muted-foreground">No image uploaded</p>}
                  </div>
                  <div className="flex flex-col gap-2">
                    <label className={`button-secondary cursor-pointer justify-center ${assetBusy ? 'pointer-events-none opacity-60' : ''}`}>
                      {assetBusy === asset.kind ? <span className="mini-loader" /> : <FileText size={14} />}
                      {assetBusy === asset.kind ? 'Uploading…' : 'Upload'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        className="sr-only"
                        disabled={assetBusy !== null}
                        onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          event.currentTarget.value = '';
                          if (file) void uploadPrintAsset(asset.kind, file);
                        }}
                      />
                    </label>
                    {imageUrl && <button type="button" className="button-secondary justify-center" disabled={assetBusy !== null} onClick={() => void removePrintAsset(asset.kind)}><Trash2 size={14} />Remove</button>}
                  </div>
                </div>;
              })}
            </div>
            {assetError && <p role="alert" className="mt-3 text-xs text-destructive">{assetError}</p>}
          </div>
        </section>
        {formError && <div role="alert" data-testid="status-settings-error" className="notice notice-error">{formError}</div>}
        <div className="sticky bottom-3 z-[5] flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white/95 p-3 shadow-md backdrop-blur md:px-5">
          <p className="hidden text-xs text-muted-foreground sm:block">Your changes are not saved until you select Save settings.</p>
          <button type="submit" data-testid="button-save-settings" disabled={update.isPending} className="button-primary ml-auto min-w-[158px]">{update.isPending ? <><span className="mini-loader" /> Saving…</> : <><Check size={16} /> Save settings</>}</button>
        </div>
      </form>
      <p className="mt-5 text-xs leading-5 text-muted-foreground">Reception sign-in is managed with other staff accounts below.</p>
      <StaffUserManagement />
    </div>
  );
}

function AccountSettingsPage({ session }: { session: AdminSession }) {
  return <div className="reception-account-page settings-page mx-auto w-full max-w-[920px] px-4 pb-14 pt-5 sm:px-6 sm:pt-8 md:px-9">
    <div className="mb-7"><p className="mb-2 text-sm font-bold uppercase tracking-[.16em] text-primary">Signed-in account</p><h1 className="font-display text-3xl font-bold tracking-[-.04em] md:text-[38px]">Settings</h1><p className="mt-2 text-base text-muted-foreground">View your account and sign out securely.</p></div>
    <AccountPanel session={session} />
    {session.profile === 'receptionist' && session.modules.includes('settings') && <ClinicServiceFeesEditor />}
  </div>;
}

function ClinicServiceFeesEditor() {
  const settingsQuery = useGetClinicSettings();
  const updateServices = useUpdateClinicServiceCatalog();
  const queryClient = useQueryClient();
  const [services, setServices] = useState<ClinicService[] | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [serviceDraft, setServiceDraft] = useState<{ name: string; fee: string; category: 'consultation' | 'procedure' }>({ name: '', fee: '', category: 'consultation' });
  const [error, setError] = useState('');

  useEffect(() => {
    if (settingsQuery.data && !isDirty) setServices(structuredClone(settingsQuery.data.services));
  }, [settingsQuery.data, isDirty]);

  function changeServices(update: (current: ClinicService[]) => ClinicService[]) {
    setIsDirty(true);
    setServices((current) => update(current ?? settingsQuery.data?.services ?? []));
  }

  function addService() {
    setError('');
    const name = serviceDraft.name.trim();
    const feeRupees = Number(serviceDraft.fee);
    if (!name) return setError('Enter a service name.');
    if (!serviceDraft.fee.trim() || !Number.isFinite(feeRupees) || feeRupees < 0) return setError('Enter a valid non-negative fee.');
    const next: ClinicService = {
      id: crypto.randomUUID(),
      name,
      category: serviceDraft.category,
      feePaise: Math.round(feeRupees * 100),
      active: true,
    };
    changeServices((current) => [...current, next]);
    setServiceDraft({ name: '', fee: '', category: 'consultation' });
  }

  function saveServices(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!services) return;
    setError('');
    if (services.some((service) => !service.name.trim() || !Number.isFinite(service.feePaise) || service.feePaise < 0)) {
      setError('Each service needs a name and a non-negative fee.');
      return;
    }
    updateServices.mutate({ data: { services } }, {
      onSuccess: (result) => {
        setServices(structuredClone(result.services));
        setIsDirty(false);
        queryClient.setQueryData<ClinicSettings>(getGetClinicSettingsQueryKey(), (current) =>
          current ? { ...current, services: result.services } : current,
        );
        notifySuccess('Consultation and procedure fees saved.');
      },
      onError: (reason) => setError(errorText(reason, 'Services could not be saved. Please try again.')),
    });
  }

  if (settingsQuery.isLoading || (!services && !settingsQuery.isError)) {
    return <section className="panel mt-5 p-5 md:p-7"><p className="text-sm text-muted-foreground">Loading consultation and procedure fees…</p></section>;
  }
  if (settingsQuery.isError || !services) {
    return <section className="panel mt-5 p-5 md:p-7"><ErrorState title="Service fees couldn’t be loaded" message="Saved consultation and procedure prices are unavailable." onRetry={() => settingsQuery.refetch()} /></section>;
  }

  const visibleServices = services.filter((service) => service.active !== false);
  return <form onSubmit={saveServices} className="panel mt-5 space-y-4 p-5 md:p-7">
    <PanelHeading title="Consultation & procedure fees" description="Add services and update their prices. These changes affect the clinic service list used for appointments and billing." />
    <div className="overflow-hidden border border-border">
      <div className="hidden grid-cols-[minmax(0,1fr)_140px_110px_40px] gap-2 bg-[#f8f7f3] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground md:grid"><span>Service</span><span>Type</span><span>Fee (₹)</span><span /></div>
      {visibleServices.length ? visibleServices.map((service) => <ServiceRow
        key={service.id}
        service={service}
        onChange={(next) => changeServices((current) => current.map((item) => item.id === service.id ? next : item))}
        onRemove={() => changeServices((current) => current.filter((item) => item.id !== service.id))}
      />) : <div className="px-4 py-6 text-center"><p className="text-xs font-semibold">No services added</p><p className="mt-1 text-[11px] text-muted-foreground">Add the consultation and procedure services your clinic offers.</p></div>}
    </div>
    <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_140px_110px_auto]">
      <input aria-label="New service name" data-testid="input-reception-service-name" className="input-control" value={serviceDraft.name} onChange={(event) => setServiceDraft({ ...serviceDraft, name: event.target.value })} placeholder="New service name" />
      <Select aria-label="New service type" className="service-category-select" value={serviceDraft.category} onChange={(value) => setServiceDraft({ ...serviceDraft, category: value as 'consultation' | 'procedure' })}><option value="consultation">Consultation</option><option value="procedure">Procedure</option></Select>
      <input aria-label="New service fee in rupees" data-testid="input-reception-service-fee" className="input-control" type="number" min="0" step="0.01" value={serviceDraft.fee} onChange={(event) => setServiceDraft({ ...serviceDraft, fee: event.target.value })} placeholder="Fee in ₹" />
      <button type="button" data-testid="button-reception-add-service" onClick={addService} className="button-secondary justify-center"><Plus size={15} /><span className="md:hidden">Add service</span></button>
    </div>
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <p className="text-xs text-muted-foreground">Fees are entered in rupees. Save changes to apply them.</p>
      <button type="submit" data-testid="button-reception-save-services" disabled={updateServices.isPending} className="button-primary min-w-[158px]">{updateServices.isPending ? <><span className="mini-loader" /> Saving…</> : <><Check size={16} /> Save fees</>}</button>
    </div>
  </form>;
}

function AccountPanel({ session }: { session: AdminSession }) {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const logout = useLogoutAdmin();
  function signOut() {
    logout.mutate(undefined, {
      onSuccess: () => {
        setActiveSessionRole(null);
        queryClient.clear();
        setLocation('/login');
      },
    });
  }
  return <section className="panel mb-5 p-5 md:p-7">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div><h2 className="font-display text-xl font-bold">Profile and account</h2><p className="mt-1 text-sm text-muted-foreground">Signed-in account details</p></div>
      <button type="button" data-testid="button-logout" aria-label="Sign out" onClick={signOut} disabled={logout.isPending} className="button-secondary">
        <img className="h-5 w-5 object-contain" src={powerOffIcon} alt="" aria-hidden="true" />
        {logout.isPending ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
    <div className="clinic-settings-account-grid mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <div><p className="text-sm font-semibold text-muted-foreground">Name</p><p className="mt-1 text-base font-medium" data-testid="text-profile-name">{session.displayName}</p></div>
      <div><p className="text-sm font-semibold text-muted-foreground">{session.role === 'admin' ? 'Username' : 'Username or email'}</p><p className="mt-1 break-all text-base font-medium" data-testid="text-admin-email">{session.identifier}</p></div>
       <div><p className="text-sm font-semibold text-muted-foreground">Role</p><p className="mt-1 text-base font-medium">{session.profile === 'admin' ? 'Administrator' : session.profile === 'doctor' ? 'Doctor' : 'Reception'}</p></div>
    </div>
    {logout.isError && <p className="mt-4 text-sm text-destructive" role="alert">Could not sign out. Please retry.</p>}
  </section>;
}

function AdminProfilePanel({ session }: { session: AdminSession }) {
  const queryClient = useQueryClient();
  const updateProfile = useUpdateAdminProfile();
  const [displayName, setDisplayName] = useState(session.displayName);
  const [username, setUsername] = useState(session.identifier);
  const [currentPassword, setCurrentPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setDisplayName(session.displayName);
    setUsername(session.identifier);
  }, [session.displayName, session.identifier]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const cleanName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanName || cleanName.length > 120) {
      setError('Enter a name with up to 120 characters.');
      return;
    }
    if (cleanUsername.length < 3 || cleanUsername.length > 120) {
      setError('Enter a username with 3–120 characters.');
      return;
    }
    updateProfile.mutate({
      data: { displayName: cleanName, username: cleanUsername, currentPassword },
    }, {
      onSuccess: (updatedSession) => {
        queryClient.setQueryData(getGetAdminSessionQueryKey(), updatedSession);
        setCurrentPassword('');
        notifySuccess('Administrator details updated.');
      },
      onError: (reason) => setError(errorText(reason, 'Administrator details could not be updated.')),
    });
  }

  return <section className="panel mt-5 p-5 md:p-7">
    <PanelHeading title="Administrator name and username" description="Change the name shown in the workspace and the username used to sign in. Your current password is required." />
    <p className="mt-3 text-xs text-muted-foreground">You can still sign in with the administrator email configured for this account.</p>
    <form onSubmit={submit} className="mt-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Administrator name" htmlFor="admin-display-name">
          <input id="admin-display-name" data-testid="input-admin-display-name" className="input-control" autoComplete="name" maxLength={120} value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
        </Field>
        <Field label="Username" htmlFor="admin-username">
          <input id="admin-username" data-testid="input-admin-username" className="input-control" autoComplete="username" minLength={3} maxLength={120} value={username} onChange={(event) => setUsername(event.target.value)} required />
        </Field>
        <Field label="Current password" htmlFor="admin-profile-current-password" className="md:col-span-2">
          <input id="admin-profile-current-password" data-testid="input-admin-profile-current-password" className="input-control" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        </Field>
      </div>
      {error && <p role="alert" data-testid="status-admin-profile-error" className="mt-4 text-xs text-destructive">{error}</p>}
      <button type="submit" data-testid="button-save-admin-profile" disabled={updateProfile.isPending || !displayName.trim() || username.trim().length < 3 || !currentPassword} className="button-secondary mt-5">
        {updateProfile.isPending ? <><span className="mini-loader" /> Updating…</> : <><Check size={15} /> Save administrator details</>}
      </button>
    </form>
  </section>;
}

function ServiceRow({ service, onChange, onRemove }: { service: ClinicService; onChange: (service: ClinicService) => void; onRemove: () => void }) {
  return <div className="grid gap-2 border-t border-border px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_140px_110px_40px] md:items-center">
    <div className="min-w-0"><input aria-label="Service name" className="input-control" value={service.name} onChange={(e) => onChange({ ...service, name: e.target.value })} /></div>
    <Select aria-label={`Type for ${service.name}`} className="service-category-select" value={service.category || 'other'} onChange={(value) => onChange({ ...service, category: value as 'consultation' | 'procedure' | 'other' })}><option value="other">Other</option><option value="consultation">Consultation</option><option value="procedure">Procedure</option></Select>
    <input aria-label={`Fee in rupees for ${service.name}`} className="input-control" type="number" min="0" step="0.01" value={service.feePaise / 100} onChange={(e) => onChange({ ...service, feePaise: Math.round(Number(e.target.value) * 100) })} />
    <button type="button" data-testid={`button-remove-service-${service.id}`} onClick={onRemove} aria-label={`Remove ${service.name}`} className="icon-button text-muted-foreground hover:text-destructive"><Trash2 size={15} /></button>
  </div>;
}

function PasswordPanel() {
  const changePassword = useChangeAdminPassword();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (newPassword.length < 12) return setError('Your new password must be at least 12 characters.');
    if (newPassword !== confirmPassword) return setError('The new passwords do not match.');
    changePassword.mutate({ data: { currentPassword, newPassword } }, {
      onSuccess: () => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); notifySuccess('Password changed. Use the new password the next time you sign in.'); },
      onError: (reason) => setError(errorText(reason, 'Password could not be changed. Check your current password and try again.')),
    });
  }
  return <section className="panel mt-5 p-5 md:p-7">
    <PanelHeading title="Administrator password" description="Change the administrator password here. Your current password is required." />
    <form onSubmit={submit} className="mt-6">
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Field label="Current password" htmlFor="current-password"><input id="current-password" data-testid="input-current-password" className="input-control" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></Field>
        <Field label="New password" htmlFor="new-password"><input id="new-password" data-testid="input-new-password" className="input-control" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></Field>
        <Field label="Confirm new password" htmlFor="confirm-password"><input id="confirm-password" data-testid="input-confirm-password" className="input-control" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></Field>
      </div>
      {error && <p role="alert" data-testid="status-password-error" className="mt-4 text-xs text-destructive">{error}</p>}
      <button type="submit" data-testid="button-change-password" disabled={changePassword.isPending || !currentPassword || !newPassword || !confirmPassword} className="button-secondary mt-5">{changePassword.isPending ? <><span className="mini-loader" /> Updating…</> : <><KeyRound size={15} /> Update password</>}</button>
    </form>
  </section>;
}

function Field({ label, htmlFor, children, className = '' }: { label: string; htmlFor: string; children: ReactNode; className?: string }) {
  return <label htmlFor={htmlFor} className={`block ${className}`}><span className="mb-1.5 block text-xs font-semibold text-foreground">{label}</span>{children}</label>;
}

function Brand() {
  return <div className="flex items-center gap-3" data-testid="brand-skinveda">
    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-white"><span className="font-display text-lg font-bold">S</span></div>
    <div><p className="font-display text-[16px] font-extrabold tracking-[-.045em] text-foreground">SkinVeda</p><p className="mt-0.5 text-[9px] font-bold uppercase tracking-[.15em] text-muted-foreground">Clinic management</p></div>
  </div>;
}

function PanelHeading({ title, description }: { title: string; description: string }) {
  return <div className="min-w-0"><h2 className="font-display text-lg font-bold tracking-[-.025em]">{title}</h2><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div>;
}

function LoadingPage({ label }: { label: string }) {
  return <div className="app-frame flex items-center justify-center p-8"><div className="w-full max-w-sm rounded-2xl border border-border bg-white p-6 shadow-sm"><div className="mb-5 flex items-center gap-3"><span className="skeleton h-10 w-10 rounded-xl" /><span className="skeleton h-4 w-32 rounded" /></div><div className="skeleton h-6 w-3/4 rounded" /><div className="skeleton mt-3 h-3 w-full rounded" /><p className="mt-5 text-xs text-muted-foreground">{label}…</p></div></div>;
}

function SessionCheckPage({ onRetry }: { onRetry: () => void }) {
  return <div className="app-frame flex items-center justify-center p-6">
    <section className="panel w-full max-w-md p-6">
      <ErrorState
        title="Couldn’t verify your session"
        message="The clinic server could not confirm your login right now. Your saved session has not been cleared. Check the connection and try again."
        onRetry={onRetry}
      />
    </section>
  </div>;
}

function RouteLoadingFallback() {
  return <div className="mx-auto w-full max-w-[1600px] px-4 pb-12 pt-6 sm:px-6 lg:px-9" role="status" aria-live="polite">
    <span className="sr-only">Loading clinic section</span>
    <div className="skeleton h-8 w-56 rounded" />
    <div className="skeleton mt-3 h-4 w-80 max-w-full rounded" />
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <div className="skeleton h-40 rounded-xl" />
      <div className="skeleton h-40 rounded-xl" />
    </div>
    <div className="skeleton mt-5 h-64 rounded-xl" />
  </div>;
}

function SettingsSkeleton() {
  return <div className="settings-page mx-auto max-w-[1000px] space-y-5 px-5 py-10 md:px-9"><div className="skeleton h-9 w-60 rounded" /><div className="skeleton h-4 w-96 max-w-full rounded" />{[1, 2, 3].map((item) => <div key={item} className="panel space-y-5 p-7"><div className="skeleton h-5 w-52 rounded" /><div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-11 rounded-lg" /><div className="skeleton h-11 rounded-lg" /><div className="skeleton h-11 rounded-lg" /></div></div>)}</div>;
}

function ErrorState({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return <div className="mx-auto max-w-md py-3 text-center"><div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#f8e9e7] text-destructive"><Activity size={19} /></div><h2 className="font-display text-lg font-bold">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{message}</p><button type="button" data-testid="button-retry" onClick={onRetry} className="button-secondary mx-auto mt-5">Try again <ArrowRight size={14} /></button></div>;
}

export default App;
