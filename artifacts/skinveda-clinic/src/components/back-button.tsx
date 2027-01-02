import { useHistoryBackLayer } from "@/hooks/use-history-back-layer";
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
  const goBack = useHistoryBackLayer(Boolean(onClick), () => onClick?.());
  const target = onClick ? "" : getReturnRoute(window.location.search, fallback);
  const text = label ?? returnButtonLabel(target || null);
  const classes = `button-secondary back-button-icon ${className}`.trim();
  const content = <ArrowLeft size={18} aria-hidden="true" />;

  if (onClick) {
    return <button type="button" onClick={goBack} disabled={disabled} className={classes} aria-label={text} title={text}>{content}</button>;
  }
  return <Link href={target || location} className={classes} aria-label={text} title={text}>{content}</Link>;
}
