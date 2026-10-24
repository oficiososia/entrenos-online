/**
 * dolor.ts — LO QUE HACE LA APP DEL ENTRENADOR CON EL DOLOR QUE APUNTA EL
 * ATLETA (propuesta gestion-de-lesiones §7.2, decisiones 9b y 10b). PURO.
 *
 * El atleta apunta en su app (`injury_reports`, migración 20261024130000) el
 * dolor 0-10 de cada sesión y, al día siguiente, si se ha levantado «como
 * siempre». Aquí se decide qué le llega al ENTRENADOR:
 *
 *  · un AVISO cuando el dolor supera el umbral que rige (el de la etapa si lo
 *    puso; si no, el de su tejido: hueso 0, tendón 5 — `umbralDeDolor`,
 *    etapas.ts) o cuando la mañana siguiente NO es como siempre;
 *  · con la regla de retroceso de FASTR (R2, opinión experta, A CALIBRAR) que
 *    toca según cuántas veces ha pasado ya en esta etapa: 1.ª → un día de
 *    descanso y repetir el último paso sin dolor; 2.ª → tres días de descanso
 *    o cruzado; 3.ª y siguientes → otros tres días y bajar dos pasos.
 *
 * NUNCA cambia la etapa (§7.2): solo avisa. Sin umbral (músculo, articulación
 * u otro sin decir) el dolor no avisa solo: lo dice la mañana siguiente.
 *
 * Lo lee `lib/athletes/lesiones/banner-de-lesion.ts` (el banner de la ficha) y
 * lo pinta `components/athletes/banner-de-lesion.tsx`.
 */

import { zonaYLado, type AthleteInjuryRow } from "@/lib/athletes/injuries";
import { TEJIDO_LABEL, etapaEnLaFecha, inicioDe, umbralDeDolor } from "@/lib/athletes/lesiones/etapas";

/** Una fila de `injury_reports` tal como la lee el entrenador. */
export interface ReporteDeDolor {
  id: string;
  injury_id: string | null;
  assignment_id: string | null;
  fecha: string;
  tipo: "sesion" | "manana_siguiente";
  dolor: number | null;
  como_siempre: boolean | null;
  visto_en: string | null;
}

export const COLUMNAS_DE_REPORTE = "id, injury_id, assignment_id, fecha, tipo, dolor, como_siempre, visto_en";

/** La regla de retroceso de FASTR (R2), por la vez que pasa en la etapa. A CALIBRAR. */
export const RETROCESO_FASTR = [
  "un día de descanso y repetir el último paso sin dolor",
  "tres días de descanso o cruzado",
  "otros tres días y bajar dos pasos",
] as const;

export interface AvisoDeDolor {
  reporteId: string;
  injuryId: string;
  fecha: string;
  /** «Dolor 4/10 · rodilla derecho · umbral 0 (hueso)» / «Esta mañana no como siempre · rodilla derecho». */
  texto: string;
  /** «Según la regla de retroceso: un día de descanso y repetir el último paso sin dolor». */
  retroceso: string;
  /** Cuántas veces ha pasado en esta etapa (1-based). */
  vez: number;
}

function supera(r: ReporteDeDolor, umbral: number | null): boolean {
  if (r.tipo === "manana_siguiente") return r.como_siempre === false;
  return umbral != null && r.dolor != null && r.dolor > umbral;
}

/**
 * Los avisos de dolor SIN VER de sus lesiones (los ya vistos cuentan para la
 * vez, pero no se enseñan). PURA.
 */
export function avisosDeDolor(
  reportes: readonly ReporteDeDolor[],
  lesiones: readonly AthleteInjuryRow[],
  hoy: string,
): AvisoDeDolor[] {
  const out: AvisoDeDolor[] = [];
  for (const l of lesiones) {
    if (l.status === "historica") continue;
    const suyos = reportes.filter((r) => r.injury_id === l.id).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id.localeCompare(b.id));
    let vezEnEtapa = new Map<string, number>();
    for (const r of suyos) {
      const etapa = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, r.fecha, hoy);
      if (!etapa) continue;
      const desde = inicioDe(etapa);
      if (desde && r.fecha < desde) continue;
      const umbral = umbralDeDolor(l.tejido ?? null, etapa.umbral_dolor);
      if (!supera(r, umbral)) continue;
      const vez = (vezEnEtapa.get(etapa.id) ?? 0) + 1;
      vezEnEtapa.set(etapa.id, vez);
      if (r.visto_en) continue;
      const zona = zonaYLado(l);
      const deDonde = etapa.umbral_dolor != null ? "de la etapa" : l.tejido ? TEJIDO_LABEL[l.tejido].toLowerCase() : "";
      const texto =
        r.tipo === "sesion"
          ? `Dolor ${r.dolor}/10 · ${zona} · umbral ${umbral}${deDonde ? ` (${deDonde})` : ""}`
          : `Esta mañana no como siempre · ${zona}`;
      out.push({
        reporteId: r.id,
        injuryId: l.id,
        fecha: r.fecha,
        texto,
        retroceso: `Según la regla de retroceso: ${RETROCESO_FASTR[Math.min(vez, RETROCESO_FASTR.length) - 1]}`,
        vez,
      });
    }
    vezEnEtapa = new Map();
  }
  return out.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.reporteId.localeCompare(b.reporteId));
}
