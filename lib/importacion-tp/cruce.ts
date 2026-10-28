/**
 * EL CRUCE DE LA PASADA EN SECO — con lo que un atleta YA tiene (sesiones vivas
 * de intervals.icu, los umbrales de hoy) y las sesiones hechas que
 * traen sus ficheros, dice qué pasará ANTES de escribir nada:
 *
 *   · cuántas se FUNDEN con una sesión viva (no cuentan dos veces),
 *   · cuántas ENTRAN SOLAS (su representante será la de TrainingPeaks),
 *   · de las que entran solas, cuántas tendrán TSS con los umbrales de HOY y
 *     cuántas no, y por qué (`lib/actividades/motivo-sin-tss.ts`),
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
 * ## Un atleta sin umbrales (aún no existe, o existe y no tiene ninguno)
 *
 * Sin umbrales hoy (`umbrales: null`, o los cinco a `null`) sale
 * `sinUmbrales: true`. Pero al terminar la importación SE CALCULAN los de cada
 * temporada del histórico (`calcularUmbralesDelImportadoAction`, la MISMA
 * función que el botón «Calcular» de la ficha: `umbralesPorTemporada`), así que
 * la pasada los PREVÉ con esa misma función sobre las sesiones que entran y
 * cuenta el TSS con ellos (`conPrevistos: true`). Es una previsión por lo bajo:
 * el CSV no trae streams ni la potencia de los .FIT, así que el FTP (y con él el
 * TSS de la bici) sale de menos que el real; y el sexo no se conoce. Nunca un
 * CTL de cero a secas.
 */

import { emparejarTp, entradaTss, fusionar, type Actividad, type GrupoDeFuentes } from "@/lib/actividades/fusion";
import { umbralesPorTemporada, type UmbralesDeTemporada } from "@/lib/athletes/umbrales-por-temporada";
import { sportToDiscipline } from "@/lib/actividades/discipline";
import { computeTSS, type PhysiologyThresholds } from "@/lib/actividades/metrics";
import { columnasDeActividad, filaParaLaFusion } from "./actividad-de-fila";
import type { FilaTp } from "./filas";
import { motivoSinTss } from "@/lib/actividades/motivo-sin-tss";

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
   * vatios por intervals.icu. Opcional: sin el dato, no.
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
 * Una actividad YA leída (`leerActividades`) → la `VivaDelRango`, con lo que
 * mira `emparejarTp`. Solo las que tienen fila viva (intervals.icu): una que
 * solo está en TrainingPeaks no es «lo que ya tiene vivo». Lo medido de una
 * actividad con fila viva sale de esa fila (`TP_RELLENA_MEDIDO`), así que el
 * día, el deporte y la duración son los que verá la lectura real.
 */
export function vivaDeActividad(a: Actividad): VivaDelRango | null {
  if (!a.intervals_id) return null;
  // Vatios ESTIMADOS (`device_watts: false`) no cuentan como potenciómetro.
  const vatios = Number(a.average_watts ?? 0);
  return {
    dia: a.start_date_local.slice(0, 10),
    deporte: a.sport_type ?? null,
    duracionS: a.moving_time_s ?? null,
    conPotencia: a.device_watts !== false && Number.isFinite(vatios) && vatios > 0,
  };
}

/** Una `VivaDelRango` con la forma de grupo que pide `emparejarTp`. */
export function grupoDeViva(v: VivaDelRango, i: number): GrupoDeFuentes {
  return {
    intervals: {
      id: `viva-${i}`,
      athlete_id: "viva",
      start_date_local: `${v.dia}T12:00:00+00:00`,
      type: v.deporte,
      moving_time_s: v.duracionS,
    },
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
  /** Hoy no tiene umbrales (aún no existe, o existe sin ninguno). */
  sinUmbrales: boolean;
  /**
   * `conTss`/`sinTss` están contados con los umbrales de cada temporada que se
   * CALCULARÁN al terminar (solo con `sinUmbrales`), no con los de hoy.
   */
  conPrevistos: boolean;
  /** Cuántas temporadas tendrán umbrales previstos (0 si no se prevén). */
  temporadasPrevistas: number;
  /** Nuestro TSS frente al de TrainingPeaks, por disciplina (solo para mirar). */
  porDisciplina: TssFrenteATp[];
}

export interface SesionNueva {
  fila: FilaTp;
  huella: string;
}

const ORDEN_DISCIPLINAS: DisciplinaDelCruce[] = ["natacion", "ciclismo", "carrera", "otras"];

const SIN_UMBRALES: PhysiologyThresholds = {
  ftpWatts: null,
  thresholdHr: null,
  maxHr: null,
  thresholdPaceSPerKm: null,
  cssSwimSPer100m: null,
};

/** ¿Ningún umbral hoy? (atleta que aún no existe, o que existe con los cinco vacíos). */
export function sinNingunUmbral(u: PhysiologyThresholds | null): boolean {
  return u === null || Object.values(u).every((v) => v == null);
}

/** Los umbrales de `dia` con la temporada prevista que lo cubra encima, valor a valor (como `conLaTemporada`). */
function conLaPrevista(base: PhysiologyThresholds, previstas: readonly UmbralesDeTemporada[], dia: string): PhysiologyThresholds {
  const t = previstas.find((x) => x.desde <= dia && dia <= x.hasta);
  if (!t) return base;
  const v = t.valores;
  return {
    ftpWatts: v.ftp_watts ?? base.ftpWatts,
    thresholdHr: v.threshold_hr ?? base.thresholdHr,
    maxHr: v.max_hr ?? base.maxHr,
    thresholdPaceSPerKm: v.threshold_pace_s_per_km ?? base.thresholdPaceSPerKm,
    cssSwimSPer100m: v.css_swim_s_per_100m ?? base.cssSwimSPer100m,
  };
}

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

  // Sin umbrales hoy: los de cada temporada que se calcularán al terminar (la misma función que el botón).
  const sinUmbrales = sinNingunUmbral(datos.umbrales);
  const previstas: UmbralesDeTemporada[] | null =
    sinUmbrales && tp.length > 0
      ? umbralesPorTemporada({
          actividades: tp.map((t) => fusionar({ intervals: null, tp: t.fuente })),
          ifTp: new Map(
            tp.flatMap((t) =>
              t.columnas.if_tp != null && sportToDiscipline(t.columnas.sport_type) === "natacion" ? [[t.huella, t.columnas.if_tp] as const] : [],
            ),
          ),
          sexo: null,
        })
      : null;
  const base = datos.umbrales ?? SIN_UMBRALES;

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

    // Lo que hará `backfillTssForAthlete`: el TSS de la actividad que va sola.
    const entrada = entradaTss(fusionar({ intervals: null, tp: t.fuente }));
    const umbrales = previstas ? conLaPrevista(base, previstas, t.columnas.workout_day) : base;
    const r = computeTSS(entrada, umbrales);
    if (r.tss == null) {
      const motivo = motivoSinTss(entrada, umbrales) ?? "no se puede calcular";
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
    sinUmbrales,
    conPrevistos: previstas !== null,
    temporadasPrevistas: previstas?.length ?? 0,
    porDisciplina: ORDEN_DISCIPLINAS.flatMap((d) => {
      const f = disciplinas.get(d);
      return f ? [{ ...f, nuestro: Math.round(f.nuestro * 10) / 10, tp: Math.round(f.tp * 10) / 10 }] : [];
    }),
  };
}
