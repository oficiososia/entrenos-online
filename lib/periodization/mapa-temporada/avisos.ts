/**
 * avisos.ts — Los AVISOS del mapa de temporada: reglas deterministas, sin IA,
 * sobre la carga y la forma ya calculadas por `mapa-temporada.ts` (que es
 * quien llama a `avisosDelMapa`).
 *
 * Cada regla dice de dónde sale su umbral. Ninguno se define aquí: o es de su
 * fuente única (rampa → `rampCapPerWeek`/`doctrina-carga.ts`; TSB, afinamiento
 * y recuperación → `computeEventWindow`; fuerza → `doctrina-gimnasio.ts`), o es
 * un parámetro del mapa (`parametros.ts`), o es un dato del atleta
 * (`horas_maximas_semana`).
 *
 * Textos: tuteando al entrenador, sin nombres de pantallas ni de botones (este
 * módulo es puro y lo consumirá más de una superficie; la lección está escrita
 * en `proyeccion-atp.ts`, aviso `sin_objetivo`).
 */

import { RAMPA_TOPE_CTL_SEM } from "@/lib/planning/doctrina-carga";
import { GYM_MINIMO_POR_FASE, GYM_SESIONES_POR_FASE } from "@/lib/periodization/doctrina-gimnasio";
import { CTL_UNKNOWN_WARNING_CODE } from "@/lib/periodization/plan-warnings";
import { formatShortDate } from "@/lib/periodization/utils";
import { disciplineLabel } from "@/lib/format";
import type { BloqueCalculado, DiaCarga, VentanaDeCarrera } from "./carga-prevista";
import { DEPORTES_DE_RESISTENCIA, diasEntre, sumarDias } from "./carga-prevista";
import type { ParametrosMapaTemporada } from "./parametros";
import type {
  AvisoMapa,
  BloqueMapa,
  CarreraEnMapa,
  EntradaMapaTemporada,
  SemanaMapa,
} from "./tipos";

/* -------------------------------------------------------------------------- */
/* Formato                                                                     */
/* -------------------------------------------------------------------------- */

function num(n: number, decimales = 0): string {
  const f = 10 ** decimales;
  return String(Math.round(n * f) / f).replace(".", ",");
}

function conSigno(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${r}` : String(r);
}

const fecha = formatShortDate;

function nombreBloque(b: BloqueMapa, indice: number): string {
  return b.nombre ? `«${b.nombre}»` : `el bloque ${indice + 1}`;
}

/** «natación», «natación y carrera», «natación, ciclismo y carrera». */
function listaDeDeportes(ds: string[]): string {
  const n = ds.map((d) => disciplineLabel(d).toLowerCase());
  return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}

function mayuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Agrupa índices consecutivos que cumplen `pred` en tramos [desde, hasta]. */
function tramos<T>(xs: T[], pred: (x: T) => boolean): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let abierto: number | null = null;
  xs.forEach((x, i) => {
    if (pred(x)) {
      if (abierto == null) abierto = i;
    } else if (abierto != null) {
      out.push([abierto, i - 1]);
      abierto = null;
    }
  });
  if (abierto != null) out.push([abierto, xs.length - 1]);
  return out;
}

/* -------------------------------------------------------------------------- */
/* Contexto que reciben las reglas                                            */
/* -------------------------------------------------------------------------- */

export interface ContextoAvisos {
  entrada: EntradaMapaTemporada;
  params: ParametrosMapaTemporada;
  bloquesInvalidos: number[];
  bloques: BloqueCalculado[];
  dias: DiaCarga[];
  semanas: SemanaMapa[];
  carreras: CarreraEnMapa[];
  ventanas: VentanaDeCarrera[];
  ctlConocido: boolean;
  referenciaAsumida: boolean;
  horasReferencia: number;
  fasesSinMezcla: string[];
}

/* -------------------------------------------------------------------------- */
/* Reglas de estructura                                                        */
/* -------------------------------------------------------------------------- */

function avisosDeEstructura(ctx: ContextoAvisos): AvisoMapa[] {
  const out: AvisoMapa[] = [];

  for (const i of ctx.bloquesInvalidos) {
    const b = ctx.entrada.bloques[i]!;
    out.push({
      codigo: "bloque_fechas_invalidas",
      gravedad: "critico",
      desde: b.inicio,
      hasta: b.fin,
      bloque: i,
      texto: `${nombreBloque(b, i)} tiene fechas que no se pueden leer o termina antes de empezar: no entra en el mapa hasta que lo corrijas.`,
    });
  }

  // Solapes: el día lo reclama más de un bloque; gana el que empieza antes.
  for (const [a, z] of tramos(ctx.dias, (d) => d.solapados.length > 0)) {
    const dia = ctx.dias[a]!;
    const gana = ctx.bloques[dia.bloque!]!;
    const pierde = ctx.bloques[dia.solapados[0]!]!;
    out.push({
      codigo: "bloques_solapados",
      gravedad: "critico",
      desde: dia.fecha,
      hasta: ctx.dias[z]!.fecha,
      bloque: pierde.indice,
      texto:
        `${nombreBloque(gana.bloque, gana.indice)} y ${nombreBloque(pierde.bloque, pierde.indice)} se pisan ` +
        `del ${fecha(dia.fecha)} al ${fecha(ctx.dias[z]!.fecha)}. Los bloques comparten límites para todos ` +
        `los deportes: ajusta uno de los dos. Mientras, esos días cuentan como del primero.`,
    });
  }

  for (const [a, z] of tramos(ctx.dias, (d) => d.bloque == null)) {
    const n = z - a + 1;
    out.push({
      codigo: "semanas_sin_bloque",
      gravedad: "aviso",
      desde: ctx.dias[a]!.fecha,
      hasta: ctx.dias[z]!.fecha,
      texto:
        `Del ${fecha(ctx.dias[a]!.fecha)} al ${fecha(ctx.dias[z]!.fecha)} (${n} día${n === 1 ? "" : "s"}) ` +
        `no hay ningún bloque: la carga prevista ahí es cero y la forma cae. Si es descanso, ponle un ` +
        `bloque de transición para que se vea que es a propósito.`,
    });
  }

  for (const b of ctx.bloques) {
    if (Object.keys(b.fases).length > 0) continue;
    out.push({
      codigo: "bloque_sin_deportes",
      gravedad: "info",
      desde: b.bloque.inicio,
      hasta: b.bloque.fin,
      bloque: b.indice,
      texto: `${nombreBloque(b.bloque, b.indice)} no tiene natación, bici ni carrera: su carga prevista es cero.`,
    });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Casillas en blanco o escritas a mano                                        */
/* -------------------------------------------------------------------------- */

/**
 * Lo que el mapa ha supuesto en las casillas: informa, nunca exige. Un bloque
 * o deporte en blanco es una decisión legítima del entrenador («si no lo tiene
 * claro, lo deja en blanco»), así que todo es `info`.
 */
function avisosDeCasillas(ctx: ContextoAvisos): AvisoMapa[] {
  const out: AvisoMapa[] = [];
  const fase = ctx.params.fase_si_en_blanco;

  for (const b of ctx.bloques) {
    const nombre = nombreBloque(b.bloque, b.indice);
    const supuestos = DEPORTES_DE_RESISTENCIA.filter(
      (d) => b.casillas[d].estado !== "no_entra" && b.casillas[d].fase_supuesta,
    );
    if (supuestos.length > 0) {
      const todoEnBlanco =
        DEPORTES_DE_RESISTENCIA.every((d) => b.casillas[d].estado === "en_blanco") &&
        b.gimnasio.estado === "en_blanco";
      out.push({
        codigo: "carga_aproximada_sin_definir",
        gravedad: "info",
        desde: b.bloque.inicio,
        hasta: b.bloque.fin,
        bloque: b.indice,
        texto: todoEnBlanco
          ? `${mayuscula(nombre)} está en blanco: su carga es aproximada, calculada como un bloque de ` +
            `${fase} con sus horas. Cuando lo tengas claro, ponle tipo y la curva será la suya.`
          : `En ${nombre}, ${listaDeDeportes(supuestos)} no ${supuestos.length === 1 ? "tiene" : "tienen"} ` +
            `tipo de bloque: su carga es aproximada, calculada como ${fase}.`,
      });
    }

    for (const d of DEPORTES_DE_RESISTENCIA) {
      const c = b.casillas[d];
      if (c.zona_foco == null || c.carga !== "sin_carga") continue;
      out.push({
        codigo: "zona_foco_sin_carga",
        gravedad: "info",
        desde: b.bloque.inicio,
        hasta: b.bloque.fin,
        bloque: b.indice,
        texto:
          `En ${nombre}, ${listaDeDeportes([d])} lleva ${c.zona_foco} y «sin carga»: su carga se calcula ` +
          `como solo rodajes (${ctx.params.zona_rodaje}); la ${c.zona_foco} queda anotada pero no suma.`,
      });
    }
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Reglas de procedencia (lo que el mapa ha tenido que suponer)                */
/* -------------------------------------------------------------------------- */

function avisosDeProcedencia(ctx: ContextoAvisos): AvisoMapa[] {
  const out: AvisoMapa[] = [];
  const inicio = ctx.dias[0]?.fecha;
  const fin = ctx.dias[ctx.dias.length - 1]?.fecha;
  if (!inicio || !fin) return out;

  const asumidos = ctx.bloques.filter((b) => b.horas_asumidas);
  if (asumidos.length > 0) {
    out.push({
      codigo: "horas_asumidas",
      gravedad: "aviso",
      desde: asumidos[0]!.bloque.inicio,
      hasta: asumidos[asumidos.length - 1]!.bloque.fin,
      texto:
        `Ni ${asumidos.length === 1 ? "este bloque" : `estos ${asumidos.length} bloques`} ni el atleta tienen ` +
        `horas por semana, así que la carga se calcula con ${num(ctx.horasReferencia, 1)} h, el valor prudente ` +
        `para su modalidad. Pon las horas y la curva será la suya.`,
    });
  }

  if (!ctx.ctlConocido) {
    out.push({
      codigo: CTL_UNKNOWN_WARNING_CODE,
      gravedad: "aviso",
      desde: inicio,
      hasta: fin,
      texto:
        `No hay una forma de partida fiable (sin histórico suficiente), así que no se dibuja la forma ` +
        `prevista ni se comprueba la frescura de las carreras. La carga de cada semana sí está calculada.`,
    });
  }

  if (ctx.fasesSinMezcla.length > 0) {
    out.push({
      codigo: "carga_estimada_sin_metodologia",
      gravedad: "info",
      desde: inicio,
      hasta: fin,
      texto:
        `Sin el reparto de zonas de la metodología, la carga en TSS se estima como si todo fuera rodaje ` +
        `aeróbico (IF ${num(ctx.params.if_sin_mezcla, 2)}). Las horas son exactas; la forma es aproximada.`,
    });
  }

  for (const c of ctx.carreras) {
    if (c.dentro_del_mapa) continue;
    out.push({
      codigo: "carrera_fuera_del_mapa",
      gravedad: "info",
      desde: c.carrera.fecha,
      hasta: c.carrera.fin ?? c.carrera.fecha,
      carrera: ctx.entrada.carreras.indexOf(c.carrera),
      texto: `${c.carrera.nombre} (${fecha(c.carrera.fecha)}) cae fuera de tus bloques: no se puede prever cómo llegas.`,
    });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Reglas de carreras                                                          */
/* -------------------------------------------------------------------------- */

function avisosDeCarreras(ctx: ContextoAvisos): AvisoMapa[] {
  const out: AvisoMapa[] = [];

  for (const c of ctx.carreras) {
    const idx = ctx.entrada.carreras.indexOf(c.carrera);
    const { nombre, prioridad } = c.carrera;
    const hasta = c.carrera.fin ?? c.carrera.fecha;

    // Frescura la mañana de la carrera (final de la víspera). Se compara el
    // valor ENTERO que lee el entrenador: un 14,8 que se enseña como «+15» no
    // puede salir «fuera de +15 a +25».
    if (c.rango_tsb && c.tsb_dia != null) {
      const { min, max } = c.rango_tsb;
      const tsb = Math.round(c.tsb_dia);
      if (tsb < min) {
        out.push({
          codigo: "tsb_fuera_de_rango",
          gravedad: prioridad === "A" ? "aviso" : "info",
          desde: c.carrera.fecha,
          hasta,
          carrera: idx,
          texto:
            `Llegas a ${nombre} (${prioridad}, ${fecha(c.carrera.fecha)}) con una frescura prevista de ` +
            `${conSigno(c.tsb_dia)}; para una ${prioridad} la referencia es de ${conSigno(min)} a ${conSigno(max)}. ` +
            `Alarga el afinamiento o suaviza la semana anterior.`,
        });
      } else if (tsb > max) {
        out.push({
          codigo: "tsb_fuera_de_rango",
          gravedad: "info",
          desde: c.carrera.fecha,
          hasta,
          carrera: idx,
          texto:
            `Llegas a ${nombre} (${prioridad}, ${fecha(c.carrera.fecha)}) con una frescura prevista de ` +
            `${conSigno(c.tsb_dia)}, por encima de ${conSigno(max)}: puede que descanses de más y pierdas forma. ` +
            `Valora acortar el afinamiento.`,
        });
      }
    }

    if (prioridad === "A" && c.dias_afinamiento === 0) {
      out.push({
        codigo: "carrera_a_sin_afinamiento",
        gravedad: "aviso",
        desde: c.carrera.fecha,
        hasta,
        carrera: idx,
        texto:
          `${nombre} es una A y la tienes sin afinamiento. La doctrina pide ${c.dias_afinamiento_doctrina} ` +
          `días de volumen recortado antes; si la corres entrenando, quizá es una B o una C.`,
      });
    } else if (prioridad === "A" && c.dias_afinamiento < c.dias_afinamiento_doctrina) {
      out.push({
        codigo: "afinamiento_corto",
        gravedad: "info",
        desde: sumarDias(c.carrera.fecha, -c.dias_afinamiento),
        hasta: c.carrera.fecha,
        carrera: idx,
        texto:
          `${nombre} lleva ${c.dias_afinamiento} día${c.dias_afinamiento === 1 ? "" : "s"} de afinamiento ` +
          `y la doctrina pide ${c.dias_afinamiento_doctrina} para una A de esa distancia.`,
      });
    }
  }

  // Dos carreras de las prioridades que chocan, demasiado juntas para
  // recuperar de la primera y afinar la segunda.
  const chocan = new Set(ctx.params.prioridades_que_chocan);
  const candidatas = ctx.ventanas.filter((v) => chocan.has(v.carrera.prioridad));
  for (let k = 0; k + 1 < candidatas.length; k++) {
    const a = candidatas[k]!;
    const b = candidatas[k + 1]!;
    const entre = diasEntre(a.fin, b.carrera.fecha) - 1; // días libres entre una y otra
    const hacenFalta = a.dias_transicion + b.dias_afinamiento;
    if (entre >= hacenFalta) continue;
    out.push({
      codigo: "carreras_a_demasiado_juntas",
      gravedad: "aviso",
      desde: a.carrera.fecha,
      hasta: b.fin,
      carrera: b.indice,
      texto:
        `Entre ${a.carrera.nombre} (${fecha(a.fin)}) y ${b.carrera.nombre} (${fecha(b.carrera.fecha)}) ` +
        `hay ${Math.max(0, entre)} día${entre === 1 ? "" : "s"} y harían falta ${hacenFalta}: ` +
        `${a.dias_transicion} para recuperar de la primera y ${b.dias_afinamiento} para afinar la segunda. ` +
        `Decide cuál afinas de verdad y baja la otra a B, o asume llegar a una de las dos sin afinar.`,
    });
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Reglas de carga                                                             */
/* -------------------------------------------------------------------------- */

function avisosDeCarga(ctx: ContextoAvisos): AvisoMapa[] {
  const out: AvisoMapa[] = [];

  // Rampa: Δ CTL semanal por encima del tope de `rampCapPerWeek` (el MISMO
  // criterio que obedece el motor y que pinta la Foto, `computeRampSeries`).
  for (const [a, z] of tramos(
    ctx.semanas,
    (s) => s.delta_ctl != null && s.tope_rampa != null && s.delta_ctl > s.tope_rampa,
  )) {
    const tramo = ctx.semanas.slice(a, z + 1);
    const peor = tramo.reduce((m, s) => ((s.delta_ctl ?? 0) > (m.delta_ctl ?? 0) ? s : m), tramo[0]!);
    const n = tramo.length;
    out.push({
      codigo: "rampa_ctl_excesiva",
      gravedad: (peor.delta_ctl ?? 0) > RAMPA_TOPE_CTL_SEM ? "critico" : "aviso",
      desde: tramo[0]!.inicio,
      hasta: sumarDias(tramo[n - 1]!.inicio, 6),
      texto:
        `${n === 1 ? "La semana" : `Las ${n} semanas`} del ${fecha(tramo[0]!.inicio)} ` +
        `${n === 1 ? "sube" : "suben"} la forma más de lo seguro: hasta ${num(peor.delta_ctl ?? 0, 1)} de CTL ` +
        `en una semana con un tope de ${num(peor.tope_rampa ?? 0, 1)} para su nivel. ` +
        `Reparte la subida en más semanas o baja las horas de ese tramo.`,
    });
  }

  // Horas por encima del máximo del atleta.
  const max = ctx.entrada.horas_maximas_semana;
  if (max != null && Number.isFinite(max) && max > 0) {
    for (const [a, z] of tramos(ctx.semanas, (s) => s.horas_total > max + 1e-6)) {
      const tramo = ctx.semanas.slice(a, z + 1);
      const pico = Math.max(...tramo.map((s) => s.horas_total));
      out.push({
        codigo: "horas_sobre_maximo",
        gravedad: "aviso",
        desde: tramo[0]!.inicio,
        hasta: sumarDias(tramo[tramo.length - 1]!.inicio, 6),
        texto:
          `Del ${fecha(tramo[0]!.inicio)} al ${fecha(sumarDias(tramo[tramo.length - 1]!.inicio, 6))} ` +
          `la semana más cargada sale de ${num(pico, 1)} h y el máximo del atleta es ${num(max, 1)} h: ` +
          `ese bloque no le cabe.`,
      });
    }
  }

  // Fuerza: bloque con algún deporte en base y la fuerza QUITADA (`null`). Si
  // la casilla de fuerza está en blanco, o la base es supuesta, no se avisa:
  // el entrenador aún no lo ha decidido y no se le exige.
  if (ctx.entrada.incluye_gimnasio !== false) {
    for (const b of ctx.bloques) {
      if (b.gimnasio.estado !== "no_entra") continue;
      const baseElegida = DEPORTES_DE_RESISTENCIA.some(
        (d) => !b.casillas[d].fase_supuesta && b.fases[d] === "base",
      );
      if (!baseElegida) continue;
      out.push({
        codigo: "fuerza_sin_bloque_en_base",
        gravedad: "aviso",
        desde: b.bloque.inicio,
        hasta: b.bloque.fin,
        bloque: b.indice,
        texto:
          `${nombreBloque(b.bloque, b.indice)} es de base y no lleva fuerza. Tu doctrina de gimnasio pide ` +
          `hasta ${GYM_SESIONES_POR_FASE.base} sesiones por semana en base y nunca menos de ` +
          `${GYM_MINIMO_POR_FASE.base}: es la fase que construye la fuerza del resto de la temporada.`,
      });
    }
  }

  return out;
}

/* -------------------------------------------------------------------------- */
/* Entrada                                                                     */
/* -------------------------------------------------------------------------- */

const ORDEN = { critico: 0, aviso: 1, info: 2 } as const;

/** Todas las reglas, ordenadas por gravedad y luego por fecha. */
export function avisosDelMapa(ctx: ContextoAvisos): AvisoMapa[] {
  return [
    ...avisosDeEstructura(ctx),
    ...avisosDeCasillas(ctx),
    ...avisosDeProcedencia(ctx),
    ...avisosDeCarreras(ctx),
    ...avisosDeCarga(ctx),
  ].sort((a, b) => ORDEN[a.gravedad] - ORDEN[b.gravedad] || a.desde.localeCompare(b.desde));
}
