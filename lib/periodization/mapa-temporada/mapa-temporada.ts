/**
 * mapa-temporada.ts — EL MAPA DE TEMPORADA, sin pantalla y sin BD: de los
 * bloques que el entrenador elige a mano (mismos límites para todos los
 * deportes, una CASILLA por deporte en cada bloque: fase, zona de foco, «sin
 * carga» y nota, todo opcional y todo en blanco si aún no lo sabe — ver
 * `TiposDeBloque`) y sus carreras, a la carga
 * diaria y semanal prevista, la forma prevista (CTL/ATL/TSB) y los avisos por
 * reglas. Sin IA: «números calculados con reglas; la IA solo comenta si se lo
 * pides» (boceto aprobado por el entrenador, 14-oct-2026).
 *
 * QUIÉN LO LLAMA: la pantalla del mapa de temporada, cuando exista (se
 * construirá al entrar el modelo de carreras compartidas). Ese llamante lee de
 * BD lo que aquí entra ya resuelto:
 *   · `horas_semana_referencia` ← `horasDelAtleta` (horas-del-bloque.ts);
 *   · `ciclo_semanas_de_carga`  ← `resolverCicloDeRecuperacion` / `fetchCicloDeRecuperacion`;
 *   · `ctl_inicial`             ← `ctlAnclaDeHoy` (ctl-de-hoy.ts);
 *   · `mezclas_de_zonas`        ← `methodology_zone_templates` de su banda;
 *   · `carreras`                ← el modelo de carreras, adaptado a `CarreraMapa`.
 *
 * QUÉ REUSA (y no copia): la recursión del CTL/ATL (`projectDailyPmc` en
 * coach-metrics.ts, sobre `doctrina-carga.ts`), el ancla (`resolveStartCtl`),
 * el tope de rampa (`computeRampSeries` → `rampCapPerWeek`), la ventana de cada
 * carrera (`computeEventWindow`), la ondulación de las semanas
 * (`mesocycleWeekPlan`), el volumen y el reparto por fase
 * (`phaseVolumeFactor`/`timeShareFor`) y el TSS desde horas
 * (`computeZoneWeightedTss`). Lo único propio son las reglas de `avisos.ts`,
 * la lectura de las casillas (`casillas.ts`) y los parámetros de
 * `parametros.ts`.
 *
 * Diferencia con la proyección ATP (`lib/planning/proyeccion-atp.ts`): aquella
 * contesta «¿cuánto tengo que entrenar para llegar a X?» (cálculo inverso);
 * esta contesta «con estos bloques, ¿cómo llego a cada carrera?» (cálculo
 * directo). Son las dos preguntas del ATP de TrainingPeaks y comparten
 * doctrina, no código duplicado.
 */

import { computeRampSeries, projectDailyPmc, resolveStartCtl } from "@/lib/periodization/coach-metrics";
import { getISOWeekStart, parseDate, formatDate } from "@/lib/periodization/utils";
import type { WeeklyPmcPoint } from "@/lib/periodization/coach-metrics";
import { avisosDelMapa } from "./avisos";
import {
  DEPORTES_DE_RESISTENCIA,
  bloqueValido,
  calcularBloques,
  cargaPrevista,
  diasEntre,
  ventanasDeCarreras,
} from "./carga-prevista";
import { resolverParametros } from "./parametros";
import type {
  CarreraEnMapa,
  DeporteDeResistencia,
  DiaMapa,
  EntradaMapaTemporada,
  MapaTemporada,
  SemanaMapa,
} from "./tipos";

export type * from "./tipos";
export { PARAMETROS_MAPA_POR_DEFECTO, type ParametrosMapaTemporada } from "./parametros";

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function ceros(): Record<DeporteDeResistencia, number> {
  return { natacion: 0, ciclismo: 0, carrera: 0 };
}

export function calcularMapaTemporada(entrada: EntradaMapaTemporada): MapaTemporada {
  const params = resolverParametros(entrada.parametros);
  const bloquesInvalidos = entrada.bloques
    .map((b, i) => (bloqueValido(b) ? -1 : i))
    .filter((i) => i >= 0);
  const { bloques, horasReferencia, referenciaAsumida } = calcularBloques(entrada, params);
  const ventanas = ventanasDeCarreras(entrada);
  const carga = cargaPrevista(entrada, bloques, ventanas, params);

  /* ── Forma: solo con un ancla que `resolveStartCtl` acepte ─────────────── */
  const ancla = resolveStartCtl(entrada.ctl_inicial);
  const ctlConocido = ancla.known;
  const atl0 =
    entrada.atl_inicial != null && Number.isFinite(entrada.atl_inicial) ? entrada.atl_inicial : null;
  const pmc: WeeklyPmcPoint[] | null =
    ancla.known && carga
      ? projectDailyPmc(
          ancla.ctl,
          atl0,
          carga.dias.map((d) => DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.tss[k], 0)),
        )
      : null;
  const arranque: WeeklyPmcPoint | null = ancla.known
    ? { ctl: ancla.ctl, atl: atl0 ?? ancla.ctl, tsb: ancla.ctl - (atl0 ?? ancla.ctl) }
    : null;

  /* ── Días ──────────────────────────────────────────────────────────────── */
  const dias: DiaMapa[] = (carga?.dias ?? []).map((d, i) => {
    const tss = DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.tss[k], 0);
    const p = pmc?.[i] ?? null;
    return {
      fecha: d.fecha,
      bloque: d.bloque == null ? null : bloques[d.bloque]!.indice,
      tss: r1(tss),
      tss_por_deporte: {
        natacion: r1(d.tss.natacion),
        ciclismo: r1(d.tss.ciclismo),
        carrera: r1(d.tss.carrera),
      },
      modificador: d.modificador,
      ctl: p ? r1(p.ctl) : null,
      atl: p ? r1(p.atl) : null,
      tsb: p ? r1(p.tsb) : null,
    };
  });

  /* ── Semanas ISO (lunes) ───────────────────────────────────────────────── */
  const semanas: SemanaMapa[] = [];
  const finDeSemana: Array<WeeklyPmcPoint | null> = [];
  if (carga) {
    const porLunes = new Map<string, number[]>();
    carga.dias.forEach((d, i) => {
      const lunes = formatDate(getISOWeekStart(parseDate(d.fecha)));
      const arr = porLunes.get(lunes) ?? [];
      arr.push(i);
      porLunes.set(lunes, arr);
    });
    for (const [lunes, idx] of porLunes) {
      const horas = ceros();
      let tss = 0;
      for (const i of idx) {
        for (const k of DEPORTES_DE_RESISTENCIA) {
          horas[k] += carga.dias[i]!.horas[k];
          tss += carga.dias[i]!.tss[k];
        }
      }
      const primero = carga.dias[idx[0]!]!;
      const kb = primero.bloque;
      const tipos_de_semana: SemanaMapa["tipos_de_semana"] = {};
      if (kb != null) {
        const b = bloques[kb]!;
        const semanaDelBloque = Math.floor(diasEntre(b.bloque.inicio, primero.fecha) / 7);
        for (const k of DEPORTES_DE_RESISTENCIA) {
          const plan = b.planes[k];
          if (plan && plan.length > 0) tipos_de_semana[k] = plan[Math.min(semanaDelBloque, plan.length - 1)]!.type;
        }
      }
      const ultimo = pmc ? pmc[idx[idx.length - 1]!]! : null;
      finDeSemana.push(ultimo);
      semanas.push({
        inicio: lunes,
        bloque: kb == null ? null : bloques[kb]!.indice,
        horas: { natacion: r2(horas.natacion), ciclismo: r2(horas.ciclismo), carrera: r2(horas.carrera) },
        horas_total: r2(horas.natacion + horas.ciclismo + horas.carrera),
        tss: Math.round(tss),
        tipos_de_semana,
        tipo_gimnasio: kb == null ? null : bloques[kb]!.gimnasio.fase,
        ctl: ultimo ? r1(ultimo.ctl) : null,
        atl: ultimo ? r1(ultimo.atl) : null,
        tsb: ultimo ? r1(ultimo.tsb) : null,
        delta_ctl: null,
        tope_rampa: null,
      });
    }
  }

  // Rampa semanal con el MISMO criterio de la Foto: `computeRampSeries` sobre
  // [ancla, fin de semana 1, fin de semana 2, …].
  if (arranque && finDeSemana.every((p) => p != null)) {
    const serie = computeRampSeries(
      [arranque, ...(finDeSemana as WeeklyPmcPoint[])],
      entrada.disciplina_rampa ?? "triathlon",
    ).slice(1);
    serie.forEach((r, i) => {
      semanas[i]!.delta_ctl = r.deltaCtl == null ? null : r1(r.deltaCtl);
      semanas[i]!.tope_rampa = r1(r.capCtl);
    });
  }

  /* ── Carreras ──────────────────────────────────────────────────────────── */
  const carreras: CarreraEnMapa[] = ventanas.map((v) => {
    const dentro =
      carga != null && carga.inicio <= v.carrera.fecha && v.carrera.fecha <= carga.fin;
    let manana: WeeklyPmcPoint | null = null;
    if (dentro && pmc && carga) {
      const i = diasEntre(carga.inicio, v.carrera.fecha);
      manana = i === 0 ? arranque : pmc[i - 1] ?? null;
    }
    const rangoPisado = params.rango_tsb_por_prioridad[v.carrera.prioridad];
    return {
      carrera: v.carrera,
      dias_afinamiento: v.dias_afinamiento,
      origen_afinamiento: v.origen_afinamiento,
      dias_afinamiento_doctrina: v.ventana.taper_days,
      dias_transicion: v.dias_transicion,
      origen_transicion: v.origen_transicion,
      rango_tsb: rangoPisado !== undefined ? rangoPisado : v.ventana.target_tsb,
      tsb_dia: manana ? r1(manana.tsb) : null,
      ctl_dia: manana ? r1(manana.ctl) : null,
      dentro_del_mapa: dentro,
    };
  });

  const avisos = avisosDelMapa({
    entrada,
    params,
    bloquesInvalidos,
    bloques,
    dias: carga?.dias ?? [],
    semanas,
    carreras,
    ventanas,
    ctlConocido,
    referenciaAsumida,
    horasReferencia,
    fasesSinMezcla: [...(carga?.fasesSinMezcla ?? [])],
  });

  return {
    inicio: carga?.inicio ?? null,
    fin: carga?.fin ?? null,
    bloques: bloques.map((b) => ({
      indice: b.indice,
      nombre: b.bloque.nombre ?? null,
      inicio: b.bloque.inicio,
      fin: b.bloque.fin,
      casillas: b.casillas,
      gimnasio: b.gimnasio,
    })),
    dias,
    semanas,
    carreras,
    avisos,
    procedencia: {
      horas_referencia: bloques.some((b) => b.horas_asumidas) ? "asumidas" : "entrada",
      horas_referencia_usadas: horasReferencia,
      ctl_inicial: ctlConocido ? "conocido" : "desconocido",
      fases_sin_mezcla: [...(carga?.fasesSinMezcla ?? [])],
    },
  };
}
