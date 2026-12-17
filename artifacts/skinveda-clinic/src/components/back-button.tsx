import { ArrowLeft } from "lucide-react";
import { Link, useLocation } from "wouter";
import { getReturnRoute, returnButtonLabel } from "../lib/navigation";

type BackButtonProps = {
  fallback: string;
  label?: string;
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
};

export function BackButton({ fallback, label, className = "", onClick, disabled = false }: BackButtonProps) {
  const [location] = useLocation();
  const target = onClick ? "" : getReturnRoute(window.location.search, fallback);
  const text = label ?? returnButtonLabel(target || null);
  const classes = `button-secondary ${className}`.trim();
  const content = <><ArrowLeft size={15} /><span>{text}</span></>;

  if (onClick) {
    return <button type="button" onClick={onClick} disabled={disabled} className={classes}>{content}</button>;
  }
  return <Link href={target || location} className={classes}>{content}</Link>;
}
