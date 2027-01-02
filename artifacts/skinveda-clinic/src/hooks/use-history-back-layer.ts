import { useCallback, useEffect, useRef } from "react";

type BackLayerHistoryState = {
  __skinvedaBackLayerId?: unknown;
  __skinvedaBackLayerParentId?: unknown;
};
type ActiveBackLayer = { id: string; parentId: string | null };

let nextBackLayerId = 0;
const activeBackLayerIds = new Set<string>();

function historyLayerId(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const id = (state as BackLayerHistoryState).__skinvedaBackLayerId;
  return typeof id === "string" ? id : null;
}

function historyLayerParentId(state: unknown): string | null {
  if (!state || typeof state !== "object") return null;
  const id = (state as BackLayerHistoryState).__skinvedaBackLayerParentId;
  return typeof id === "string" ? id : null;
}

export function useHistoryBackLayer(active: boolean, onBack: () => void): () => void {
  const onBackRef = useRef(onBack);
  const layerRef = useRef<ActiveBackLayer | null>(null);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const previousState = window.history.state;
    const previousId = historyLayerId(previousState);
    const reuseStaleEntry = Boolean(previousId && !activeBackLayerIds.has(previousId));
    const parentId = reuseStaleEntry ? historyLayerParentId(previousState) : previousId;
    const id = `skinveda-back-${++nextBackLayerId}`;
    const nextState = previousState && typeof previousState === "object"
      ? { ...previousState, __skinvedaBackLayerId: id, __skinvedaBackLayerParentId: parentId }
      : { __skinvedaBackLayerId: id, __skinvedaBackLayerParentId: parentId };

    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (reuseStaleEntry) window.history.replaceState(nextState, "", currentUrl);
    else window.history.pushState(nextState, "", currentUrl);
    layerRef.current = { id, parentId };
    activeBackLayerIds.add(id);

    const handlePopState = (event: PopStateEvent) => {
      const layer = layerRef.current;
      if (!layer || historyLayerId(event.state) !== layer.parentId) return;
      layerRef.current = null;
      activeBackLayerIds.delete(layer.id);
      onBackRef.current();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      if (layerRef.current) activeBackLayerIds.delete(layerRef.current.id);
      layerRef.current = null;
    };
  }, [active]);

  return useCallback(() => {
    const layer = layerRef.current;
    if (layer && typeof window !== "undefined" && historyLayerId(window.history.state) === layer.id) {
      window.history.back();
      return;
    }
    onBackRef.current();
  }, []);
}
