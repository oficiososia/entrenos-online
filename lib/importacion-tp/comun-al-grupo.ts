/**
 * LO COMÚN DE TRAININGPEAKS → HUECOS DEL PLAN DEL GRUPO — qué sesiones
 * planificadas de TP son «del grupo» y con qué hueco entran. PURO.
 *
 * Decisión del entrenador (22-oct-2026, Adarraga): el plan del grupo lleva lo
 * COMÚN. La referencia es un atleta (Gonzalo) y se compara con otro (Iván):
 *   · misma fecha, mismo tipo y mismo texto en los dos → «comun»;
 *   · la referencia la tiene y el otro no tiene ese tipo ese día → «solo_referencia»
 *     (entra: el otro no la contradice);
 *   · el otro tiene ese tipo ese día con OTRO texto → «difiere»; entra la de
 *     la referencia (la diferencia de Iván es su lesión, que se lleva con la
 *     gestión de lesiones, no como excepción permanente del grupo).
 * Lo que solo tiene el otro se queda en SU calendario (no se devuelve).
 *
 * El texto del hueco es el del entreno Libre (`libreDeSesionPlanificada`,
 * planificadas-al-calendario.ts): «Aplicar» lo lleva a `custom_description`,
 * así que el atleta recibe exactamente lo mismo que si se hubiera importado
 * suelto (y la fuerza, «Fuerza · …», no se toma por fuerza del motor).
 *
 * Lo llama `scripts/huecos-del-grupo-desde-tp.ts`.
 */

import { libreDeSesionPlanificada, type LibreDeTp, type SesionPlanificada } from "./planificadas-al-calendario";

export type CategoriaComun = "comun" | "solo_referencia" | "difiere";

export interface HuecoDeTp {
  fecha: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  /** Disciplina del hueco: la del Libre, y la fuerza como `gimnasio`. */
  disciplina: string;
  titulo: string;
  duracionS: number | null;
  /** Metros planificados en TP (`null` = no los fijó): el hueco los guarda en `distancia_pedida_m`. */
  distanciaM: number | null;
  categoria: CategoriaComun;
  libre: LibreDeTp;
}

/** El día ISO (1 = lunes) de una fecha `YYYY-MM-DD`. PURA. */
export function diaIso(fecha: string): number {
  return ((new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
}

const tipoDe = (s: SesionPlanificada) => (s.tipo ?? "").trim().toLowerCase();

/** Los huecos del grupo que salen de la referencia comparada con el otro. PURA. */
export function huecosComunes(referencia: readonly SesionPlanificada[], otro: readonly SesionPlanificada[]): HuecoDeTp[] {
  const usados = new Set<SesionPlanificada>();
  const out: HuecoDeTp[] = [];
  for (const s of referencia) {
    const r = libreDeSesionPlanificada(s);
    if (!r.ok) continue;
    const delOtro = otro.filter((x) => !usados.has(x) && x.workout_day === s.workout_day && tipoDe(x) === tipoDe(s));
    const igual = delOtro.find((x) => {
      const l = libreDeSesionPlanificada(x);
      return l.ok && l.libre.texto === r.libre.texto;
    });
    let categoria: CategoriaComun;
    if (igual) {
      usados.add(igual);
      categoria = "comun";
    } else if (delOtro.length === 0) categoria = "solo_referencia";
    else categoria = "difiere";
    out.push({
      fecha: s.workout_day,
      dia: diaIso(s.workout_day),
      disciplina: r.libre.clase === "fuerza" ? "gimnasio" : r.libre.clase,
      titulo: r.libre.texto,
      duracionS: r.libre.duracionS,
      distanciaM: r.libre.distanciaM,
      categoria,
      libre: r.libre,
    });
  }
  return out;
}
