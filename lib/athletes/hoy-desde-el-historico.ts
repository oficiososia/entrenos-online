/**
 * LOS UMBRALES DE HOY, RELLENADOS DESDE EL HISTÓRICO — la decisión, pura.
 *
 * Un atleta recién importado trae dos años de temporadas calculadas
 * (`athlete_physiology_temporadas`) pero la tarjeta «Umbrales» de hoy
 * (`athlete_thresholds` + `athlete_physiology`) vacía, y la tarjeta de zonas
 * dice «sin umbral ni nivel». Esto decide QUÉ de la temporada más reciente
 * pasa a ser el umbral de hoy:
 *
 *   · Solo lo que hoy está VACÍO. Un umbral de hoy con valor NUNCA se pisa. En
 *     una disciplina «vacío» es que no hay valor ni en `athlete_thresholds`
 *     ni en su espejo del TSS (`athlete_physiology`): un valor en cualquiera
 *     de los dos es del entrenador (o del atleta) y manda.
 *   · Solo la temporada MÁS RECIENTE, y solo sus valores calculados (un `null`
 *     no se rellena con el de una temporada anterior: sería un número viejo).
 *   · Bici: el FTP es un valor en W (las zonas de bici van en vatios y salen
 *     igual sin peso). Con peso se guarda también su W/kg, como dato derivado;
 *     sin peso se guarda solo el FTP en vatios y NO se inventa un peso.
 *   · Cada umbral lleva su origen en la nota de `athlete_thresholds`
 *     («Del histórico 25/26: …») para que el entrenador lo vea y lo corrija; al
 *     guardar a mano desde la tarjeta la nota se reemplaza.
 *
 * Puro. Lo llama `hoy-desde-el-historico-queries.ts`.
 */
import { etiquetaDeTemporada, temporadaDe } from "@/lib/importacion-tp/temporada";
import { deriveCyclingWkg } from "./threshold-sync";
import type { ValoresDeUmbral } from "./umbrales-por-temporada";

export const DISCIPLINA_NATACION = 1;
export const DISCIPLINA_CICLISMO = 2;
export const DISCIPLINA_CARRERA = 3;

/** Una temporada guardada, con lo que el relleno necesita. */
export interface TemporadaParaRellenar {
  desde: string;
  valores: ValoresDeUmbral;
  respaldo: Partial<Record<keyof ValoresDeUmbral, string>>;
}

/** Los umbrales de hoy, tal como están guardados (null = vacío). */
export interface UmbralesDeHoy {
  /** `athlete_thresholds`, por `discipline_id`. */
  fila: ReadonlyMap<number, { paceSeconds: number | null; cyclingDecimal: number | null }>;
  /** `athlete_physiology` (el espejo del TSS y la FC). */
  fisiologia: {
    ftp_watts: number | null;
    css_swim_s_per_100m: number | null;
    threshold_pace_s_per_km: number | null;
    threshold_hr: number | null;
    max_hr: number | null;
  };
  bodyWeightKg: number | null;
}

export type AccionDeRelleno =
  | {
      tipo: "umbral";
      nombre: "natación" | "bici" | "carrera";
      disciplineId: number;
      paceSeconds: number | null;
      cyclingDecimal: number | null;
      watts: number | null;
      notes: string;
    }
  | { tipo: "ftp-solo-vatios"; nombre: "bici"; watts: number }
  | { tipo: "fc"; thresholdHr: number | null; maxHr: number | null };

export interface PlanDeRelleno {
  /** «25/26», o null si no hay temporadas. */
  temporada: string | null;
  acciones: AccionDeRelleno[];
}

const lleno = (v: number | null | undefined): boolean => v != null && v > 0;

function nota(etiqueta: string, respaldo: string | undefined): string {
  return `Del histórico ${etiqueta}${respaldo ? `: ${respaldo}` : ""}`;
}

export function planDeRelleno(temporadas: readonly TemporadaParaRellenar[], hoy: UmbralesDeHoy): PlanDeRelleno {
  if (temporadas.length === 0) return { temporada: null, acciones: [] };
  const t = [...temporadas].sort((a, b) => b.desde.localeCompare(a.desde))[0];
  const etiqueta = etiquetaDeTemporada(t.desde, temporadaDe(t.desde).fin);
  const v = t.valores;
  const acciones: AccionDeRelleno[] = [];

  const natacion = hoy.fila.get(DISCIPLINA_NATACION);
  if (lleno(v.css_swim_s_per_100m) && !lleno(natacion?.paceSeconds) && !lleno(hoy.fisiologia.css_swim_s_per_100m)) {
    acciones.push({
      tipo: "umbral",
      nombre: "natación",
      disciplineId: DISCIPLINA_NATACION,
      paceSeconds: v.css_swim_s_per_100m,
      cyclingDecimal: null,
      watts: null,
      notes: nota(etiqueta, t.respaldo.css_swim_s_per_100m),
    });
  }

  const carrera = hoy.fila.get(DISCIPLINA_CARRERA);
  if (lleno(v.threshold_pace_s_per_km) && !lleno(carrera?.paceSeconds) && !lleno(hoy.fisiologia.threshold_pace_s_per_km)) {
    acciones.push({
      tipo: "umbral",
      nombre: "carrera",
      disciplineId: DISCIPLINA_CARRERA,
      paceSeconds: v.threshold_pace_s_per_km,
      cyclingDecimal: null,
      watts: null,
      notes: nota(etiqueta, t.respaldo.threshold_pace_s_per_km),
    });
  }

  const bici = hoy.fila.get(DISCIPLINA_CICLISMO);
  if (lleno(v.ftp_watts) && !lleno(bici?.cyclingDecimal) && !lleno(hoy.fisiologia.ftp_watts)) {
    const watts = v.ftp_watts as number;
    const wkg = deriveCyclingWkg(watts, hoy.bodyWeightKg);
    if (wkg != null) {
      acciones.push({
        tipo: "umbral",
        nombre: "bici",
        disciplineId: DISCIPLINA_CICLISMO,
        paceSeconds: null,
        cyclingDecimal: wkg,
        watts,
        notes: nota(etiqueta, t.respaldo.ftp_watts),
      });
    } else {
      acciones.push({ tipo: "ftp-solo-vatios", nombre: "bici", watts });
    }
  }

  const thresholdHr = lleno(v.threshold_hr) && !lleno(hoy.fisiologia.threshold_hr) ? v.threshold_hr : null;
  const maxHr = lleno(v.max_hr) && !lleno(hoy.fisiologia.max_hr) ? v.max_hr : null;
  if (thresholdHr != null || maxHr != null) acciones.push({ tipo: "fc", thresholdHr, maxHr });

  return { temporada: etiqueta, acciones };
}
