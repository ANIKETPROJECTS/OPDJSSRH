import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Eraser, Hand, Minus, PenLine, Plus, Redo2, Scan, Trash2, Undo2 } from "lucide-react";
import type { HandwritingPoint, HandwritingStroke } from "@workspace/api-client-react";
import { Button } from "./clinic-ui";
import { ConfirmationDialog } from "./confirmation-dialog";

const PAGE_WIDTH = 1000;
const PAGE_HEIGHT = 1414;
const MAX_POINTS = 8000;
const MAX_STROKES = 600;
const MAX_STROKE_POINTS = 1500;
const DEFAULT_INK = "#152b30";
const INK_COLORS = [
  { name: "Ink", value: "#152b30" },
  { name: "Blue", value: "#1d4ed8" },
  { name: "Red", value: "#d14343" },
  { name: "Green", value: "#26805a" },
  { name: "Purple", value: "#7655a0" },
] as const;
const inkPoint = (point: HandwritingPoint) => ({ x: point.x * PAGE_WIDTH / 10000, y: point.y * PAGE_HEIGHT / 10000 });
const mid = (a: number, b: number) => (a + b) / 2;
const lineWidth = (stroke: HandwritingStroke, point: HandwritingPoint) => stroke.width * (0.65 + point.pressure / 1000 * 0.7);

type Segment = { x: number; y: number; cx: number; cy: number; ex: number; ey: number; width: number };
function segments(stroke: HandwritingStroke): Segment[] {
  const points = stroke.points.map(inkPoint);
  const result: Segment[] = [];
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1];
    const current = points[i];
    const start = i === 1 ? before : { x: mid(points[i - 2].x, before.x), y: mid(points[i - 2].y, before.y) };
    result.push({ x: start.x, y: start.y, cx: before.x, cy: before.y, ex: mid(before.x, current.x), ey: mid(before.y, current.y), width: lineWidth(stroke, stroke.points[i - 1]) });
  }
  if (points.length > 1) {
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    result.push({ x: mid(prev.x, last.x), y: mid(prev.y, last.y), cx: last.x, cy: last.y, ex: last.x, ey: last.y, width: lineWidth(stroke, stroke.points[points.length - 1]) });
  }
  return result;
}

function paintStroke(ctx: CanvasRenderingContext2D, stroke: HandwritingStroke) {
  if (!stroke.points.length) return;
  ctx.strokeStyle = stroke.color ?? DEFAULT_INK;
  ctx.fillStyle = stroke.color ?? DEFAULT_INK;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (stroke.points.length === 1) {
    const point = inkPoint(stroke.points[0]);
    ctx.beginPath(); ctx.arc(point.x, point.y, lineWidth(stroke, stroke.points[0]) / 2, 0, Math.PI * 2); ctx.fill();
    return;
  }
  for (const segment of segments(stroke)) {
    ctx.beginPath(); ctx.lineWidth = segment.width;
    ctx.moveTo(segment.x, segment.y); ctx.quadraticCurveTo(segment.cx, segment.cy, segment.ex, segment.ey); ctx.stroke();
  }
}

function isNearStroke(stroke: HandwritingStroke, point: HandwritingPoint) {
  const target = inkPoint(point);
  const pts = stroke.points.map(inkPoint);
  return pts.some((end, index) => {
    const start = pts[Math.max(0, index - 1)];
    const dx = end.x - start.x, dy = end.y - start.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((target.x - start.x) * dx + (target.y - start.y) * dy) / length)) : 0;
    return Math.hypot(target.x - (start.x + t * dx), target.y - (start.y + t * dy)) < 16 + stroke.width;
  });
}

function translateHandwriting(strokes: HandwritingStroke[], dx: number, dy: number): HandwritingStroke[] {
  const points = strokes.flatMap((stroke) => stroke.points);
  if (!points.length) return strokes;
  const minX = Math.min(...points.map((point) => point.x));
  const maxX = Math.max(...points.map((point) => point.x));
  const minY = Math.min(...points.map((point) => point.y));
  const maxY = Math.max(...points.map((point) => point.y));
  const offsetX = Math.max(-minX, Math.min(10000 - maxX, dx));
  const offsetY = Math.max(-minY, Math.min(10000 - maxY, dy));
  if (!offsetX && !offsetY) return strokes;
  return strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((point) => ({ ...point, x: point.x + offsetX, y: point.y + offsetY })),
  }));
}

export function HandwritingPreview({ strokes, className = "" }: { strokes: HandwritingStroke[]; className?: string }) {
  if (!strokes.length) return null;
  return <svg viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`} role="img" aria-label="Handwritten prescription" className={`w-full bg-white ${className}`} xmlns="http://www.w3.org/2000/svg">
    {strokes.map((stroke, index) => stroke.points.length === 1
      ? <circle key={index} cx={inkPoint(stroke.points[0]).x} cy={inkPoint(stroke.points[0]).y} r={lineWidth(stroke, stroke.points[0]) / 2} fill={stroke.color ?? DEFAULT_INK} />
      : <g key={index} fill="none" stroke={stroke.color ?? DEFAULT_INK} strokeLinecap="round" strokeLinejoin="round">{segments(stroke).map((part, i) => <path key={i} strokeWidth={part.width} d={`M ${part.x} ${part.y} Q ${part.cx} ${part.cy} ${part.ex} ${part.ey}`} />)}</g>)}
  </svg>;
}

export function PrescriptionHandwriting({ value, onChange, disabled = false, sheetHeader, toolbarContent, title = "Handwritten prescription", description = "Write on the page with a stylus. Save the prescription to keep your handwriting.", showZoom = false, large = false }: { value: HandwritingStroke[]; onChange: (value: HandwritingStroke[]) => void; disabled?: boolean; sheetHeader?: ReactNode; toolbarContent?: ReactNode; title?: string; description?: string; showZoom?: boolean; large?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const [scrollerWidth, setScrollerWidth] = useState(0);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const panDrag = useRef<{ pointerId: number; x: number; y: number; before: HandwritingStroke[] } | null>(null);
  const valueRef = useRef(value);
  const active = useRef<{ pointerId: number; stroke: HandwritingStroke; before: HandwritingStroke[]; working: HandwritingStroke[]; erased: boolean } | null>(null);
  const history = useRef<HandwritingStroke[][]>([]);
  const future = useRef<HandwritingStroke[][]>([]);
  const raf = useRef(0);
  const [tool, setTool] = useState<"pen" | "eraser" | "pan">("pen");
  const [color, setColor] = useState<(typeof INK_COLORS)[number]["value"]>(DEFAULT_INK);
  const [width, setWidth] = useState(3);
  const [panCursor, setPanCursor] = useState<{ x: number; y: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [warning, setWarning] = useState("");
  valueRef.current = value;

  function render(canvas: HTMLCanvasElement | null, strokes: HandwritingStroke[]) {
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(canvas.width / PAGE_WIDTH, 0, 0, canvas.height / PAGE_HEIGHT, 0, 0);
    strokes.forEach((stroke) => paintStroke(ctx, stroke));
  }
  function scheduleLive() {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      render(liveRef.current, active.current?.stroke.points.length ? [active.current.stroke] : []);
    });
  }
  useLayoutEffect(() => {
    const base = baseRef.current;
    if (!base) return;
    const resize = () => {
      const size = base.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
      for (const canvas of [baseRef.current, liveRef.current]) {
        if (!canvas) continue;
        canvas.width = Math.max(1, Math.round(size.width * ratio));
        canvas.height = Math.max(1, Math.round(size.height * ratio));
      }
      render(baseRef.current, active.current?.working ?? valueRef.current);
      render(liveRef.current, active.current?.stroke.points.length ? [active.current.stroke] : []);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(base); resize();
    return () => { observer.disconnect(); if (raf.current) cancelAnimationFrame(raf.current); };
  }, []);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || !showZoom) return;
    const measure = () => setScrollerWidth(scroller.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    measure();
    return () => observer.disconnect();
  }, [showZoom]);
  useEffect(() => { if (!active.current) render(baseRef.current, value); }, [value]);

  function pointFrom(event: PointerEvent | ReactPointerEvent<HTMLCanvasElement>): HandwritingPoint {
    const box = liveRef.current!.getBoundingClientRect();
    return {
      x: Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * 10000),
      y: Math.round(Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) * 10000),
      pressure: Math.round((event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 0.5) * 1000),
    };
  }
  function updatePanCursor(event: ReactPointerEvent<HTMLCanvasElement>) {
    const box = liveRef.current?.getBoundingClientRect();
    if (!box) return;
    setPanCursor({
      x: Math.max(0, Math.min(100, ((event.clientX - box.left) / box.width) * 100)),
      y: Math.max(0, Math.min(100, ((event.clientY - box.top) / box.height) * 100)),
    });
  }
  function commit(next: HandwritingStroke[], before: HandwritingStroke[]) {
    history.current = [...history.current.slice(-49), before]; future.current = [];
    valueRef.current = next; onChange(next); setHistoryVersion((v) => v + 1);
  }
  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (disabled || active.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    if (tool === "pan") {
      event.preventDefault();
      updatePanCursor(event);
      if (valueRef.current.length) {
        const point = pointFrom(event);
        event.currentTarget.setPointerCapture(event.pointerId);
        panDrag.current = { pointerId: event.pointerId, x: point.x, y: point.y, before: valueRef.current };
        setPanning(true);
      }
      return;
    }
    event.preventDefault();
    const count = valueRef.current.reduce((sum, stroke) => sum + stroke.points.length, 0);
    if (tool === "pen" && (count >= MAX_POINTS || valueRef.current.length >= MAX_STROKES)) { setWarning("This page is full. Save it before starting another prescription."); return; }
    setWarning("");
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFrom(event);
    const working = valueRef.current;
    active.current = { pointerId: event.pointerId, stroke: { width, color, points: tool === "pen" ? [point] : [] }, before: working, working, erased: false };
    if (tool === "eraser") eraseAt(point); else scheduleLive();
  }
  function eraseAt(point: HandwritingPoint) {
    const current = active.current;
    if (!current) return;
    const next = current.working.filter((stroke) => !isNearStroke(stroke, point));
    if (next.length !== current.working.length) { current.working = next; current.erased = true; render(baseRef.current, next); }
  }
  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (tool === "pan") {
      updatePanCursor(event);
      const drag = panDrag.current;
      if (drag?.pointerId === event.pointerId) {
        event.preventDefault();
        const point = pointFrom(event);
        render(baseRef.current, translateHandwriting(drag.before, point.x - drag.x, point.y - drag.y));
      }
      return;
    }
    const current = active.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    for (const sample of events.length ? events : [event.nativeEvent]) {
      const point = pointFrom(sample);
      if (tool === "eraser") { eraseAt(point); continue; }
      const last = current.stroke.points[current.stroke.points.length - 1];
      const total = current.before.reduce((sum, stroke) => sum + stroke.points.length, 0) + current.stroke.points.length;
      if (total >= MAX_POINTS || current.stroke.points.length >= MAX_STROKE_POINTS) { setWarning(total >= MAX_POINTS ? "Page limit reached. Save the prescription to keep this writing." : "Lift the stylus and start a new stroke to continue."); break; }
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 3) current.stroke.points.push(point);
    }
    if (tool === "pen") scheduleLive();
  }
  function pointerEnd(event: ReactPointerEvent<HTMLCanvasElement>) {
    const drag = panDrag.current;
    if (drag?.pointerId === event.pointerId) {
      const point = pointFrom(event);
      const next = translateHandwriting(drag.before, point.x - drag.x, point.y - drag.y);
      panDrag.current = null;
      setPanning(false);
      if (next !== drag.before) commit(next, drag.before);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      return;
    }
    const current = active.current;
    if (!current || current.pointerId !== event.pointerId) return;
    active.current = null;
    if (tool === "pen" && current.stroke.points.length) {
      const next = [...current.before, current.stroke];
      render(baseRef.current, next); render(liveRef.current, []); commit(next, current.before);
    } else if (current.erased) commit(current.working, current.before);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function undo() {
    if (active.current) return;
    const previous = history.current.pop();
    if (!previous) return;
    future.current.push(valueRef.current); valueRef.current = previous; onChange(previous); setHistoryVersion((v) => v + 1);
  }
  function redo() {
    if (active.current) return;
    const next = future.current.pop();
    if (!next) return;
    history.current.push(valueRef.current); valueRef.current = next; onChange(next); setHistoryVersion((v) => v + 1);
  }
  function clearPage() {
    if (value.length) setConfirmClearOpen(true);
  }
  const sideRails = showZoom && window.innerWidth >= 768;
  const availableWidth = Math.max(280, (scrollerWidth || 900) - 12);
  const basePageWidth = showZoom
    ? Math.min(large ? 960 : 850, Math.max(280, availableWidth - (sideRails ? 136 : 0)))
    : large ? 680 : 850;
  const renderedPageWidth = Math.round(basePageWidth * zoom);
  const controlRailWidth = 56;
  const gridWidth = sideRails ? renderedPageWidth + controlRailWidth * 2 + 16 : renderedPageWidth;
  void historyVersion;

  return <section aria-label="Handwritten prescription" data-ink-tool-controls className="min-w-0">
    <h2 className="sr-only">{title}</h2><p className="sr-only">{description}</p>
    <fieldset disabled={disabled} className="min-w-0 border-0 p-0">
      <div className="mb-2 grid grid-cols-1 items-center gap-2 text-sm md:grid-cols-[minmax(0,1fr)_auto]">
        <p className="min-w-0 text-muted-foreground" aria-live="polite">{tool === "pan" ? "Move mode: drag anywhere on the page to reposition all handwriting together." : tool === "eraser" ? "Eraser removes a whole stroke. Undo restores it." : `Write with your finger or stylus. ${INK_COLORS.find((ink) => ink.value === color)?.name ?? "Ink"} pen selected.`}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2 md:col-span-2 md:row-start-2">
          {toolbarContent}
        </div>
        <div className="flex flex-wrap items-center gap-2 md:col-start-2 md:row-start-1">
          <label className="flex items-center gap-2 text-sm font-medium">Pen size <select aria-label="Pen size" className="input-control !min-h-10 !w-auto" value={width} onChange={(event) => setWidth(Number(event.target.value))}><option value={2}>Fine</option><option value={3}>Medium</option><option value={5}>Bold</option></select></label>
          <Button type="button" onClick={clearPage} disabled={!value.length}><Trash2 size={16} />Clear page</Button>
        </div>
      </div>
      {warning && <p role="alert" className="mb-2 text-sm text-destructive">{warning}</p>}
      <div ref={scrollerRef} tabIndex={showZoom ? 0 : undefined} aria-label={showZoom ? "Prescription page scroll area" : undefined} className={showZoom ? "max-h-[calc(100dvh-140px)] min-h-[360px] overflow-auto rounded-lg border border-slate-200 bg-[#f1f3ef] p-1 sm:p-1.5" : ""} data-testid="handwriting-scroller">
        <div
          className={showZoom ? "mx-auto grid w-max grid-cols-1 items-start gap-2" : "mx-auto grid w-full max-w-[840px] grid-cols-1 items-start gap-2 md:grid-cols-[56px_minmax(0,680px)_56px] md:justify-center"}
          style={showZoom ? { width: `${gridWidth}px`, gridTemplateColumns: sideRails ? `${controlRailWidth}px ${renderedPageWidth}px ${controlRailWidth}px` : `${renderedPageWidth}px` } : undefined}
        >
          <aside className={`${showZoom ? "sticky top-3 z-20 md:self-start" : ""} flex flex-row flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg md:flex-col`} role="toolbar" aria-label="Pen and editing tools">
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" variant={tool === "pen" ? "primary" : "secondary"} aria-label="Pen" title="Pen" aria-pressed={tool === "pen"} onClick={() => setTool("pen")}><PenLine size={18} /></Button>
            <div className="flex flex-row items-center gap-1 rounded-lg bg-[#f1f5f2] p-1 md:flex-col" role="group" aria-label="Pen color">
              {INK_COLORS.map((ink) => <button key={ink.value} type="button" aria-label={`${ink.name} pen color`} title={`${ink.name} pen color`} aria-pressed={color === ink.value} onClick={() => { setColor(ink.value); setTool("pen"); }} className={`h-6 w-6 rounded-full border-2 transition ${color === ink.value ? "border-white ring-2 ring-primary ring-offset-1" : "border-white hover:ring-2 hover:ring-[#b8c8c0]"}`} style={{ backgroundColor: ink.value }} />)}
            </div>
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" variant={tool === "eraser" ? "primary" : "secondary"} aria-label="Erase" title="Erase whole stroke" aria-pressed={tool === "eraser"} onClick={() => setTool("eraser")}><Eraser size={18} /></Button>
            {showZoom && <Button type="button" className="h-11 w-11 !min-h-11 !p-0" variant={tool === "pan" ? "primary" : "secondary"} aria-label="Move page" title="Move page" aria-pressed={tool === "pan"} onClick={() => setTool("pan")}><Hand size={18} /></Button>}
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" aria-label="Undo last stroke" title="Undo" onClick={undo} disabled={!history.current.length}><Undo2 size={18} /></Button>
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" aria-label="Redo last stroke" title="Redo" onClick={redo} disabled={!future.current.length}><Redo2 size={18} /></Button>
          </aside>
          <div className={`relative mx-auto w-full overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm ${large ? "max-w-[960px]" : "max-w-[850px]"}`} style={showZoom ? { width: `${renderedPageWidth}px`, maxWidth: `${renderedPageWidth}px` } : undefined}>
            {sheetHeader}
            <div className="relative w-full overflow-hidden bg-white" style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}>
              <canvas ref={baseRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
              <canvas ref={liveRef} className="absolute inset-0 h-full w-full" style={{ touchAction: "none", cursor: tool === "pan" ? (panning ? "grabbing" : "grab") : tool === "eraser" ? "cell" : "crosshair" }} aria-label="Handwriting canvas. Write with a finger or stylus." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} />
              {tool === "pan" && <div className={`pointer-events-none absolute z-30 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-primary bg-white/95 text-primary shadow-xl ${panning ? "scale-95" : "scale-100"}`} style={{ left: `${panCursor?.x ?? 50}%`, top: `${panCursor?.y ?? 50}%` }} aria-hidden="true"><Hand size={23} /><span className="absolute -bottom-5 rounded bg-white/95 px-1 text-[9px] font-bold uppercase tracking-wide">Move</span></div>}
            </div>
            <div className="pointer-events-none absolute bottom-3 left-5 z-20 rounded bg-white/90 px-2 font-display text-2xl font-bold italic text-primary/70" aria-hidden="true">Rx</div>
          </div>
          {showZoom && <aside className="sticky top-3 z-20 flex flex-row flex-wrap items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/95 p-1.5 shadow-lg md:flex-col md:self-start" role="group" aria-label="Page zoom">
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" aria-label="Zoom in" title="Zoom in" onClick={() => setZoom((z) => Math.min(2, +(z + 0.2).toFixed(1)))} disabled={zoom >= 2}><Plus size={18} /></Button>
            <span className="min-w-10 text-center text-[11px] font-semibold tabular-nums" aria-live="polite">{Math.round(zoom * 100)}%</span>
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" aria-label="Zoom out" title="Zoom out" onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(1)))} disabled={zoom <= 0.6}><Minus size={18} /></Button>
            <Button type="button" className="h-11 w-11 !min-h-11 !p-0" aria-label="Fit page" title="Fit page" onClick={() => setZoom(1)} disabled={zoom === 1}><Scan size={17} /></Button>
          </aside>}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Handwriting is not converted into medicine or billing entries.</p>
    </fieldset>
    {confirmClearOpen && <ConfirmationDialog
      title="Clear this page?"
      description="All handwriting on this page will be removed. You can undo this until you leave the editor."
      confirmLabel="Clear page"
      testId="dialog-clear-handwriting"
      onCancel={() => setConfirmClearOpen(false)}
      onConfirm={() => { commit([], value); setConfirmClearOpen(false); }}
    />}
  </section>;
}
