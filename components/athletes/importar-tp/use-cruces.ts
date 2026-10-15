"use client";

/**
 * LEER EN SEGUNDO PLANO LO QUE CADA ATLETA YA TIENE — el cruce de la pasada en
 * seco necesita, de cada atleta que YA existe y tiene ficheros asignados, sus
 * sesiones de Strava e intervals.icu del rango, las huellas que ya tiene
 * importadas y sus umbrales (`cruceAction`, que solo lee). Si trae ficheros de
 * entreno (.FIT), además sus sesiones de TrainingPeaks del rango y cuáles
 * tienen ya su potencia (`conEntrenos`).
 *
 * Lo usa `importar-tp.tsx`. Guarda lo leído por atleta (con el rango que
 * cubre), pide solo lo que falta o lo que el rango nuevo no cubre, y lo hace en
 * lotes de `ATLETAS_POR_LLAMADA` (cada atleta son varias consultas). Un lote
 * por vuelta del efecto: cuando el lote llega, lo que falta se recalcula y el
 * efecto pide el siguiente.
 *
 * ## Un fallo se dice
 *
 * Si una lectura falla, `error` lleva el motivo y NO se sigue pidiendo hasta
 * que se llame a `reintentar`: la pantalla no puede dar cifras de «lo que se
 * funde» sin saber qué hay en Strava, ni fingir que no hay nada.
 */

import * as React from "react";

import { cruceAction } from "@/app/(app)/athletes/importar/importar-actions";
import type { CruceLeido } from "@/lib/importacion-tp/cruce-core";

/** De qué atleta hace falta el cruce y qué días cubren sus ficheros (`AAAA-MM-DD`). */
export interface NecesidadDeCruce {
  atletaId: string;
  desde: string;
  hasta: string;
  /** Trae ficheros de entreno: hace falta también lo de su potencia. */
  conEntrenos?: boolean;
}

interface EnCache {
  desde: string;
  hasta: string;
  conEntrenos: boolean;
  cruce: CruceLeido;
}

/** Atletas por llamada a `cruceAction` (el servidor admite hasta 50). */
export const ATLETAS_POR_LLAMADA = 20;

export interface Cruces {
  /** Lo leído hasta ahora, por atleta. */
  datos: ReadonlyMap<string, CruceLeido>;
  /** Falta leer a algún atleta y no ha fallado nada. */
  cargando: boolean;
  /** Por qué falló la última lectura; `null` si no ha fallado. */
  error: string | null;
  /** Vuelve a intentar lo que falló. */
  reintentar: () => void;
  /** Olvida todo lo leído y lo vuelve a pedir (tras guardar sesiones: las huellas cambian). */
  olvidar: () => void;
}

export function useCruces(necesidades: readonly NecesidadDeCruce[]): Cruces {
  const [cache, setCache] = React.useState<ReadonlyMap<string, EnCache>>(() => new Map());
  const [error, setError] = React.useState<string | null>(null);

  const faltan = React.useMemo(
    () =>
      necesidades.filter((n) => {
        const c = cache.get(n.atletaId);
        return !c || n.desde < c.desde || n.hasta > c.hasta || (n.conEntrenos === true && !c.conEntrenos);
      }),
    [necesidades, cache],
  );

  React.useEffect(() => {
    if (faltan.length === 0 || error !== null) return;
    let cancelado = false;
    const lote = faltan.slice(0, ATLETAS_POR_LLAMADA);
    // Un rango que cubra a todo el lote.
    const desde = lote.reduce((m, n) => (n.desde < m ? n.desde : m), lote[0].desde);
    const hasta = lote.reduce((m, n) => (n.hasta > m ? n.hasta : m), lote[0].hasta);
    (async () => {
      const ids = lote.map((n) => n.atletaId);
      const conEntrenos = lote.filter((n) => n.conEntrenos).map((n) => n.atletaId);
      let r: Awaited<ReturnType<typeof cruceAction>>;
      try {
        r = conEntrenos.length > 0 ? await cruceAction(ids, desde, hasta, conEntrenos) : await cruceAction(ids, desde, hasta);
      } catch (err) {
        r = {
          ok: false,
          error: `No he podido contactar con el servidor (${err instanceof Error ? err.message : String(err)}).`,
        };
      }
      if (cancelado) return;
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setCache((antes) => {
        const nuevo = new Map(antes);
        // Lo pedido se da por leído (aunque viniera sin ello): volver a pedirlo en bucle no lo arreglaría.
        for (const c of r.atletas) nuevo.set(c.atletaId, { desde, hasta, conEntrenos: conEntrenos.includes(c.atletaId), cruce: c });
        return nuevo;
      });
    })();
    return () => {
      cancelado = true;
    };
  }, [faltan, error]);

  const datos = React.useMemo(() => new Map([...cache].map(([id, c]) => [id, c.cruce])), [cache]);

  return {
    datos,
    cargando: faltan.length > 0 && error === null,
    error,
    reintentar: React.useCallback(() => setError(null), []),
    olvidar: React.useCallback(() => {
      setCache(new Map());
      setError(null);
    }, []),
  };
}
