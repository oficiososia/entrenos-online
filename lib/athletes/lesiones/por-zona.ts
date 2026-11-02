/**
 * por-zona.ts — LO QUE LA ZONA LESIONADA QUITA DE UNA SESIÓN SIN QUITAR LA
 * SESIÓN: los ejercicios de fuerza que la cargan, el material de nado que
 * carga el hombro y los bloques continuos más largos que su `tope_bloque`.
 * Su decisión del 2-nov-2026 (encuesta): las cuatro cosas que la adaptación
 * dejaba pasar. PURO: sin BD, sin reloj, sin LLM.
 *
 * Lo llama SOLO `adaptarPorLesion` (`adaptar.ts`), ANTES de su regla: la
 * sesión que entra en la matriz ya va sin lo que la zona no permite, y si la
 * matriz no la toca, sale `reducir` con su texto limpio y su porqué.
 *
 * Prefiere QUITAR a inventar: ningún ejercicio ni material se sustituye por
 * otro. Si de la fuerza no queda ningún ejercicio, `sin_propuesta`.
 *
 * TODO lo de aquí es PARÁMETRO A CALIBRAR por el entrenador
 * (`PARAMETROS_POR_ZONA`): la tabla ejercicio → zonas es una propuesta (SIN
 * RESPALDO), las etapas en que se quitan los ejercicios, las zonas del
 * material y la pausa entre bloques.
 *
 * La lectura de los ejercicios es la de `lib/strength/fuerza-escrita.ts`
 * (`leerFuerzaEscrita`, de solo lectura: la pinta la tarjeta); para un texto
 * que no empieza por su dosis, un ejercicio por línea.
 */

import type { AthleteInjuryRow, EngineConstraints } from "@/lib/athletes/injuries";
import { etapaEnLaFecha, type Etapa } from "@/lib/athletes/lesiones/etapas";
import { leerFuerzaEscrita } from "@/lib/strength/fuerza-escrita";
import { partirEnBloques } from "@/lib/workouts/trasladar-sesion";
import { SWIM_PHRASES, SWIM_VOCAB } from "@/lib/workouts/vocabulario-natacion";

/* -------------------------------------------------------------------------- */
/* Parámetros (A CALIBRAR)                                                     */
/* -------------------------------------------------------------------------- */

type Zona = AthleteInjuryRow["body_zone"];

export const PARAMETROS_POR_ZONA = {
  /**
   * Qué ejercicio carga qué zona. SIN RESPALDO: propuesta a validar con él.
   * Se mira sobre el nombre en minúsculas y sin tildes; el primero que case
   * decide (por eso «curl femoral» va antes que «curl»).
   */
  ejerciciosQueCargan: [
    { re: /curl femoral|nordic|isquio/, zonas: ["isquios"] },
    { re: /sentadilla|squat/, zonas: ["rodilla", "cuadriceps", "cadera", "espalda_lumbar", "tobillo"] },
    { re: /zancada|bulgara|lunge|pasos? profundos?|step|subida al cajon|pistol/, zonas: ["rodilla", "cuadriceps", "cadera", "aductor", "tobillo"] },
    { re: /prensa|extension de (cuadriceps|piernas)/, zonas: ["rodilla", "cuadriceps"] },
    { re: /peso muerto|good morning|buenos dias|swing/, zonas: ["isquios", "espalda_lumbar", "cadera"] },
    { re: /hip thrust|puente/, zonas: ["cadera", "isquios"] },
    { re: /aductor|copenhague|sumo/, zonas: ["aductor"] },
    { re: /gemelo|talones|pantorrilla/, zonas: ["gemelo_soleo", "tobillo", "pie_fascia"] },
    { re: /salto|pliometr|comba|drop jump|cajon/, zonas: ["rodilla", "cuadriceps", "tobillo", "pie_fascia", "gemelo_soleo"] },
    { re: /cargada|arrancada|clean|snatch/, zonas: ["espalda_lumbar", "muneca"] },
    { re: /press (de )?banca|press inclinado|fondos|flexiones/, zonas: ["hombro", "clavicula", "codo", "muneca", "costillas"] },
    { re: /press (de )?hombro|press militar|arnold|overhead|elevaciones? laterales?|pajaro/, zonas: ["hombro", "clavicula", "codo", "muneca", "cuello"] },
    { re: /dominada|jalon|dorsal|remo|pull ?over/, zonas: ["hombro", "clavicula", "codo", "muneca", "espalda_lumbar"] },
    { re: /\bcurl\b|biceps|triceps|press frances/, zonas: ["codo", "muneca"] },
    { re: /encogimiento/, zonas: ["cuello"] },
    { re: /plancha/, zonas: ["hombro", "clavicula", "codo", "muneca", "costillas"] },
    { re: /russian twist|rotacion|giros?\b/, zonas: ["costillas", "espalda_lumbar"] },
  ] as ReadonlyArray<{ re: RegExp; zonas: readonly Zona[] }>,
  /** En qué etapas se quitan los ejercicios que cargan la zona (en la vuelta, se hacen). */
  etapasQueQuitanEjercicios: ["aguda", "controlada"] as readonly Etapa[],
  /** Zonas en las que el nado va SIEMPRE sin el material que carga el hombro (en cualquier etapa que no sea el alta). */
  zonasSinMaterialDeNado: ["hombro", "clavicula"] as readonly Zona[],
  /** Zonas en las que va sin ese material solo si su etapa lo dice (`evitar:palas`, `evitar:pull`…). */
  zonasSinMaterialSiLaEtapaLoDice: ["codo", "muneca"] as readonly Zona[],
  /** El material que carga el hombro (`SWIM_VOCAB.equipment`): palas, pull (BR) y tubo. */
  materialQueCargaElHombro: ["palas", "pull_buoy", "snorkel"] as readonly string[],
  /** La pausa entre bloques al partir un tramo por su `tope_bloque` (segundos). A calibrar. */
  pausaEntreBloquesS: 60,
} as const;

/* -------------------------------------------------------------------------- */
/* Fuerza                                                                      */
/* -------------------------------------------------------------------------- */

const sinTildes = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function cargaLaZona(ejercicio: string, zonas: ReadonlySet<string>): boolean {
  const e = sinTildes(ejercicio);
  const regla = PARAMETROS_POR_ZONA.ejerciciosQueCargan.find((x) => x.re.test(e));
  return !!regla && regla.zonas.some((z) => zonas.has(z));
}

/**
 * Su texto de fuerza sin los ejercicios que cargan esas zonas. `quitados` =
 * los que salen; `texto` null = no queda ninguno.
 */
export function fuerzaSinLaZona(texto: string, zonas: ReadonlySet<string>): { texto: string | null; quitados: string[] } {
  const leida = leerFuerzaEscrita(texto);
  if (leida && leida.ejercicios.length > 0) {
    const quitados = leida.ejercicios.filter((x) => cargaLaZona(x, zonas));
    if (quitados.length === 0) return { texto, quitados };
    const quedan = leida.ejercicios.filter((x) => !quitados.includes(x));
    if (quedan.length === 0) return { texto: null, quitados };
    // La línea de los ejercicios, con los que quedan y su separador.
    const lineas = texto.split(/\r?\n/);
    const i = lineas.findIndex((l) => leida.ejercicios.every((x) => l.includes(x)));
    if (i < 0) return { texto, quitados: [] };
    const linea = lineas[i]!;
    const sep = /[,;·]/.test(linea.slice(linea.indexOf(leida.ejercicios[0]!))) ? ", " : " ";
    lineas[i] = linea.slice(0, linea.indexOf(leida.ejercicios[0]!)) + quedan.join(sep);
    return { texto: lineas.join("\n"), quitados };
  }
  // Un ejercicio por línea (la primera, su cabecera «Fuerza», se queda).
  const [cabecera, ...resto] = texto.split(/\r?\n/);
  const quitados = resto.filter((l) => l.trim() && cargaLaZona(l, zonas)).map((l) => l.trim());
  if (quitados.length === 0) return { texto, quitados };
  const quedan = resto.filter((l) => !(l.trim() && cargaLaZona(l, zonas)));
  if (!quedan.some((l) => l.trim())) return { texto: null, quitados };
  return { texto: [cabecera, ...quedan].join("\n"), quitados };
}

/* -------------------------------------------------------------------------- */
/* Material de nado                                                            */
/* -------------------------------------------------------------------------- */

const SIGLAS_DEL_MATERIAL = Object.entries(SWIM_VOCAB)
  .filter(([, v]) => v.equipment && PARAMETROS_POR_ZONA.materialQueCargaElHombro.includes(v.equipment))
  .map(([k]) => k);
const RE_MATERIAL = new RegExp(`(?<![A-Za-zÀ-ÿ])(?:${SIGLAS_DEL_MATERIAL.join("|")})(?![A-Za-zÀ-ÿ])`, "gi");
const FRASES_DEL_MATERIAL = SWIM_PHRASES.filter((f) => f.equipment.some((x) => PARAMETROS_POR_ZONA.materialQueCargaElHombro.includes(x))).map((f) => new RegExp(f.re.source, "gi"));

/** Su nado sin palas, pull ni tubo (las siglas de `SWIM_VOCAB` y `SWIM_PHRASES`); lo demás, igual. */
export function nadoSinMaterial(texto: string): { texto: string; quitados: string[] } {
  const quitados: string[] = [];
  let t = texto;
  for (const re of [...FRASES_DEL_MATERIAL, RE_MATERIAL]) {
    t = t.replace(re, (m) => {
      quitados.push(m);
      return "";
    });
  }
  if (quitados.length === 0) return { texto, quitados };
  t = t
    .split("\n")
    .map((l) => l.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+$/, ""))
    .join("\n");
  return { texto: t, quitados };
}

/* -------------------------------------------------------------------------- */
/* Lo que la zona quita, antes de la regla                                     */
/* -------------------------------------------------------------------------- */

export interface AjustePorZona {
  /** La sesión, ya limpia. */
  titulo: string;
  /** Lo que se le quitó, en palabras: «sin Sentadillas», «sin palas, pull ni tubo», «en bloques de 8′…». */
  notas: string[];
  /** La lesión de la que sale (la primera que quitó algo). */
  injuryId: string;
  /** No queda nada que hacer (fuerza sin ningún ejercicio, bloques que no sé partir): el porqué. */
  sinPropuesta: string | null;
}

/** Las zonas lesionadas que rigen en esa fecha, con su etapa y lo que dice su etapa. */
function zonasQueRigen(lesiones: readonly AthleteInjuryRow[], cuando: { fecha: string; hoy: string }) {
  return lesiones.flatMap((l) => {
    if (l.status === "historica") return [];
    const st = etapaEnLaFecha({ etapas: l.etapas ?? [], etapa_actual_id: l.etapa_actual_id ?? null }, cuando.fecha, cuando.hoy);
    if (!st || st.etapa === "alta") return [];
    return [{ lesion: l, etapa: st }];
  });
}

const EVITAR_MATERIAL = /palas?|pull|material|tubo/i;

/**
 * Lo que la zona quita de su sesión de texto (fuerza, material de nado y
 * bloques por su `tope_bloque`). `null` = nada. PURA.
 */
export function ajustePorZona(
  s: { disciplina: string; titulo: string | null; workoutId: number | null },
  lesiones: readonly AthleteInjuryRow[],
  c: EngineConstraints,
  cuando: { fecha: string; hoy: string },
): AjustePorZona | null {
  if (s.workoutId != null || !s.titulo?.trim()) return null;
  const rigen = zonasQueRigen(lesiones, cuando);
  let titulo = s.titulo;
  const notas: string[] = [];
  let injuryId: string | null = null;
  const de = (id: string) => (injuryId ??= id);

  // 1 · Fuerza: fuera los ejercicios que cargan la zona en aguda y controlada.
  if (s.disciplina === "gimnasio") {
    const enEtapa = rigen.filter((x) => PARAMETROS_POR_ZONA.etapasQueQuitanEjercicios.includes(x.etapa.etapa));
    const zonas = new Set<string>(enEtapa.map((x) => x.lesion.body_zone));
    if (zonas.size === 0) return null;
    const f = fuerzaSinLaZona(titulo, zonas);
    if (f.quitados.length === 0) return null;
    const id = enEtapa.find((x) => f.quitados.some((q) => cargaLaZona(q, new Set([x.lesion.body_zone]))))!.lesion.id;
    if (f.texto == null) return { titulo, notas: [`sin ${f.quitados.join(", ")}`], injuryId: id, sinPropuesta: "no queda ningún ejercicio que no cargue la zona" };
    return { titulo: f.texto, notas: [`sin ${f.quitados.join(", ")}`], injuryId: id, sinPropuesta: null };
  }

  // 2 · Nado: sin el material que carga el hombro.
  if (s.disciplina === "natacion") {
    const sinMaterial = rigen.find(
      (x) =>
        PARAMETROS_POR_ZONA.zonasSinMaterialDeNado.includes(x.lesion.body_zone) ||
        (PARAMETROS_POR_ZONA.zonasSinMaterialSiLaEtapaLoDice.includes(x.lesion.body_zone) &&
          (x.etapa.restrictions ?? []).some((r) => r.startsWith("evitar:") && EVITAR_MATERIAL.test(r))) ||
        (x.etapa.restrictions ?? []).some((r) => r.startsWith("evitar:") && EVITAR_MATERIAL.test(r)),
    );
    if (sinMaterial) {
      const n = nadoSinMaterial(titulo);
      if (n.quitados.length > 0) {
        titulo = n.texto;
        notas.push("sin palas, pull ni tubo");
        de(sinMaterial.lesion.id);
      }
    }
  }

  // 3 · Bloques continuos: su `tope_bloque` en su disciplina.
  const d = s.disciplina as "natacion" | "ciclismo" | "carrera";
  const topeB = c.continuousBoutCapS.get(d);
  if (topeB != null) {
    const code = [...c.provenance.keys()].find((k) => k === `tope_bloque:${d}:${Math.round(topeB / 60)}`);
    const id = code ? (c.provenance.get(code)?.injuryId ?? null) : null;
    const b = partirEnBloques(titulo, d, topeB, PARAMETROS_POR_ZONA.pausaEntreBloquesS);
    if (id && b === null) {
      return { titulo, notas, injuryId: injuryId ?? id, sinPropuesta: `lleva tramos de más de ${Math.round(topeB / 60)}′ que no sé partir en bloques` };
    }
    if (id && b && b !== titulo) {
      titulo = b;
      notas.push(`en bloques de ${Math.round(topeB / 60)}′ como máximo (pausa de ${Math.round(PARAMETROS_POR_ZONA.pausaEntreBloquesS / 60)}′)`);
      de(id);
    }
  }
  return notas.length > 0 && injuryId ? { titulo, notas, injuryId, sinPropuesta: null } : null;
}
