import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import {
  Activity, ArrowRight, BarChart3, CalendarDays, Check, Clock3, FileText, KeyRound,
  Eye, EyeOff, LogOut, Mail, MapPin, PenLine, Plus, Printer, Settings2, ShieldCheck,
  Stethoscope, Trash2, UserRound, Users, ClipboardPlus, Package2, ReceiptText, X,
} from 'lucide-react';
import { Link, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import {
  getGetAdminSessionQueryKey, getGetClinicSettingsQueryKey, useChangeAdminPassword,
  useGetAdminSession, useGetClinicSettings, useLoginAdmin, useLogoutAdmin,
  useUpdateClinicSettings,
} from '@workspace/api-client-react';
import type { ClinicSettings, ClinicService } from '@workspace/api-client-react';
import { useGetDashboard } from '@workspace/api-client-react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import { AppointmentsPage, PatientFormPage, PatientRecordPage, PatientsPage, PrescriptionsPage } from '@/pages/clinical-pages';
import { PharmacyPage } from '@/pages/pharmacy-page';
import { BillingPage, ReportsPage } from '@/pages/billing-reports-page';
import { HandwrittenPrescriptionsPage } from '@/pages/handwritten-prescriptions-page';
import { DemoTag, StatusPill, money, number, record, rows, text } from '@/components/clinic-ui';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

const weekDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function errorText(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return fallback;
}

function formatClinicDate(date: string) {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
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
  const [location] = useLocation();
  return (
    <RoutedErrorBoundary resetKey={location}>
      <Switch>
        <Route path="/login" component={LoginPage} />
        <Route path="/" component={DeskRoute} />
        <Route path="/settings" component={SettingsRoute} />
        <Route path="/patients" component={PatientsRoute} />
        <Route path="/patients/new" component={PatientNewRoute} />
        <Route path="/patients/:id/edit">{(params) => <ProtectedRoute><PatientFormPage id={params.id} /></ProtectedRoute>}</Route>
        <Route path="/patients/:id">{(params) => <ProtectedRoute><PatientRecordPage id={params.id} /></ProtectedRoute>}</Route>
        <Route path="/appointments" component={AppointmentsRoute} />
        <Route path="/prescriptions" component={PrescriptionsRoute} />
        <Route path="/handwritten-prescriptions" component={HandwrittenPrescriptionsRoute} />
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
  const session = useGetAdminSession();
  const login = useLoginAdmin();
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors } } = useForm<{ email: string; password: string }>();
  useEffect(() => {
    if (session.data) setLocation('/');
  }, [session.data, setLocation]);

  function submit(values: { email: string; password: string }) {
    login.mutate({ data: { email: values.email.trim(), password: values.password } }, {
      onSuccess: (data) => {
        queryClient.setQueryData(getGetAdminSessionQueryKey(), data);
        setLocation('/');
      },
    });
  }

  return (
    <main className="app-frame relative flex items-center justify-center px-5 py-10">
      <div className="absolute left-0 top-0 h-2 w-full bg-primary" />
      <section className="grid w-full max-w-[980px] overflow-hidden rounded-2xl border border-border bg-white shadow-lg md:grid-cols-[1fr_0.86fr] fade-in">
        <div className="flex flex-col justify-between bg-[#f6f5ef] p-8 md:p-12">
          <Brand />
          <div className="my-14 max-w-md">
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-primary shadow-sm">
              <Stethoscope size={25} strokeWidth={1.7} />
            </div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[.18em] text-primary">Clinic administration</p>
            <h1 className="font-display text-4xl font-bold leading-[1.15] tracking-[-.04em] text-foreground md:text-[46px]">
              A steadier start to every clinic day.
            </h1>
            <p className="mt-5 max-w-sm text-[15px] leading-7 text-muted-foreground">
              Your essential clinic details, ready at the desk. Sign in to continue to SkinVeda.
            </p>
          </div>
          <p className="text-xs text-muted-foreground">SkinVeda Clinic Management <span className="mx-2">·</span> Phases 1–6</p>
        </div>
        <div className="flex items-center p-8 md:p-12">
          <div className="w-full max-w-sm">
            <div className="mb-8">
              <div className="mb-2 flex items-center gap-2 text-primary"><ShieldCheck size={17} /><span className="text-xs font-bold uppercase tracking-[.14em]">Secure admin access</span></div>
              <h2 className="font-display text-2xl font-bold tracking-[-.025em]">Welcome back</h2>
              <p className="mt-2 text-sm text-muted-foreground">Use your clinic administrator credentials.</p>
            </div>
            <form onSubmit={handleSubmit(submit)} className="space-y-5" noValidate>
              <Field label="Email address" htmlFor="login-email">
                <div className="relative">
                  <Mail className="field-icon" size={17} />
                  <input id="login-email" data-testid="input-email" type="email" autoComplete="username" {...register('email', { required: 'Enter your email address.', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address.' } })} placeholder="admin@clinic.in" className="input-control pl-10" />
                </div>
              </Field>
              <Field label="Password" htmlFor="login-password">
                <div className="relative">
                  <input id="login-password" data-testid="input-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" {...register('password', { required: 'Enter your password.' })} placeholder="Enter your password" className="input-control pr-11" />
                  <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((visible) => !visible)} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary">
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </Field>
              {(errors.email || errors.password || login.isError) && <div role="alert" data-testid="status-login-error" className="notice notice-error">{errors.email?.message || errors.password?.message || errorText(login.error, 'Sign in could not be completed. Check your details and try again.')}</div>}
              <button data-testid="button-login" type="submit" disabled={login.isPending} className="button-primary w-full">
                {login.isPending ? <><span className="mini-loader" /> Signing in…</> : <>Sign in <ArrowRight size={17} /></>}
              </button>
              <p className="pt-1 text-center text-xs leading-5 text-muted-foreground">Your session is protected by a secure browser cookie.</p>
            </form>
            {session.isLoading && <div className="mt-5 h-1 animate-pulse rounded bg-secondary" aria-label="Checking session" />}
          </div>
        </div>
      </section>
    </main>
  );
}

function DeskRoute() {
  const session = useGetAdminSession();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!session.isLoading && !session.data) setLocation('/login');
  }, [session.isLoading, session.data, setLocation]);
  if (session.isLoading) return <LoadingPage label="Opening your desk" />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  return <AppShell email={session.data.email}><DeskPage /></AppShell>;
}

function SettingsRoute() {
  const session = useGetAdminSession();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!session.isLoading && !session.data) setLocation('/login');
  }, [session.isLoading, session.data, setLocation]);
  if (session.isLoading) return <LoadingPage label="Loading clinic workspace" />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  return <AppShell email={session.data.email}><SettingsPage /></AppShell>;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const session = useGetAdminSession();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!session.isLoading && !session.data) setLocation('/login');
  }, [session.isLoading, session.data, setLocation]);
  if (session.isLoading) return <LoadingPage label="Loading clinic workspace" />;
  if (!session.data) return <LoadingPage label="Taking you to sign in" />;
  return <AppShell email={session.data.email}>{children}</AppShell>;
}

function PatientNewRoute() { return <ProtectedRoute><PatientFormPage /></ProtectedRoute>; }
function PatientsRoute() { return <ProtectedRoute><PatientsPage /></ProtectedRoute>; }
function AppointmentsRoute() { return <ProtectedRoute><AppointmentsPage /></ProtectedRoute>; }
function PrescriptionsRoute() { return <ProtectedRoute><PrescriptionsPage /></ProtectedRoute>; }
function HandwrittenPrescriptionsRoute() { return <ProtectedRoute><HandwrittenPrescriptionsPage /></ProtectedRoute>; }
function PharmacyRoute() { return <ProtectedRoute><PharmacyPage /></ProtectedRoute>; }
function BillingRoute() { return <ProtectedRoute><BillingPage /></ProtectedRoute>; }
function ReportsRoute() { return <ProtectedRoute><ReportsPage /></ProtectedRoute>; }

function AppShell({ email, children }: { email: string; children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const logout = useLogoutAdmin();
  const links = [
    { href: '/', label: 'Desk', icon: <Activity size={17} /> },
    { href: '/patients', label: 'Patients', icon: <Users size={17} /> },
    { href: '/appointments', label: 'Appointments', icon: <CalendarDays size={17} /> },
    { href: '/prescriptions', label: 'Prescriptions', icon: <ClipboardPlus size={17} /> },
    { href: '/handwritten-prescriptions', label: 'Handwritten Rx', icon: <PenLine size={17} /> },
    { href: '/pharmacy', label: 'Pharmacy', icon: <Package2 size={17} /> },
    { href: '/billing', label: 'Billing', icon: <ReceiptText size={17} /> },
    { href: '/reports', label: 'Reports', icon: <BarChart3 size={17} /> },
    { href: '/settings', label: 'Clinic settings', icon: <Settings2 size={17} /> },
  ];
  const activeLink = links.find((item) => item.href === location || (item.href !== '/' && location.startsWith(item.href + '/')));
  function signOut() {
    logout.mutate(undefined, {
      onSuccess: () => {
        queryClient.setQueryData(getGetAdminSessionQueryKey(), undefined);
        queryClient.removeQueries({ queryKey: getGetClinicSettingsQueryKey() });
        setLocation('/login');
      },
    });
  }
  return (
    <div className="app-frame bg-white md:flex">
      <aside className="flex w-full flex-col border-b border-border bg-white md:fixed md:inset-y-0 md:w-[256px] md:border-b-0 md:border-r">
        <div className="px-6 py-6"><Brand /></div>
        <nav className="flex w-max min-w-full gap-1 overflow-x-auto px-3 md:w-auto md:flex-col md:overflow-visible" aria-label="Primary navigation">
          {links.map((item) => <Link key={item.href} href={item.href} data-testid={`link-${item.href === '/' ? 'desk' : item.href.slice(1)}`} className={`nav-item md:w-full ${location === item.href || (item.href !== '/' && location.startsWith(item.href + '/')) ? 'nav-item-active' : ''}`}>{item.icon}<span>{item.label}</span></Link>)}
        </nav>
        <div className="mt-auto border-t border-border p-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#e7efeb] text-sm font-semibold text-primary">{(email[0] || 'A').toUpperCase()}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-foreground" data-testid="text-admin-email">{email}</p><p className="text-xs text-muted-foreground">Administrator</p></div>
            <button type="button" data-testid="button-logout" onClick={signOut} disabled={logout.isPending} className="icon-button" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
          </div>
          {logout.isError && <p role="alert" className="mt-2 text-xs text-destructive">Could not sign out. Please retry.</p>}
        </div>
      </aside>
      <main className="min-w-0 flex-1 bg-white md:ml-[256px]">
        <header className="sticky top-0 z-10 flex h-[60px] items-center justify-between border-b border-border bg-white px-6 md:px-10">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><span>SkinVeda</span><span className="text-border">/</span><span className="font-medium text-foreground">{activeLink?.label || 'Workspace'}</span></div>
          {location === '/patients' && <Link href="/patients/new" className="button-primary"><Users size={16} />Register patient</Link>}
          {location === '/appointments' && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-appointment'))}><CalendarDays size={16} />New appointment</button>}
          {location === '/prescriptions' && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-prescription'))}><ClipboardPlus size={16} />New prescription</button>}
          {location === '/pharmacy' && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-medicine'))}><Plus size={16} />Add medicine</button>}
          {location === '/billing' && <button type="button" className="button-primary" onClick={() => window.dispatchEvent(new Event('skinveda:new-invoice'))}><Plus size={16} />New invoice</button>}
        </header>
        {children}
      </main>
    </div>
  );
}

function DeskPage() {
  const settingsQuery = useGetClinicSettings();
  const dashboardQuery = useGetDashboard();
  const settings = settingsQuery.data;
  const dashboard = record(dashboardQuery.data);
  const clinicName = settings?.clinic?.name?.trim();
  return (
    <div className="w-full px-6 pb-12 pt-6 md:px-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5 rise-in">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-primary">Clinic desk</p>
          <h1 className="font-display text-3xl font-bold tracking-[-.04em] text-foreground md:text-[38px]">Good day{clinicName ? `, ${clinicName}` : ''}.</h1>
          <p className="mt-2 text-sm text-muted-foreground">Your workspace is ready. Keep the essentials close.</p>
        </div>
        <Link href="/settings" data-testid="link-configure-clinic" className="button-secondary"><Settings2 size={16} /> {clinicName ? 'Review clinic setup' : 'Set up your clinic'} <ArrowRight size={15} /></Link>
      </div>
      {settingsQuery.isLoading ? <DeskSkeleton /> : settingsQuery.isError ? (
        <section className="panel px-6 py-8">
          <ErrorState title="Clinic details aren’t available yet" message="We couldn’t load your clinic workspace. Your session is still active." onRetry={() => settingsQuery.refetch()} />
        </section>
      ) : (
        <>
          <section className="desk-intro panel relative mb-6 overflow-hidden p-6 md:p-8">
            <div className="relative z-[1] grid gap-7 md:grid-cols-[1.3fr_.7fr] md:items-end">
              <div>
                <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d6e4df] bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-primary"><span className="h-1.5 w-1.5 rounded-full bg-primary" /> Full clinic workspace</div>
                <h2 className="font-display max-w-lg text-2xl font-bold leading-tight tracking-[-.03em] md:text-[29px]">Your clinic day, from first visit to final bill.</h2>
                <p className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">Patient records, appointments, prescriptions, stock, billing and reports are ready in one protected admin workspace.</p>
              </div>
              <div className="flex items-center gap-3 rounded-xl border border-white bg-white/75 p-4">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-primary"><Stethoscope size={19} /></div>
                <div><p className="text-xs font-bold">{clinicName || 'Clinic profile'}</p><p className="mt-1 text-[11px] text-muted-foreground">{clinicName ? 'Clinic configuration' : 'Not configured yet'}</p></div>
                <Link href="/settings" aria-label="Open clinic settings" className="ml-auto rounded-lg p-2 text-muted-foreground transition hover:bg-accent hover:text-primary"><ArrowRight size={17} /></Link>
              </div>
            </div>
          </section>
          <div className="grid gap-5 lg:grid-cols-[1.12fr_.88fr]">
            <section className="panel p-6 md:p-7">
              <SectionEyebrow icon={<CalendarDays size={16} />} label="Today at the desk" />
              <h2 className="mt-4 font-display text-xl font-bold tracking-[-.025em]">Today at the desk</h2>
              {dashboardQuery.isLoading ? <div className="mt-5 grid grid-cols-2 gap-3">{[1, 2, 3, 4].map((item) => <div key={item} className="skeleton h-20 rounded-xl" />)}</div> : dashboardQuery.isError ? <div className="mt-4"><ErrorState title="Dashboard data isn’t available" message="Retry to reload the clinic summary." onRetry={() => dashboardQuery.refetch()} /></div> : <>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <DashboardMetric label="Appointments" value={number(dashboard.appointmentCount)} hint={`${number(dashboard.waitingCount)} waiting`} />
                  <DashboardMetric label="Collected today" value={money(number(dashboard.collectionPaise))} hint="Payments recorded" />
                  <DashboardMetric label="Low stock" value={number(dashboard.lowStockCount)} hint="At or below reorder level" />
                  <DashboardMetric label="Expiring soon" value={number(dashboard.expiringCount)} hint={`${number(dashboard.expiredCount)} expired batches`} />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/appointments" className="button-secondary"><CalendarDays size={14} />Open schedule</Link>
                  <Link href="/billing" className="button-secondary"><ReceiptText size={14} />Create a bill</Link>
                  <Link href="/patients/new" className="button-secondary"><Users size={14} />Register patient</Link>
                </div>
              </>}
            </section>
            <section className="panel p-6 md:p-7">
              <SectionEyebrow icon={<Clock3 size={16} />} label="Clinic rhythm" />
              <div className="mt-5">
                {settings ? <HoursSummary settings={settings} /> : <EmptySummary title="Hours not set" detail="Add operating hours in clinic settings." />}
              </div>
              <div className="my-5 border-t border-border" />
              {settings ? <CompactDoctor settings={settings} /> : <EmptySummary title="Doctor details not set" detail="Add the primary doctor in clinic settings." />}
            </section>
          </div>
          <section className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <QuickLink href="/patients" icon={<Users size={17} />} label="Patients" text="Search, register and review history" />
            <QuickLink href="/prescriptions" icon={<ClipboardPlus size={17} />} label="Prescriptions" text="Write, reuse and print prescriptions" />
            <QuickLink href="/pharmacy" icon={<Package2 size={17} />} label="Pharmacy" text="Track batches, purchases and stock" />
            <QuickLink href="/reports" icon={<FileText size={17} />} label="Reports & export" text="Review clinic activity and totals" />
            <QuickLink href="/settings" icon={<Printer size={17} />} label="Clinic settings" text={`Prescription paper · ${settings?.printPreferences?.prescriptionPaper || 'A4'}`} />
          </section>
        </>
      )}
    </div>
  );
}

function SettingsPage() {
  const settingsQuery = useGetClinicSettings();
  const update = useUpdateClinicSettings();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ClinicSettings | null>(null);
  const [holidayDraft, setHolidayDraft] = useState('');
  const [serviceDraft, setServiceDraft] = useState({ name: '', fee: '', gst: '' });
  const [formError, setFormError] = useState('');
  const [saved, setSaved] = useState(false);
  const [serviceError, setServiceError] = useState('');
  useEffect(() => {
    if (settingsQuery.data && draft === null) setDraft(structuredClone(settingsQuery.data));
  }, [settingsQuery.data, draft]);

  const updateGroup = <K extends keyof ClinicSettings>(key: K, value: ClinicSettings[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
    setSaved(false);
  };
  function changeField(group: 'clinic' | 'doctor' | 'hours', key: string, value: string) {
    if (!draft) return;
    setDraft({ ...draft, [group]: { ...draft[group], [key]: value } } as ClinicSettings);
    setSaved(false);
  }
  function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    setFormError('');
    if (!draft.clinic.name.trim()) {
      setFormError('Add a clinic name before saving.');
      return;
    }
    if ((draft.hours.open && !draft.hours.close) || (!draft.hours.open && draft.hours.close)) {
      setFormError('Enter both opening and closing times, or leave both blank.');
      return;
    }
    if (draft.hours.open && draft.hours.close && draft.hours.open >= draft.hours.close) {
      setFormError('Closing time must be later than opening time.');
      return;
    }
    if (!Number.isFinite(draft.slotMinutes) || draft.slotMinutes < 5 || draft.slotMinutes > 240) {
      setFormError('Slot length must be between 5 and 240 minutes.');
      return;
    }
    update.mutate({ data: draft }, {
      onSuccess: (data) => {
        setDraft(structuredClone(data));
        queryClient.setQueryData(getGetClinicSettingsQueryKey(), data);
        setSaved(true);
      },
      onError: (error) => setFormError(errorText(error, 'Settings could not be saved. Please try again.')),
    });
  }

  function addHoliday() {
    if (!draft || !holidayDraft) return;
    if (draft.holidays.includes(holidayDraft)) return;
    updateGroup('holidays', [...draft.holidays, holidayDraft].sort());
    setHolidayDraft('');
  }
  function addService() {
    setServiceError('');
    const name = serviceDraft.name.trim();
    const feeRupees = Number(serviceDraft.fee);
    const gstPercent = serviceDraft.gst === '' ? 0 : Number(serviceDraft.gst);
    if (!name) return setServiceError('Enter a service name.');
    if (!Number.isFinite(feeRupees) || feeRupees < 0) return setServiceError('Enter a valid non-negative fee.');
    if (!Number.isFinite(gstPercent) || gstPercent < 0 || gstPercent > 100) return setServiceError('GST must be between 0 and 100%.');
    const newService: ClinicService = { id: crypto.randomUUID(), name, feePaise: Math.round(feeRupees * 100), gstPercent, active: true };
    updateGroup('services', [...(draft?.services || []), newService]);
    setServiceDraft({ name: '', fee: '', gst: '' });
  }

  if (settingsQuery.isLoading || (!draft && !settingsQuery.isError)) return <SettingsSkeleton />;
  if (settingsQuery.isError || !draft) {
    return <div className="mx-auto max-w-[920px] px-5 py-12 md:px-9"><section className="panel p-7"><ErrorState title="Settings couldn’t be loaded" message="Your saved clinic details are not available right now." onRetry={() => settingsQuery.refetch()} /></section></div>;
  }

  return (
    <div className="w-full px-6 pb-14 pt-6 md:px-10">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4 rise-in">
        <div><p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-primary">Workspace configuration</p><h1 className="font-display text-3xl font-bold tracking-[-.04em] md:text-[38px]">Clinic settings</h1><p className="mt-2 text-sm text-muted-foreground">Set your clinic up once. Changes are saved to your admin workspace.</p></div>
        <div className="flex items-center gap-2 rounded-full border border-border bg-white px-3 py-2 text-[11px] font-medium text-muted-foreground"><ShieldCheck size={14} className="text-primary" /> Private to your admin session</div>
      </div>
      <form onSubmit={saveSettings} className="space-y-5">
        <section className="panel p-5 md:p-7">
          <PanelHeading number="01" icon={<MapPin size={17} />} title="Clinic identity" description="The details used across your clinic workspace and printed documents." />
          <div className="mt-6 grid gap-x-5 gap-y-4 md:grid-cols-2">
            <Field label="Clinic name" htmlFor="clinic-name"><input id="clinic-name" data-testid="input-clinic-name" className="input-control" value={draft.clinic.name} onChange={(e) => changeField('clinic', 'name', e.target.value)} placeholder="Clinic name" /></Field>
            <Field label="Phone number" htmlFor="clinic-phone"><input id="clinic-phone" data-testid="input-clinic-phone" className="input-control" type="tel" value={draft.clinic.phone} onChange={(e) => changeField('clinic', 'phone', e.target.value)} placeholder="+91 00000 00000" /></Field>
            <Field label="Clinic address" htmlFor="clinic-address" className="md:col-span-2"><textarea id="clinic-address" data-testid="input-clinic-address" className="input-control min-h-[84px] resize-y py-3" value={draft.clinic.address} onChange={(e) => changeField('clinic', 'address', e.target.value)} placeholder="Street, locality, city, PIN code" /></Field>
            <Field label="GSTIN" htmlFor="clinic-gstin"><input id="clinic-gstin" data-testid="input-clinic-gstin" className="input-control" value={draft.clinic.gstin} onChange={(e) => changeField('clinic', 'gstin', e.target.value.toUpperCase())} placeholder="Optional" /></Field>
            <Field label="Drug licence number" htmlFor="clinic-licence"><input id="clinic-licence" data-testid="input-clinic-licence" className="input-control" value={draft.clinic.drugLicenceNumber} onChange={(e) => changeField('clinic', 'drugLicenceNumber', e.target.value)} placeholder="Optional" /></Field>
          </div>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading number="02" icon={<UserRound size={17} />} title="Primary doctor" description="Professional details for your clinic’s principal doctor." />
          <div className="mt-6 grid gap-x-5 gap-y-4 md:grid-cols-3">
            <Field label="Doctor name" htmlFor="doctor-name"><input id="doctor-name" data-testid="input-doctor-name" className="input-control" value={draft.doctor.name} onChange={(e) => changeField('doctor', 'name', e.target.value)} placeholder="Full name" /></Field>
            <Field label="Qualification" htmlFor="doctor-qualification"><input id="doctor-qualification" data-testid="input-doctor-qualification" className="input-control" value={draft.doctor.qualification} onChange={(e) => changeField('doctor', 'qualification', e.target.value)} placeholder="e.g. MBBS, MD" /></Field>
            <Field label="Registration number" htmlFor="doctor-registration"><input id="doctor-registration" data-testid="input-doctor-registration" className="input-control" value={draft.doctor.registrationNumber} onChange={(e) => changeField('doctor', 'registrationNumber', e.target.value)} placeholder="Medical council registration" /></Field>
          </div>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading number="03" icon={<Clock3 size={17} />} title="Hours & availability" description="Set your usual operating rhythm and weekly closure." />
          <div className="mt-6 grid gap-5 md:grid-cols-[1fr_1fr_1.2fr]">
            <Field label="Opens at" htmlFor="hours-open"><input id="hours-open" data-testid="input-hours-open" className="input-control" type="time" value={draft.hours.open} onChange={(e) => changeField('hours', 'open', e.target.value)} /></Field>
            <Field label="Closes at" htmlFor="hours-close"><input id="hours-close" data-testid="input-hours-close" className="input-control" type="time" value={draft.hours.close} onChange={(e) => changeField('hours', 'close', e.target.value)} /></Field>
            <Field label="Appointment slot length" htmlFor="slot-minutes"><div className="relative"><input id="slot-minutes" data-testid="input-slot-minutes" className="input-control pr-16" type="number" min="5" max="240" step="5" value={draft.slotMinutes} onChange={(e) => updateGroup('slotMinutes', Number(e.target.value))} /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">minutes</span></div></Field>
          </div>
          <div className="mt-6">
            <p className="mb-3 text-xs font-semibold">Weekly off</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Weekly off days">{weekDays.map((day, index) => {
              const active = draft.weeklyOff.includes(index);
              return <button type="button" key={day} data-testid={`toggle-weekly-off-${index}`} aria-pressed={active} onClick={() => updateGroup('weeklyOff', active ? draft.weeklyOff.filter((value) => value !== index) : [...draft.weeklyOff, index].sort())} className={`day-toggle ${active ? 'day-toggle-active' : ''}`}>{active && <Check size={13} />}{day.slice(0, 3)}</button>;
            })}</div>
            <p className="mt-2 text-[11px] text-muted-foreground">Select every day the clinic is regularly closed.</p>
          </div>
          <div className="mt-6 border-t border-border pt-5">
            <div className="mb-3"><p className="text-xs font-semibold">Holidays</p><p className="mt-1 text-[11px] text-muted-foreground">Add specific dates when the clinic will be closed.</p></div>
            <div className="flex flex-wrap gap-2">
              <input aria-label="Holiday date" data-testid="input-holiday-date" type="date" className="input-control max-w-[220px]" value={holidayDraft} onChange={(e) => setHolidayDraft(e.target.value)} />
              <button type="button" data-testid="button-add-holiday" onClick={addHoliday} disabled={!holidayDraft} className="button-secondary"><Plus size={15} /> Add date</button>
            </div>
            {draft.holidays.length ? <div className="mt-3 flex flex-wrap gap-2">{draft.holidays.map((date) => <span key={date} className="date-chip">{formatClinicDate(date)}<button type="button" data-testid={`button-remove-holiday-${date}`} aria-label={`Remove holiday ${date}`} onClick={() => updateGroup('holidays', draft.holidays.filter((item) => item !== date))}><X size={13} /></button></span>)}</div> : <div className="mt-3 rounded-lg bg-[#fbfaf7] px-4 py-3 text-xs text-muted-foreground">No holiday dates have been added.</div>}
          </div>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading number="04" icon={<FileText size={17} />} title="Services & fees" description="Maintain the clinic’s treatment catalogue and fee defaults." />
          <div className="mt-5 overflow-hidden rounded-xl border border-border">
            <div className="grid grid-cols-[minmax(0,1fr)_90px_70px_40px] gap-2 bg-[#f8f7f3] px-4 py-2.5 text-[10px] font-bold uppercase tracking-[.1em] text-muted-foreground md:grid-cols-[minmax(0,1fr)_130px_100px_46px]"><span>Service</span><span>Fee (₹)</span><span>GST</span><span /></div>
            {draft.services.length ? draft.services.map((service) => <ServiceRow key={service.id} service={service} onChange={(next) => updateGroup('services', draft.services.map((item) => item.id === service.id ? next : item))} onRemove={() => updateGroup('services', draft.services.filter((item) => item.id !== service.id))} />) : <div className="px-4 py-6 text-center"><p className="text-xs font-semibold">No services added</p><p className="mt-1 text-[11px] text-muted-foreground">Your service list is currently empty. Add only services you offer.</p></div>}
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_130px_100px_auto]">
            <input aria-label="New service name" data-testid="input-service-name" className="input-control" value={serviceDraft.name} onChange={(e) => setServiceDraft({ ...serviceDraft, name: e.target.value })} placeholder="New service name" />
            <input aria-label="New service fee in rupees" data-testid="input-service-fee" className="input-control" type="number" min="0" step="0.01" value={serviceDraft.fee} onChange={(e) => setServiceDraft({ ...serviceDraft, fee: e.target.value })} placeholder="Fee in ₹" />
            <div className="relative"><input aria-label="GST percent" data-testid="input-service-gst" className="input-control pr-7" type="number" min="0" max="100" step="0.1" value={serviceDraft.gst} onChange={(e) => setServiceDraft({ ...serviceDraft, gst: e.target.value })} placeholder="GST" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span></div>
            <button type="button" data-testid="button-add-service" onClick={addService} className="button-secondary justify-center"><Plus size={15} /><span className="md:hidden">Add service</span></button>
          </div>
          {serviceError && <p role="alert" className="mt-2 text-xs text-destructive">{serviceError}</p>}
          <p className="mt-2 text-[11px] text-muted-foreground">Fees are entered in rupees and saved as paise. Services start active; switch them off without deleting.</p>
        </section>
        <section className="panel p-5 md:p-7">
          <PanelHeading number="05" icon={<Printer size={17} />} title="Print preferences" description="Choose the paper format used for prescriptions." />
          <div className="mt-5 flex flex-wrap gap-3">
            {(['A4', 'A5'] as const).map((paper) => <button type="button" key={paper} data-testid={`button-paper-${paper.toLowerCase()}`} onClick={() => updateGroup('printPreferences', { prescriptionPaper: paper })} aria-pressed={draft.printPreferences.prescriptionPaper === paper} className={`paper-option ${draft.printPreferences.prescriptionPaper === paper ? 'paper-option-active' : ''}`}><span className="flex h-8 w-7 items-center justify-center rounded border border-current/20 text-[9px] font-bold">{paper}</span><span><b className="block text-xs">{paper} paper</b><small className="mt-0.5 block text-[10px] text-muted-foreground">{paper === 'A4' ? 'Standard full-size' : 'Compact prescription'}</small></span>{draft.printPreferences.prescriptionPaper === paper && <Check size={15} className="ml-2 text-primary" />}</button>)}
          </div>
        </section>
        {formError && <div role="alert" data-testid="status-settings-error" className="notice notice-error">{formError}</div>}
        {saved && <div role="status" data-testid="status-settings-saved" className="notice notice-success"><Check size={16} /> Clinic settings saved successfully.</div>}
        <div className="sticky bottom-3 z-[5] flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white/95 p-3 shadow-md backdrop-blur md:px-5">
          <p className="hidden text-xs text-muted-foreground sm:block">Your changes are not saved until you select Save settings.</p>
          <button type="submit" data-testid="button-save-settings" disabled={update.isPending} className="button-primary ml-auto min-w-[158px]">{update.isPending ? <><span className="mini-loader" /> Saving…</> : <><Check size={16} /> Save settings</>}</button>
        </div>
      </form>
      <PasswordPanel />
    </div>
  );
}

function ServiceRow({ service, onChange, onRemove }: { service: ClinicService; onChange: (service: ClinicService) => void; onRemove: () => void }) {
  return <div className="grid grid-cols-[minmax(0,1fr)_90px_70px_40px] items-center gap-2 border-t border-border px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_130px_100px_46px]">
    <div className="min-w-0"><p className={`truncate text-xs font-medium ${service.active ? '' : 'text-muted-foreground line-through'}`}>{service.name}</p><button type="button" data-testid={`button-service-toggle-${service.id}`} onClick={() => onChange({ ...service, active: !service.active })} className={`mt-1 text-[10px] font-semibold ${service.active ? 'text-primary' : 'text-muted-foreground'}`}>{service.active ? 'Active' : 'Inactive'} · change</button></div>
    <span className="text-xs tabular-nums">₹{(service.feePaise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
    <span className="text-xs tabular-nums">{service.gstPercent}%</span>
    <button type="button" data-testid={`button-remove-service-${service.id}`} onClick={onRemove} aria-label={`Remove ${service.name}`} className="icon-button text-muted-foreground hover:text-destructive"><Trash2 size={15} /></button>
  </div>;
}

function PasswordPanel() {
  const changePassword = useChangeAdminPassword();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess(false);
    if (newPassword.length < 12) return setError('Your new password must be at least 12 characters.');
    if (newPassword !== confirmPassword) return setError('The new passwords do not match.');
    changePassword.mutate({ data: { currentPassword, newPassword } }, {
      onSuccess: () => { setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setSuccess(true); },
      onError: (reason) => setError(errorText(reason, 'Password could not be changed. Check your current password and try again.')),
    });
  }
  return <section className="panel mt-5 p-5 md:p-7">
    <PanelHeading number="06" icon={<KeyRound size={17} />} title="Change password" description="Keep your administrator account secure. Use at least 12 characters." />
    <form onSubmit={submit} className="mt-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Current password" htmlFor="current-password"><input id="current-password" data-testid="input-current-password" className="input-control" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required /></Field>
        <Field label="New password" htmlFor="new-password"><input id="new-password" data-testid="input-new-password" className="input-control" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required /></Field>
        <Field label="Confirm new password" htmlFor="confirm-password"><input id="confirm-password" data-testid="input-confirm-password" className="input-control" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required /></Field>
      </div>
      {error && <p role="alert" data-testid="status-password-error" className="mt-4 text-xs text-destructive">{error}</p>}
      {success && <p role="status" data-testid="status-password-success" className="mt-4 flex items-center gap-2 text-xs font-medium text-primary"><Check size={15} /> Password changed. Use the new password the next time you sign in.</p>}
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

function PanelHeading({ number, icon, title, description }: { number: string; icon: ReactNode; title: string; description: string }) {
  return <div className="flex gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">{icon}</span><div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="text-[10px] font-bold tracking-[.14em] text-primary">{number}</span><h2 className="font-display text-lg font-bold tracking-[-.025em]">{title}</h2></div><p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p></div></div>;
}

function SectionEyebrow({ icon, label }: { icon: ReactNode; label: string }) {
  return <div className="flex items-center gap-2 text-primary">{icon}<span className="text-[10px] font-bold uppercase tracking-[.15em]">{label}</span></div>;
}

function HoursSummary({ settings }: { settings: ClinicSettings }) {
  const offDays = useMemo(() => settings.weeklyOff.map((day) => weekDays[day]).join(', '), [settings.weeklyOff]);
  const hasHours = Boolean(settings.hours.open && settings.hours.close);
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-4"><div><p className="text-[11px] text-muted-foreground">Opening hours</p><p className="mt-1 text-sm font-semibold">{hasHours ? <>{settings.hours.open} <span className="px-1 text-muted-foreground">to</span> {settings.hours.close}</> : 'Not set'}</p></div><div className="rounded-lg bg-[#f7f6f1] px-3 py-2 text-right"><p className="text-[10px] text-muted-foreground">Slot length</p><p className="mt-0.5 text-xs font-semibold">{settings.slotMinutes} min</p></div></div>
    <div className="flex items-start justify-between gap-4 border-t border-border pt-4"><p className="text-[11px] text-muted-foreground">Weekly off</p><p className="text-right text-xs font-medium">{offDays || 'Not specified'}</p></div>
    <div className="flex items-start justify-between gap-4"><p className="text-[11px] text-muted-foreground">Holidays recorded</p><p className="text-xs font-medium">{settings.holidays.length}</p></div>
  </div>;
}

function CompactDoctor({ settings }: { settings: ClinicSettings }) {
  return <div className="flex items-center gap-3">
    <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f0eee7] text-primary"><UserRound size={17} /></div>
    <div className="min-w-0"><p className="truncate text-xs font-semibold">{settings.doctor.name || 'Doctor details not set'}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{settings.doctor.qualification || 'Add qualification in settings'}</p></div>
    <Link href="/settings" className="ml-auto text-[11px] font-semibold text-primary hover:underline">Edit</Link>
  </div>;
}

function EmptySummary({ title, detail }: { title: string; detail: string }) {
  return <div className="rounded-lg bg-[#fbfaf7] p-4"><p className="text-xs font-semibold">{title}</p><p className="mt-1 text-[11px] leading-5 text-muted-foreground">{detail}</p></div>;
}

function DashboardMetric({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return <div className="metric-card"><span>{label}</span><strong>{value}</strong><small>{hint}</small></div>;
}

function QuickLink({ href, icon, label, text }: { href: string; icon: ReactNode; label: string; text: string }) {
  return <Link href={href} className="group flex items-center gap-3 rounded-xl border border-border bg-white p-4 transition hover:border-[#b8d0c9] hover:shadow-sm">
    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-primary">{icon}</span><span className="min-w-0 flex-1"><b className="block text-xs">{label}</b><small className="mt-1 block truncate text-[11px] text-muted-foreground">{text}</small></span><ArrowRight size={15} className="text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
  </Link>;
}

function LoadingPage({ label }: { label: string }) {
  return <div className="app-frame flex items-center justify-center p-8"><div className="w-full max-w-sm rounded-2xl border border-border bg-white p-6 shadow-sm"><div className="mb-5 flex items-center gap-3"><span className="skeleton h-10 w-10 rounded-xl" /><span className="skeleton h-4 w-32 rounded" /></div><div className="skeleton h-6 w-3/4 rounded" /><div className="skeleton mt-3 h-3 w-full rounded" /><p className="mt-5 text-xs text-muted-foreground">{label}…</p></div></div>;
}

function DeskSkeleton() {
  return <div className="space-y-5"><div className="panel p-8"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton mt-5 h-8 max-w-lg rounded" /><div className="skeleton mt-3 h-4 max-w-xl rounded" /></div><div className="grid gap-5 lg:grid-cols-2"><div className="panel h-64 p-6"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton mt-8 h-32 rounded-lg" /></div><div className="panel h-64 p-6"><div className="skeleton h-4 w-32 rounded" /><div className="skeleton mt-8 h-24 rounded-lg" /></div></div></div>;
}

function SettingsSkeleton() {
  return <div className="mx-auto max-w-[1000px] space-y-5 px-5 py-10 md:px-9"><div className="skeleton h-9 w-60 rounded" /><div className="skeleton h-4 w-96 max-w-full rounded" />{[1, 2, 3].map((item) => <div key={item} className="panel space-y-5 p-7"><div className="skeleton h-5 w-52 rounded" /><div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-11 rounded-lg" /><div className="skeleton h-11 rounded-lg" /><div className="skeleton h-11 rounded-lg" /></div></div>)}</div>;
}

function ErrorState({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return <div className="mx-auto max-w-md py-3 text-center"><div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#f8e9e7] text-destructive"><Activity size={19} /></div><h2 className="font-display text-lg font-bold">{title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{message}</p><button type="button" data-testid="button-retry" onClick={onRetry} className="button-secondary mx-auto mt-5">Try again <ArrowRight size={14} /></button></div>;
}

export default App;
