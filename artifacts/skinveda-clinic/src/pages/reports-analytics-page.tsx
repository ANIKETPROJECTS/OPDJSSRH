import { useEffect, useMemo, useState } from "react";
import {
  getGetReportQueryKey,
  useExportClinicData,
  useGetClinicSettings,
  useGetReport,
  type GetReportParams,
} from "@workspace/api-client-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download, Printer, RefreshCw } from "lucide-react";
import { ConfirmationDialog } from "../components/confirmation-dialog";
import { Pagination, paginate } from "../components/pagination";
import { PrintPortal } from "../components/print-portal";
import { replaceCurrentQueryState } from "../lib/navigation";
import {
  type ApiRow,
  Button,
  EmptyState,
  ErrorNotice,
  Field,
  Notice,
  Select,
  displayDate,
  errorMessage,
  money,
  number,
  record,
  rows,
  text,
  todayString,
} from "../components/clinic-ui";
import "./reports-analytics.css";

type ReportType = "collections" | "sales-purchases-gst" | "stock" | "schedule-sales" | "dues" | "appointments";
type Col = { key: string; label: string; kind?: "money" | "num" | "date" | "bool" };

const SNAPSHOT: ReportType[] = ["stock", "dues"];
const REPORTS: { id: ReportType; label: string; module: string; summary: string; cols: Col[]; defs: [string, string][] }[] = [
  { id: "collections", label: "Collections", module: "Billing", summary: "Payments recorded against invoices, grouped by payment mode.",
    cols: [{ key: "mode", label: "Payment mode" }, { key: "amountPaise", label: "Amount received", kind: "money" }],
    defs: [["Collected", "Sum of payments recorded with a payment date inside the range. Cancelled invoices are excluded."],
      ["Medicines / services split", "For invoices that mix medicines and services, each payment is allocated proportionally to the invoice's line values. It is an estimate, not a per-line receipt."],
      ["Refunds and returns", "Not deducted. This system does not record refunds, so figures are gross receipts, not net revenue or profit."]] },
  { id: "sales-purchases-gst", label: "Sales, purchases & GST", module: "Billing and Pharmacy", summary: "Invoice and purchase values with their GST components.",
    cols: [{ key: "label", label: "Line" }, { key: "amountPaise", label: "Amount", kind: "money" }, { key: "gstPaise", label: "GST", kind: "money" }],
    defs: [["Amount", "Value as reported for each line (sales, purchases, returns) in the date range."],
      ["GST", "GST portion reported by the server for that line. Return GST is not separated."],
      ["Not profit", "Sales minus purchases is not margin: purchases include stock not yet sold and returns are listed separately."]] },
  { id: "stock", label: "Stock valuation", module: "Pharmacy", summary: "Current stock on hand per medicine with valuation and reorder status.",
    cols: [{ key: "medicine", label: "Medicine" }, { key: "quantity", label: "Current quantity", kind: "num" }, { key: "physicalQuantity", label: "Stocked quantity", kind: "num" }, { key: "valuationPaise", label: "Valuation", kind: "money" }, { key: "reorderLevel", label: "Reorder level", kind: "num" }, { key: "lowStock", label: "Low stock", kind: "bool" }],
    defs: [["Snapshot", "Reflects stock at the moment the report runs. Date filters do not apply."],
      ["Current vs stocked quantity", "Current quantity is what is available for sale; stocked quantity is the physical count recorded in batches."],
      ["Low stock", "Flagged by the server when current quantity is at or below the reorder level."]] },
  { id: "schedule-sales", label: "Schedule H / H1", module: "Pharmacy compliance", summary: "Scheduled medicine sales register for the range.",
    cols: [{ key: "date", label: "Date", kind: "date" }, { key: "schedule", label: "Schedule" }, { key: "medicine", label: "Medicine" }, { key: "quantity", label: "Quantity", kind: "num" }, { key: "amountPaise", label: "Amount", kind: "money" }],
    defs: [["Gross sales", "Scheduled medicine sales by invoice date. Returns are not deducted from these rows."]] },
  { id: "dues", label: "Dues", module: "Billing and Pharmacy", summary: "Outstanding balances owed by patients and owed to suppliers.",
    cols: [{ key: "kind", label: "Type" }, { key: "party", label: "Party" }, { key: "invoiceNo", label: "Invoice" }, { key: "duePaise", label: "Outstanding", kind: "money" }],
    defs: [["Snapshot", "Current unpaid balances. Date filters do not apply."],
      ["Type", "Patient dues are receivable by the clinic; supplier dues are payable by the clinic. They are shown separately and never netted."]] },
  { id: "appointments", label: "Appointments", module: "Appointments", summary: "Appointment counts by type and visit status in the range.",
    cols: [{ key: "label", label: "Group" }, { key: "count", label: "Appointments", kind: "num" }],
    defs: [["Count", "Number of appointments with a date inside the range, grouped as returned by the server. A patient may appear more than once."]] },
];
const INTERVALS = [["0", "Off"], ["300000", "Every 5 minutes"], ["900000", "Every 15 minutes"], ["3600000", "Every hour"]];
const PRIMARY = "hsl(173 48% 27%)";
const SAND = "hsl(39 22% 50%)";

function isDate(v: string) { return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()); }
function shift(date: string, days: number) { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); }
function presetRange(id: string): [string, string] {
  const t = todayString();
  if (id === "today") return [t, t];
  if (id === "7") return [shift(t, -6), t];
  if (id === "30") return [shift(t, -29), t];
  if (id === "month") return [`${t.slice(0, 7)}-01`, t];
  if (id === "lastmonth") { const first = `${t.slice(0, 7)}-01`; const end = shift(first, -1); return [`${end.slice(0, 7)}-01`, end]; }
  const y = Number(t.slice(0, 4)); const fy = Number(t.slice(5, 7)) >= 4 ? y : y - 1;
  return [`${fy}-04-01`, t];
}
function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url);
}
function csv(name: string, header: string[], body: unknown[][]) {
  const q = (v: unknown) => { const raw = String(v ?? ""); const safe = typeof v === "string" && /^[\s]*[=+\-@]/.test(raw) ? `'${raw}` : raw; return `"${safe.replaceAll('"', '""')}"`; };
  download(name, [header.map(q).join(","), ...body.map((r) => r.map(q).join(","))].join("\r\n"), "text/csv;charset=utf-8");
}
function rowLabel(r: ApiRow) { return text(r.label, text(r.type, text(r.status, text(r.visit, "Unlabelled")))); }
function cell(col: Col, v: unknown) {
  if (v === null || v === undefined || v === "") return "—";
  if (col.kind === "money") return money(number(v));
  if (col.kind === "num") return number(v).toLocaleString("en-IN");
  if (col.kind === "date") return displayDate(v);
  if (col.kind === "bool") return v === true ? "Yes" : "No";
  return v === null || v === undefined || v === "" ? "—" : String(v);
}
function rawCell(col: Col, v: unknown) { return v == null ? "" : col.kind === "money" ? (number(v) / 100).toFixed(2) : col.kind === "bool" ? (v === true ? "Yes" : "No") : v; }
const compact = (paise: number) => new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(paise / 100);

function ChartTip({ active, payload, label, isMoney }: { active?: boolean; payload?: { name?: string; value?: number }[]; label?: string; isMoney: boolean }) {
  if (!active || !payload?.length) return null;
  return <div className="ra-tooltip"><b>{label}</b>{payload.map((p, i) => <div key={i}>{p.name}: {isMoney ? money(number(p.value)) : number(p.value).toLocaleString("en-IN")}</div>)}</div>;
}

type Series = { key: string; name: string; color: string };
function ChartCard({ title, detail, data, series, isMoney, horizontal = false, fileName }: { title: string; detail: string; data: ApiRow[]; series: Series[]; isMoney: boolean; horizontal?: boolean; fileName: string }) {
  const height = horizontal ? Math.max(220, data.length * 34 + 40) : 280;
  const fmt = (v: number) => isMoney ? compact(v) : v.toLocaleString("en-IN");
  return <section className="ra-card" data-testid={`chart-${fileName}`}>
    <div className="ra-card-head"><div><h2>{title}</h2><p>{detail}</p></div>
      <Button type="button" className="ra-mini" data-testid={`button-csv-chart-${fileName}`} disabled={!data.length} onClick={() => csv(`skinveda-chart-${fileName}.csv`, ["Name", ...series.map((s) => isMoney ? `${s.name} (INR)` : s.name)], data.map((d) => [d.name, ...series.map((s) => isMoney ? (number(d[s.key]) / 100).toFixed(2) : number(d[s.key]))]))}><Download size={14} />Chart CSV</Button></div>
    {data.length === 0 ? <EmptyState title="Nothing to chart" detail="No values were returned for this selection." /> :
      <div role="img" aria-label={`${title}. ${data.map((d) => `${text(d.name)}: ${series.map((s) => isMoney ? money(number(d[s.key])) : number(d[s.key])).join(", ")}`).join("; ")}`}>
        <ResponsiveContainer width="100%" height={height} debounce={0}>
          <BarChart data={data} layout={horizontal ? "vertical" : "horizontal"} margin={{ top: 8, right: 16, left: horizontal ? 8 : 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e9e7" horizontal={!horizontal} vertical={horizontal} />
            {horizontal ? <><XAxis type="number" tickFormatter={fmt} tick={{ fontSize: 12, fill: "#6b7280" }} stroke="#9ca3af" /><YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 12, fill: "#374151" }} stroke="#9ca3af" /></>
              : <><XAxis dataKey="name" tick={{ fontSize: 12, fill: "#374151" }} stroke="#9ca3af" interval={0} /><YAxis tickFormatter={fmt} tick={{ fontSize: 12, fill: "#6b7280" }} stroke="#9ca3af" width={60} /></>}
            <Tooltip content={<ChartTip isMoney={isMoney} />} cursor={{ fill: "rgba(24,88,82,.06)" }} isAnimationActive={false} />
            {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} isAnimationActive={false} radius={0}>
              {series.length === 1 && data.map((d, i) => <Cell key={i} fill={d.flag ? "#b33c32" : s.color} />)}
            </Bar>)}
          </BarChart>
        </ResponsiveContainer>
        {series.length > 1 && <div className="mt-2 flex flex-wrap gap-4 text-sm">{series.map((s) => <span key={s.key} className="inline-flex items-center gap-2"><span style={{ width: 10, height: 10, background: s.color, display: "inline-block" }} />{s.name}</span>)}</div>}
      </div>}
  </section>;
}

function SkeletonView() {
  return <div aria-busy="true" aria-label="Loading report" className="mt-5 space-y-4">
    <div className="ra-kpis">{[0, 1, 2].map((i) => <div key={i} className="ra-kpi"><div className="ra-skel" style={{ width: "50%" }} /><div className="ra-skel mt-3" style={{ height: 24, width: "70%" }} /></div>)}</div>
    <div className="ra-card"><div className="ra-skel" style={{ height: 220 }} /></div>
    <div className="ra-card space-y-3">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="ra-skel" />)}</div>
  </div>;
}

export function ReportsAnalyticsPage() {
  const initial = new URLSearchParams(window.location.search);
  const [type, setType] = useState<ReportType>(() => { const v = initial.get("reportType"); return REPORTS.some((r) => r.id === v) ? v as ReportType : "collections"; });
  const [preset, setPreset] = useState("month");
  const [from, setFrom] = useState(() => { const v = initial.get("dateFrom") ?? ""; return isDate(v) ? v : presetRange("month")[0]; });
  const [to, setTo] = useState(() => { const v = initial.get("dateTo") ?? ""; return isDate(v) ? v : todayString(); });
  const [applied, setApplied] = useState({ from, to });
  const [interval, setIntervalMs] = useState("0");
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState("");
  const [lastLoaded, setLastLoaded] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportError, setExportError] = useState("");

  const def = REPORTS.find((r) => r.id === type)!;
  const snapshot = SNAPSHOT.includes(type);
  const params: GetReportParams = { type, from: applied.from, to: applied.to };
  const refetchMs = Number(interval) >= 300000 ? Number(interval) : false;
  const report = useGetReport(params, { query: { enabled: Boolean(applied.from && applied.to), staleTime: 300000, refetchOnWindowFocus: false, refetchInterval: refetchMs, queryKey: getGetReportQueryKey(params) } });
  const exportQuery = useExportClinicData({ query: { enabled: false } });
  const settingsQuery = useGetClinicSettings();
  const settings = record(settingsQuery.data);
  const clinicName = text(record(settings.clinic).name, "SkinVeda Clinic");

  useEffect(() => { replaceCurrentQueryState({ reportType: type, dateFrom: applied.from, dateTo: applied.to }); }, [type, applied.from, applied.to]);
  useEffect(() => { setPage(1); }, [type, applied.from, applied.to]);
  useEffect(() => { if (report.dataUpdatedAt) setLastLoaded(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" }).format(new Date(report.dataUpdatedAt))); }, [report.dataUpdatedAt]);

  const data = record(report.data);
  const items = useMemo(() => rows(report.data), [report.data]);
  const periodLabel = snapshot ? "Current snapshot (date range not applied)" : `${displayDate(applied.from)} – ${displayDate(applied.to)}`;

  function choosePreset(id: string) { setPreset(id); if (id !== "custom") { const [f, t] = presetRange(id); setFrom(f); setTo(t); setFilterError(""); setApplied({ from: f, to: t }); } }
  function apply() {
    if (!isDate(from) || !isDate(to) || from > to) return setFilterError("Choose a valid date range: the start date must be on or before the end date.");
    setFilterError("");
    if (from === applied.from && to === applied.to) void report.refetch(); else setApplied({ from, to });
  }
  async function confirmExport() {
    setExportError("");
    const result = await exportQuery.refetch();
    if (result.error) return setExportError(errorMessage(result.error, "Data export could not be downloaded."));
    if (!result.data) return setExportError("No export data was returned.");
    download(`skinveda-clinic-export-${todayString()}.json`, JSON.stringify(result.data, null, 2), "application/json");
    setExportOpen(false);
  }

  const { kpis, charts } = useMemo(() => {
    const k: { label: string; value: string; note?: string; warn?: boolean }[] = [];
    const c: { title: string; detail: string; data: ApiRow[]; series: Series[]; isMoney: boolean; horizontal?: boolean; file: string }[] = [];
    const sum = (key: string, src = items) => src.reduce((s, r) => s + number(r[key]), 0);
    if (type === "collections") {
      const collected = number(data.collectedPaise, sum("amountPaise"));
      const modes = items.filter((r) => !["Medicines", "Services"].includes(text(r.mode)));
      k.push({ label: "Collected", value: money(collected), note: `${modes.length} payment mode${modes.length === 1 ? "" : "s"}` },
        { label: "Medicines (allocated)", value: money(number(data.medicinesPaise)), note: "Proportional for mixed invoices" },
        { label: "Services (allocated)", value: money(number(data.servicesPaise)), note: "Proportional for mixed invoices" });
      c.push({ title: "Collections by payment mode", detail: "Amount received per mode", file: "collections-mode", isMoney: true, series: [{ key: "v", name: "Received", color: PRIMARY }], data: modes.map((r) => ({ name: text(r.mode, "Unspecified"), v: number(r.amountPaise) })) });
      c.push({ title: "Medicines vs services", detail: "Allocated share of collections", file: "collections-split", isMoney: true, series: [{ key: "v", name: "Allocated", color: SAND }], data: [{ name: "Medicines", v: number(data.medicinesPaise) }, { name: "Services", v: number(data.servicesPaise) }] });
    } else if (type === "sales-purchases-gst") {
      const sales = items.find((r) => r.label === "Sales");
      const purchases = items.find((r) => r.label === "Purchases");
      k.push({ label: "Sales invoiced", value: money(number(sales?.amountPaise)), note: "Gross, returns listed separately" }, { label: "Purchases recorded", value: money(number(purchases?.amountPaise)), note: "Not an expense or profit measure" });
      c.push({ title: "Sales, purchases and returns", detail: "Gross values; return GST is not separated", file: "sales-gst", isMoney: true, horizontal: true, series: [{ key: "a", name: "Amount", color: PRIMARY }], data: items.map((r) => ({ name: text(r.label, "Unlabelled"), a: number(r.amountPaise) })) });
    } else if (type === "stock") {
      const low = items.filter((r) => r.lowStock === true);
      k.push({ label: "Stock valuation", value: money(sum("valuationPaise")), note: `${items.length} medicines` }, { label: "Units available", value: sum("quantity").toLocaleString("en-IN") }, { label: "Low-stock medicines", value: String(low.length), warn: low.length > 0, note: "At or below reorder level" });
      const top = [...items].sort((a, b) => number(b.valuationPaise) - number(a.valuationPaise)).slice(0, 10);
      c.push({ title: "Highest stock valuation", detail: `Top ${top.length} of ${items.length} medicines; low stock in red`, file: "stock-valuation", isMoney: true, horizontal: true, series: [{ key: "v", name: "Valuation", color: PRIMARY }], data: top.map((r) => ({ name: text(r.medicine, "Unnamed"), v: number(r.valuationPaise), flag: r.lowStock === true })) });
    } else if (type === "schedule-sales") {
      k.push({ label: "Scheduled sales", value: money(sum("amountPaise")), note: "Gross, returns not deducted" }, { label: "Units sold", value: sum("quantity").toLocaleString("en-IN") }, { label: "Register entries", value: String(items.length) });
      const by = new Map<string, number>(); items.forEach((r) => by.set(text(r.schedule, "—"), (by.get(text(r.schedule, "—")) ?? 0) + number(r.amountPaise)));
      c.push({ title: "Sales by schedule", detail: "Gross amount per schedule class", file: "schedule-class", isMoney: true, series: [{ key: "v", name: "Amount", color: PRIMARY }], data: [...by].map(([name, v]) => ({ name: `Schedule ${name}`, v })) });
    } else if (type === "dues") {
      const by = new Map<string, { v: number; n: number }>(); items.forEach((r) => { const kk = text(r.kind, "Other"); const cur = by.get(kk) ?? { v: 0, n: 0 }; by.set(kk, { v: cur.v + number(r.duePaise), n: cur.n + 1 }); });
      [...by].forEach(([name, s]) => k.push({ label: `${name} dues`, value: money(s.v), note: `${s.n} open invoice${s.n === 1 ? "" : "s"}` }));
      c.push({ title: "Outstanding by type", detail: "Receivable and payable shown separately", file: "dues-kind", isMoney: true, series: [{ key: "v", name: "Outstanding", color: PRIMARY }], data: [...by].map(([name, s]) => ({ name, v: s.v })) });
      const top = [...items].sort((a, b) => number(b.duePaise) - number(a.duePaise)).slice(0, 10);
      c.push({ title: "Largest open balances", detail: `Top ${top.length} of ${items.length}`, file: "dues-top", isMoney: true, horizontal: true, series: [{ key: "v", name: "Outstanding", color: SAND }], data: top.map((r) => ({ name: `${text(r.party, "Unknown")} ${text(r.invoiceNo)}`.trim(), v: number(r.duePaise) })) });
    } else {
      const statuses = items.filter((r) => r.type === "status");
      k.push({ label: "Appointments", value: sum("count", statuses).toLocaleString("en-IN"), note: "Total across appointment statuses" }, { label: "New patients", value: number(items.find((r) => r.label === "New patients")?.count).toLocaleString("en-IN"), note: "Patients whose first appointment was in this period" });
      c.push({ title: "Appointments by status", detail: "Appointment statuses in the selected period", file: "appointments", isMoney: false, horizontal: statuses.length > 6, series: [{ key: "v", name: "Appointments", color: PRIMARY }], data: statuses.map((r) => ({ name: rowLabel(r), v: number(r.count) })) });
    }
    return { kpis: k, charts: c };
  }, [items, data, type]);

  const cols: Col[] = type === "appointments" ? def.cols : def.cols.filter((col) => items.some((r) => col.key in r) || !items.length);
  const tableRows: ApiRow[] = type === "appointments" ? items.map((r) => ({ ...r, label: rowLabel(r) })) : type === "collections" ? items.filter((r) => !["Medicines", "Services"].includes(text(r.mode))) : items;
  const pageData = paginate(tableRows, page);
  const exportTable = () => csv(`skinveda-${type}-${snapshot ? `snapshot-${todayString()}` : `${applied.from}-to-${applied.to}`}.csv`, cols.map((c) => c.kind === "money" ? `${c.label} (INR)` : c.label), tableRows.map((r) => cols.map((c) => rawCell(c, r[c.key]))));

  return <div className="ra-page w-full px-4 pb-14 pt-6 sm:px-6 md:px-10">
    <header className="ra-head">
      <div><p className="ra-eyebrow">Administrator reports</p><h1 className="ra-title">Business performance</h1><p className="ra-sub">Figures come directly from saved billing, pharmacy and appointment records. Read the definitions under each report before comparing numbers.</p></div>
      <div className="flex flex-wrap items-end gap-3">
        <div style={{ width: 190 }}><Field label="Auto refresh"><Select value={interval} onChange={setIntervalMs} data-testid="select-auto-refresh" aria-label="Auto refresh interval">{INTERVALS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field></div>
        <Button type="button" onClick={() => void report.refetch()} disabled={report.isFetching} data-testid="button-refresh"><RefreshCw size={15} className={report.isFetching ? "animate-spin" : ""} />Refresh</Button>
      </div>
    </header>

    <div className="ra-tabs" role="tablist" aria-label="Report type">
      {REPORTS.map((r) => <button key={r.id} type="button" role="tab" aria-selected={type === r.id} className="ra-tab" data-testid={`tab-report-${r.id}`} onClick={() => setType(r.id)}>{r.label}</button>)}
    </div>

    <div className="ra-filters">
      <Field label="Period"><Select value={preset} onChange={choosePreset} data-testid="select-period" disabled={snapshot}>
        <option value="today">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="month">This month</option><option value="lastmonth">Last month</option><option value="fy">This financial year</option><option value="custom">Custom range</option>
      </Select></Field>
      <Field label="From"><input className="input-control" type="date" value={from} disabled={snapshot} data-testid="input-from" onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} /></Field>
      <Field label="To"><input className="input-control" type="date" value={to} disabled={snapshot} data-testid="input-to" onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} /></Field>
      <div className="ra-actions"><Button type="button" variant="primary" onClick={apply} disabled={report.isFetching || snapshot} data-testid="button-apply">Apply range</Button></div>
    </div>
    {snapshot && <div className="mt-3"><Notice type="info">{def.label} is a current snapshot. Date filters do not apply to this report.</Notice></div>}
    {filterError && <div className="mt-3"><ErrorNotice error={filterError} fallback="Choose a valid date range." /></div>}
    <div className="ra-meta" data-testid="text-report-meta"><span>Source module: <strong>{def.module}</strong></span><span>Period: <strong>{periodLabel}</strong></span>{lastLoaded && <span>Loaded: <strong>{lastLoaded}</strong></span>}{refetchMs && <span>Auto refresh: <strong>{INTERVALS.find(([v]) => v === interval)?.[1]}</strong></span>}</div>

    {report.isLoading ? <SkeletonView /> : report.isError ? <div className="mt-5 space-y-3"><ErrorNotice error={report.error} fallback="Report could not be generated." /><Button type="button" onClick={() => void report.refetch()} data-testid="button-retry"><RefreshCw size={15} />Try again</Button></div> : <>
      <div className="ra-kpis">{kpis.map((k) => <div key={k.label} className={`ra-kpi${k.warn ? " is-warn" : ""}`} data-testid={`kpi-${k.label.toLowerCase().replaceAll(/[^a-z]+/g, "-")}`}><span>{k.label}</span><strong>{k.value}</strong>{k.note && <small>{k.note}</small>}</div>)}</div>
      {items.length === 0 ? <EmptyState title={`No ${def.label.toLowerCase()} records`} detail={snapshot ? "There is nothing outstanding or in stock to report right now." : "No records fall inside this date range. Try a wider period."} /> : <>
        <div className={`ra-grid${charts.length > 1 ? " two" : ""}`}>{charts.map((c) => <ChartCard key={c.file} title={c.title} detail={c.detail} data={c.data} series={c.series} isMoney={c.isMoney} horizontal={c.horizontal} fileName={c.file} />)}</div>
        <section className="ra-card mt-5">
          <div className="ra-card-head"><div><h2>{def.label} detail</h2><p>{def.summary}</p></div>
            <div className="flex flex-wrap gap-2"><Button type="button" className="ra-mini" onClick={exportTable} data-testid="button-csv-table"><Download size={14} />CSV</Button><Button type="button" className="ra-mini" onClick={() => window.print()} data-testid="button-print"><Printer size={14} />Print</Button></div></div>
          <div className="table-scroll"><table className="data-table"><thead><tr>{cols.map((c) => <th key={c.key} className={c.kind === "money" || c.kind === "num" ? "ra-num" : ""}>{c.label}</th>)}</tr></thead>
            <tbody>{pageData.items.map((r, i) => <tr key={i} data-testid={`row-report-${i}`}>{cols.map((c) => <td key={c.key} className={c.kind === "money" || c.kind === "num" ? "ra-num" : ""}>{c.kind === "bool" && r[c.key] === true ? <span className="ra-flag">Low</span> : cell(c, r[c.key])}</td>)}</tr>)}</tbody></table></div>
          <Pagination total={tableRows.length} page={pageData.page} onPageChange={setPage} id="report-rows" label="Report rows" />
        </section>
      </>}
    </>}

    <aside className="ra-defs" aria-label="Data definitions"><h3>How to read this report</h3><dl>{def.defs.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></aside>

    <section className="ra-export">
      <div className="ra-card-head"><div><h2 className="text-lg font-semibold">Clinic data export</h2><p>Download a full JSON copy of the clinic's stored records.</p></div>
        <Button type="button" onClick={() => { setExportError(""); setExportOpen(true); }} disabled={exportQuery.isFetching} data-testid="button-export-clinic-data"><Download size={15} />Export clinic data</Button></div>
      <Notice type="warning">The JSON export contains sensitive clinic and patient data. Only download it to an approved, access-controlled device.</Notice>
      {(exportError || exportQuery.isError) && <div className="mt-3"><ErrorNotice error={exportError || exportQuery.error} fallback="Data export could not be downloaded." /></div>}
    </section>
    {exportOpen && <ConfirmationDialog title="Export sensitive clinic data?" description="This download contains patient, prescription, and billing data. Continue only on an approved, access-controlled device." confirmLabel={exportQuery.isFetching ? "Preparing export…" : "Download export"} cancelLabel="Cancel" onCancel={() => setExportOpen(false)} onConfirm={() => void confirmExport()} testId="clinic-data-export" confirmDisabled={exportQuery.isFetching}>
      {exportError && <ErrorNotice error={exportError} fallback="Data export could not be downloaded." />}
    </ConfirmationDialog>}

    {items.length > 0 && <PrintPortal paperSize={text(record(settings.printPreferences).prescriptionPaper, "A4")}><div className="print-only report-paper">
      <h1 className="mb-2 text-2xl font-bold">{clinicName}</h1>
      <p className="mb-2">{def.label} · {periodLabel}</p>
      <p className="mb-4 text-sm">{kpis.map((k) => `${k.label}: ${k.value}`).join(" · ")}</p>
      <table className="w-full border-collapse text-sm"><thead><tr className="border-b text-left">{cols.map((c) => <th key={c.key} className="py-2">{c.label}</th>)}</tr></thead>
        <tbody>{tableRows.map((r, i) => <tr key={i} className="border-b">{cols.map((c) => <td key={c.key} className="py-2">{cell(c, r[c.key])}</td>)}</tr>)}</tbody></table>
      <div className="mt-4 text-xs">{def.defs.map(([t, d]) => <p key={t}><b>{t}:</b> {d}</p>)}</div>
    </div></PrintPortal>}
  </div>;
}

export default ReportsAnalyticsPage;
