"use client";

import * as React from "react";

type BreadcrumbLabelMap = Record<string, string>;

/**
 * Store MÓDULO-NIVEL — a propósito NO es `useState` dentro de
 * `BreadcrumbLabelProvider`. Ver el porqué en el docblock de
 * `useSetBreadcrumbLabel`.
 *
 * `labels` se REASIGNA (nunca se muta in-place) en cada cambio, y arranca
 * apuntando a `EMPTY_LABELS` — la MISMA referencia que devuelve
 * `getServerSnapshot` — para que `useSyncExternalStore` nunca vea un cambio
 * espurio de referencia cuando en realidad no hay overrides.
 */
const EMPTY_LABELS: BreadcrumbLabelMap = {};
let labels: BreadcrumbLabelMap = EMPTY_LABELS;

// Cuántas instancias de `useSetBreadcrumbLabel` tienen registrado cada `href`
// AHORA MISMO (montajes vivos, no llamadas totales) — ver docblock de
// `useSetBreadcrumbLabel` para el porqué de contar en vez de comparar valor.
const refCounts: Record<string, number> = {};

const listeners = new Set<() => void>();

function emitChange(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): BreadcrumbLabelMap {
  return labels;
}

/**
 * `setLabel`/`clearLabel` SOLO se llaman desde el cleanup/cuerpo de un
 * `useEffect` (ver `useSetBreadcrumbLabel`) — `useEffect` NUNCA corre durante
 * SSR (garantía de React, no de Next.js), así que este store módulo-nivel
 * jamás se escribe en el servidor. Por eso es seguro que sea módulo-nivel
 * (compartido entre requests en el mismo proceso Node) en vez de vivir en
 * request-scoped state: no hay nada que un coach pueda filtrarle a otro por
 * aquí. En el navegador cada pestaña tiene su propio módulo (su propio
 * `globalThis`), así que tampoco hay fuga entre pestañas/usuarios ahí.
 */
function getServerSnapshot(): BreadcrumbLabelMap {
  return EMPTY_LABELS;
}

function setLabel(href: string, label: string): void {
  refCounts[href] = (refCounts[href] ?? 0) + 1;
  if (labels[href] !== label) {
    labels = { ...labels, [href]: label };
    emitChange();
  }
}

function clearLabel(href: string): void {
  const remaining = (refCounts[href] ?? 1) - 1;
  if (remaining > 0) {
    // Otra instancia (la vigente, o una futura) sigue contando con este href
    // registrado — no es la última en soltarlo, no se borra.
    refCounts[href] = remaining;
    return;
  }
  delete refCounts[href];
  if (href in labels) {
    const next = { ...labels };
    delete next[href];
    labels = next;
    emitChange();
  }
}

/**
 * Envoltorio sin estado propio — existe por compatibilidad con `AppShell`
 * (que lo instancia envolviendo `header` y `children`, ver docblock de
 * `useSetBreadcrumbLabel`) y por si en el futuro hiciera falta un scope
 * explícito. Los datos viven en el store módulo-nivel de arriba, no aquí.
 */
export function BreadcrumbLabelProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

/** Mapa actual `href -> label`. Usado por `Breadcrumbs` al renderizar. */
export function useBreadcrumbLabelOverrides(): BreadcrumbLabelMap {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Registra (y limpia al desmontar) el label legible de un `href` concreto.
 * `label` puede ser `null`/`undefined`/`""` (dato aún no cargado o
 * inexistente): en ese caso no se registra nada y el breadcrumb cae al
 * fallback humanizado de siempre — nunca se deja un hueco en blanco.
 *
 * HISTORIA (bug en vivo, reabierto 2026-08-10 tras un primer arreglo
 * insuficiente): en rutas pesadas con `loading.tsx` (`/periodization/[id]`,
 * `/athletes/[id]`), una carga DIRECTA por URL podía dejar la migaja en el
 * fallback "—" para siempre, mientras que la navegación cliente y la
 * sub-ruta ligera `/objetivos` iban bien. Primer diagnóstico (INSUFICIENTE):
 * se sospechó una limpieza de efecto obsoleta borrando el registro de la
 * instancia vigente DENTRO del mismo `BreadcrumbLabelProvider` — se arregló
 * con conteo de referencias; el síntoma reportado por el coach NO desapareció
 * (confirmado por el coordinador contra el dev server real).
 *
 * Instrumentando con `useId`/contadores módulo-nivel y comparando el `data-`
 * de cada instancia en el DOM se observó, en AL MENOS una carga directa: el
 * árbol de `AppShell` (y con él, la instancia de `BreadcrumbLabelProvider` de
 * entonces) se montaba y se descartaba, y una SEGUNDA instancia — sin
 * relación de estado con la primera — quedaba finalmente visible; la primera
 * sí llegaba a ejecutar su efecto y registrar el label correcto, la segunda
 * (la que se ve) nunca lo recibía. Un `useState` local a un componente que se
 * descarta no sobrevive a que ese componente deje de existir — el conteo de
 * referencias no podía arreglar esto por sí solo: no sería una carrera dentro
 * de un mismo estado compartido, sino dos estados independientes.
 *
 * ADVERTENCIA — verificación en vivo INCOMPLETA: en la misma sesión de
 * depuración se observó, en pruebas posteriores, que el dev server compartido
 * (puerto 3000) estaba severamente degradado (peticiones de 30-50s, y clics
 * en pestañas/menú de la cabecera sin efecto incluso en `/dashboard`, la ruta
 * más ligera de la app) — no se pudo distinguir con confianza, en esa sesión,
 * cuánto del síntoma observado era el bug real de arriba y cuánto degradación
 * acumulada del entorno (verificar de nuevo tras reiniciar el dev server).
 *
 * Arreglo: el mapa de labels dejó de vivir en el `useState` de
 * `BreadcrumbLabelProvider` (atado al ciclo de vida de ESA instancia
 * concreta) y pasó a un store módulo-nivel, leído vía `useSyncExternalStore`
 * — sobrevive a que el árbol de React que lo rodea se monte, descarte y
 * remonte cualquier número de veces, porque no es estado de NINGÚN
 * componente. El conteo de referencias se conserva (sigue siendo necesario:
 * dos instancias de `useSetBreadcrumbLabel` para el mismo `href` — la
 * descartada y la vigente, si ambas llegan a montar — no deben pisarse la
 * limpieza una a la otra).
 */
export function useSetBreadcrumbLabel(
  href: string,
  label: string | null | undefined,
): void {
  React.useEffect(() => {
    if (!label) return;
    setLabel(href, label);
    return () => clearLabel(href);
  }, [href, label]);
}
