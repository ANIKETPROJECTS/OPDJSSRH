import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export function PrintPortal({ children }: { children: ReactNode }) {
  const target = typeof document === "undefined" ? null : document.getElementById("print-root");
  if (!target) throw new Error("The print document root is missing.");
  return createPortal(children, target);
}
