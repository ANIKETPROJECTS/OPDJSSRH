import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export function PrintPortal({ children, paperSize = "A4" }: { children: ReactNode; paperSize?: string }) {
  const target = typeof document === "undefined" ? null : document.getElementById("print-root");
  if (!target) throw new Error("The print document root is missing.");
  return createPortal(
    <div className={`print-document${paperSize === "A5" ? " paper-a5" : " paper-a4"}`} data-paper-size={paperSize === "A5" ? "A5" : "A4"}>
      {children}
    </div>,
    target,
  );
}
