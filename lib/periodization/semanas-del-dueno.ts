/**
 * semanas-del-dueno.ts — LA TEMPORADA CONTINUA, lo puro (23-oct-2026,
 * docs/specs/temporada-continua/propuesta.md). El entrenador ya no crea un
 * «plan» con inicio y fin: el calendario de un dueño (un grupo o un atleta) no
 * empieza ni acaba, y la semana que falta se crea sola al pasar de mes o al
 * poner algo en ella. Por debajo sigue habiendo `periodizations → mesocycles →
 * microcycles` (todo cuelga de `microcycle_id`, NOT NULL): el plan es un
 * CONTENEDOR invisible, uno por dueño y temporada (corte de `temporadaDe`,
 * lib/importacion-tp/temporada.ts — el mismo del corpus: 1-nov).
 *
 * Aquí, sin BD:
 *   · `contenedorDeLaSemana`: a qué contenedor va una semana — el que ya la
 *     tiene; si no, el de esa misma temporada que queda justo antes (se alarga
 *     hacia delante) o justo después (hacia atrás), sin pasar de
 *     `SEMANAS_MAX`; si no, uno nuevo que empieza en esa semana;
 *   · `conSemanasEnBlanco`: el borrador del contenedor con las semanas que
 *     faltan hasta esa, VACÍAS y SIN BLOQUE (un bloque en blanco: sin nombre,
 *     sin horas, todas las casillas en blanco; si el bloque del borde ya es
 *     uno así, crece él);
 *   · `borradorDeContenedorNuevo`: el de un contenedor que nace con una semana.
 *
 * La escritura (un solo camino: `asegurarSemanas`) está en
 * `semanas-del-dueno-escritura.ts`, y escribe con el ÚNICO escritor de
 * bloques (`escribirCambiosDeBloques`). Lo prueba `semanas-del-dueno.test.ts`.
 */

import { lunesDe, SEMANAS_MAX } from "@/lib/grupos/estructura-del-plan";
import { temporadaDe, type Temporada } from "@/lib/importacion-tp/temporada";
import { shiftIso } from "@/lib/periodization/utils";
import { claveNueva, finDelBorrador, type BloqueBorrador, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";

/** Un contenedor (plan) de un dueño, en lo que importa aquí. */
export interface ContenedorDelDueno {
  id: string;
  /** `periodizations.start_date`. */
  inicio: string;
  /** `periodizations.end_date`. */
  fin: string;
}

export type ContenedorDeLaSemana =
  | { tipo: "cubre"; planId: string }
  | { tipo: "alargar"; planId: string }
  | { tipo: "crear"; inicio: string; temporada: Temporada };

/** Semanas de lunes `a` a lunes `b`, las dos incluidas. */
function semanasDeA(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / (7 * 86_400_000)) + 1;
}

/** La temporada de una semana: la de su lunes. */
export function temporadaDeLaSemana(lunes: string): Temporada {
  return temporadaDe(lunesDe(lunes));
}

/** A qué contenedor del dueño va la semana del lunes `lunes`. PURA. */
export function contenedorDeLaSemana(contenedores: readonly ContenedorDelDueno[], fecha: string): ContenedorDeLaSemana {
  const lunes = lunesDe(fecha);
  const cubre = contenedores.find((c) => lunesDe(c.inicio) <= lunes && lunes <= c.fin);
  if (cubre) return { tipo: "cubre", planId: cubre.id };

  const temporada = temporadaDeLaSemana(lunes);
  const antes = contenedores.filter((c) => c.fin < lunes).sort((a, b) => b.fin.localeCompare(a.fin))[0];
  if (antes && temporadaDeLaSemana(lunesDe(antes.fin)).inicio === temporada.inicio && semanasDeA(lunesDe(antes.inicio), lunes) <= SEMANAS_MAX) {
    return { tipo: "alargar", planId: antes.id };
  }
  const despues = contenedores.filter((c) => lunesDe(c.inicio) > lunes).sort((a, b) => a.inicio.localeCompare(b.inicio))[0];
  if (
    despues &&
    temporadaDeLaSemana(lunesDe(despues.inicio)).inicio === temporada.inicio &&
    semanasDeA(lunes, lunesDe(despues.fin)) <= SEMANAS_MAX
  ) {
    return { tipo: "alargar", planId: despues.id };
  }
  return { tipo: "crear", inicio: lunes, temporada };
}

/** ¿Es un bloque «sin bloque»: sin nombre, sin horas, sin patrón ni descarga, todas las casillas en blanco? */
export function esBloqueEnBlanco(b: BloqueBorrador): boolean {
  return (
    b.objetivo == null &&
    b.horas_semana == null &&
    (b.patron ?? null) == null &&
    (b.factor_descarga ?? null) == null &&
    Object.keys(b.tipos ?? {}).length === 0
  );
}

function bloqueEnBlanco(semanas: number): BloqueBorrador {
  return { clave: claveNueva(), id: null, semanas, objetivo: null, horas_semana: null, fase_sugerida: null, tipos: {} };
}

/**
 * El borrador con las semanas que faltan hasta la del `fecha`, vacías y sin
 * bloque. Si ya la tiene, el MISMO objeto (sin cambios). PURA.
 */
export function conSemanasEnBlanco(b: BorradorDelMapa, fecha: string): BorradorDelMapa {
  const lunes = lunesDe(fecha);
  const fin = finDelBorrador(b);
  if (lunes >= b.inicio && lunes <= fin) return b;
  const bloques = [...b.bloques];
  if (lunes > fin) {
    const n = semanasDeA(shiftIso(fin, 1), lunes);
    const u = bloques[bloques.length - 1];
    if (u && esBloqueEnBlanco(u)) bloques[bloques.length - 1] = { ...u, semanas: u.semanas + n };
    else bloques.push(bloqueEnBlanco(n));
    return { ...b, bloques };
  }
  const n = semanasDeA(lunes, shiftIso(b.inicio, -7));
  const p = bloques[0];
  if (p && esBloqueEnBlanco(p)) bloques[0] = { ...p, semanas: p.semanas + n };
  else bloques.unshift(bloqueEnBlanco(n));
  return { ...b, inicio: lunes, bloques };
}

/** El borrador de un contenedor que nace con UNA semana, vacía y sin bloque. PURA. */
export function borradorDeContenedorNuevo(fecha: string): BorradorDelMapa {
  return { inicio: lunesDe(fecha), bloques: [bloqueEnBlanco(1)] };
}

/** El nombre de un contenedor nuevo (no se enseña en la temporada; sí en exportar y en la ficha). */
export function nombreDelContenedor(dueno: string, temporada: Temporada): string {
  return `${dueno} · temporada ${temporada.etiqueta}`.slice(0, 120);
}

/** Los lunes, sin repetir y en orden, de las semanas de esas fechas. PURA. */
export function lunesDeLasFechas(fechas: readonly string[]): string[] {
  return [...new Set(fechas.map((f) => lunesDe(f)))].sort();
}
