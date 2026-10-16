"use client";

/**
 * desplazamiento-por-semanas.tsx — EL DESPLAZAMIENTO de las tablas de semanas
 * anchas (semanas en columnas, columna de etiquetas fija, scroll horizontal
 * SOLO dentro de la tabla): el ◀ mes ▶ y «Hoy», el selector de mes, centrar la
 * tabla al abrir y saber qué mes se está viendo.
 *
 * Un solo sitio para las dos tablas que lo necesitan, para que se muevan igual:
 * la del mapa de temporada (`mapa-temporada/tabla-del-mapa.tsx`) y la del
 * equipo en `/athletes` (`equipo/tabla-del-equipo.tsx`). El ASPECTO de la
 * tabla vive en `estilo-tabla-de-semanas.ts`; el cálculo de los meses, en
 * `lib/periodization/mapa-temporada/temporada.ts`.
 *
 * Uso: `useDesplazamientoPorSemanas(...)` da el ref del contenedor con scroll,
 * su `onScroll` y las funciones de salto; `<SaltosDeSemanas>` pinta los
 * controles. Cada tabla pone su contenedor (`overflow-x-auto`, `snap-x`) y su
 * `scrollPaddingLeft`.
 */

import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { lunesDe, mesesDeLasSemanas, type MesDeTemporada } from "@/lib/periodization/mapa-temporada/temporada";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Ancho de una columna-semana: cabe «Base 1», «C» con su dedo y «+12». */
export const SEMANA_PX = 64;

/** «Oct» o «Oct 26» (con el año). `mes` es `YYYY-MM-01`. */
export function nombreDeMes(mes: string, conAno: boolean): string {
  const d = new Date(`${mes}T00:00:00Z`);
  const m = MESES[d.getUTCMonth()]!;
  return `${m.charAt(0).toUpperCase()}${m.slice(1)}${conAno ? ` ${String(d.getUTCFullYear()).slice(2)}` : ""}`;
}

/** El nombre del mes `k` de la cabecera: con año el primero y cada enero. */
export function etiquetaDeMes(mes: string, k: number): string {
  return nombreDeMes(mes, k === 0 || mes.slice(5, 7) === "01");
}

export interface Desplazamiento {
  /** El contenedor con scroll horizontal (ponle este ref y `onScroll={leerMes}`). */
  scroller: React.RefObject<HTMLDivElement | null>;
  leerMes: () => void;
  meses: MesDeTemporada[];
  /** El mes que se ve a la izquierda (`YYYY-MM-01`), o null antes de medir. */
  mesVisible: string | null;
  /** Posición de `mesVisible` en `meses` (−1 si aún no hay). */
  iMes: number;
  /** La semana (columna) que se ve a la izquierda; −1 antes de medir. */
  semanaVisible: number;
  /** ¿Quedan semanas a la izquierda? Lo que enciende ◀. */
  hayAntes: boolean;
  irASemana: (i: number) => void;
  irAMes: (k: number) => void;
  /**
   * ◀: al principio del mes que se ve si se está a mitad de él; si ya se
   * está en su primera semana, al mes anterior.
   */
  irAlMesAnterior: () => void;
  irAHoy: () => void;
}

/**
 * El desplazamiento de una tabla de semanas. `lunes` = los lunes de sus
 * columnas, en orden (memoízalo: el mes visible se recalcula con él);
 * `etiquetaPx` = el ancho de la columna fija; `hoy` = ISO de hoy;
 * `candidatosIniciales` = los lunes en los que centrar al abrir, el primero
 * que esté en la tabla gana (solo al abrir: después manda el entrenador).
 */
export function useDesplazamientoPorSemanas({
  lunes,
  etiquetaPx,
  hoy,
  candidatosIniciales,
}: {
  lunes: string[];
  etiquetaPx: number;
  hoy: string;
  candidatosIniciales: ReadonlyArray<string | null | undefined>;
}): Desplazamiento {
  const n = lunes.length;
  const meses = mesesDeLasSemanas(lunes);
  const scroller = React.useRef<HTMLDivElement | null>(null);
  const [mesVisible, setMesVisible] = React.useState<string | null>(null);
  const [semanaVisible, setSemanaVisible] = React.useState(-1);
  const centrado = React.useRef(false);
  const [iInicial] = React.useState(() => {
    for (const c of candidatosIniciales) {
      const i = c ? lunes.indexOf(c) : -1;
      if (i >= 0) return i;
    }
    return 0;
  });

  const leerMes = React.useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const i = Math.min(n - 1, Math.max(0, Math.round(el.scrollLeft / SEMANA_PX)));
    const l = lunes[i];
    if (l) {
      setMesVisible(`${l.slice(0, 7)}-01`);
      setSemanaVisible(i);
    }
  }, [lunes, n]);

  // Centrar al abrir. La tabla puede nacer oculta (otra pestaña de la ficha):
  // se centra la primera vez que tiene ancho.
  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const centrar = () => {
      if (centrado.current || el.clientWidth === 0) return;
      centrado.current = true;
      const visibles = (el.clientWidth - etiquetaPx) / SEMANA_PX;
      el.scrollLeft = Math.max(0, (iInicial - Math.floor(visibles / 2) + 0.5) * SEMANA_PX);
      leerMes();
    };
    centrar();
    if (centrado.current) return;
    const ro = new ResizeObserver(centrar);
    ro.observe(el);
    return () => ro.disconnect();
  }, [iInicial, leerMes, etiquetaPx]);

  const irASemana = (i: number) => {
    scroller.current?.scrollTo({ left: Math.max(0, i * SEMANA_PX), behavior: "smooth" });
  };
  const iMes = meses.findIndex((m) => m.mes === mesVisible);
  const primeraDelMes = (k: number) => meses.slice(0, k).reduce((s, m) => s + m.semanas, 0);
  const irAMes = (k: number) => {
    if (k < 0 || k >= meses.length) return;
    irASemana(primeraDelMes(k));
  };
  const irAlMesAnterior = () => {
    if (iMes < 0) return;
    const inicio = primeraDelMes(iMes);
    if (semanaVisible > inicio) irASemana(inicio);
    else irAMes(iMes - 1);
  };
  const irAHoy = () => {
    const i = lunes.indexOf(lunesDe(hoy));
    irASemana(Math.max(0, (i >= 0 ? i : 0) - 1));
  };

  return {
    scroller,
    leerMes,
    meses,
    mesVisible,
    iMes,
    semanaVisible,
    hayAntes: semanaVisible > 0,
    irASemana,
    irAMes,
    irAlMesAnterior,
    irAHoy,
  };
}

/** ◀ mes ▶ y «Hoy»: los controles del desplazamiento (todos de 44 px al tacto). */
export function SaltosDeSemanas({ d }: { d: Desplazamiento }) {
  return (
    <div role="group" aria-label="Ir a" className="flex items-center gap-1">
      {/* ◀ se enciende mientras quede alguna semana a la izquierda, aunque
          sea del mismo mes (la semana de hoy puede ir antes del plan). */}
      <Button variant="outline" size="icon" className="pointer-coarse:size-11" aria-label="Mes anterior" disabled={!d.hayAntes} onClick={d.irAlMesAnterior}>
        <ChevronLeft aria-hidden="true" />
      </Button>
      <select
        aria-label="Mes"
        value={d.mesVisible ?? ""}
        onChange={(e) => d.irAMes(d.meses.findIndex((m) => m.mes === e.target.value))}
        className="h-8 rounded-md border border-input bg-background px-2 text-sm pointer-coarse:h-11"
      >
        {d.meses.map((m, k) => (
          <option key={m.mes} value={m.mes}>
            {etiquetaDeMes(m.mes, k)}
          </option>
        ))}
      </select>
      <Button
        variant="outline"
        size="icon"
        className="pointer-coarse:size-11"
        aria-label="Mes siguiente"
        disabled={d.iMes < 0 || d.iMes >= d.meses.length - 1}
        onClick={() => d.irAMes(d.iMes + 1)}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
      <Button variant="ghost" className="pointer-coarse:min-h-11" onClick={d.irAHoy}>
        Hoy
      </Button>
    </div>
  );
}
