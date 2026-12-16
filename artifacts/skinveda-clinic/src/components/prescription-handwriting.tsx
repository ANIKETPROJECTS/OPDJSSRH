import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Eraser, PenLine, Redo2, Undo2 } from "lucide-react";
import type { HandwritingPoint, HandwritingStroke } from "@workspace/api-client-react";

const PAGE_WIDTH = 1000;
const PAGE_HEIGHT = 1414;
const HEADER_DESIGN_WIDTH = 900;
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

export function HandwritingPreview({ strokes, className = "" }: { strokes: HandwritingStroke[]; className?: string }) {
  if (!strokes.length) return null;
  return <svg viewBox={`0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}`} role="img" aria-label="Handwritten prescription" className={`w-full bg-white ${className}`} xmlns="http://www.w3.org/2000/svg">
    {strokes.map((stroke, index) => stroke.points.length === 1
      ? <circle key={index} cx={inkPoint(stroke.points[0]).x} cy={inkPoint(stroke.points[0]).y} r={lineWidth(stroke, stroke.points[0]) / 2} fill={stroke.color ?? DEFAULT_INK} />
      : <g key={index} fill="none" stroke={stroke.color ?? DEFAULT_INK} strokeLinecap="round" strokeLinejoin="round">{segments(stroke).map((part, i) => <path key={i} strokeWidth={part.width} d={`M ${part.x} ${part.y} Q ${part.cx} ${part.cy} ${part.ex} ${part.ey}`} />)}</g>)}
  </svg>;
}


function ToolButton({ label, active = false, disabled = false, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button
    type="button"
    aria-label={label}
    title={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={`flex h-11 w-11 items-center justify-center border transition duration-150 active:scale-95 disabled:opacity-40 ${active ? "border-primary bg-primary text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-[#f1f5f2]"}`}
  >{children}</button>;
}

export function PrescriptionHandwriting({ value, onChange, disabled = false, sheetHeader, pageOverlay }: { value: HandwritingStroke[]; onChange: (value: HandwritingStroke[]) => void; disabled?: boolean; sheetHeader?: ReactNode; pageOverlay?: ReactNode }) {
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const valueRef = useRef(value);
  const active = useRef<{ pointerId: number; stroke: HandwritingStroke; before: HandwritingStroke[]; working: HandwritingStroke[]; erased: boolean } | null>(null);
  const history = useRef<HandwritingStroke[][]>([]);
  const future = useRef<HandwritingStroke[][]>([]);
  const raf = useRef(0);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [color, setColor] = useState<(typeof INK_COLORS)[number]["value"]>(DEFAULT_INK);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [warning, setWarning] = useState("");
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [headerRatio, setHeaderRatio] = useState(0.2);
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
    const el = areaRef.current;
    if (!el) return;
    const measure = () => setArea({ w: el.clientWidth, h: el.clientHeight });
    const observer = new ResizeObserver(measure);
    observer.observe(el); measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => { if (!active.current) render(baseRef.current, value); }, [value]);

  // Fit the whole A4 sheet (letterhead + writing area) inside the visible area.
  // The letterhead is laid out at a fixed design width and scaled with the page.
  const rawWidth = area.w ? Math.min(area.w - 4, (area.h - 4) / (PAGE_HEIGHT / PAGE_WIDTH + headerRatio)) : 700;
  const pageWidth = Math.round(Math.max(260, Math.min(1100, rawWidth)));
  const headerScale = pageWidth / HEADER_DESIGN_WIDTH;
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return;
    const measure = () => {
      const next = Math.round((header.offsetHeight / HEADER_DESIGN_WIDTH) * 1000) / 1000;
      setHeaderRatio((current) => Math.abs(next - current) > 0.002 ? next : current);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(header); measure();
    return () => observer.disconnect();
  }, []);

  function pointFrom(event: PointerEvent | ReactPointerEvent<HTMLCanvasElement>): HandwritingPoint {
    const box = liveRef.current!.getBoundingClientRect();
    return {
      x: Math.round(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * 10000),
      y: Math.round(Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) * 10000),
      pressure: Math.round((event.pointerType === "pen" && event.pressure > 0 ? event.pressure : 0.5) * 1000),
    };
  }
  function commit(next: HandwritingStroke[], before: HandwritingStroke[]) {
    history.current = [...history.current.slice(-49), before]; future.current = [];
    valueRef.current = next; onChange(next); setHistoryVersion((v) => v + 1);
  }
  function pointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (disabled || active.current || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    const count = valueRef.current.reduce((sum, stroke) => sum + stroke.points.length, 0);
    if (tool === "pen" && (count >= MAX_POINTS || valueRef.current.length >= MAX_STROKES)) { setWarning("This page is full. Add another page to continue writing."); return; }
    setWarning("");
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointFrom(event);
    const working = valueRef.current;
    active.current = { pointerId: event.pointerId, stroke: { width: 3, color, points: tool === "pen" ? [point] : [] }, before: working, working, erased: false };
    if (tool === "eraser") eraseAt(point); else scheduleLive();
  }
  function eraseAt(point: HandwritingPoint) {
    const current = active.current;
    if (!current) return;
    const next = current.working.filter((stroke) => !isNearStroke(stroke, point));
    if (next.length !== current.working.length) { current.working = next; current.erased = true; render(baseRef.current, next); }
  }
  function pointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const current = active.current;
    if (!current || current.pointerId !== event.pointerId) return;
    event.preventDefault();
    const events = event.nativeEvent.getCoalescedEvents?.() ?? [event.nativeEvent];
    for (const sample of events.length ? events : [event.nativeEvent]) {
      const point = pointFrom(sample);
      if (tool === "eraser") { eraseAt(point); continue; }
      const last = current.stroke.points[current.stroke.points.length - 1];
      const total = current.before.reduce((sum, stroke) => sum + stroke.points.length, 0) + current.stroke.points.length;
      if (total >= MAX_POINTS || current.stroke.points.length >= MAX_STROKE_POINTS) { setWarning(total >= MAX_POINTS ? "This page reached its writing limit. Add another page to continue." : "Lift the stylus and start a new stroke to continue."); break; }
      if (Math.hypot(point.x - last.x, point.y - last.y) >= 3) current.stroke.points.push(point);
    }
    if (tool === "pen") scheduleLive();
  }
  function pointerEnd(event: ReactPointerEvent<HTMLCanvasElement>) {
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
  void historyVersion;

  return <section aria-label="Handwritten prescription" data-ink-tool-controls className="flex h-full min-h-0 min-w-0 gap-2">
    <fieldset disabled={disabled} className="contents">
      <aside className="flex w-14 shrink-0 flex-col items-center gap-1.5 self-start border border-slate-200 bg-white p-1.5 shadow-sm" role="toolbar" aria-label="Pen and editing tools">
        <ToolButton label="Pen" active={tool === "pen"} onClick={() => setTool("pen")}><PenLine size={18} /></ToolButton>
        <div className="flex flex-col items-center gap-2 py-1.5" role="group" aria-label="Pen color">
          {INK_COLORS.map((ink) => <button key={ink.value} type="button" aria-label={`${ink.name} pen color`} title={`${ink.name} pen color`} aria-pressed={color === ink.value} onClick={() => { setColor(ink.value); setTool("pen"); }} className={`h-6 w-6 rounded-full border-2 border-white transition duration-150 ${color === ink.value ? "scale-110 ring-2 ring-primary ring-offset-1" : "hover:scale-110"}`} style={{ backgroundColor: ink.value }} />)}
        </div>
        <ToolButton label="Eraser" active={tool === "eraser"} onClick={() => setTool("eraser")}><Eraser size={18} /></ToolButton>
        <ToolButton label="Undo" onClick={undo} disabled={!history.current.length}><Undo2 size={18} /></ToolButton>
        <ToolButton label="Redo" onClick={redo} disabled={!future.current.length}><Redo2 size={18} /></ToolButton>
      </aside>
      <div ref={areaRef} className="relative min-h-0 min-w-0 flex-1 overflow-auto bg-[#f1f3ef]" data-testid="handwriting-scroller">
        <div className="mx-auto border border-slate-300 bg-white shadow-sm animate-in fade-in duration-300" style={{ width: `${pageWidth}px` }}>
          <div style={{ height: `${Math.round(headerRatio * pageWidth)}px`, overflow: "hidden" }}><div ref={headerRef} style={{ width: `${HEADER_DESIGN_WIDTH}px`, transform: `scale(${headerScale})`, transformOrigin: "top left" }}>{sheetHeader}</div></div>
          <div className="relative w-full overflow-hidden bg-white" style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}>
            {pageOverlay}
            <canvas ref={baseRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
            <canvas ref={liveRef} className="absolute inset-0 h-full w-full" style={{ touchAction: "none", cursor: tool === "eraser" ? "cell" : "crosshair" }} aria-label="Handwriting canvas. Write with a finger or stylus." onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} />
          </div>
        </div>
        {warning && <p role="alert" className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-white px-3 py-1 text-sm text-destructive shadow">{warning}</p>}
      </div>
    </fieldset>
  </section>;
}
