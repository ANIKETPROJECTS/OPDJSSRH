import type { ReactNode } from "react";
import { RouteLink as Link } from "../components/route-link";
import { BackButton } from "../components/back-button";
import { hasSafeReturnRoute } from "../lib/navigation";
import { useGetClinicSettings, useGetDashboard, useListAppointments } from "@workspace/api-client-react";
import { Activity, ArrowRight, CalendarCheck, CalendarDays, ClipboardPlus, Clock3, FileText, Package2, PenLine, ReceiptText, RefreshCw, Users, Wallet, AlertTriangle } from "lucide-react";
import { DemoTag, StatusPill, money, number, record, rows, text, todayString } from "@/components/clinic-ui";

const refresh = { refetchInterval: 60_000, refetchOnWindowFocus: true };

function formatDay(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Today";
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(`${date}T12:00:00+05:30`));
}

function Metric({ icon, label, value, detail, href, tone = "green" }: { icon: ReactNode; label: string; value: string | number; detail: string; href: string; tone?: "green" | "amber" | "blue" }) {
  const iconTone = tone === "amber" ? "bg-[#fff3de] text-[#9a6412]" : tone === "blue" ? "bg-[#edf3fa] text-[#436585]" : "bg-[#e7f1ec] text-[#24675a]";
  return <Link href={href} className="group flex min-h-[152px] flex-col border border-border bg-white p-5 transition hover:border-[#a8c7ba] hover:shadow-sm sm:p-6">
    <div className="flex items-start justify-between gap-3"><span className={`flex h-11 w-11 items-center justify-center ${iconTone}`}>{icon}</span><ArrowRight size={18} className="text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" /></div>
    <p className="mt-4 text-base text-muted-foreground">{label}</p>
    <div className="mt-1 flex flex-wrap items-end justify-between gap-1"><strong className="font-display text-[27px] font-semibold leading-none tracking-tight">{value}</strong><span className="text-[13px] text-muted-foreground">{detail}</span></div>
  </Link>;
}

function SectionTitle({ title, subtitle, href, action }: { title: string; subtitle: string; href: string; action: string }) {
  return <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
    <div><h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{subtitle}</p></div>
    <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-primary hover:underline">{action}<ArrowRight size={16} /></Link>
  </div>;
}

function QuickAction({ href, icon, label, detail }: { href: string; icon: ReactNode; label: string; detail: string }) {
  return <Link href={href} className="group flex min-h-[70px] items-center gap-3 border border-border bg-white px-3 py-3 transition hover:border-[#a8c7ba] hover:bg-[#f8fbf9]">
    <span className="flex h-10 w-10 shrink-0 items-center justify-center bg-[#eaf2ed] text-primary">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{label}</span><span className="mt-0.5 block text-[13px] text-muted-foreground">{detail}</span></span>
    <ArrowRight size={16} className="shrink-0 text-muted-foreground group-hover:text-primary" />
  </Link>;
}

function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#edcfca] bg-[#fff8f6] p-4 text-sm"><span className="text-[#8c3e35]">{message}</span><button type="button" onClick={onRetry} className="button-secondary"><RefreshCw size={15} />Retry</button></div>;
}

export function DashboardPage({ isReceptionist = false }: { isReceptionist?: boolean }) {
  const settings = useGetClinicSettings({ query: refresh });
  const dashboard = useGetDashboard({ query: refresh });
  const data = record(dashboard.data);
  const date = text(data.date);
  const appointments = useListAppointments({ from: date, to: date }, { query: { ...refresh, enabled: Boolean(date) } });
  const visits = rows(appointments.data).slice().sort((a, b) => {
    const inactive = (value: unknown) => ["Completed", "Cancelled", "No-show"].includes(text(value)) ? 1 : 0;
    const byStatus = inactive(a.status) - inactive(b.status);
    if (byStatus) return byStatus;
    const slotA = text(a.slot, text(a.scheduledSlot)), slotB = text(b.slot, text(b.scheduledSlot));
    return (slotA || "99:99").localeCompare(slotB || "99:99");
  });
  const clinicName = settings.data?.clinic?.name?.trim();
  const activeCount = number(data.bookedCount) + number(data.waitingCount) + number(data.inConsultationCount);

  return <div className="dashboard-page mx-auto w-full max-w-[1600px] px-4 pb-12 pt-5 sm:px-6 sm:pt-6 lg:px-9">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
      <div className="min-w-0 flex-1"><div className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-[.13em] text-primary"><span className="h-2 w-2 bg-[#4d987f]" />Clinic overview</div><h1 className="dashboard-title font-display font-semibold tracking-tight text-foreground">Good day{clinicName ? `, ${clinicName}` : ""}</h1><p className="mt-2 text-base text-muted-foreground">{date ? formatDay(date) : "Your clinic at a glance"} · India time</p></div>
      <div className="flex flex-wrap gap-2">
        {hasSafeReturnRoute() && <BackButton fallback="/" />}
        <Link href="/appointments" className="button-primary min-h-11 px-4 text-[15px]"><CalendarDays size={17} />Open schedule</Link>
      </div>
    </header>

    {settings.isError && <div className="mb-5"><Retry message="Clinic details could not be loaded." onRetry={() => void settings.refetch()} /></div>}
    {dashboard.isError && <div className="mb-5"><Retry message="The clinic summary could not be loaded." onRetry={() => void dashboard.refetch()} /></div>}
    {dashboard.isLoading ? <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-[152px]" />)}</div> : !dashboard.isError && <section aria-label="Today's clinic summary" className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Metric icon={<CalendarCheck size={20} />} label="Today's appointments" value={number(data.appointmentCount)} detail={`${activeCount} active`} href="/appointments" />
      <Metric icon={<Clock3 size={20} />} label="Appointments waiting" value={number(data.waitingCount)} detail={`${number(data.inConsultationCount)} currently with doctor`} href="/appointments" tone="blue" />
      <Metric icon={<Wallet size={20} />} label="Collected today" value={money(number(data.collectionPaise))} detail="Recorded payments" href={`/billing?paymentDate=${encodeURIComponent(text(data.date, todayString()))}`} />
      <Metric icon={<Package2 size={20} />} label="Low-stock medicines" value={number(data.lowStockCount)} detail="At or below reorder level" href="/pharmacy" tone="amber" />
    </section>}

    <div className="dashboard-sections grid items-start gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.8fr)]">
      <div className="space-y-5">
        <section className="overflow-hidden border border-border bg-white">
          <SectionTitle title="Today's appointments" subtitle="Active visits appear first. All times are in India time." href="/appointments" action="View schedule" />
          {dashboard.isError ? <div className="p-5"><p className="text-[15px] text-muted-foreground">Reload the clinic summary to see today's schedule.</p></div> : dashboard.isLoading || appointments.isLoading ? <div className="space-y-3 p-5">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div> : appointments.isError ? <div className="p-5"><Retry message="Appointments could not be loaded." onRetry={() => void appointments.refetch()} /></div> : visits.length === 0 ? <div className="px-6 py-10 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center bg-[#edf4ef] text-primary"><CalendarDays size={21} /></span><h3 className="mt-4 text-base font-semibold">No appointments today</h3><p className="mt-1 text-[15px] text-muted-foreground">Booked visits will appear here.</p><Link href="/appointments" className="mt-3 inline-block min-h-11 text-[15px] font-semibold leading-[44px] text-primary hover:underline">Go to schedule</Link></div> : <div className="divide-y divide-border">{visits.slice(0, 6).map((visit) => {
            const patient = record(visit.patientId);
            const patientId = text(patient._id);
            const slot = text(visit.slot) || text(visit.scheduledSlot);
            return <div key={text(visit._id)} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-5 py-4 sm:grid-cols-[80px_minmax(0,1fr)_auto] sm:px-6">
              <div><p className="text-[15px] font-semibold">{slot || "Walk-in"}</p><p className="mt-1 text-[13px] text-muted-foreground">{slot ? "Scheduled" : text(visit.token, "No time")}</p></div>
              <div className="min-w-0">{patientId ? <Link href={`/patients/${patientId}`} className="text-[15px] font-semibold hover:text-primary hover:underline">{text(patient.name, "Patient")}</Link> : <span className="text-[15px] font-semibold">{text(patient.name, "Patient")}</span>} <DemoTag value={visit.isDemo || patient.isDemo} /><p className="mt-1 truncate text-[13px] text-muted-foreground">{text(visit.type, "Appointment")}{text(patient.patientId) ? ` · ${text(patient.patientId)}` : ""}</p></div>
              <div className="col-start-2 sm:col-auto"><StatusPill value={text(visit.status, "Booked")} /></div>
            </div>;
          })}{visits.length > 6 && <div className="px-6 py-3 text-sm text-muted-foreground">Showing 6 of {visits.length} appointments. <Link href="/appointments" className="font-semibold text-primary hover:underline">View all</Link></div>}</div>}
        </section>
        {!dashboard.isError && !dashboard.isLoading && <section className="border border-border bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="font-display text-xl font-semibold">Today's visit status</h2><p className="mt-1 text-sm text-muted-foreground">Booked and completed visits.</p></div><Activity size={20} className="text-primary" /></div>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">{[["Booked", data.bookedCount], ["Completed", data.completedCount]].map(([label, value]) => <div key={String(label)} className="bg-[#f6f8f6] px-4 py-4"><p className="text-sm text-muted-foreground">{String(label)}</p><p className="mt-1 text-2xl font-semibold">{number(value)}</p></div>)}</div>
        </section>}
      </div>
      <div className="space-y-5">
        <section className="overflow-hidden border border-border bg-white">
          <SectionTitle title="Needs attention" subtitle={isReceptionist ? "Appointments and pharmacy stock" : "Follow-ups and pharmacy stock"} href="/pharmacy" action="Open pharmacy" />
          {dashboard.isLoading ? <div className="space-y-3 p-5">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-12 rounded" />)}</div> : dashboard.isError ? <p className="p-5 text-sm text-muted-foreground">Attention items are unavailable until the summary reloads.</p> : <div className="divide-y divide-border">
            {!isReceptionist && <Link href="/appointments?section=followups&range=next30" className="flex min-h-[72px] items-center gap-3 px-5 py-4 hover:bg-[#f8fbf9]"><span className="flex h-10 w-10 items-center justify-center bg-[#edf3fa] text-[#436585]"><CalendarCheck size={19} /></span><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Follow-ups due</span><span className="block text-[13px] text-muted-foreground">Prescription records due today through 30 days ahead</span></span><strong className="text-lg">{number(data.followupsDue)}</strong><ArrowRight size={16} className="text-muted-foreground" /></Link>}
            <Link href="/pharmacy" className="flex min-h-[72px] items-center gap-3 px-5 py-4 hover:bg-[#f8fbf9]"><span className="flex h-10 w-10 items-center justify-center bg-[#fff3de] text-[#9a6412]"><AlertTriangle size={19} /></span><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Expiring within 90 days</span><span className="block text-[13px] text-muted-foreground">Batches with stock</span></span><strong className="text-lg">{number(data.expiringCount)}</strong><ArrowRight size={16} className="text-muted-foreground" /></Link>
            <Link href="/pharmacy" className="flex min-h-[72px] items-center gap-3 px-5 py-4 hover:bg-[#f8fbf9]"><span className="flex h-10 w-10 items-center justify-center bg-[#fbece9] text-[#a04f45]"><Package2 size={19} /></span><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Expired batches</span><span className="block text-[13px] text-muted-foreground">Batches still holding stock</span></span><strong className="text-lg">{number(data.expiredCount)}</strong><ArrowRight size={16} className="text-muted-foreground" /></Link>
          </div>}
        </section>
        <section className="border border-border bg-[#f8faf7] p-5 sm:p-6">
          <div className="mb-4"><h2 className="font-display text-xl font-semibold">Quick access</h2><p className="mt-1 text-sm text-muted-foreground">Open the tools you use most.</p></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
            <QuickAction href="/patients/new" icon={<Users size={17} />} label="Register patient" detail="Add a patient record" />
            {!isReceptionist && <QuickAction href="/prescriptions" icon={<ClipboardPlus size={17} />} label="Prescriptions" detail="Create or review prescriptions" />}
            {!isReceptionist && <QuickAction href="/handwritten-prescriptions" icon={<PenLine size={17} />} label="Handwritten Rx" detail="Open the writing workspace" />}
            <QuickAction href="/billing" icon={<ReceiptText size={17} />} label="Billing" detail="Manage invoices and payments" />
            {!isReceptionist && <QuickAction href="/reports" icon={<FileText size={17} />} label="Reports" detail="Review clinic activity" />}
          </div>
        </section>
      </div>
    </div>
  </div>;
}
