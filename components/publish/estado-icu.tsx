"use client";

/**
 * EL ESTADO DE CADA SESIÓN EN INTERVALS.ICU, en la semana: publicada,
 * cambiada (publicada, pero ya no es lo que hay aquí), pendiente o error.
 *
 * Lo da `estadoDeLaSemanaEnIntervalsIcu` (lee su calendario y compara con lo
 * que se publicaría ahora; `lib/publish/estado-en-icu.ts`) y lo refresca
 * «Al reloj» al publicar. Se pide solo para las semanas que se publican de
 * verdad —la que está en curso y la siguiente—, no para el mes entero: es una
 * lectura a intervals.icu por semana. Lo pinta cada tarjeta (`MarcaIcu`) con
 * el contexto que pone la fila de la semana; fuera de ese contexto, nada.
 */

import * as React from "react";

import { cn } from "@/lib/utils";
import { estadoDeLaSemanaEnIntervalsIcu, type EstadosPorSesion } from "@/app/(app)/periodization/publish-icu-actions";
import { resumenDeEstados } from "@/lib/publish/estado-en-icu";

interface EstadoIcuDeLaSemana {
  sesiones: EstadosPorSesion | null;
  /** «5 publicadas · 1 pendiente», o el porqué de no saberlo. */
  resumen: string | null;
  poner: (sesiones: EstadosPorSesion) => void;
}

const Contexto = React.createContext<EstadoIcuDeLaSemana | null>(null);

/** El estado de la semana, leído al entrar si `leer` (y el atleta tiene intervals.icu). */
export function useEstadoIcu(periodizationId: string, microcycleId: string, leer: boolean): EstadoIcuDeLaSemana {
  const [sesiones, setSesiones] = React.useState<EstadosPorSesion | null>(null);
  const [resumen, setResumen] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!leer) return;
    let vivo = true;
    estadoDeLaSemanaEnIntervalsIcu(periodizationId, microcycleId)
      .then((r) => {
        if (!vivo) return;
        if (r.ok) {
          setSesiones(r.sesiones);
          setResumen(r.resumen || null);
        } else if (!r.sinConexion) {
          // Sin intervals.icu no se dice nada (no es un fallo); un fallo, sí.
          setResumen(`Reloj: ${r.message}`);
        }
      })
      .catch(() => {
        if (vivo) setResumen("Reloj: no se pudo leer intervals.icu.");
      });
    return () => {
      vivo = false;
    };
  }, [periodizationId, microcycleId, leer]);

  const poner = React.useCallback((nuevas: EstadosPorSesion) => {
    setSesiones(nuevas);
    setResumen(resumenDeEstados(Object.values(nuevas)) || null);
  }, []);

  return { sesiones, resumen, poner };
}

export function EstadoIcuProvider({ valor, children }: { valor: EstadoIcuDeLaSemana; children: React.ReactNode }) {
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** Para «Al reloj»: guarda el estado que devolvió la publicación. */
export function usePonerEstadoIcu(): ((s: EstadosPorSesion) => void) | null {
  return React.useContext(Contexto)?.poner ?? null;
}

/** El resumen de la semana, debajo de sus botones. */
export function ResumenIcu() {
  const resumen = React.useContext(Contexto)?.resumen;
  return resumen ? (
    <p className="text-[11px] text-muted-foreground" data-ayuda="semana-estado-icu">
      {resumen}
    </p>
  ) : null;
}

const ESTILO = {
  publicada: { texto: "reloj ✓", clase: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  cambiada: { texto: "reloj: cambiada", clase: "bg-amber-500/10 text-amber-800 dark:text-amber-200" },
  pendiente: { texto: "reloj: pendiente", clase: "bg-muted text-muted-foreground" },
  error: { texto: "reloj: error", clase: "bg-destructive/10 text-destructive" },
} as const;

/** La marca de una sesión en su tarjeta. El motivo de un error va entero (sin pasar el ratón). */
export function MarcaIcu({ assignmentId }: { assignmentId: string }) {
  const e = React.useContext(Contexto)?.sesiones?.[assignmentId];
  if (!e) return null;
  const s = ESTILO[e.estado];
  return (
    <span data-estado-icu={e.estado} className={cn("w-fit rounded px-1 py-px text-[11px] font-medium", s.clase)}>
      {s.texto}
      {e.estado === "error" ? <span className="block font-normal">{e.motivo}</span> : null}
    </span>
  );
}
