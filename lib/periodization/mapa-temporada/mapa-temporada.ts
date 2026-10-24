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
 *   · `ancla` y `ctl_inicial`   ← `formaDeHoy` (ctl-de-hoy.ts);
 *   · `carga_colocada`          ← lo puesto al atleta en cualquier plan (`cargaColocada`, carga-del-plan.ts);
 *   · `estimacion_previa`       ← la estimación del plan que cubra los días entre hoy y el mapa;
 *   · `mezclas_de_zonas`        ← `methodology_zone_templates` de su banda;
 *   · `carreras`                ← el modelo de carreras, adaptado a `CarreraMapa`.
 *
 * QUÉ REUSA (y no copia): la forma prevista (`formaPrevista`,
 * lib/actividades/metrics.ts, sobre `doctrina-carga.ts`) con la carga del plan
 * (`cargaDiariaDelPlan`: lo puesto más la estimación de aquí para lo que falta), el ancla
 * (`resolveStartCtl`),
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

import { computeRampSeries, resolveStartCtl } from "@/lib/periodization/coach-metrics";
import { cargaDiariaDelPlan, esEstimada, type EstimacionDelDia, type FuenteDeCarga } from "@/lib/periodization/carga-del-plan";
import { getISOWeekStart, parseDate, formatDate } from "@/lib/periodization/utils";
import { formaPrevista, type AnclaDeForma, type PuntoDeForma } from "@/lib/actividades/metrics";
import { avisosDelMapa } from "./avisos";
import {
  DEPORTES_DE_RESISTENCIA,
  bloqueValido,
  calcularBloques,
  cargaPrevista,
  diasEntre,
  sumarDias,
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

function lunesDe(iso: string): string {
  return formatDate(getISOWeekStart(parseDate(iso)));
}

/**
 * El ancla con la que se proyecta, si `resolveStartCtl` la acepta: la de la
 * entrada (`ancla`, con su día; `null` = no hay). Solo si la entrada ni la
 * trae (un cálculo suelto, sin atleta: `entradaDelMapa` siempre la pone), el
 * `ctl_inicial` vale como CTL de la víspera del mapa con ATL = CTL.
 */
function anclaDelMapa(entrada: EntradaMapaTemporada, inicio: string | null): AnclaDeForma | null {
  if (entrada.ancla !== undefined) {
    const a = entrada.ancla;
    return a && resolveStartCtl(a.ctl).known && Number.isFinite(a.atl) ? a : null;
  }
  const ctl = resolveStartCtl(entrada.ctl_inicial);
  if (!ctl.known || inicio == null) return null;
  return { fecha: sumarDias(lunesDe(inicio), -1), ctl: ctl.ctl, atl: ctl.ctl };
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
  const ancla = anclaDelMapa(entrada, carga?.inicio ?? null);
  const ctlConocido = ancla != null;
  // La carga con la que se proyecta (`cargaDiariaDelPlan`): por semana ISO, lo
  // puesto más la estimación de los bloques para las horas que faltan. Empieza
  // el día después del ancla si el mapa empieza más tarde: los días de en medio
  // cuentan (lo puesto en cualquier plan y la estimación del plan que los
  // cubra, `estimacion_previa`; si nada, descanso supuesto).
  const primerLunes = carga ? lunesDe(carga.inicio) : null;
  const ultimoDomingo = carga ? sumarDias(lunesDe(carga.fin), 6) : null;
  const desdeLaCarga =
    primerLunes && ancla && sumarDias(ancla.fecha, 1) < primerLunes ? sumarDias(ancla.fecha, 1) : primerLunes;
  const estimacion = new Map<string, EstimacionDelDia>(Object.entries(entrada.estimacion_previa ?? {}));
  for (const d of carga?.dias ?? []) {
    estimacion.set(d.fecha, {
      tss: DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.tss[k], 0),
      horas: DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.horas[k], 0),
    });
  }
  const delPlan =
    carga && desdeLaCarga && primerLunes && ultimoDomingo
      ? cargaDiariaDelPlan({ colocada: entrada.carga_colocada, estimacion, desde: desdeLaCarga, hasta: ultimoDomingo })
      : null;
  // ¿Algo de lo de antes del primer lunes es estimado o supuesto? Entonces la
  // primera semana, que arranca de ahí, lleva «≈» aunque ella sea toda sesiones.
  const previaEstimada =
    delPlan != null && primerLunes != null && [...delPlan.semanas].some(([lunes, s]) => lunes < primerLunes && esEstimada(s.fuente));
  // La forma de la víspera del primer lunes al último domingo, proyectada
  // desde el DÍA DEL ANCLA (nunca desde el borde del mapa).
  const forma = new Map<string, PuntoDeForma>();
  if (ancla && delPlan && primerLunes && ultimoDomingo) {
    for (const p of formaPrevista(ancla, delPlan.porDia, sumarDias(primerLunes, -1), ultimoDomingo)) {
      forma.set(p.fecha, p);
    }
  }

  /* ── Días ──────────────────────────────────────────────────────────────── */
  const dias: DiaMapa[] = (carga?.dias ?? []).map((d) => {
    const tss = DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.tss[k], 0);
    const p = forma.get(d.fecha) ?? null;
    return {
      fecha: d.fecha,
      bloque: d.bloque == null ? null : bloques[d.bloque]!.indice,
      tss: r1(tss),
      tss_por_deporte: {
        natacion: r1(d.tss.natacion),
        ciclismo: r1(d.tss.ciclismo),
        carrera: r1(d.tss.carrera),
      },
      horas: DEPORTES_DE_RESISTENCIA.reduce((s, k) => s + d.horas[k], 0),
      modificador: d.modificador,
      ctl: p ? r1(p.ctl) : null,
      atl: p ? r1(p.atl) : null,
      tsb: p ? r1(p.tsb) : null,
    };
  });

  /* ── Semanas ISO (lunes) ───────────────────────────────────────────────── */
  const semanas: SemanaMapa[] = [];
  if (carga) {
    const porLunes = new Map<string, number[]>();
    carga.dias.forEach((d, i) => {
      const lunes = lunesDe(d.fecha);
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
      const factor_horas: NonNullable<SemanaMapa["factor_horas"]> = {};
      const factor_larga: NonNullable<SemanaMapa["factor_larga"]> = {};
      if (kb != null) {
        const b = bloques[kb]!;
        const semanaDelBloque = Math.floor(diasEntre(b.bloque.inicio, primero.fecha) / 7);
        for (const k of DEPORTES_DE_RESISTENCIA) {
          const plan = b.planes[k];
          if (plan && plan.length > 0) {
            const wp = plan[Math.min(semanaDelBloque, plan.length - 1)]!;
            tipos_de_semana[k] = wp.type;
            factor_horas[k] = wp.hoursFactor;
            factor_larga[k] = wp.factorLarga;
          }
        }
      }
      // La semana se lee en su DOMINGO; la rampa, contra el domingo anterior,
      // con el tope de la Foto (`computeRampSeries`).
      const domingo = forma.get(sumarDias(lunes, 6)) ?? null;
      const previo = forma.get(sumarDias(lunes, -1)) ?? null;
      const rampa =
        domingo && previo ? computeRampSeries([previo, domingo], entrada.disciplina_rampa ?? "triathlon")[1]! : null;
      const deLaCarga = delPlan?.semanas.get(lunes);
      const fuente: FuenteDeCarga =
        lunes === primerLunes && previaEstimada && deLaCarga?.fuente === "sesiones" ? "mixta" : (deLaCarga?.fuente ?? "estimación");
      semanas.push({
        inicio: lunes,
        bloque: kb == null ? null : bloques[kb]!.indice,
        horas: { natacion: r2(horas.natacion), ciclismo: r2(horas.ciclismo), carrera: r2(horas.carrera) },
        horas_total: r2(horas.natacion + horas.ciclismo + horas.carrera),
        tss: Math.round(tss),
        tipos_de_semana,
        factor_horas,
        factor_larga,
        tipo_gimnasio: kb == null ? null : bloques[kb]!.gimnasio.fase,
        fuente_carga: fuente,
        tss_forma: Math.round(deLaCarga?.tss ?? 0),
        ctl: domingo ? r1(domingo.ctl) : null,
        atl: domingo ? r1(domingo.atl) : null,
        tsb: domingo ? r1(domingo.tsb) : null,
        origen_forma: domingo?.origen ?? null,
        delta_ctl: rampa?.deltaCtl == null ? null : r1(rampa.deltaCtl),
        tope_rampa: rampa ? r1(rampa.capCtl) : null,
      });
    }
  }

  /* ── Carreras ──────────────────────────────────────────────────────────── */
  const carreras: CarreraEnMapa[] = ventanas.map((v) => {
    const dentro =
      carga != null && carga.inicio <= v.carrera.fecha && v.carrera.fecha <= carga.fin;
    // La mañana de la carrera: el final de la víspera.
    const manana = dentro ? (forma.get(sumarDias(v.carrera.fecha, -1)) ?? null) : null;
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
    distancia_referencia: entrada.distancia_referencia,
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
    carga_forma: Object.fromEntries(delPlan?.porDia ?? []),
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
