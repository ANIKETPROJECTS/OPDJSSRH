import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { ArrowLeft, FilePlus2, FolderOpen, PenLine, Printer, Save, Search } from "lucide-react";
import {
  getPatient, getPrescription, getListPrescriptionsQueryKey, updatePrescriptionHandwriting, useCreatePrescription, useGetClinicSettings,
  useListPatients, useListPrescriptions,
} from "@workspace/api-client-react";
import type { ClinicSettings, HandwritingStroke } from "@workspace/api-client-react";
import { HandwritingPreview, PrescriptionHandwriting } from "@/components/prescription-handwriting";
import { PrintPortal } from "@/components/print-portal";
import { ConfirmationDialog } from "@/components/confirmation-dialog";
import {
  Button, EmptyState, ErrorNotice, Notice, PageTitle, Select, displayDate, errorMessage, number, record, rows, text, todayString, type ApiRow,
} from "@/components/clinic-ui";

type Patient = { id: string; code: string; name: string; age: string; gender: string; phone: string };
type Editor = { id: string | null; patient: Patient; date: string; version: number };
type PendingLeave = { type: "close" } | { type: "new"; patientId: string } | { type: "open"; id: string } | { type: "navigate"; href: string };

function toPatient(value: unknown): Patient {
  const p = record(value);
  const age = p.age;
  return { id: text(p._id) || (typeof value === "string" ? value : ""), code: text(p.patientId), name: text(p.name, "Patient"), age: typeof age === "number" ? String(age) : "", gender: text(p.gender), phone: text(p.phone) };
}

function clinicInfo(settings?: ClinicSettings) {
  const c = settings?.clinic; const d = settings?.doctor;
  const pick = (v: string | undefined, demo: string) => (v && v.trim() ? { value: v.trim(), demo: false } : { value: demo, demo: true });
  const fields = {
    clinic: pick(c?.name, "Demo Clinic Name"),
    address: pick(c?.address, "Demo address - set in Clinic settings"),
    phone: pick(c?.phone, "Demo phone"),
    doctor: pick(d?.name, "Dr. Demo Doctor"),
    qualification: pick(d?.qualification, "Demo qualification"),
    registration: pick(d?.registrationNumber, "DEMO-REG-0000"),
  };
  return { ...fields, anyDemo: Object.values(fields).some((f) => f.demo) };
}

function SheetHeader({ info, editor, print = false }: { info: ReturnType<typeof clinicInfo>; editor: Editor; print?: boolean }) {
  const mark = (f: { value: string; demo: boolean }) => <span className={f.demo ? "italic text-[#8a6a14]" : ""}>{f.value}{f.demo && " [DEMO]"}</span>;
  const p = editor.patient;
  return <div className={print ? "" : "select-none border-b border-[#cfdcd6] bg-[#fbfcfa]"} data-testid="sheet-header" style={print ? { borderBottom: "1.5px solid #222", paddingBottom: "4mm", marginBottom: "3mm" } : undefined}>
    {info.anyDemo && <div className={print ? "" : "bg-[#fff1c7] px-4 py-2 text-center text-xs font-semibold text-[#6d5410]"} style={print ? { border: "1.5px dashed #000", textAlign: "center", fontWeight: 700, padding: "1.5mm", marginBottom: "3mm", letterSpacing: ".1em" } : undefined} data-testid="text-demo-warning">Demo details — not valid credentials. Update Clinic settings before clinical use.</div>}
    <div className={print ? "" : "px-5 pt-4 md:px-8"} style={print ? { display: "flex", justifyContent: "space-between", gap: "6mm" } : undefined}>
      <div className={print ? "" : "grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-5"} style={print ? { display: "contents" } : undefined}>
        <div>
          <p className={print ? "" : "font-display text-xl font-bold tracking-tight text-primary md:text-2xl"} style={print ? { fontSize: "16pt", fontWeight: 700 } : undefined} data-testid="text-sheet-clinic">{mark(info.clinic)}</p>
          <p className={print ? "" : "mt-0.5 text-xs text-muted-foreground md:text-sm"}>{mark(info.address)} · Ph {mark(info.phone)}</p>
        </div>
        <div className={print ? "" : "sm:text-right"} style={print ? { textAlign: "right" } : undefined}>
          <p className={print ? "" : "font-semibold"} style={print ? { fontWeight: 700 } : undefined} data-testid="text-sheet-doctor">{mark(info.doctor)}</p>
          <p className={print ? "" : "text-xs text-muted-foreground md:text-sm"}>{mark(info.qualification)}</p>
          <p className={print ? "" : "text-xs text-muted-foreground md:text-sm"}>Reg. no. {mark(info.registration)}</p>
        </div>
      </div>
    </div>
    <div className={print ? "" : "mx-5 mb-2 mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[#dfe7e2] pt-2 text-sm md:mx-8"} style={print ? { display: "flex", flexWrap: "wrap", gap: "2mm 8mm", marginTop: "3mm", fontSize: "10pt" } : undefined} data-testid="sheet-patient">
      <span><b>Patient:</b> {p.name}</span>
      <span><b>ID:</b> {p.code || "-"}</span>
      <span><b>Age / Sex:</b> {p.age || "-"} / {p.gender || "-"}</span>
      <span><b>Date:</b> {displayDate(editor.date)}</span>
      {p.phone && <span><b>Phone:</b> {p.phone}</span>}
    </div>
    {!print && <p className="px-5 pb-1 font-display text-2xl font-bold italic text-primary/70 md:px-8" aria-hidden="true">Rx</p>}
  </div>;
}

export function HandwrittenPrescriptionsPage() {
  const queryClient = useQueryClient();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const settingsQuery = useGetClinicSettings();
  const patientsQuery = useListPatients({});
  const listQuery = useListPrescriptions({ handwritingOnly: true });
  const createMutation = useCreatePrescription();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [strokes, setStrokes] = useState<HandwritingStroke[]>([]);
  const [dirty, setDirty] = useState(false);
  const [newPatientId, setNewPatientId] = useState("");
  const [filter, setFilter] = useState("");
  const [opening, setOpening] = useState("");
  const [saving, setSaving] = useState(false);
  const [editorSession, setEditorSession] = useState(0);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [pendingLeave, setPendingLeave] = useState<PendingLeave | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const openedFromQuery = useRef("");

  const patients = useMemo(() => rows(patientsQuery.data).filter((p) => p.archived !== true).map(toPatient).filter((p) => p.id), [patientsQuery.data]);
  const saved = useMemo(() => rows(listQuery.data), [listQuery.data]);
  const visible = saved.filter((r) => { const p = toPatient(r.patientId); const q = filter.trim().toLowerCase(); return !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q); });
  const info = clinicInfo(settingsQuery.data);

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

  function startNew() {
    if (!newPatientId) return;
    requestLeave({ type: "new", patientId: newPatientId });
  }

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
    if (action.type === "close") {
      setEditor(null);
      setStrokes([]);
      setMessage(null);
      return;
    }
    if (action.type === "new") {
      const p = patients.find((x) => x.id === action.patientId);
      if (!p) return;
      setEditorSession((n) => n + 1);
      setEditor({ id: null, patient: p, date: todayString(), version: 1 });
      setStrokes([]);
      setMessage(null);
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
      setEditor({ id, patient, date: text(r.createdLocalDate) || todayString(), version: number(r.version, 1) });
      setStrokes(Array.isArray(r.handwriting) ? r.handwriting as HandwritingStroke[] : []); setDirty(false);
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

  function closeEditor() { requestLeave({ type: "close" }); }

  async function save(confirmRemoval = false) {
    if (!editor || saving) return;
    if (!strokes.length && !editor.id) { setMessage({ type: "error", text: "Write something on the page before saving." }); return; }
    if (!strokes.length && editor.id && !confirmRemoval) { setConfirmRemoveOpen(true); return; }
    setConfirmRemoveOpen(false);
    setSaving(true); setMessage(null);
    try {
      if (editor.id) {
        const result = record(await updatePrescriptionHandwriting(editor.id, { handwriting: strokes }));
        setEditor({ ...editor, id: text(result._id) || editor.id, date: text(result.createdLocalDate) || editor.date, version: number(result.version, editor.version) });
      } else {
        const result = record(await createMutation.mutateAsync({ data: { patientId: editor.patient.id, items: [], handwriting: strokes } }));
        setEditor({ ...editor, id: text(result._id) || null, date: text(result.createdLocalDate) || editor.date });
      }
      setDirty(false); setMessage({ type: "success", text: strokes.length ? "Handwritten prescription saved." : "Handwriting removed. The prescription remains in the prescription list." });
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey() });
      await queryClient.invalidateQueries({ queryKey: getListPrescriptionsQueryKey({ handwritingOnly: true }) });
    } catch (error) { setMessage({ type: "error", text: errorMessage(error, "Saving failed. Your writing is still on the page; try again.") }); }
    finally { setSaving(false); }
  }

  return <div className="w-full px-3 pb-10 pt-4 sm:px-5 md:px-8">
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
    {!editor && <PageTitle title="Handwritten prescriptions" detail="Choose a patient to start writing, or open a saved sheet." />}
    {message && <div className="mb-4"><Notice type={message.type}>{message.text}</Notice></div>}
    <div className="min-w-0">
      <aside className={editor ? "hidden" : "grid items-start gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]"}>
        <section className="rounded-xl border border-border bg-[#f6f8f4] p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><FilePlus2 size={17} className="text-primary" />New sheet</h2>
          {patientsQuery.isLoading ? <div className="skeleton h-12 rounded-lg" /> : patientsQuery.isError ? <div className="space-y-2"><ErrorNotice error={patientsQuery.error} fallback="Patients could not be loaded." /><Button type="button" onClick={() => patientsQuery.refetch()}>Retry</Button></div> : patients.length === 0 ? <EmptyState title="No patients yet" detail="Register a patient before writing a prescription." /> : <>
            <Select aria-label="Select patient" data-testid="select-patient" value={newPatientId} onChange={setNewPatientId}><option value="">Select patient</option>{patients.map((p) => <option key={p.id} value={p.id}>{p.name}{p.code ? ` (${p.code})` : ""}{p.phone ? ` · ${p.phone}` : ""}</option>)}</Select>
            <Button type="button" variant="primary" className="mt-3 w-full" data-testid="button-start-sheet" disabled={!newPatientId || saving} onClick={startNew}><PenLine size={16} />Start writing</Button>
          </>}
        </section>
        <section className="rounded-xl border border-border p-4">
          <h2 className="mb-3 flex items-center gap-2 font-semibold"><FolderOpen size={17} className="text-primary" />Saved sheets <span className="ml-auto text-sm font-normal text-muted-foreground">{saved.length}</span></h2>
          <div className="relative mb-3"><Search size={16} className="field-icon" /><input className="input-control pl-10" placeholder="Filter by patient" value={filter} onChange={(e) => setFilter(e.target.value)} data-testid="input-filter-saved" /></div>
          {listQuery.isLoading ? <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-16 rounded-lg" />)}</div> : listQuery.isError ? <div className="space-y-2"><ErrorNotice error={listQuery.error} fallback="Saved prescriptions could not be loaded." /><Button type="button" onClick={() => listQuery.refetch()}>Retry</Button></div> : visible.length === 0 ? <EmptyState title={saved.length ? "No matches" : "No handwritten sheets"} detail={saved.length ? "Try another name or ID." : "Saved handwritten prescriptions appear here."} /> : <ul className="max-h-[60dvh] space-y-2 overflow-y-auto">{visible.map((r: ApiRow) => { const id = text(r._id); const p = toPatient(r.patientId); const active = editor?.id === id; return <li key={id}><button type="button" data-testid={`button-open-${id}`} disabled={Boolean(opening) || saving} onClick={() => void openRecord(id)} className={`flex min-h-[60px] w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left transition ${active ? "border-primary bg-accent" : "border-border bg-white hover:border-[#9bbdaf]"}`}><span className="min-w-0"><span className="block truncate font-semibold">{p.name}</span><span className="text-xs text-muted-foreground">{displayDate(r.createdLocalDate)}{p.code ? ` · ${p.code}` : ""} · v{number(r.version, 1)}</span></span><span className="text-sm font-semibold text-primary">{opening === id ? "Opening" : "Open"}</span></button></li>; })}</ul>}
        </section>
      </aside>
      <section className="min-w-0">
        {!editor ? opening ? <p role="status" className="mt-4 text-sm text-muted-foreground">Opening prescription…</p> : null : <>
          <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
            <Button type="button" data-testid="button-close" disabled={saving} onClick={closeEditor}><ArrowLeft size={16} />All sheets</Button>
            <div className="mr-auto min-w-0 px-1"><p className="truncate font-semibold" data-testid="text-editor-patient">{editor.patient.name}</p><p className="text-xs text-muted-foreground">{editor.id ? `Saved · version ${editor.version}` : "New sheet"}{dirty ? " · Unsaved changes" : ""}</p></div>
            <Button type="button" variant="primary" data-testid="button-save" disabled={saving || !dirty} onClick={() => void save()}>{saving ? <><span className="mini-loader" />Saving</> : <><Save size={16} />Save</>}</Button>
            <Button type="button" data-testid="button-print" disabled={saving || !strokes.length} onClick={() => window.print()}><Printer size={16} />Print{dirty ? " draft" : ""}</Button>
          </div>
          {settingsQuery.isError && <div className="mb-3"><Notice type="warning">Clinic settings could not be loaded; demo placeholders are shown.</Notice></div>}
          <PrescriptionHandwriting key={editorSession} value={strokes} onChange={(next) => { setStrokes(next); setDirty(true); }} disabled={saving} showZoom large title="Prescription sheet" description="Stylus writes, finger drawing is off by default. Use zoom for fine detail and scroll around the page." sheetHeader={<SheetHeader info={info} editor={editor} />} />
          <PrintPortal paperSize={text(record(settingsQuery.data).printPreferences && record(record(settingsQuery.data).printPreferences).prescriptionPaper, "A4")}><div className="print-only" data-testid="print-sheet">
            {dirty && <p style={{ border: "2px solid #000", padding: "2mm", textAlign: "center", fontWeight: 700 }}>DRAFT — UNSAVED PRESCRIPTION</p>}
            <SheetHeader info={info} editor={editor} print />
            <div style={{ fontSize: "16pt", fontStyle: "italic", fontWeight: 700 }}>Rx</div>
            <HandwritingPreview strokes={strokes} className="handwriting-print" />
            <p style={{ marginTop: "2mm", fontSize: "8pt", color: "#444" }}>Handwritten prescription{info.anyDemo ? " - DEMO clinic/doctor details, not valid credentials" : ""}.</p>
          </div></PrintPortal>
        </>}
      </section>
    </div>
  </div>;
}

export default HandwrittenPrescriptionsPage;
