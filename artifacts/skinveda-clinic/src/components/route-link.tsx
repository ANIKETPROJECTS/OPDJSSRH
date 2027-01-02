import { Link as WouterLink } from "wouter";
import type { AnchorHTMLAttributes } from "react";
import { normalizeInternalAppRoute, routeWithSource } from "../lib/navigation";

type RouteLinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  captureSource?: boolean;
};

export function RouteLink({ href, captureSource = true, ...props }: RouteLinkProps) {
  const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
  const destination = new URL(href, origin);
  const existingSource = destination.searchParams.get("from");
  const isCurrentRoute = typeof window !== "undefined"
    && destination.origin === window.location.origin
    && destination.pathname === window.location.pathname
    && destination.search === window.location.search
    && destination.hash === window.location.hash;
  const resolvedHref = !captureSource || normalizeInternalAppRoute(existingSource) || isCurrentRoute ? href : routeWithSource(href);
  return <WouterLink {...props} href={resolvedHref} />;
}
