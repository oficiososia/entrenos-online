/**
 * sugeridor-por-lesion.ts — EL «＋» DEL DÍA CON UNA LESIÓN (gestión de
 * lesiones L3, propuesta §4.2). PURO.
 *
 * Después de que el sugeridor haya elegido lo suyo (y su peldaño, con el
 * criterio único), cada sugerencia pasa por `adaptarLasSesiones` con la etapa
 * prevista para ESE día:
 *  · la que la lesión cambia NO desaparece sin decirlo: baja al final con la
 *    etiqueta «por lesión» y su porqué (`porLesion.prohibida`). Si él la pone
 *    igual, se le avisa; nunca se le bloquea (él manda);
 *  · lo que la lesión propone en su lugar (un entreno SUYO a su nivel: la
 *    sustitución, el tope o el peldaño de su escalera de vuelta) sube ARRIBA de
 *    su disciplina con la etiqueta «por lesión», y al ponerlo queda registrado
 *    en `injury_adjustments` para «Devolver» al alta.
 * Sin propuesta (no hay entreno suyo que valga), solo baja la prohibida.
 *
 * Lo llama `sugerirParaElHueco` (sugeridor-de-huecos.ts) cuando el contexto
 * trae `lesion` (lo carga `cargarContextoDelHueco` en el plan de un atleta).
 */

import { adaptarLasSesiones, type EntradaDeAdaptarSesiones, type FotoDeSesion, type LineaPorLesion } from "@/lib/athletes/lesiones/por-lesion";
import type { DisciplinaSugerible, Sugerencia, SugerenciasPorDisciplina, SesionPuesta } from "./sugeridor-de-huecos";
import type { CatalogBlockRow } from "./resolve-catalog-workout";

/** Lo que una sugerencia lleva de la lesión. */
export interface SugerenciaPorLesion {
  porque: string;
  /** true = la lesión la cambia (va al final); false = es lo que propone la lesión (va arriba). */
  prohibida: boolean;
  /** Para registrar el ajuste al ponerla (solo las propuestas). */
  registro: {
    injuryId: string;
    stageId: string;
    accion: "sustituir" | "reducir" | "vuelta";
    antes: FotoDeSesion;
  } | null;
}

const A_SUGERIBLE: Record<string, DisciplinaSugerible> = { natacion: "natacion", carrera: "carrera", ciclismo: "ciclismo", gimnasio: "fuerza" };

export interface EntradaDelHuecoPorLesion {
  fecha: string;
  estaSemana: readonly SesionPuesta[];
  index: readonly CatalogBlockRow[];
  nivelNPorId: ReadonlyMap<number, number>;
  lesion: Omit<EntradaDeAdaptarSesiones, "sesiones" | "yaPuesto">;
}

/** Las sugerencias del «＋» con la lesión encajada. PURA. */
export function sugerenciasConLesion(
  porDisciplina: readonly SugerenciasPorDisciplina[],
  e: EntradaDelHuecoPorLesion,
): SugerenciasPorDisciplina[] {
  const bloque = new Map(e.index.map((r) => [r.workoutId, r] as const));
  const todas = porDisciplina.flatMap((d) => d.sugerencias);
  // Cada sugerencia es una ALTERNATIVA para el mismo hueco: se adapta sola,
  // contra lo que ya hay esa semana (no contra las otras sugerencias).
  const yaPuesto = e.estaSemana.map((x) => ({ fecha: x.fecha, disciplina: x.disciplina, zona: x.zona }));
  const lineas = new Map<string, LineaPorLesion>();
  for (const s of todas) {
    const r = adaptarLasSesiones({
      ...e.lesion,
      sesiones: [
        {
          clave: s.clave,
          fecha: e.fecha,
          disciplina: s.disciplina === "fuerza" ? "gimnasio" : s.disciplina,
          zona: s.zona,
          tipo: s.disciplina === "fuerza" ? "gym" : null,
          duracionS: s.workoutId != null ? (bloque.get(s.workoutId)?.targetDurationS ?? null) : null,
          workoutId: s.workoutId,
          titulo: s.titulo,
          peldano: s.peldano?.a ?? null,
        },
      ],
      yaPuesto,
    }).get(s.clave);
    if (r) lineas.set(s.clave, r);
  }
  if (lineas.size === 0) return [...porDisciplina];

  const arriba = new Map<DisciplinaSugerible, Sugerencia[]>();
  const marcadas = new Map<string, Sugerencia>();
  for (const s of todas) {
    const l = lineas.get(s.clave);
    if (!l) continue;
    marcadas.set(s.clave, {
      ...s,
      etiquetas: [{ texto: "por lesión", aviso: true }, ...s.etiquetas],
      porLesion: { porque: l.ajuste.porque, prohibida: true, registro: null },
    });
    const a = l.ajuste;
    if (a.accion !== "sustituir" && a.accion !== "reducir" && a.accion !== "vuelta") continue;
    const destino = A_SUGERIBLE[a.por.disciplina];
    // Una sesión de texto libre recortada no es un entreno que sugerir.
    if (!destino || a.por.workoutId == null) continue;
    const b = bloque.get(a.por.workoutId);
    const propuesta: Sugerencia = {
      clave: `${s.clave}:lesion`,
      disciplina: destino,
      regla: s.regla,
      etiquetas: [{ texto: "por lesión", aviso: false }],
      puntos: s.puntos,
      workoutId: a.por.workoutId,
      copiarDe: null,
      familia: b?.familyId ?? null,
      zona: a.por.zona ?? b?.zoneCode ?? null,
      nivel: b ? (e.nivelNPorId.get(b.levelId) ?? null) : null,
      peldano: a.accion === "vuelta" ? { de: null, a: a.peldano.numero, total: a.peldano.total } : null,
      titulo: a.por.titulo,
      porLesion: {
        porque: a.porque,
        prohibida: false,
        registro: {
          injuryId: a.lesion.injuryId,
          stageId: a.lesion.stageId,
          accion: a.accion,
          antes: { fecha: e.fecha, ...l.original },
        },
      },
    };
    const lista = arriba.get(destino) ?? [];
    if (!lista.some((x) => x.workoutId === propuesta.workoutId)) lista.push(propuesta);
    arriba.set(destino, lista);
  }

  const disciplinas = porDisciplina.map((d) => d.disciplina);
  for (const d of arriba.keys()) if (!disciplinas.includes(d)) disciplinas.push(d);
  return disciplinas.map((disciplina) => {
    const d = porDisciplina.find((x) => x.disciplina === disciplina);
    const propias = (d?.sugerencias ?? []).map((s) => marcadas.get(s.clave) ?? s);
    const nuevas = (arriba.get(disciplina) ?? []).filter((n) => !propias.some((s) => s.workoutId === n.workoutId && !s.porLesion));
    return {
      disciplina,
      sugerencias: [...nuevas, ...propias.filter((s) => !s.porLesion), ...propias.filter((s) => s.porLesion)],
      nota: d?.nota ?? null,
    };
  });
}
