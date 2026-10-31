/**
 * swim-pro-bucle-formato.ts — el FORMATO único del fichero ciego del bucle de
 * swim-pro (`swim-pro-bucle.ts`). Vuelta 2 (30-oct-2026): en la vuelta 1 el
 * juez distinguía el origen por la forma — las de «Pide un entreno» salían de
 * `stringifyStructure` con « + », «R=», «CR» y prosa («— foco: …», «· Escalera
 * …»), las suyas venían de TP aplanadas en una sola línea y las de swim-pro en
 * su notación línea a línea. Aquí las tres acaban igual: UNA LÍNEA POR BLOQUE,
 * en su notación («8x100/10" Z1», «6x100/30" 50Z6-50Z1», «2x» … «-----»).
 *
 * Lo que NO se toca es el contenido: metros, zonas, descansos, material y sus
 * piezas. Lo que se quita es forma: los « + », «CR» (el estilo por defecto, que
 * él no escribe), y la prosa del generador (de una nota solo queda PROG/DESC si
 * lo decía, y el nombre del ejercicio de técnica si es corto).
 *
 * Solo lo usa el arnés del bucle. Puro: sin BD ni LLM.
 */

import type { Step, WorkoutStructure } from "@/lib/workouts/structure";

const SEPARADOR = "-----";
const FIN_DE_LINEA = /\r?\n/;

/**
 * Los metros por la CABEZA de cada línea («8x50/10"…» = 400, «200/20"…» = 200,
 * «175Z1» = 175), con el «Nx» suelto multiplicando hasta el «-----». Es como
 * cuenta él: el lector (`metrosDeLaLinea`) lee mal parte de su TP aplanado
 * («2x200/20" 100Z1 100. 5CL…» le da 600, no 400). PURA.
 */
export function metrosPorCabeza(texto: string): number {
  let total = 0;
  let k = 1;
  for (const l of texto.split(FIN_DE_LINEA).map((x) => x.trim()).filter(Boolean)) {
    if (/^-{3,}$/.test(l)) {
      k = 1;
      continue;
    }
    const mult = /^(\d+)[xX]$/.exec(l);
    if (mult) {
      k = Number(mult[1]);
      continue;
    }
    const serie = /^(\d+)[xX](\d{2,4})(?!\d)/.exec(l);
    if (serie) {
      total += k * Number(serie[1]) * Number(serie[2]);
      continue;
    }
    const trozo = /^(\d{2,4})(?!\d)/.exec(l);
    if (trozo) total += k * Number(trozo[1]);
  }
  return total;
}

/* ─── Lo generado (estructura) → su notación ────────────────────────────── */

function segundos(total: number): string {
  const s = Math.round(total);
  const min = Math.floor(s / 60);
  const sec = s % 60;
  if (min === 0) return `${sec}"`;
  if (sec === 0) return `${min}'`;
  return `${min}'${sec}"`;
}

const MODO: Record<string, string> = { patada: "PN", brazada: "BR", tecnica: "TEC" };
const ESTILO: Record<string, string> = { espalda: "ESP", braza: "BZ", mariposa: "M", estilos: "EST" }; // crol no se escribe
const MATERIAL: Record<string, string> = { palas: "PA", aletas: "AL", tabla: "TABLA", snorkel: "TUBO", pull_buoy: "BR", banda: "BANDA", paracaidas: "PARACAIDAS" };

/** De la nota del generador, lo que no es prosa: PROG/DESC y, en técnica, el nombre corto del ejercicio. */
function notaSinProsa(step: Step, texto: string | undefined = step.note): string {
  const n = (texto ?? "").split(/\s+[—–·]\s+|\s*foco:/i)[0]!.trim();
  if (!n) return "";
  if (/progresiv|build/i.test(n)) return "PROG";
  if (/descendent/i.test(n)) return "DESC";
  if (step.mode === "tecnica" && n.split(/\s+/).length <= 4 && !/[.,;:]/.test(n)) return n.toUpperCase();
  return "";
}

function calificadores(step: Step): string {
  const partes: string[] = [];
  if (step.mode && MODO[step.mode]) partes.push(MODO[step.mode]!);
  if (step.stroke && ESTILO[step.stroke]) partes.push(ESTILO[step.stroke]!);
  for (const e of step.equipment ?? []) {
    const s = MATERIAL[e];
    if (s && !partes.includes(s)) partes.push(s);
  }
  // El modificador («suave», «fuertes», «progresivos») y la nota pasan por el mismo filtro de prosa.
  for (const t of [step.target?.modifier, step.note]) {
    const p = notaSinProsa(step, t);
    if (p && !partes.includes(p)) partes.push(p);
  }
  return partes.join(" ");
}

const zonaDe = (s: Step) => s.target?.zone ?? "";
const medida = (s: Step) => (s.distance_m != null ? String(s.distance_m) : s.duration_s != null ? segundos(s.duration_s) : "");

/** «200/20" Z2 BR PA» — el trozo, su descanso, la zona y lo que lo califica. */
function lineaDelTrozo(s: Step, reps: number | null, descanso: Step | null, extra = ""): string {
  let cabeza = `${reps != null ? `${reps}x` : ""}${medida(s)}`;
  if (descanso?.duration_s != null) cabeza += `/${segundos(descanso.duration_s)}`;
  if (s.send_off_s != null) cabeza += ` c/${segundos(s.send_off_s)}`;
  const resto = [zonaDe(s), calificadores(s), extra].filter(Boolean).join(" ");
  return [cabeza, resto].filter(Boolean).join(" ");
}

/** «50Z6» / «25PN» — una parte del reparto dentro de una repetición. */
function parteDelReparto(s: Step): string {
  const c = calificadores(s);
  return `${medida(s)}${zonaDe(s)}${c ? ` ${c}` : ""}`;
}

function progDe(r: Step): string {
  const p = r.progression;
  if (!p) return "";
  if (p.kind === "entre_zonas" && p.from_zone && p.to_zone) return `PROG 1-${p.over_reps} (${p.from_zone}-${p.to_zone})`;
  return `PROG 1-${p.over_reps}`;
}

/** Un descanso suelto por DISTANCIA es nado suave: va como su línea («175Z1»). */
function lineaDelDescansoNadado(r: Step): string | null {
  if (r.distance_m == null) return null;
  return [`${r.distance_m}${zonaDe(r) || "Z1"}`, calificadores(r)].filter(Boolean).join(" ");
}

function lineasDeLaSecuencia(steps: readonly Step[], avisos: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]!;
    const sig = steps[i + 1];
    if (s.type === "rest") {
      const nadado = lineaDelDescansoNadado(s);
      const previa = out[out.length - 1];
      if (nadado) out.push(nadado);
      else if (s.duration_s != null && previa && previa !== SEPARADOR && !/^\d+[xX]$/.test(previa) && !previa.split(" ")[0]!.includes("/")) {
        // Pausa tras un trozo que no llevaba la suya: «200 Z1» → «200/20" Z1».
        out[out.length - 1] = previa.replace(/^(\d+(?:[xX]\d+)?)/, `$1/${segundos(s.duration_s)}`);
      } else if (s.duration_s != null) avisos.push(`pausa de ${segundos(s.duration_s)} entre bloques sin sitio en su notación (se omite)`);
      continue;
    }
    if (s.type === "interval" || s.type === "ramp") {
      const desc = sig?.type === "rest" && sig.duration_s != null ? sig : null;
      out.push(lineaDelTrozo(s, null, desc));
      if (desc) i++;
      continue;
    }
    if (s.type === "repeat") out.push(...lineasDelRepeat(s, avisos));
  }
  return out;
}

function lineasDelRepeat(r: Step, avisos: string[]): string[] {
  const reps = r.reps ?? 1;
  const hijos = r.children ?? [];
  const trabajo = hijos.filter((h) => h.type !== "rest");
  const descansos = hijos.filter((h) => h.type === "rest");
  const ultimo = hijos[hijos.length - 1];
  const descansoFinal = ultimo?.type === "rest" && ultimo.duration_s != null ? ultimo : null;
  const soloIntervalos = trabajo.every((h) => h.type === "interval");
  const sinPausasEnMedio = descansos.length === 0 || (descansos.length === 1 && descansoFinal != null);
  const prog = progDe(r);
  // «8x100/10" Z1»: un trozo, con su descanso detrás o sin él.
  if (trabajo.length === 1 && soloIntervalos && sinPausasEnMedio) {
    return [lineaDelTrozo(trabajo[0]!, reps, descansoFinal, prog)];
  }
  // «6x100/30" 50Z6-50Z1»: el reparto dentro de una repetición, sin pausas en medio.
  if (soloIntervalos && trabajo.length > 1 && sinPausasEnMedio && trabajo.every((h) => h.distance_m != null)) {
    const total = trabajo.reduce((a, h) => a + h.distance_m!, 0);
    const cabeza = `${reps}x${total}${descansoFinal ? `/${segundos(descansoFinal.duration_s!)}` : ""}`;
    return [[cabeza, trabajo.map(parteDelReparto).join("-"), prog].filter(Boolean).join(" ")];
  }
  // Lo demás (broken con pausas dentro, series anidadas): su sección «Nx» … «-----».
  return [`${reps}x`, ...lineasDeLaSecuencia(hijos, avisos), SEPARADOR];
}

export interface EnSuFormato {
  texto: string;
  /** Los metros por la cabeza de cada línea, ya normalizado (`metrosPorCabeza`). */
  metros: number;
  avisos: string[];
}

/** Una sesión generada (estructura) en su notación, una línea por bloque. PURA. */
export function estructuraEnSuFormato(s: WorkoutStructure): EnSuFormato {
  const avisos: string[] = [];
  const lineas = lineasDeLaSecuencia(s.steps ?? [], avisos);
  // Un separador al final no dice nada.
  while (lineas[lineas.length - 1] === SEPARADOR) lineas.pop();
  const texto = lineas.join("\n");
  return { texto, metros: metrosPorCabeza(texto), avisos };
}

/* ─── Lo suyo (TP aplanado en una línea) → una línea por bloque ─────────── */

const SOLO_MULTIPLICADOR = /^\d+[xX]$/;
const SERIE = /^\d+[xX]\d/;
const TROZO_CON_SALIDA = /^\d{2,4}\/\d/;
const TROZO_CON_ZONA = /^(\d{2,4})Z\d/i;

/** El trozo de la cabeza de una línea («8x50/…» → 50; «200/20"» → 200). */
function trozoDeLaCabeza(linea: string): number {
  const m = /^(?:\d+[xX])?(\d{2,4})/.exec(linea);
  return m ? Number(m[1]) : 0;
}

/**
 * Parte en bloques una línea suya de TP aplanada: un bloque empieza en una serie
 * («6x50/30"»), en un trozo con su salida («500/40"»), en un multiplicador suelto
 * («2x», que va en su línea) y en un trozo con zona («100Z1») que no cabe dentro
 * del trozo de antes o que cierra la sesión. PURA.
 */
function partirEnBloques(linea: string): string[] {
  const tokens = linea.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let actual: string[] = [];
  const cerrar = () => {
    if (actual.length) out.push(actual.join(" "));
    actual = [];
  };
  tokens.forEach((t, i) => {
    const ultimo = i === tokens.length - 1;
    if (SOLO_MULTIPLICADOR.test(t)) {
      cerrar();
      out.push(t);
      return;
    }
    if (actual.length > 0) {
      const z = TROZO_CON_ZONA.exec(t);
      const nuevo = SERIE.test(t) || TROZO_CON_SALIDA.test(t) || (z != null && (ultimo || Number(z[1]) > trozoDeLaCabeza(actual[0]!)));
      if (nuevo) cerrar();
    }
    actual.push(t);
  });
  cerrar();
  // Un guion suelto al final de una línea es un resto de TP, no contenido.
  return out.map((l) => l.replace(/\s+-$/, "").trim()).filter((l) => l && l !== "-");
}

/**
 * Su sesión de TP en una línea por bloque. Si un «Nx» suelto no se cierra, se
 * busca dónde lo cerraba él: el «-----» que hace que los metros sumen los que él
 * planificó (`metrosPlanificados`); si ninguno cuadra, abarca hasta el final.
 * Devuelve los metros que SUMAN de verdad, no los planificados. PURA.
 */
export function suyaEnSuFormato(texto: string, metrosPlanificados: number | null): EnSuFormato & { cierre: string | null } {
  const avisos: string[] = [];
  let lineas = texto
    .split(FIN_DE_LINEA)
    .map((l) => l.trim())
    .filter(Boolean)
    .filter((l, i) => !(i === 0 && /^nataci[oó]n$/i.test(l)))
    .flatMap(partirEnBloques);
  let cierre: string | null = null;
  const abierto = lineas.findIndex((l, i) => SOLO_MULTIPLICADOR.test(l) && !lineas.slice(i + 1).includes(SEPARADOR));
  if (abierto >= 0 && metrosPlanificados && metrosPorCabeza(lineas.join("\n")) !== metrosPlanificados) {
    for (let j = abierto + 2; j < lineas.length; j++) {
      const prueba = [...lineas.slice(0, j), SEPARADOR, ...lineas.slice(j)];
      if (metrosPorCabeza(prueba.join("\n")) === metrosPlanificados) {
        cierre = `«${lineas[abierto]}» cerrado antes de «${lineas[j]}» (así suma los ${metrosPlanificados} m que planificó)`;
        lineas = prueba;
        break;
      }
    }
  }
  const out = lineas.join("\n");
  const metros = metrosPorCabeza(out);
  if (metrosPlanificados && metros !== metrosPlanificados) avisos.push(`suma ${metros} m y él planificó ${metrosPlanificados} m: va con los ${metros}`);
  return { texto: out, metros, avisos, cierre };
}

/** Lo de swim-pro ya viene en su notación: solo se limpian cabecera y espacios. PURA. */
export function enSuNotacionYa(texto: string): EnSuFormato {
  const lineas = texto
    .split(FIN_DE_LINEA)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .filter((l, i) => !(i === 0 && /^nataci[oó]n$/i.test(l)));
  const out = lineas.join("\n");
  return { texto: out, metros: metrosPorCabeza(out), avisos: [] };
}
