/**
 * EL CRUCE DE LA PASADA EN SECO — con lo que un atleta YA tiene (sesiones vivas
 * de Strava e intervals.icu, los umbrales de hoy) y las sesiones hechas que
 * traen sus ficheros, dice qué pasará ANTES de escribir nada:
 *
 *   · cuántas se FUNDEN con una sesión viva (no cuentan dos veces),
 *   · cuántas ENTRAN SOLAS (su representante será la de TrainingPeaks),
 *   · de las que entran solas, cuántas tendrán TSS con los umbrales de HOY y
 *     cuántas no, y por qué (`motivo-sin-tss.ts`),
 *   · por disciplina, la suma de NUESTRO TSS frente al que calculó TrainingPeaks
 *     (solo para mirar: nunca entra en la carga, `TSS_RESPALDO_TP = false`).
 *
 * «Ya estaban» (huella ya guardada) lo cuenta `pasada-en-seco.ts`: esas no
 * llegan aquí.
 *
 * Lo llama `pasadaEnSeco` (que pone el resultado en la tarjeta de cada atleta).
 * Puro: recibe los datos del atleta ya leídos (`cruce-core.ts` los lee).
 *
 * ## Una sola regla de «misma sesión»
 *
 * Aquí NO hay una regla propia: las sesiones vivas se vuelven a poner con la
 * forma que lee `fusion.ts` y se casan con `emparejarTp`, la MISMA función que
 * usa la lectura real (mismo día local, misma familia de deporte, duración a
 * ±10 %, la de duración más cercana, cada viva reclama como mucho una). El
 * cálculo del TSS es `computeTSS` sobre la actividad que `fusionar` saca de una
 * sesión que va sola: lo que hará `backfillTssForAthlete` después.
 *
 * ## Un atleta que aún no existe
 *
 * No tiene sesiones vivas ni umbrales (`umbrales: null`): nada se funde y no
 * hay carga posible hasta que los tenga. Sale `sinUmbrales: true` y la pantalla
 * dice «sin carga hasta que tenga umbrales», nunca un CTL de cero a secas.
 */

import { emparejarTp, entradaTss, fusionar, type GrupoDeFuentes } from "@/lib/actividades/fusion";
import { sportToDiscipline } from "@/lib/strava/discipline";
import { computeTSS, type PhysiologyThresholds } from "@/lib/strava/metrics";
import { columnasDeActividad, filaParaLaFusion } from "./actividad-de-fila";
import type { FilaTp } from "./filas";
import { motivoSinTss } from "./motivo-sin-tss";

/**
 * Una sesión viva (Strava y/o intervals.icu) reducida a lo ÚNICO que mira
 * `emparejarTp`: el día, el deporte y la duración. Es lo que viaja del servidor
 * a la pantalla (decenas de campos por sesión no hacen falta para casar).
 */
export interface VivaDelRango {
  /** `AAAA-MM-DD`, el día local de su comienzo. */
  dia: string;
  /** Su `sport_type` (el de Strava si la tiene; si no, el `type` de intervals.icu). */
  deporte: string | null;
  duracionS: number | null;
  /**
   * ¿Trae potencia de un potenciómetro (Strava con `device_watts`, o
   * intervals.icu con potencia media)? Solo para la pasada de los ficheros de
   * entreno (`pasada-entrenos.ts`): de esas sesiones la curva ya tiene los
   * vatios por Strava o intervals.icu. Opcional: sin el dato, no.
   */
  conPotencia?: boolean;
}

/** Lo que se sabe de un atleta para cruzar. */
export interface DatosDelCruce {
  vivas: readonly VivaDelRango[];
  /** Los umbrales de hoy; `null` = atleta que aún no existe. */
  umbrales: PhysiologyThresholds | null;
}

/**
 * El grupo vivo → la `VivaDelRango`, con la MISMA prioridad que `emparejarTp`
 * (Strava antes que intervals.icu).
 */
export function vivaDeGrupo(g: GrupoDeFuentes): VivaDelRango | null {
  const viva = g.strava ?? g.intervals;
  if (!viva) return null;
  // Strava ESTIMA vatios de una salida sin potenciómetro (`device_watts: false`): esa no cuenta.
  const vatiosIcu = Number(g.intervals?.average_watts ?? 0);
  return {
    dia: viva.start_date_local.slice(0, 10),
    deporte: g.strava?.sport_type ?? g.intervals?.type ?? null,
    duracionS: g.strava?.moving_time_s ?? g.intervals?.moving_time_s ?? null,
    conPotencia:
      g.strava?.device_watts === true ||
      (!!g.intervals && g.intervals.device_watts !== false && Number.isFinite(vatiosIcu) && vatiosIcu > 0),
  };
}

/** Una `VivaDelRango` con la forma de grupo que pide `emparejarTp`. */
export function grupoDeViva(v: VivaDelRango, i: number): GrupoDeFuentes {
  return {
    strava: {
      id: i,
      athlete_id: "viva",
      start_date_local: `${v.dia}T12:00:00+00:00`,
      sport_type: v.deporte,
      moving_time_s: v.duracionS,
    },
    intervals: null,
    tp: null,
  };
}

export type DisciplinaDelCruce = "natacion" | "ciclismo" | "carrera" | "otras";

export interface TssFrenteATp {
  disciplina: DisciplinaDelCruce;
  /** Sesiones que tienen NUESTRO TSS y el de TrainingPeaks (se comparan solo esas). */
  sesiones: number;
  nuestro: number;
  tp: number;
}

export interface CruceDeAtleta {
  /** Sesiones nuevas que se funden con una viva. */
  fundidas: number;
  /** Sesiones nuevas que entran solas. */
  solas: number;
  /** De las que entran solas, las que tendrán NUESTRO TSS con los umbrales de hoy. */
  conTss: number;
  /** De las que entran solas, las que no, agrupadas por motivo (más frecuente primero). */
  sinTss: Array<{ motivo: string; n: number }>;
  /** Atleta sin umbrales (aún no existe): no se calcula carga hasta que los tenga. */
  sinUmbrales: boolean;
  /** Nuestro TSS frente al de TrainingPeaks, por disciplina (solo para mirar). */
  porDisciplina: TssFrenteATp[];
}

export interface SesionNueva {
  fila: FilaTp;
  huella: string;
}

const ORDEN_DISCIPLINAS: DisciplinaDelCruce[] = ["natacion", "ciclismo", "carrera", "otras"];

export function cruzar(nuevas: readonly SesionNueva[], datos: DatosDelCruce): CruceDeAtleta {
  const tp = nuevas.flatMap((n) => {
    if (!n.fila.hecho) return [];
    const columnas = columnasDeActividad({ ...n.fila, hecho: n.fila.hecho });
    return columnas ? [{ huella: n.huella, columnas, fuente: filaParaLaFusion(columnas, { id: n.huella, athleteId: "nuevo" }) }] : [];
  });

  const pareja = emparejarTp(
    datos.vivas.map(grupoDeViva),
    tp.map((t) => t.fuente),
  );

  let fundidas = 0;
  let solas = 0;
  let conTss = 0;
  const motivos = new Map<string, number>();
  const disciplinas = new Map<DisciplinaDelCruce, TssFrenteATp>();

  for (const t of tp) {
    if (pareja.get(t.huella) != null) {
      fundidas++;
      continue;
    }
    solas++;
    if (datos.umbrales === null) continue;

    // Lo que hará `backfillTssForAthlete`: el TSS de la actividad que va sola.
    const entrada = entradaTss(fusionar({ strava: null, intervals: null, tp: t.fuente }));
    const r = computeTSS(entrada, datos.umbrales);
    if (r.tss == null) {
      const motivo = motivoSinTss(entrada, datos.umbrales) ?? "no se puede calcular";
      motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
      continue;
    }
    conTss++;
    if (t.columnas.tss_tp != null) {
      const d: DisciplinaDelCruce = sportToDiscipline(t.columnas.sport_type) ?? "otras";
      const fila = disciplinas.get(d) ?? { disciplina: d, sesiones: 0, nuestro: 0, tp: 0 };
      fila.sesiones++;
      fila.nuestro += r.tss;
      fila.tp += t.columnas.tss_tp;
      disciplinas.set(d, fila);
    }
  }

  return {
    fundidas,
    solas,
    conTss,
    sinTss: [...motivos.entries()]
      .map(([motivo, n]) => ({ motivo, n }))
      .sort((a, b) => b.n - a.n || a.motivo.localeCompare(b.motivo, "es")),
    sinUmbrales: datos.umbrales === null,
    porDisciplina: ORDEN_DISCIPLINAS.flatMap((d) => {
      const f = disciplinas.get(d);
      return f ? [{ ...f, nuestro: Math.round(f.nuestro * 10) / 10, tp: Math.round(f.tp * 10) / 10 }] : [];
    }),
  };
}
