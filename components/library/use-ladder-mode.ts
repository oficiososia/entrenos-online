"use client";

import * as React from "react";

import type { LadderViewMode } from "@/components/library/ladder-preview";

/**
 * Cuánto se enseña de la progresión, recordado entre visitas.
 *
 * Vivía dentro de `catalog-sheet.tsx` porque el control era una barra global de
 * la hoja — un sitio donde no significaba nada (de hecho pasó meses fuera de la
 * pantalla). El control ahora vive en la pantalla de la celda, que es donde la
 * pregunta "¿cuánto quiero ver de esta escalera?" tiene sentido; el hook sale
 * aquí para que las dos superficies compartan la misma preferencia en vez de
 * tener cada una la suya.
 *
 * Se lee sin romper la hidratación: el servidor no tiene localStorage, así que
 * su snapshot es SIEMPRE el valor por defecto y React reconcilia en el cliente.
 * `useSyncExternalStore` es el mecanismo previsto para esto — evita el
 * `setState` dentro de un efecto (que además parpadea al primer pintado).
 */

const SHOW_LADDERS_KEY = "catalog-sheet:show-ladders";

/** Suscriptores del toggle: permiten que varias instancias no se desincronicen. */
const showLaddersListeners = new Set<() => void>();

function subscribeShowLadders(onChange: () => void) {
  showLaddersListeners.add(onChange);
  return () => showLaddersListeners.delete(onChange);
}

/** Valores válidos del modo, para no fiarse de lo que haya en localStorage. */
export const LADDER_MODES: readonly LadderViewMode[] = ["off", "compact", "full"];

function readLadderMode(): LadderViewMode {
  const saved = window.localStorage.getItem(SHOW_LADDERS_KEY);
  return LADDER_MODES.includes(saved as LadderViewMode)
    ? (saved as LadderViewMode)
    : "compact";
}

export function useLadderMode(): [LadderViewMode, (next: LadderViewMode) => void] {
  const value = React.useSyncExternalStore(
    subscribeShowLadders,
    readLadderMode,
    () => "compact" as LadderViewMode,
  );
  const set = React.useCallback((next: LadderViewMode) => {
    window.localStorage.setItem(SHOW_LADDERS_KEY, next);
    for (const listener of showLaddersListeners) listener();
  }, []);
  return [value, set];
}
