/**
 * desde-trainingpeaks.ts — EL BORRADOR DEL MAPA CON LO LEÍDO DE TRAININGPEAKS:
 * las horas de cada semana leída, la carga de esas semanas y la zona de foco
 * de las casillas en blanco, aplicadas con los GESTOS de siempre
 * (`ponerHorasDeSemana`, `alternarSemana`, `ponerCasilla`). PURO. Nada se
 * escribe: sale un borrador que él revisa y guarda (o deshace) en el mapa.
 *
 * Diseño y SUS decisiones (22-oct-2026): docs/specs/mapa-de-temporada/
 * propuesta.md §6. Lo leído llega de `loLeidoParaElMapa`
 * (lib/corpus/mapa-de-temporada.ts) por la acción del grupo; lo llama el botón
 * del mapa (`components/periodization/mapa-temporada/mapa-de-temporada.tsx`).
 *
 * LAS REGLAS, de sus respuestas:
 *   · HORAS: las del atleta de referencia del núcleo (Gonzalo en Adarraga),
 *     solo en las semanas con lectura. Las demás, como estén.
 *   · CARGA/DESCARGA: en una semana leída, si el mapa la calcula descarga, pasa
 *     a carga a mano (TP la planificó como semana normal). En las semanas SIN
 *     lectura no se toca nada: la descarga «la digo yo más adelante» (no se
 *     mueve la REC del 9-nov). Una semana que ya puso él a mano no se toca.
 *   · CASILLAS: solo las EN BLANCO de natación, bici y carrera, y solo en
 *     bloques con al menos la mitad de sus semanas leídas: la zona de foco por
 *     TIEMPO en zona (`calidadPuesta` + `zonasDominantes`, la misma cuenta que
 *     la casilla «deducida» de lo puesto). La fase no se pone: es suya. Sin
 *     calidad, la casilla se queda en blanco.
 *   · Nunca: la mini semana (se guarda a cada toque), las horas del grupo (las
 *     cambia él), lesiones ni carreras.
 *
 * Cada cambio lleva su PROCEDENCIA: el atleta de referencia y los ids de las
 * sesiones de `corpus_sesiones` que lo prueban.
 */

import type { LoLeidoParaElMapa } from "@/lib/corpus/mapa-de-temporada";
import type { ZoneCode } from "@/lib/library/types";
import {
  DEPORTES_DE_RESISTENCIA_DEL_MAPA,
  alternarSemana,
  estadoDeCasilla,
  finDeBloque,
  inicioDeBloque,
  ponerCasilla,
  ponerHorasDeSemana,
  semanasDelBorrador,
  type BorradorDelMapa,
} from "./borrador";
import { calidadPuesta, zonasDominantes } from "./casilla-deducida";
import { tiposDeSemanaDelBorrador } from "./cambios-de-bloques";
import { claseDeSemana } from "./descargas";
import type { CasillaDeResistencia, DeporteDeResistencia } from "./tipos";

/** Fracción mínima de semanas leídas de un bloque para tocar sus casillas (la mayoría de D9). */
export const SEMANAS_LEIDAS_PARA_CASILLA = 0.5;

export type CambioDesdeTrainingPeaks =
  | { tipo: "horas"; lunes: string; antes: number | null; despues: number; atleta: string; sesiones: string[] }
  | { tipo: "carga"; lunes: string; atleta: string; sesiones: string[] }
  | { tipo: "casilla"; bloque: number; deporte: DeporteDeResistencia; zonas: ZoneCode[]; sesiones: string[] };

export type BorradorDesdeTrainingPeaks =
  | { ok: true; borrador: BorradorDelMapa; cambios: CambioDesdeTrainingPeaks[] }
  | { ok: false; error: string };

export function borradorDesdeTrainingPeaks(
  b: BorradorDelMapa,
  leido: LoLeidoParaElMapa,
  ciclo: number | null,
): BorradorDesdeTrainingPeaks {
  let actual = b;
  const cambios: CambioDesdeTrainingPeaks[] = [];
  const delPlan = new Set(semanasDelBorrador(b).map((s) => s.lunes));
  const leidas = leido.semanas.filter((s) => delPlan.has(s.lunes));
  const tipos = tiposDeSemanaDelBorrador(b, ciclo);

  for (const s of leidas) {
    const antes = actual.horas_a_mano?.[s.lunes] ?? null;
    const r = ponerHorasDeSemana(actual, s.lunes, s.horas);
    if (!r.ok) return r;
    if (r.borrador !== actual) {
      actual = r.borrador;
      cambios.push({ tipo: "horas", lunes: s.lunes, antes, despues: actual.horas_a_mano![s.lunes]!, atleta: s.atleta, sesiones: s.sesiones });
    }
    if (actual.semanas_a_mano?.[s.lunes] == null && claseDeSemana(tipos.get(s.lunes)) === "descarga") {
      const c = alternarSemana(actual, s.lunes, true);
      if (!c.ok) return c;
      actual = c.borrador;
      cambios.push({ tipo: "carga", lunes: s.lunes, atleta: s.atleta, sesiones: s.sesiones });
    }
  }

  const lunesLeidos = new Set(leidas.map((s) => s.lunes));
  for (let i = 0; i < actual.bloques.length; i++) {
    const desde = inicioDeBloque(actual, i);
    const hasta = finDeBloque(actual, i);
    const suyas = semanasDelBorrador(actual).filter((s) => s.bloque === i);
    const leidasDelBloque = suyas.filter((s) => lunesLeidos.has(s.lunes)).length;
    if (suyas.length === 0 || leidasDelBloque / suyas.length < SEMANAS_LEIDAS_PARA_CASILLA) continue;
    for (const d of DEPORTES_DE_RESISTENCIA_DEL_MAPA) {
      const tiposDelBloque = actual.bloques[i]!.tipos;
      if (estadoDeCasilla(tiposDelBloque, d) !== "en_blanco") continue;
      const zonas = zonasDominantes(calidadPuesta(leido.porZona, d, desde, hasta));
      if (zonas.length === 0) continue;
      const previa = (tiposDelBloque[d] ?? {}) as CasillaDeResistencia;
      const r = ponerCasilla(actual, i, d, { ...previa, zona_foco: zonas.length === 1 ? zonas[0]! : zonas });
      if (!r.ok) return r;
      actual = r.borrador;
      cambios.push({
        tipo: "casilla",
        bloque: i,
        deporte: d,
        zonas,
        sesiones: leido.calidad.filter((c) => c.disciplina === d && c.dia >= desde && c.dia <= hasta).map((c) => c.sesion),
      });
    }
  }

  return { ok: true, borrador: actual, cambios };
}
