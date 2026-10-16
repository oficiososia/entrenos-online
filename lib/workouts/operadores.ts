/**
 * LOS OPERADORES — cambiar NÚMEROS de una pieza o de una serie de SU texto,
 * escritos como él los escribe, y nada más.
 *
 * Qué hace: sobre una `SesionLeida` (`lib/workouts/sesion-leida.ts`), cada
 * operador pide a `reescribir` un cambio de números y el lector comprueba que
 * solo ha cambiado eso. Diseño y tabla: `docs/specs/rejilla-derivada/
 * propuesta.md` §2.2. Ninguno toca `r=`/`R=` en metros, material, estilo ni
 * palabras técnicas (lo impide `reescribir`: esos números salen `fijo` o no se
 * localizan), ninguno quita un papel ni funde dos (la forma tiene que salir
 * igual), y ninguno inventa un número: el VALOR nuevo lo elige quien llama
 * —la derivación de un nivel, con su columna y su tabla de salidas
 * (`lib/library/derivar-nivel.ts`), o el escalado de nivel en proporción
 * (`escalado-nivel.ts`, su mecánica (b))—.
 *
 * Quién lo llama: `lib/workouts/escalado-nivel.ts`, `lib/library/derivar/
 * oraculo.ts`, `lib/library/derivar-nivel.ts`.
 *
 * | Operador | Toca | Eje | Suyo |
 * |---|---|---|---|
 * | quitarRep / ponerRep | reps de una pieza | volumen | (a) |
 * | quitarVuelta / ponerVuelta | N de `Nx(…)` | volumen | (a) |
 * | quitarUltimaSerie | la última de ≥3 piezas sueltas | volumen | N7→N6 |
 * | bajarDosis / subirDosis | dosis de una pieza (y su salida) | volumen | (b) |
 * | bajarTodas / subirTodas | dosis de todas, en proporción | volumen | (b) |
 * | trocear / concentrar | n±1 reps, pieza = V/n' | densidad | `2x14’→3x10’` |
 * | abrirSalida / cerrarSalida | la salida de una pieza | densidad | `C/30"→C/45"` |
 * | masRecup / menosRecup | `r=` en tiempo | densidad | bici, carrera |
 */

import type { DisciplineCode } from "./parser";
import { parseWorkoutDescription } from "./parser";
import {
  diferencias,
  leerSesion,
  reescribir,
  volumenDeTrabajo,
  type CambioPedido,
  type PiezaLeida,
  type Reescrito,
  type SesionLeida,
} from "./sesion-leida";
import { summarizeWorkload } from "./progression";
import type { Step } from "./structure";

/* ========================================================================== */
/* El vocabulario                                                               */
/* ========================================================================== */

export type Operador =
  | "quitarRep"
  | "ponerRep"
  | "quitarVuelta"
  | "ponerVuelta"
  | "quitarUltimaSerie"
  | "bajarDosis"
  | "subirDosis"
  | "bajarTodas"
  | "subirTodas"
  | "trocear"
  | "concentrar"
  | "abrirSalida"
  | "cerrarSalida"
  | "masRecup"
  | "menosRecup";

/**
 * La FAMILIA de un operador, que es lo que se cuenta en sus transiciones
 * (P1) y lo que ordena «cuál va en la casilla»:
 * (a) quitar/poner repeticiones o vueltas · (b) bajar/subir dosis ·
 * diagonal (trocear/concentrar) · salida · recuperación · serie (quitar la
 * última).
 */
export type Mecanica = "a" | "b" | "diagonal" | "salida" | "recuperacion" | "serie";

export interface FichaDeOperador {
  eje: "volumen" | "densidad";
  sentido: "facil" | "dificil";
  mecanica: Mecanica;
  /** El que deshace lo que éste hace (bajar ↔ subir). */
  inverso: Operador | null;
}

export const OPERADORES: Readonly<Record<Operador, FichaDeOperador>> = {
  quitarRep: { eje: "volumen", sentido: "facil", mecanica: "a", inverso: "ponerRep" },
  ponerRep: { eje: "volumen", sentido: "dificil", mecanica: "a", inverso: "quitarRep" },
  quitarVuelta: { eje: "volumen", sentido: "facil", mecanica: "a", inverso: "ponerVuelta" },
  ponerVuelta: { eje: "volumen", sentido: "dificil", mecanica: "a", inverso: "quitarVuelta" },
  quitarUltimaSerie: { eje: "volumen", sentido: "facil", mecanica: "serie", inverso: null },
  bajarDosis: { eje: "volumen", sentido: "facil", mecanica: "b", inverso: "subirDosis" },
  subirDosis: { eje: "volumen", sentido: "dificil", mecanica: "b", inverso: "bajarDosis" },
  bajarTodas: { eje: "volumen", sentido: "facil", mecanica: "b", inverso: "subirTodas" },
  subirTodas: { eje: "volumen", sentido: "dificil", mecanica: "b", inverso: "bajarTodas" },
  trocear: { eje: "densidad", sentido: "facil", mecanica: "diagonal", inverso: "concentrar" },
  concentrar: { eje: "densidad", sentido: "dificil", mecanica: "diagonal", inverso: "trocear" },
  abrirSalida: { eje: "densidad", sentido: "facil", mecanica: "salida", inverso: "cerrarSalida" },
  cerrarSalida: { eje: "densidad", sentido: "dificil", mecanica: "salida", inverso: "abrirSalida" },
  masRecup: { eje: "densidad", sentido: "facil", mecanica: "recuperacion", inverso: "menosRecup" },
  menosRecup: { eje: "densidad", sentido: "dificil", mecanica: "recuperacion", inverso: "masRecup" },
};

/** Lo que devuelve un operador: el texto nuevo, ya re-leído y comprobado. */
export interface Aplicado extends Reescrito {
  operador: Operador;
  /** Índice de la pieza tocada (`PiezaLeida.indice`); null en vueltas/serie. */
  pieza: number | null;
}

const con = (operador: Operador, pieza: number | null, r: Reescrito | null): Aplicado | null =>
  r ? { ...r, operador, pieza } : null;

/* ========================================================================== */
/* (a) repeticiones y vueltas                                                   */
/* ========================================================================== */

/** quitarRep / ponerRep: las `Nx` de una pieza pasan a `n`. */
export function cambiarReps(s: SesionLeida, pieza: PiezaLeida, n: number): Aplicado | null {
  if (!pieza.reps || pieza.reps.fijo || !Number.isInteger(n) || n < 1 || n === pieza.repsValor) return null;
  return con(n < pieza.repsValor ? "quitarRep" : "ponerRep", pieza.indice, reescribir(s, [{ numero: pieza.reps, valor: n }]));
}

/**
 * quitarRep / ponerRep en VARIAS piezas a la vez, todas en el mismo sentido:
 * su «(a)» del mismo escalón (`6x50Z6 … + 6x50Z5` → `5x50Z6 … + 5x50Z5`,
 * natación·Z6·mantenimiento N10→N9). Es a la (a) lo que `bajarTodas` a la (b).
 */
export function cambiarRepsDeTodas(s: SesionLeida, nuevas: ReadonlyMap<number, number>): Aplicado | null {
  const cambios: CambioPedido[] = [];
  let sentido = 0;
  for (const [indice, n] of nuevas) {
    const p = s.piezas[indice];
    if (!p || !p.reps || p.reps.fijo || !Number.isInteger(n) || n < 1 || n === p.repsValor) continue;
    const signo = Math.sign(n - p.repsValor);
    if (sentido !== 0 && signo !== sentido) return null;
    sentido = signo;
    if (!cambios.some((c) => c.numero === p.reps)) cambios.push({ numero: p.reps, valor: n });
  }
  if (sentido === 0 || cambios.length < 2) return null;
  return con(sentido < 0 ? "quitarRep" : "ponerRep", null, reescribir(s, cambios));
}

/** quitarVuelta / ponerVuelta: el `N` de `Nx(…)` pasa a `n`. */
export function cambiarVueltas(s: SesionLeida, n: number): Aplicado | null {
  if (!s.vueltas || !Number.isInteger(n) || n < 1 || n === s.vueltas.valor) return null;
  return con(n < s.vueltas.valor ? "quitarVuelta" : "ponerVuelta", null, reescribir(s, [{ numero: s.vueltas, valor: n }]));
}

/* ========================================================================== */
/* (b) dosis                                                                     */
/* ========================================================================== */

/**
 * bajarDosis / subirDosis: la dosis de UNA pieza pasa a `dosis`. Si la pieza
 * lleva salida y la pieza nueva tiene la suya (`salida`), se cambia a la vez:
 * es su «(b) + salida de esa pieza» (`4x100 C/1’45 → 4x75 C/1’30`). La salida
 * la elige quien llama, de SU tabla; aquí no se calcula ninguna.
 */
export function cambiarDosis(
  s: SesionLeida,
  pieza: PiezaLeida,
  dosis: number,
  salida?: number | null,
): Aplicado | null {
  if (!pieza.dosis || !pieza.trabajo || !(dosis > 0) || dosis === pieza.valor) return null;
  const cambios: CambioPedido[] = [{ numero: pieza.dosis, valor: dosis }];
  if (salida != null && pieza.salida && salida !== pieza.salidaValor) cambios.push({ numero: pieza.salida, valor: salida });
  return con(dosis < pieza.valor ? "bajarDosis" : "subirDosis", pieza.indice, reescribir(s, cambios));
}

/** Lo que pide `cambiarDosisDeTodas` para una pieza. */
export interface DosisNueva {
  dosis: number;
  salida?: number | null;
}

/**
 * bajarTodas / subirTodas: varias piezas a la vez, todas en el mismo sentido.
 * La pieza que no aparece en `nuevas` se queda como está (en `bajarTodas`, la
 * que está en el tope de su columna).
 */
export function cambiarDosisDeTodas(s: SesionLeida, nuevas: ReadonlyMap<number, DosisNueva>): Aplicado | null {
  const cambios: CambioPedido[] = [];
  let sentido = 0;
  for (const [indice, n] of nuevas) {
    const p = s.piezas[indice];
    if (!p || !p.dosis || !p.trabajo || !(n.dosis > 0) || n.dosis === p.valor) continue;
    const signo = Math.sign(n.dosis - p.valor);
    if (sentido !== 0 && signo !== sentido) return null; // todas en el mismo sentido
    sentido = signo;
    // Un mismo número puede medir varias piezas (`C/1’` de un grupo): una vez.
    if (!cambios.some((c) => c.numero === p.dosis)) cambios.push({ numero: p.dosis, valor: n.dosis });
    if (n.salida != null && p.salida && n.salida !== p.salidaValor && !cambios.some((c) => c.numero === p.salida)) {
      cambios.push({ numero: p.salida, valor: n.salida });
    }
  }
  if (sentido === 0) return null;
  const tocadas = [...nuevas.keys()].filter((i) => s.piezas[i]?.valor !== nuevas.get(i)!.dosis);
  return con(sentido < 0 ? "bajarTodas" : "subirTodas", tocadas.length === 1 ? tocadas[0]! : null, reescribir(s, cambios));
}

/* ========================================================================== */
/* La diagonal: trocear / concentrar                                            */
/* ========================================================================== */

/**
 * trocear / concentrar: la pieza pasa a `n` repeticiones de `dosis`. Es su
 * `2x14’→3x10’` y la escalera de carrera·Z4·N10 (6x4’→5x5’→4x7’→3x10’). El
 * `n` y la `dosis` los decide quien llama (`ceil_grano(V/n')`).
 */
export function cambiarRepsYDosis(
  s: SesionLeida,
  pieza: PiezaLeida,
  n: number,
  dosis: number,
  salida?: number | null,
): Aplicado | null {
  if (!pieza.reps || !pieza.dosis || !pieza.trabajo || pieza.reps.fijo) return null;
  if (!Number.isInteger(n) || n < 1 || n === pieza.repsValor || !(dosis > 0)) return null;
  const cambios: CambioPedido[] = [{ numero: pieza.reps, valor: n }];
  if (dosis !== pieza.valor) cambios.push({ numero: pieza.dosis, valor: dosis });
  if (salida != null && pieza.salida && salida !== pieza.salidaValor) cambios.push({ numero: pieza.salida, valor: salida });
  return con(n > pieza.repsValor ? "trocear" : "concentrar", pieza.indice, reescribir(s, cambios));
}

/* ========================================================================== */
/* Densidad: salida y recuperación                                              */
/* ========================================================================== */

/** abrirSalida / cerrarSalida: la salida de una pieza pasa a `salida` (la SUYA). */
export function cambiarSalida(s: SesionLeida, pieza: PiezaLeida, salida: number): Aplicado | null {
  if (!pieza.salida || pieza.salidaValor == null || !(salida > 0) || salida === pieza.salidaValor) return null;
  // `reescribir` VUELVE A LEER el texto escrito y exige que la salida releída
  // sea la pedida (si `35"` saliera como `35’`, serían 35 minutos y lo
  // descarta): no hace falta otra comprobación aquí.
  return con(
    salida > pieza.salidaValor ? "abrirSalida" : "cerrarSalida",
    pieza.indice,
    reescribir(s, [{ numero: pieza.salida, valor: salida }]),
  );
}

/**
 * masRecup / menosRecup: la `r=` EN TIEMPO de una pieza pasa a `segundos`.
 * La `r=` en metros y la `R=` no se mueven nunca (§8.2): salen `fijo`.
 */
export function cambiarRecuperacion(s: SesionLeida, pieza: PiezaLeida, segundos: number): Aplicado | null {
  const r = pieza.recuperacion;
  if (!r || r.fijo || r.campo !== "duration_s" || !(segundos > 0) || segundos === r.valor) return null;
  return con(segundos > r.valor ? "masRecup" : "menosRecup", pieza.indice, reescribir(s, [{ numero: r, valor: segundos }]));
}

/* ========================================================================== */
/* quitarUltimaSerie                                                            */
/* ========================================================================== */

/** Separadores de primer nivel (fuera de paréntesis) del texto. */
function separadoresDePrimerNivel(texto: string): number[] {
  const out: number[] = [];
  let prof = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]!;
    if (c === "(") prof++;
    else if (c === ")") prof = Math.max(0, prof - 1);
    else if (prof === 0 && (c === ";" || c === "+")) out.push(i);
  }
  return out;
}

/**
 * quitarUltimaSerie: fuera la ÚLTIMA pieza de una cadena de ≥3 piezas sueltas
 * (`…; 3’PZ6/bajada; 1’all out` → `…; 3’PZ6/bajada`). Es el único operador que
 * borra texto, y por eso el único que se comprueba contra la forma ENTERA: el
 * árbol nuevo tiene que ser el viejo sin su último tramo (pieza y descanso).
 */
export function quitarUltimaSerie(s: SesionLeida): Aplicado | null {
  const sueltas = s.structure.steps.filter((st) => st.type === "interval" || st.type === "ramp");
  if (sueltas.length < 3 || sueltas.length !== s.structure.steps.filter((st) => st.type !== "rest").length) return null;

  const texto = s.texto.replace(/[\s;+]+$/, "");
  const seps = separadoresDePrimerNivel(texto);
  if (seps.length < 2) return null;
  const corte = seps[seps.length - 1]!;
  const final = s.texto.trimEnd().endsWith(";") ? texto.slice(0, corte + 1) : texto.slice(0, corte).trimEnd();

  const p = parseWorkoutDescription(final, s.disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  // Lo esperado: el árbol viejo sin su última pieza ni lo que cuelga detrás.
  const pasos = s.structure.steps;
  let ultima = pasos.length - 1;
  while (ultima >= 0 && pasos[ultima]!.type === "rest") ultima--;
  const esperado: Step[] = pasos.slice(0, ultima);
  const d = diferencias(esperado, p.structure.steps);
  if (typeof d === "string" || d.length > 0) return null;
  const { volumen, unidad } = volumenDeTrabajo(p.structure, s.zonaDeCelda);
  return {
    operador: "quitarUltimaSerie",
    pieza: null,
    texto: final,
    structure: p.structure,
    status: p.status === "parsed" ? "parsed" : "partial",
    volumen,
    unidad,
    repsTotales: summarizeWorkload(p.structure).total_reps,
  };
}

/* ========================================================================== */
/* (b) en proporción — la que usa el escalado de nivel                          */
/* ========================================================================== */

/** Cómo se redondea una dosis en proporción (lo pone quien llama). */
export type Redondeo = (valor: number, unidad: "m" | "s", todas: readonly PiezaLeida[]) => number;

/**
 * La mecánica (b) de su doctrina en proporción —«BAJAR LOS METROS de las
 * series en proporción: 10x400Z4 → 10x300Z4»— sobre un texto sin celda (los
 * calentamientos). TODA pieza de trabajo tiene que poder moverse (si una no se
 * localiza en el texto, o hay una cantidad que el lector no mide, se abandona:
 * bajar unas sí y otras no sería descompensar lo que él escribió) y al menos
 * una tiene que cambiar. Las recuperaciones no se tocan.
 *
 * LA SALIDA (§8.5, su respuesta del 15-oct: «sin salida suya para la
 * distancia nueva, no se ofrece»): una pieza EN SALIDA (`C/1’30`) que cambia
 * de distancia necesita SU salida para la distancia nueva —un 50 al 0,75 es un
 * 25 y no puede seguir saliendo a `C/1’30`—. Quien la sepa la da en
 * `salidaPara`; sin ella (los calentamientos no tienen celda ni tabla) se
 * abandona y quien llama recurre a la (a), que no toca la salida. Nunca se
 * calcula en proporción.
 *
 * `null` = no se puede con garantías: quien llama recurre a la mecánica (a).
 */
export function bajarTodasEnProporcion(
  texto: string,
  factor: number,
  disciplina: DisciplineCode,
  redondeo: Redondeo,
  salidaPara?: (pieza: PiezaLeida, dosis: number) => number | null,
): (Aplicado & { cantidad: number }) | null {
  if (!(factor > 0) || !texto.trim()) return null;
  const s = leerSesion(texto, disciplina);
  if (!s || s.dosisSinMedir) return null;
  const trabajo = s.piezas.filter((p) => p.trabajo);
  if (trabajo.length === 0 || trabajo.some((p) => !p.dosis)) return null;
  const nuevas = new Map<number, DosisNueva>();
  for (const p of trabajo) {
    const dosis = redondeo(p.valor * factor, p.unidad, trabajo);
    if (p.salida && dosis !== p.valor) {
      const salida = salidaPara?.(p, dosis) ?? null;
      if (salida == null) return null;
      nuevas.set(p.indice, { dosis, salida });
    } else nuevas.set(p.indice, { dosis });
  }
  if ([...nuevas].every(([i, n]) => s.piezas[i]!.valor === n.dosis)) return null;
  const r = cambiarDosisDeTodas(s, nuevas);
  if (!r) return null;
  const w = summarizeWorkload(r.structure);
  return { ...r, cantidad: r.unidad === "m" ? w.total_distance_m : w.total_duration_s };
}
