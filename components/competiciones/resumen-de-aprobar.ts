/**
 * LO QUE FIRMA EL ENTRENADOR AL APROBAR (juicio de calidad 29-nov, backlog #9): el
 * diálogo enseñaba «Validador 10 de 10» —que comprueba la FORMA del texto— y no las
 * cifras ni los avisos. Aquí, puro, las cifras clave de la versión (la salida, el
 * ritmo y el tiempo, los hidratos por hora, las tomas, la cafeína) y sus avisos
 * activos con su rótulo. Lo pinta `HojaDeAprobar` (`revision.tsx`); con algún
 * aviso, «Aprobar» espera a que marque «Lo he visto».
 */
import { fmtHoraDelDiaD } from "@/lib/preparacion-carrera/dia-d";
import { fmtRango, fmtRangoDeRitmo, fmtReloj } from "@/lib/preparacion-carrera/informe";
import type { CifrasDelInforme, FotoDeLaCarrera } from "@/lib/preparacion-carrera/modelo";
import type { PlanDelInforme } from "@/lib/preparacion-carrera/plan";
import { fmtEntre } from "@/lib/preparacion-carrera/rango";
import { numeroDeTomas } from "@/lib/preparacion-carrera/tomas";

import { AVISO, AVISO_DE_LAS_TOMAS, MOTIVO_DEL_RITMO } from "./etiquetas";

export interface CifraQueFirma {
  dato: string;
  valor: string;
}

/** Las cifras que firma, en el orden en que se leen el día D. Sin dato, la fila dice por qué. */
export function cifrasQueFirma(plan: PlanDelInforme, cifras: Pick<CifrasDelInforme, "dia_d">, carrera: Pick<FotoDeLaCarrera, "hora_salida"> | null): CifraQueFirma[] {
  const fuera: CifraQueFirma[] = [];
  const salida = cifras.dia_d?.filas.find((f) => f.clave === "salida") ?? null;
  fuera.push({ dato: "Su salida", valor: salida ? fmtHoraDelDiaD(salida) : (carrera?.hora_salida ?? "sin hora") });
  const tramo = plan.ritmo.tramos[0];
  fuera.push({ dato: "Ritmo", valor: tramo ? fmtRangoDeRitmo(tramo.s_km) : plan.ritmo.motivo ? MOTIVO_DEL_RITMO[plan.ritmo.motivo] : "—" });
  if (plan.ritmo.tiempo_s) fuera.push({ dato: "Tiempo final", valor: fmtEntre(fmtReloj(plan.ritmo.tiempo_s.rapido), fmtReloj(plan.ritmo.tiempo_s.lento)) });
  fuera.push({ dato: "Hidratos", valor: plan.hidratos.g_h ? fmtRango(plan.hidratos.por_tramo?.bici ?? plan.hidratos.g_h, "g/h") : "sin banda" });
  const tomas = plan.tomas;
  const n = numeroDeTomas(tomas);
  if (tomas && n > 0) {
    const g = tomas.tramos.reduce((s, t) => s + t.tomas.reduce((x, m) => x + m.g, 0), 0);
    const gh = tomas.tramos.map((t) => `${t.conseguido_g_h} g/h`).join(" · ");
    fuera.push({ dato: "Tomas", valor: `${n} ${n === 1 ? "toma" : "tomas"} · ${g} g · ${gh}` });
  } else {
    fuera.push({ dato: "Tomas", valor: "sin tomas" });
  }
  const enCarrera = tomas?.cafeina.total_mg ?? 0;
  const antes = plan.cafeina.aplica ? (plan.cafeina.antes_mg_max ?? plan.cafeina.mg_max_toma) : 0;
  fuera.push({
    dato: "Cafeína",
    valor: !plan.cafeina.aplica && enCarrera === 0 ? "ninguna" : [`${enCarrera} mg en carrera`, antes > 0 ? `hasta ${antes} mg antes` : null].filter(Boolean).join(" · "),
  });
  return fuera;
}

/** Los avisos activos de la versión, con su rótulo (los del plan y los de las tomas). */
export function avisosQueFirma(plan: PlanDelInforme | null, cifras: Pick<CifrasDelInforme, "avisos">): string[] {
  const delPlan = (cifras.avisos ?? []).map((a) => AVISO[a as keyof typeof AVISO] ?? a);
  const deLasTomas = (plan?.tomas?.avisos ?? []).map((a) => AVISO_DE_LAS_TOMAS[a] ?? a);
  return [...new Set([...delPlan, ...deLasTomas])];
}
