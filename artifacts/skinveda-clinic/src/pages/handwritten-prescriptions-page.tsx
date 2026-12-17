import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { BackButton } from "../components/back-button";
import { hasSafeReturnRoute, replaceCurrentQueryState } from "../lib/navigation";
import { ChevronLeft, ChevronRight, FilePlus2, FolderOpen, Printer, Save, Search, Trash2, X } from "lucide-react";
import {
  deletePrescriptionHandwriting, getPatient, getPrescription, getGetPrescriptionQueryKey, getListPrescriptionsQueryKey, useCreatePrescription, useGetClinicSettings, useUpdatePrescriptionHandwriting,
  useListPatients, useListPrescriptions,
} from "@workspace/api-client-react";
import type { ClinicSettings, HandwritingStroke } from "@workspace/api-client-react";
import { HandwritingPreview, PrescriptionHandwriting } from "@/components/prescription-handwriting";
import { PrintPortal } from "@/components/print-portal";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import { ClinicServiceSelector } from "@/components/clinic-service-selector";
import {
  Select as PatientSelect,
  SelectContent as PatientSelectContent,
  SelectItem as PatientSelectItem,
  SelectTrigger as PatientSelectTrigger,
  SelectValue as PatientSelectValue,
} from "@/components/ui/select";
import {
  Button, EmptyState, ErrorNotice, Notice, PageTitle, displayDate, errorMessage, number, record, rows, text, todayString, type ApiRow,
} from "@/components/clinic-ui";
import skinVedaLogo from "@assets/image_1796997899164.png";

type Patient = { id: string; code: string; name: string; age: string; gender: string; phone: string };
type Editor = { id: string | null; patient: Patient | null; date: string; version: number; billed: boolean };
type SavedSheetDelete = { id: string; patientName: string; version: number };
type PendingLeave = { type: "new" } | { type: "open"; id: string } | { type: "navigate"; href: string };
const MAX_HANDWRITING_PAGES = 10;

function toPatient(value: unknown): Patient {
  const p = record(value);
  const age = p.age;
  return { id: text(p._id) || (typeof value === "string" ? value : ""), code: text(p.patientId), name: text(p.name, "Patient"), age: typeof age === "number" ? String(age) : "", gender: text(p.gender), phone: text(p.phone) };
}

function toHandwritingPages(value: unknown, legacy: unknown): HandwritingStroke[][] {
  if (Array.isArray(value) && value.length) {
    return value.map((page) => Array.isArray(page) ? page as HandwritingStroke[] : []);
  }
  if (Array.isArray(legacy) && legacy.length) return [legacy as HandwritingStroke[]];
  return [[]];
}

function clinicInfo(settings?: ClinicSettings) {
  const c = settings?.clinic; const d = settings?.doctor;
  const pick = (v: string | undefined, fallback: string) => ({ value: v?.trim() || fallback, demo: false });
  const fields = {
    clinic: pick(c?.name, "SkinVeda Skin, Hair and Laser Clinic"),
    address: { value: c?.address?.trim() || "", demo: false },
    phone: pick(c?.phone, "93715 66551"),
    doctor: pick(d?.name, "Dr. Megha Patil Mahajan"),
    qualification: pick(d?.qualification, "B.A.M.S. (EMS), Diploma in Cosmetology, Trichology & Obesity Management"),
    registration: pick(d?.registrationNumber, "I-87325-A"),
  };
  return { ...fields, anyDemo: Object.values(fields).some((f) => f.demo) };
}

function tabletWritingMode() {
  return typeof window !== "undefined"
    && window.matchMedia("(min-width: 768px) and (max-width: 1199px), (min-width: 768px) and (pointer: coarse)").matches;
}

function SheetHeader({ info, editor, print = false, patientSlot }: { info: ReturnType<typeof clinicInfo>; editor: Editor; print?: boolean; patientSlot?: React.ReactNode }) {
  const mark = (f: { value: string; demo: boolean }) => <span className={f.demo ? "italic text-[#8a6a14]" : ""}>{f.value}{f.demo && " [DEMO]"}</span>;
  const p = editor.patient ?? { id: "", code: "", name: "", age: "", gender: "", phone: "" };
  return <div className={print ? "" : "select-none border-b border-[#cfdcd6] bg-[#fbfcfa]"} data-testid="sheet-header" style={print ? { borderBottom: "1px solid #cfdcd6", background: "#fbfcfa", paddingBottom: "2mm" } : undefined}>
    {info.anyDemo && <div className={print ? "" : "bg-[#fff1c7] px-4 py-2 text-center text-xs font-semibold text-[#6d5410]"} style={print ? { border: "1.5px dashed #000", textAlign: "center", fontWeight: 700, padding: "1.5mm", marginBottom: "3mm", letterSpacing: ".1em" } : undefined} data-testid="text-demo-warning">Demo details — not valid credentials. Update Clinic settings before clinical use.</div>}
    <div className={print ? "" : "grid grid-cols-[76px_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 pt-4 sm:grid-cols-[100px_minmax(150px,1fr)_minmax(250px,auto)] sm:gap-4 md:px-6"} style={print ? { display: "grid", gridTemplateColumns: "27mm minmax(0,1fr) 65mm", alignItems: "center", gap: "4mm", padding: "4mm 6mm 0" } : undefined}>
      <img src={skinVedaLogo} alt="SkinVeda clinic logo" className={print ? "rx-clinic-logo" : "h-auto max-h-[72px] w-[100px] object-contain"} style={print ? { display: "block", width: "27mm", maxHeight: "18mm", objectFit: "contain" } : undefined} />
      <div className="min-w-0" style={print ? { maxWidth: "63mm" } : undefined}>
        <p className={print ? "" : "font-display text-lg font-bold tracking-tight text-primary sm:text-xl"} style={print ? { fontSize: "14pt", lineHeight: 1.2, fontWeight: 700, color: "#25473d" } : undefined} data-testid="text-sheet-clinic">{mark(info.clinic)}</p>
        {info.address.value && <p className={print ? "" : "mt-0.5 text-xs text-muted-foreground"} style={print ? { marginTop: "1mm", fontSize: "8pt" } : undefined}>{mark(info.address)}</p>}
      </div>
      <div className="col-span-2 min-w-0 border-t border-[#dfe7e2] pt-2 sm:col-span-1 sm:border-0 sm:pt-0 sm:text-right" style={print ? { gridColumn: "auto", borderTop: 0, paddingTop: 0, textAlign: "right", fontSize: "8pt", lineHeight: 1.4 } : undefined}>
        <p className={print ? "" : "font-semibold text-primary"} style={print ? { fontWeight: 700, color: "#25473d" } : undefined} data-testid="text-sheet-doctor">{mark(info.doctor)}</p>
        <p className={print ? "" : "text-xs leading-snug text-muted-foreground"}>{mark(info.qualification)}</p>
        <p className={print ? "" : "mt-0.5 text-xs text-muted-foreground"}>Reg. No.: {mark(info.registration)}</p>
        <p className={print ? "" : "mt-0.5 text-xs font-semibold text-primary"}>For Appointment: {mark(info.phone)}</p>
      </div>
    </div>
    <div className={print ? "" : "mx-4 mb-2 mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-[#dfe7e2] pt-3 text-sm sm:mx-6 md:mx-8"} style={print ? { display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: "3mm 8mm", margin: "3mm 6mm 2mm", paddingTop: "3mm", borderTop: "1px solid #dfe7e2", fontSize: "9pt" } : undefined} data-testid="sheet-patient">
      <div className="min-w-0">
        {patientSlot ?? <p className={print ? "" : "font-semibold"}><b>Name:</b> {p.name}</p>}
        <p className={print ? "" : "mt-0.5 text-xs text-muted-foreground"}>S/B: {mark(info.doctor)}</p>
        {(p.code || p.phone) && <p className={print ? "" : "mt-1 text-[11px] text-muted-foreground"}>{p.code && <>Patient ID: {p.code}</>}{p.code && p.phone && " · "}{p.phone && <>Phone: {p.phone}</>}</p>}
      </div>
      <div className="text-right">
        <p className={print ? "" : "text-xs text-muted-foreground"}><b>Age / Gender</b></p>
        <p className={print ? "" : "font-semibold"}>{p.age || "-"} / {p.gender || "-"}</p>
        <p className={print ? "" : "mt-1 text-xs text-muted-foreground"}><b>Date:</b> {displayDate(editor.date)}</p>
      </div>
    </div>
  </div>;
}

const GUIDES: { label: string; left: number; top: number; width: number; height: number }[] = [
  { label: "Complaints", left: 2, top: 1.5, width: 47, height: 14 },
  { label: "Findings", left: 51, top: 1.5, width: 47, height: 14 },
  { label: "Diagnosis", left: 2, top: 17, width: 47, height: 12 },
  { label: "Advice", left: 51, top: 17, width: 47, height: 12 },
  { label: "Rx · Medicines", left: 2, top: 30.5, width: 96, height: 59 },
  { label: "Follow-up", left: 2, top: 91, width: 96, height: 7 },
];

function SectionGuides() {
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none" data-testid="sheet-guides">
    {GUIDES.map((g) => <div key={g.label} style={{ position: "absolute", left: `${g.left}%`, top: `${g.top}%`, width: `${g.width}%`, height: `${g.height}%`, border: "1px solid #d5e0da" }}>
      <span style={{ position: "absolute", left: 6, top: 3, fontSize: "clamp(8px, 1.1vw, 11px)", fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "#7f948b" }}>{g.label}</span>
    </div>)}
  </div>;
}

function blankEditor(): Editor { return { id: null, patient: null, date: todayString(), version: 1, billed: false }; }

export function HandwrittenPrescriptionsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const settingsQuery = useGetClinicSettings();
  const patientsQuery = useListPatients({});
  const listQuery = useListPrescriptions({ handwritingOnly: true });
  const createMutation = useCreatePrescription();
  const updateHandwritingMutation = useUpdatePrescriptionHandwriting();
  const [editor, setEditor] = useState<Editor>(blankEditor);
  const [focusMode, setFocusMode] = useState(tabletWritingMode);
  const [handwritingPages, setHandwritingPages] = useState<HandwritingStroke[][]>([[]]);
  const [currentPageIndex, setCurrentPageIndex] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [filter, setFilter] = useState(() => new URLSearchParams(window.location.search).get("filter") ?? "");
  const [opening, setOpening] = useState("");
  const [saving, setSaving] = useState(false);
  const [editorSession, setEditorSession] = useState(0);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [pendingPageRemoval, setPendingPageRemoval] = useState<number | null>(null);
  const [pendingDelete, setPendingDelete] = useState<SavedSheetDelete | null>(null);
  const [deletingId, setDeletingId] = useState("");
  const openedFromQuery = useRef("");
  const sheetRef = useRef<HTMLDivElement>(null);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [serviceIds, setServiceIds] = useState<string[]>([]);

  const patients = useMemo(() => rows(patientsQuery.data).filter((p) => p.archived !== true).map(toPatient).filter((p) => p.id), [patientsQuery.data]);
  const saved = useMemo(() => rows(listQuery.data), [listQuery.data]);
  const visible = saved.filter((r) => { const p = toPatient(r.patientId); const q = filter.trim().toLowerCase(); return !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q); });
  const info = clinicInfo(settingsQuery.data);
  const activeServices = settingsQuery.data?.services?.filter((service) => service.active) ?? [];
  const strokes = handwritingPages[currentPageIndex] ?? [];
  const hasAnyStrokes = handwritingPages.some((page) => page.length > 0);
  const inactiveSelectedIds = settingsQuery.isSuccess ? serviceIds.filter((id) => !activeServices.some((service) => service.id === id)) : [];
  const cannotSaveServices = inactiveSelectedIds.length > 0 || (serviceIds.length > 0 && (settingsQuery.isLoading || settingsQuery.isError));
  const locked = saving || editor.billed;

  useEffect(() => {
    replaceCurrentQueryState({ filter });
  }, [filter]);

  useLayoutEffect(() => {
    const fit = () => {
      const top = sheetRef.current?.getBoundingClientRect().top ?? 0;
      setSheetHeight(Math.max(420, Math.round(window.innerHeight - top - 8)));
    };
    fit();
    window.addEventListener("resize", fit);
    window.addEventListener("orientationchange", fit);
    return () => { window.removeEventListener("resize", fit); window.removeEventListener("orientationchange", fit); };
  }, [focusMode]);

  function setCurrentPageStrokes(next: HandwritingStroke[]) {
    setHandwritingPages((current) => current.map((page, index) => index === currentPageIndex ? next : page));
    setDirty(true);
  }

  function addHandwritingPage() {
    if (editor.billed || handwritingPages.length >= MAX_HANDWRITING_PAGES) return;
    const nextIndex = handwritingPages.length;
    setHandwritingPages((current) => [...current, []]);
    setCurrentPageIndex(nextIndex);
    setDirty(true);
    setMessage(null);
  }

  function removeHandwritingPage(pageIndex: number, confirmContentRemoval = false) {
    if (editor.billed || saving || pageIndex <= 0 || pageIndex >= handwritingPages.length) return;
    if (handwritingPages[pageIndex]?.length && !confirmContentRemoval) {
      setPendingPageRemoval(pageIndex);
      return;
    }
    setPendingPageRemoval(null);
    setHandwritingPages((current) => current.filter((_, index) => index !== pageIndex));
    setCurrentPageIndex(Math.max(0, pageIndex - 1));
    setDirty(true);
    setMessage(null);
  }

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const guardLinks = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.origin !== window.location.origin) return;
      const destination = new URL(link.href);
      if (destination.href === window.location.href) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setPendingLeave({ type: "navigate", href: `${destination.pathname}${destination.search}${destination.hash}` });
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", guardLinks, true);
    return () => { window.removeEventListener("beforeunload", guard); document.removeEventListener("click", guardLinks, true); };
  }, [dirty]);

  function requestLeave(action: PendingLeave) {
    if (!dirty) {
      continueWithoutSaving(action);
      return;
    }
    setPendingLeave(action);
  }

  function continueWithoutSaving(action = pendingLeave) {
    if (!action) return;
    setPendingLeave(null);
    setDirty(false);
    if (action.type === "new") {
      setEditorSession((n) => n + 1);
      setEditor(blankEditor());
      setHandwritingPages([[]]);
      setCurrentPageIndex(0);
      setServiceIds([]);
      setMessage(null);
      setSavedOpen(false);
      return;
    }
    if (action.type === "open") {
      void loadRecord(action.id);
      return;
    }
    setLocation(action.href);
  }

  async function loadRecord(id: string) {
    if (!id) return;
    setOpening(id); setMessage(null);
    try {
      const r = record(await getPrescription(id));
      const patientId = toPatient(r.patientId).id;
      if (!patientId) throw new Error("This prescription has no patient linked to it.");
      const patient = toPatient(await getPatient(patientId));
      setEditorSession((n) => n + 1);
      setEditor({ id, patient, date: text(r.createdLocalDate) || todayString(), version: number(r.version, 1), billed: Boolean(r.isBilled) || number(r.billingRevision) > 0 });
      setHandwritingPages(toHandwritingPages(r.handwritingPages, r.handwriting));
      setCurrentPageIndex(0);
      setServiceIds(Array.isArray(r.serviceIds) ? r.serviceIds.map(String) : []);
      setDirty(false);
      setSavedOpen(false);
    } catch (error) { setMessage({ type: "error", text: errorMessage(error, "This prescription could not be opened.") }); }
    finally { setOpening(""); }
  }

  function openRecord(id: string) {
    if (!id) return;
    requestLeave({ type: "open", id });
  }

  const openRef = useRef(openRecord); openRef.current = openRecord;
  useEffect(() => {
    const id = new URLSearchParams(search).get("prescriptionId") || "";
    if (id && openedFromQuery.current !== id) { openedFromQuery.current = id; void openRef.current(id); }
  }, [search]);

  async function save(confirmRemoval = false) {
    if (saving) return;
    if (editor.billed) { setMessage({ type: "error", text: "This prescription has been billed and is read-only." }); return; }
    if (!editor.patient) { setMessage({ type: "error", text: "Choose a patient at the top of the sheet before saving." }); return; }
    const patient = editor.patient;
    if (!hasAnyStrokes && !editor.id) { setMessage({ type: "error", text: "Write something on the page before saving." }); return; }
    if (!hasAnyStrokes && editor.id && !confirmRemoval) { setConfirmRemoveOpen(true); return; }
    setConfirmRemoveOpen(false);
    setSaving(true); setMessage(null);
    try {
      const pagesToSave = hasAnyStrokes ? handwritingPages : [];
      const firstPage = pagesToSave[0] ?? [];
      if (editor.id) {
        const result = record(await updateHandwritingMutation.mutateAsync({ id: editor.id, data: { handwriting: firstPage, handwritingPages: pagesToSave, serviceIds } }));
        setEditor({ ...editor, id: text(result._id) || editor.id, date: text(result.createdLocalDate) || editor.date, version: number(result.version, editor.version) });
      } else {
        const result = record(await createMutation.mutateAsync({ data: { patientId: patient.id, items: [], handwriting: firstPage, handwritingPages: pagesToSave, serviceIds } }));
        setEditor({ ...editor, id: text(result._id) || null, date: text(result.createdLocalDate) || editor.date });
      }
      setHandwritingPages(pagesToSave.length ? pagesToSave : [[]]);
      setCurrentPageIndex((index) => Math.min(index, Math.max(0, pagesToSave.length - 1)));
      setDirty(false); setMessage({ type: "success", text: hasAnyStrokes ? "Handwritten prescription saved." : "Handwriting removed. Other prescription details were kept." });
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({ handwritingOnly: true }) });
      if (editor.id) await queryClient.invalidateQueries({ queryKey: getGetPrescriptionQueryKey(editor.id) });
    } catch (error) { setMessage({ type: "error", text: errorMessage(error, "Saving failed. Your writing is still on the page; try again.") }); }
    finally { setSaving(false); }
  }

  async function deleteSavedSheet() {
    if (!pendingDelete || deletingId) return;
    const target = pendingDelete;
    setDeletingId(target.id);
    setMessage(null);
    try {
      await deletePrescriptionHandwriting(target.id);
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({ handwritingOnly: true }) });
      setPendingDelete(null);
      if (editor.id === target.id) { setEditor(blankEditor()); setHandwritingPages([[]]); setCurrentPageIndex(0); setServiceIds([]); setEditorSession((n) => n + 1); setDirty(false); }
      setMessage({ type: "success", text: `Saved sheet for ${target.patientName} deleted. Other prescription details were kept.` });
    } catch (error) {
      setPendingDelete(null);
      setMessage({ type: "error", text: errorMessage(error, "The saved sheet could not be deleted.") });
    } finally {
      setDeletingId("");
    }
  }

  const patientPicker = editor.id || editor.billed
    ? undefined
    : patientsQuery.isError
      ? <button type="button" className="text-sm text-destructive underline" onClick={() => void patientsQuery.refetch()}>Patients failed to load. Retry</button>
      : <PatientSelect value={editor.patient?.id ?? ""} onValueChange={(id) => { const p = patients.find((x) => x.id === id); if (p) setEditor((current) => ({ ...current, patient: p })); }}>
        <PatientSelectTrigger aria-label="Select patient" data-testid="select-patient" className="input-control h-10 w-full max-w-[320px] justify-between text-left text-sm font-normal">
          <PatientSelectValue placeholder={patientsQuery.isLoading ? "Loading patients…" : "Choose a patient"} />
        </PatientSelectTrigger>
        <PatientSelectContent position="popper" side="bottom" align="start" sideOffset={4} className="max-h-[min(20rem,var(--radix-select-content-available-height))] w-[var(--radix-select-trigger-width)] min-w-[260px] font-normal">
          {patients.map((p) => (
            <PatientSelectItem key={p.id} value={p.id} data-testid={`option-patient-${p.id}`} className="min-h-11 text-sm font-normal leading-5">
              {p.name}{p.code ? ` (${p.code})` : ""}{p.phone ? ` · ${p.phone}` : ""}
            </PatientSelectItem>
          ))}
        </PatientSelectContent>
      </PatientSelect>;

  const pagePadding = focusMode ? "px-2 pb-2 pt-1" : "px-3 pb-4 pt-3 sm:px-5 md:px-6";
  return <div className={`handwritten-prescriptions-page w-full ${pagePadding} ${focusMode ? "handwriting-focus-mode" : ""}`} data-testid="handwritten-prescriptions-workspace">
    {pendingLeave && <ConfirmationDialog
      title="Leave without saving?"
      description="Your handwriting changes have not been saved. If you continue, those changes will be lost."
      confirmLabel="Discard and continue"
      testId="dialog-discard-handwriting"
      onCancel={() => setPendingLeave(null)}
      onConfirm={() => continueWithoutSaving()}
    />}
    {confirmRemoveOpen && <ConfirmationDialog
      title="Remove saved handwriting?"
      description="This removes the handwriting from the saved prescription. The rest of the prescription will remain."
      confirmLabel="Remove handwriting"
      testId="dialog-remove-handwriting"
      onCancel={() => setConfirmRemoveOpen(false)}
      onConfirm={() => void save(true)}
    />}
    {pendingPageRemoval !== null && <ConfirmationDialog
      title="Remove this page?"
      description="This page contains handwriting. Removing it will delete that page and its writing. The first page is always kept."
      confirmLabel="Remove page"
      cancelLabel="Keep page"
      testId="dialog-remove-handwriting-page"
      onCancel={() => setPendingPageRemoval(null)}
      onConfirm={() => removeHandwritingPage(pendingPageRemoval, true)}
    />}
    {pendingDelete && <ConfirmationDialog
      title="Delete saved sheet?"
      description={`This removes the handwriting from ${pendingDelete.patientName}’s saved sheet. Other prescription details and medicine entries will remain. This cannot be undone.`}
      confirmLabel={deletingId === pendingDelete.id ? "Deleting…" : "Delete sheet"}
      cancelLabel="Keep sheet"
      testId="dialog-delete-handwriting"
      onCancel={() => { if (!deletingId) setPendingDelete(null); }}
      onConfirm={() => void deleteSavedSheet()}
    />}

    {savedOpen && <div className="fixed inset-0 z-50" data-testid="saved-sheets-panel">
      <button type="button" aria-label="Close saved sheets" className="absolute inset-0 bg-black/30 animate-in fade-in duration-200" onClick={() => setSavedOpen(false)} />
      <section className="absolute right-0 top-0 flex h-full w-[min(26rem,100vw)] flex-col border-l border-border bg-white p-4 shadow-2xl animate-in slide-in-from-right duration-200">
        <h2 className="mb-3 flex items-center gap-2 font-semibold"><FolderOpen size={17} className="text-primary" />Saved sheets <span className="text-sm font-normal text-muted-foreground">{saved.length}</span>
          <button type="button" aria-label="Close" className="ml-auto flex h-10 w-10 items-center justify-center hover:bg-[#f1f5f2]" onClick={() => setSavedOpen(false)}><X size={18} /></button>
        </h2>
        <div className="relative mb-3"><Search size={16} className="field-icon" /><input className="input-control" style={{ paddingLeft: "40px" }} placeholder="Filter by patient" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="input-filter-saved" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {listQuery.isLoading ? <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-16" />)}</div>
            : listQuery.isError ? <div className="space-y-2"><ErrorNotice error={listQuery.error} fallback="Saved prescriptions could not be loaded." /><Button type="button" onClick={() => listQuery.refetch()}>Retry</Button></div>
              : visible.length === 0 ? <EmptyState title={saved.length ? "No matches" : "No handwritten sheets"} detail={saved.length ? "Try another name or ID." : "Saved handwritten prescriptions appear here."} />
                : <ul className="space-y-2">{visible.map((r: ApiRow) => {
                  const id = text(r._id);
                  const p = toPatient(r.patientId);
                  const active = editor.id === id;
                  const billed = Boolean(r.isBilled) || number(r.billingRevision) > 0;
                  return <li key={id} className="flex items-stretch gap-2">
                    <button type="button" data-testid={`button-open-${id}`} disabled={Boolean(opening) || Boolean(deletingId) || saving} onClick={() => void openRecord(id)} className={`flex min-h-[60px] min-w-0 flex-1 items-center justify-between gap-2 border px-3 py-2 text-left transition ${active ? "border-primary bg-accent" : "border-border bg-white hover:border-[#9bbdaf]"}`}>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{p.name}</span>
                        <span className="text-xs text-muted-foreground">{displayDate(r.createdLocalDate)}{p.code ? ` · ${p.code}` : ""} · v{number(r.version, 1)}{billed ? " · Billed · read-only" : ""}</span>
                      </span>
                      <span className="text-sm font-semibold text-primary">{opening === id ? "Opening" : billed ? "View" : "Edit"}</span>
                    </button>
                    <Button type="button" variant="secondary" className="shrink-0 self-center !px-3 text-[#9e3932]" aria-label={`Delete saved sheet for ${p.name}`} title={billed ? "Billed sheets are read-only" : "Delete saved sheet"} data-testid={`button-delete-${id}`} disabled={Boolean(opening) || Boolean(deletingId) || saving || billed} onClick={() => setPendingDelete({ id, patientName: p.name, version: number(r.version, 1) })}><Trash2 size={16} /></Button>
                  </li>;
                })}</ul>}
        </div>
      </section>
    </div>}

    <div ref={sheetRef} className="flex min-h-[420px] min-w-0 flex-col gap-2" style={sheetHeight ? { height: sheetHeight } : undefined}>
      <div className="flex flex-wrap items-center gap-2" data-testid="handwriting-toolbar">
        {hasSafeReturnRoute() && <BackButton fallback="/prescriptions" />}
        <Button type="button" data-testid="button-open-saved" onClick={() => setSavedOpen(true)}><FolderOpen size={16} />Saved sheets</Button>
        <Button type="button" data-testid="button-new-sheet" disabled={saving} onClick={() => requestLeave({ type: "new" })}><FilePlus2 size={16} />New</Button>
        {settingsQuery.isLoading ? <span className="text-xs text-muted-foreground">Loading services…</span>
          : settingsQuery.isError ? <span className="inline-flex items-center gap-1 text-xs text-destructive">Services unavailable <Button type="button" className="!min-h-8 !px-2 text-xs" onClick={() => void settingsQuery.refetch()}>Retry</Button></span>
            : <ClinicServiceSelector
              services={(settingsQuery.data?.services ?? []).map(record)}
              selectedIds={serviceIds}
              compact
              showPrices={false}
              keepOpenOnSelect
              disabled={locked}
              testId="handwriting-service"
              onToggle={(id, selected) => {
                setServiceIds((current) => selected ? (current.includes(id) ? current : [...current, id]) : current.filter((serviceId) => serviceId !== id));
                setDirty(true);
              }}
            />}
        <div className="ml-auto flex flex-wrap items-center gap-2" role="group" aria-label="Handwritten prescription pages" data-testid="handwriting-page-controls">
          <Button type="button" className="!min-h-10 !px-2" aria-label="Previous page" data-testid="button-previous-handwriting-page" disabled={currentPageIndex === 0} onClick={() => setCurrentPageIndex((index) => Math.max(0, index - 1))}><ChevronLeft size={16} /></Button>
          <span className="min-w-14 text-center text-sm font-semibold tabular-nums" aria-live="polite" data-testid="text-handwriting-page-count">Page {currentPageIndex + 1}/{handwritingPages.length}</span>
          <Button type="button" className="!min-h-10 !px-2" aria-label="Next page" data-testid="button-next-handwriting-page" disabled={currentPageIndex >= handwritingPages.length - 1} onClick={() => setCurrentPageIndex((index) => Math.min(handwritingPages.length - 1, index + 1))}><ChevronRight size={16} /></Button>
          <Button type="button" className="!min-h-10 !px-3" aria-label="Add page" data-testid="button-add-handwriting-page" disabled={locked || handwritingPages.length >= MAX_HANDWRITING_PAGES} title={handwritingPages.length >= MAX_HANDWRITING_PAGES ? `A prescription can have up to ${MAX_HANDWRITING_PAGES} pages` : undefined} onClick={addHandwritingPage}><FilePlus2 size={16} />Page</Button>
          <Button type="button" className="!min-h-10 !px-2" aria-label="Remove current page" data-testid="button-remove-handwriting-page" disabled={locked || handwritingPages.length <= 1 || currentPageIndex === 0} title={currentPageIndex === 0 ? "The first page cannot be removed" : "Remove this page"} onClick={() => removeHandwritingPage(currentPageIndex)}><Trash2 size={16} /></Button>
          <Button type="button" variant="primary" data-testid="button-save" disabled={saving || editor.billed || !dirty || cannotSaveServices} onClick={() => void save()}>{saving ? <><span className="mini-loader" />Saving</> : <><Save size={16} />Save</>}</Button>
          <Button type="button" data-testid="button-print" disabled={saving || !hasAnyStrokes || !editor.patient} onClick={() => window.print()}><Printer size={16} />Print</Button>
          <Button type="button" data-testid="button-toggle-handwriting-focus" aria-pressed={focusMode} className="handwriting-focus-toggle !min-h-10 !px-3 text-xs" onClick={() => setFocusMode((a) => !a)}>{focusMode ? "Menu" : "Focus"}</Button>
        </div>
      </div>
      {(message || editor.billed || opening) && <div>
        {message && <Notice type={message.type}>{message.text}</Notice>}
        {editor.billed && <Notice type="warning">This prescription has been billed. Handwriting is read-only.</Notice>}
        {opening && <p role="status" className="text-sm text-muted-foreground">Opening prescription…</p>}
      </div>}
      <div className="min-h-0 flex-1">
        <PrescriptionHandwriting
          key={`${editorSession}-${currentPageIndex}`}
          value={strokes}
          onChange={setCurrentPageStrokes}
          disabled={locked}
          sheetHeader={<SheetHeader info={info} editor={editor} patientSlot={patientPicker} />}
          pageOverlay={currentPageIndex === 0 ? <SectionGuides /> : undefined}
        />
      </div>
    </div>
    <PrintPortal paperSize={text(record(settingsQuery.data).printPreferences && record(record(settingsQuery.data).printPreferences).prescriptionPaper, "A4")}>
      {handwritingPages.map((page, index) => <div key={index} className="print-only handwriting-print-page" data-testid={`print-sheet-page-${index + 1}`} style={{ border: "1px solid #cfdcd6", overflow: "hidden", breakAfter: index < handwritingPages.length - 1 ? "page" : "auto" }}>
        <SheetHeader info={info} editor={editor} print />
        <div style={{ position: "relative" }}>
          {index === 0 && <SectionGuides />}
          {page.length ? <HandwritingPreview strokes={page} className="handwriting-print" /> : <div className="handwriting-print" style={{ aspectRatio: "1000 / 1414", background: "#fff" }} />}
        </div>
      </div>)}
    </PrintPortal>
  </div>;
}

export default HandwrittenPrescriptionsPage;
