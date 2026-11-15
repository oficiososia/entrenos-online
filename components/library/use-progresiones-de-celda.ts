"use client";

/**
 * EL MODO «NUEVA PROGRESIÓN», como estado.
 *
 * Vive AQUÍ y no dentro de la rejilla por una razón medida: **sus progresiones
 * cruzan niveles**. Sus tres peldaños del VOCABULARIO (750 m `C/45"` → 900 m
 * `C/30"` → 1.800 m `C/1'`) son N1, N5 y N10; y en todo el catálogo hay 355
 * secuencias por columna —cruzando niveles— contra 335 por fila. Un modo
 * encerrado en una rejilla no podría escribir la suya.
 *
 * Y cruzar sale gratis: cambiar de nivel **no recarga la página**
 * (`cell-levels-screen.tsx` guarda el nivel en `React.useState`; los botones del
 * conmutador solo llaman a `onChange`). Con el estado colgado por encima del
 * conmutador, la cadena sobrevive al cambio de nivel sin persistir nada.
 *
 * ── EL SOMBREADO NO SIGNIFICA «USADA», NUNCA ────────────────────────────────
 * Una celda puede estar en varias progresiones: si el sombreado dijera «usada»,
 * con tres o cuatro la rejilla acabaría sombreada entera y dejaría de decir
 * nada. Así que **solo hay UNA encendida a la vez** —la que él elige en el
 * selector— y se marca con número de orden y aro, no con relleno. El relleno de
 * propiedad ya lo cortó él el 2026-08-17: *«que no haya dueños y tal»*.
 *
 * La huella permanente es otra cosa y va por otro canal: un PUNTO en la esquina
 * de las casillas que están en alguna progresión, encendida o no.
 */

import * as React from "react";

import {
  borrarProgresion,
  guardarProgresion,
  listarProgresionesDeCelda,
  type CoordenadaDeProgresion,
  type ProgresionDeCelda,
} from "@/app/(app)/library/progresiones-actions";
import {
  alternarEslabon,
  moverEslabon,
  type EslabonEnConstruccion,
} from "@/lib/library/progresiones-de-celda";

/**
 * Lo leído de la base. `listo` con la lista vacía es «no tienes ninguna»;
 * `error` es «no he podido mirar». Las dos cosas NO se dicen igual.
 */
export type EstadoDeLectura =
  | { fase: "cargando" }
  | { fase: "listo"; progresiones: ProgresionDeCelda[] }
  | { fase: "error"; mensaje: string };

/** Mientras él las pincha. `editando` = el id de la que está reescribiendo. */
export interface CadenaEnCurso {
  cadena: EslabonEnConstruccion[];
  editando: string | null;
  nombreOriginal: string | null;
}

export interface ProgresionesDeCelda {
  lectura: EstadoDeLectura;
  /** La progresión encendida en el selector, o `null` («Ninguna»). */
  encendida: ProgresionDeCelda | null;
  encendidaId: string | null;
  elegir: (id: string | null) => void;
  /** `null` = no está en modo. */
  enCurso: CadenaEnCurso | null;
  empezar: () => void;
  editar: (p: ProgresionDeCelda) => void;
  descartar: () => void;
  quitarUltimo: () => void;
  alternar: (e: EslabonEnConstruccion) => void;
  mover: (desde: number, hasta: number) => void;
  guardar: (nombre: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  borrar: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  guardando: boolean;
  /**
   * `workouts.id` → nº de orden (1-indexado) de la cadena que está EN PANTALLA:
   * la que se está pinchando, o la encendida en el selector.
   */
  orden: ReadonlyMap<number, number>;
  /**
   * LA HUELLA PERMANENTE. `workouts.id` → en cuántas progresiones GUARDADAS
   * está. Se pinta siempre, haya o no una encendida, y es un cuarto canal (la
   * esquina) que no pelea con los tres estados que ya tiene la casilla.
   */
  huella: ReadonlyMap<number, number>;
  /** Vuelve a leer de la base. Tras escribir un peldaño nuevo, por ejemplo. */
  recargar: () => void;
}

export function useProgresionesDeCelda(
  coordenada: CoordenadaDeProgresion,
): ProgresionesDeCelda {
  const [lectura, setLectura] = React.useState<EstadoDeLectura>({ fase: "cargando" });
  const [recarga, setRecarga] = React.useState(0);
  const [encendidaId, setEncendidaId] = React.useState<string | null>(null);
  const [enCurso, setEnCurso] = React.useState<CadenaEnCurso | null>(null);
  const [guardando, setGuardando] = React.useState(false);

  const { discipline_code, zone_code, objective_code } = coordenada;

  // Otra celda, o una recarga pedida → vuelve a «cargando» (ajuste de estado
  // durante el render; el efecto solo lee).
  const claveDeLectura = `${discipline_code}|${zone_code}|${objective_code}|${recarga}`;
  const [claveVista, setClaveVista] = React.useState(claveDeLectura);
  if (claveVista !== claveDeLectura) {
    setClaveVista(claveDeLectura);
    setLectura({ fase: "cargando" });
  }

  React.useEffect(() => {
    let vivo = true;
    listarProgresionesDeCelda({ discipline_code, zone_code, objective_code })
      .then((res) => {
        if (!vivo) return;
        if (!res.ok) {
          setLectura({ fase: "error", mensaje: res.error });
          return;
        }
        setLectura({ fase: "listo", progresiones: res.data.progresiones });
      })
      .catch((err: unknown) => {
        if (!vivo) return;
        // «La consulta falló» NUNCA se sirve como «no hay progresiones».
        console.error("[useProgresionesDeCelda] fallo leyendo:", err);
        setLectura({
          fase: "error",
          mensaje: "No se han podido leer las progresiones de esta celda.",
        });
      });
    return () => {
      vivo = false;
    };
  }, [discipline_code, zone_code, objective_code, recarga]);

  const progresiones = lectura.fase === "listo" ? lectura.progresiones : [];

  const encendida = React.useMemo(
    () => progresiones.find((p) => p.id === encendidaId) ?? null,
    [progresiones, encendidaId],
  );

  /* ── LA MARCA DE ORDEN: la cadena en curso manda sobre la encendida ─────── */
  const orden = React.useMemo(() => {
    const m = new Map<number, number>();
    if (enCurso) {
      enCurso.cadena.forEach((e, i) => m.set(e.workoutId, i + 1));
      return m;
    }
    encendida?.pasos.forEach((p, i) => {
      if (p.workoutId !== null) m.set(p.workoutId, i + 1);
    });
    return m;
  }, [enCurso, encendida]);

  /* ── LA HUELLA: de TODAS las guardadas, no solo de la encendida ─────────── */
  const huella = React.useMemo(() => {
    const m = new Map<number, number>();
    for (const p of progresiones) {
      // Un peldaño repetido dentro de la MISMA progresión cuenta una vez: la
      // huella dice «en cuántas progresiones está», no cuántas veces sale.
      const vistos = new Set<number>();
      for (const paso of p.pasos) {
        if (paso.workoutId === null || vistos.has(paso.workoutId)) continue;
        vistos.add(paso.workoutId);
        m.set(paso.workoutId, (m.get(paso.workoutId) ?? 0) + 1);
      }
    }
    return m;
  }, [progresiones]);

  const empezar = React.useCallback(() => {
    setEncendidaId(null);
    setEnCurso({ cadena: [], editando: null, nombreOriginal: null });
  }, []);

  const editar = React.useCallback((p: ProgresionDeCelda) => {
    setEncendidaId(p.id);
    setEnCurso({
      // Los pasos huérfanos NO entran a la cadena editable: no tienen
      // `workouts.id` que encadenar. Se avisa en la barra.
      cadena: p.pasos
        .filter((paso) => paso.workoutId !== null)
        .map((paso) => ({
          workoutId: paso.workoutId as number,
          nivel: paso.nivel ?? 0,
          texto: paso.texto,
          volumen: paso.volumen,
        })),
      editando: p.id,
      nombreOriginal: p.nombre,
    });
  }, []);

  const descartar = React.useCallback(() => setEnCurso(null), []);

  const alternar = React.useCallback((e: EslabonEnConstruccion) => {
    setEnCurso((prev) => (prev ? { ...prev, cadena: alternarEslabon(prev.cadena, e) } : prev));
  }, []);

  const quitarUltimo = React.useCallback(() => {
    setEnCurso((prev) => (prev ? { ...prev, cadena: prev.cadena.slice(0, -1) } : prev));
  }, []);

  const mover = React.useCallback((desde: number, hasta: number) => {
    setEnCurso((prev) => (prev ? { ...prev, cadena: moverEslabon(prev.cadena, desde, hasta) } : prev));
  }, []);

  const recargar = React.useCallback(() => setRecarga((n) => n + 1), []);

  const guardar = React.useCallback(
    async (nombre: string) => {
      if (!enCurso) return { ok: false as const, error: "No hay ninguna cadena que guardar." };
      setGuardando(true);
      try {
        const res = await guardarProgresion({
          discipline_code,
          zone_code,
          objective_code,
          progresion_id: enCurso.editando ?? undefined,
          nombre,
          pasos: enCurso.cadena.map((e) => e.workoutId),
        });
        if (!res.ok) return { ok: false as const, error: res.error };
        setEnCurso(null);
        setEncendidaId(res.data.id);
        setRecarga((n) => n + 1);
        return { ok: true as const };
      } finally {
        setGuardando(false);
      }
    },
    [enCurso, discipline_code, zone_code, objective_code],
  );

  const borrar = React.useCallback(async (id: string) => {
    setGuardando(true);
    try {
      const res = await borrarProgresion({ progresion_id: id });
      if (!res.ok) return { ok: false as const, error: res.error };
      setEncendidaId((actual) => (actual === id ? null : actual));
      setEnCurso((prev) => (prev?.editando === id ? null : prev));
      setRecarga((n) => n + 1);
      return { ok: true as const };
    } finally {
      setGuardando(false);
    }
  }, []);

  return {
    lectura,
    encendida,
    encendidaId,
    elegir: setEncendidaId,
    enCurso,
    empezar,
    editar,
    descartar,
    quitarUltimo,
    alternar,
    mover,
    guardar,
    borrar,
    guardando,
    orden,
    huella,
    recargar,
  };
}
