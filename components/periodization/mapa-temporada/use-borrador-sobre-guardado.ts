"use client";

/**
 * use-borrador-sobre-guardado.ts — EL BORRADOR del mapa de temporada sobre el
 * plan guardado: el estado de los bloques que el entrenador está tocando, su
 * historial de gestos y si hay cambios sin guardar (`sucio`).
 *
 * El plan guardado llega de la página, y la página se vuelve a leer con cada
 * `router.refresh()` — también cuando lo que cambió es OTRA cosa (poner,
 * mover o quitar un entreno en la semana abierta debajo del mapa). Cada
 * lectura trae un objeto NUEVO con el MISMO contenido; comparando por
 * identidad, el borrador volvía al guardado y se perdían los cambios de
 * bloques sin guardar. Aquí se compara por CONTENIDO (`firmaDelBorrador`): el
 * borrador solo vuelve al guardado cuando el guardado cambia de verdad (tras
 * guardar, deshacer o crear), y la misma firma decide `sucio`.
 *
 * Lo usa `mapa-de-temporada.tsx`; lo prueba `use-borrador-sobre-guardado.test.tsx`.
 */

import * as React from "react";

import type { BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";

/** La firma estable de un borrador: su contenido serializado (`null` sin borrador). */
export function firmaDelBorrador(b: BorradorDelMapa | null): string | null {
  return b ? JSON.stringify(b) : null;
}

export function useBorradorSobreGuardado(guardado: BorradorDelMapa | null, inicial: () => BorradorDelMapa) {
  const firma = firmaDelBorrador(guardado);
  const [borrador, setBorrador] = React.useState<BorradorDelMapa>(() => guardado ?? inicial());
  const [historial, setHistorial] = React.useState<BorradorDelMapa[]>([]);

  // El guardado cambió DE CONTENIDO (tras guardar, deshacer o crear): el
  // borrador vuelve a él (ajuste de estado durante el render, sin efecto).
  const [base, setBase] = React.useState(firma);
  if (base !== firma) {
    setBase(firma);
    if (guardado) {
      setBorrador(guardado);
      setHistorial([]);
    }
  }

  const sucio = firma == null ? true : firma !== firmaDelBorrador(borrador);
  return { borrador, setBorrador, historial, setHistorial, sucio };
}
