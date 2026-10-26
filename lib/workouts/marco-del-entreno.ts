/**
 * marco-del-entreno.ts — EL MARCO DE UN ENTRENO ESCRITO: calentamiento,
 * recuperaciones entre series (si no están escritas) y vuelta a la calma,
 * PROPUESTO cuando lo leído no llega a lo planificado, y editable. Puro.
 *
 * Su decisión (25-oct-2026, encuesta): «Que nuestro editor lo pida». En
 * TrainingPeaks él escribe solo la serie principal y el resto lo mete en el
 * builder: en bici lo escrito es de mediana el 27 % de lo planificado
 * («4x22' faciles.» = 1h28 para 1:40). Al dejar TP, el editor propone lo que
 * falta y la duración del entreno es la SUMA de lo leído y el marco.
 *
 * ── LA PROPUESTA (`proponerMarco`) ──────────────────────────────────────────
 * Solo si lo leído (`leerPrincipal`, el lector de siempre) no llega a lo
 * planificado por más de un grano (5′ fuera del agua, 100 m en el agua).
 * Las piezas salen de la doctrina que YA existe, ninguna regla nueva:
 *   · calentamiento: `calentamientoDeDoctrina` (lib/library/pedido/marco.ts,
 *     la banda de su doctrina por zona × el factor de nivel; en el agua, la
 *     banda absoluta en metros), escrito «progresivo Z1 a Z2» —el progresivo
 *     de su doctrina, que el lector lee como rampa Z1→Z2—;
 *   · vuelta a la calma: `VUELTA_A_LA_CALMA_S` (10′ Z1) en bici y carrera; en
 *     el agua no hay una medida suya (0), como en «Pide un entreno»;
 *   · recuperaciones entre series que no la escriben: SIN peldaño ancla no hay
 *     proporción (la «proporción gana» era copiar el ratio del peldaño de su
 *     fila: memoria del 16-oct), así que se DESPEJA de sus dos datos, como
 *     `derivarDescansoAbierto` (descanso-derivado.ts, 7 de 7 al segundo): lo
 *     que falta menos calentamiento y vuelta, entre los huecos; y se pone con
 *     SU doctrina: bici y carrera, acotado a los extremos que él escribe en
 *     esa disciplina·zona (`horquillaDeDescanso`) y en su rejilla
 *     (`descansoEnSuRejilla`); en el agua, elegido de su lista {50, 100, 200}
 *     (`REPERTORIO_DE_DESCANSO_M`). Donde no hay población suya (Z1-Z2, un
 *     «faciles»: sin horquilla) NO se propone: un hueco no se rellena inventando;
 *   · el resto, si sobra, alarga el calentamiento (`PARTE_DEL_RESTO_ANTES`) y
 *     la vuelta; si falta, se encogen los dos en granos de 5′ (o de 100 m) y la
 *     vuelta se lleva lo que quede, al minuto: la suma CUADRA con lo
 *     planificado, que es lo que él puso en TP y lo que el reloj tiene que durar.
 *
 * ── LO QUE SE GUARDA ────────────────────────────────────────────────────────
 * El marco aceptado es el `marco_editado` de siempre (marco-editado.ts): una
 * línea por pieza antes y después de la principal, en su notación y legible
 * por el lector («10′ progresivo Z1 a Z2», «10′ Z1»), y la recuperación como
 * `recuperacion` («r=4′ Z1»), que `principalConMarco` escribe detrás de cada
 * serie que no la tiene. Así lo copiado, lo exportado y lo que llega a
 * intervals.icu y al reloj (lib/publish/piezas-de-asignacion.ts) es lo que él
 * aceptó, y la carga lo cuenta con las mismas líneas (`tssDelMarco`,
 * lib/periodization/carga-del-plan.ts, con `tssDeLasPartes`, marco-compuesto.ts). Quitarlo es guardar el marco VACÍO:
 * «sin marco», decidido; `null` es «sin decidir» (y se vuelve a proponer).
 *
 * Quién lo llama: el editor (`components/workouts/marco-del-entreno.tsx`, en
 * el modal del hueco del grupo y en el panel planificado | hecho del atleta),
 * las piezas que se publican y se copian (`lib/publish/piezas-de-asignacion.ts`,
 * `lib/publish/sesion-para-pegar.ts`) y la carga (`carga-del-plan.ts`).
 * Todo número de aquí es parámetro.
 */

import {
  GRANO_DEL_MARCO_M,
  GRANO_DEL_MARCO_S,
  PARTE_DEL_RESTO_ANTES,
  VUELTA_A_LA_CALMA_S,
  calentamientoDeDoctrina,
} from "@/lib/library/pedido/marco";
import { asZoneCode, type ZoneCode } from "@/lib/workouts/codigos";
import { RATIO_MAXIMO_DERIVADO } from "@/lib/workouts/descanso-derivado";
import { GRANO_DE_DESCANSO_S, descansoEnSuRejilla } from "@/lib/workouts/grano";
import { lineasLimpias, type MarcoEditado } from "@/lib/workouts/marco-editado";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import { delRepertorio, horquillaDeDescanso, repertorioDeDescansoM } from "@/lib/workouts/repertorio-de-descanso";
import { splitIslands } from "@/lib/workouts/segmentar-sesion";
import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import type { Step } from "@/lib/workouts/structure";

/* -------------------------------------------------------------------------- */
/* Parámetros                                                                  */
/* -------------------------------------------------------------------------- */

/** ⚠️ PARÁMETRO — la zona de la recuperación entre series que se propone: su «r=…Z1». */
export const ZONA_DE_LA_RECUPERACION = "Z1" satisfies ZoneCode;

/** ⚠️ PARÁMETRO — la zona de la vuelta a la calma (la de «Pide un entreno»: «10′ Z1»). */
export const ZONA_DE_LA_VUELTA = "Z1" satisfies ZoneCode;

/**
 * ⚠️ PARÁMETRO — con qué grano se lleva la vuelta lo que quede para que la
 * suma cuadre con lo planificado: 1′ fuera del agua, 50 m dentro.
 */
export const GRANO_DEL_AJUSTE_S = 60;
export const GRANO_DEL_AJUSTE_M = 50;

/** La zona de una fila: una zona, o el «progresivo» de su doctrina (Z1 → Z2). */
export type ZonaDelMarco = ZoneCode | "progresivo";

/** ⚠️ PARÁMETRO — el calentamiento que se propone: su progresivo, Z1 → Z2. */
export const ZONA_DEL_CALENTAMIENTO: ZonaDelMarco = "progresivo";

/* -------------------------------------------------------------------------- */
/* Tipos                                                                       */
/* -------------------------------------------------------------------------- */

export type Unidad = "s" | "m";

export interface FilaDelMarco {
  papel: "calentamiento" | "vuelta";
  /** Segundos (bici, carrera) o metros (agua). */
  cantidad: number;
  zona: ZonaDelMarco;
}

export interface RecuperacionDelMarco {
  /** Segundos (bici, carrera) o metros (agua) de CADA recuperación. */
  cantidad: number;
  zona: ZoneCode;
}

/** El marco como filas editables. */
export interface MarcoDelEntreno {
  unidad: Unidad;
  antes: FilaDelMarco[];
  recuperacion: RecuperacionDelMarco | null;
  despues: FilaDelMarco[];
  /** Líneas guardadas que no son una pieza sola (las de «Pide un entreno» de antes): se respetan tal cual. */
  otrasAntes?: string[];
  otrasDespues?: string[];
}

/** Lo que el lector lee de la principal. */
export interface PrincipalLeida {
  unidad: Unidad;
  /** Segundos o metros de la principal (descansos escritos incluidos); null = no se mide entera. */
  cantidad: number | null;
  /** Cuántas recuperaciones se añadirían (las cuenta el lector: una por repetición). */
  huecos: number;
  /** La zona más alta de las series sin recuperación (la de su horquilla). */
  zonaDeLasSeries: ZoneCode | null;
  /** La pieza de esas series en segundos (el corte de pieza de carrera·Z7), si se mide en tiempo. */
  piezaS: number | null;
  /** Lo que trabajan esas series (s): el tope de lo que se despeja (`RATIO_MAXIMO_DERIVADO`). */
  trabajoDeLasSeriesS: number;
  /** Él ya escribió su calentamiento: empieza con una pieza suave suelta («16'Z1 …»). */
  conCalentamiento: boolean;
  /** Él ya escribió su vuelta: acaba con una pieza suave suelta («… 10'Z1»). */
  conVuelta: boolean;
}

export function unidadDe(disciplina: DisciplineCode): Unidad {
  return disciplina === "natacion" ? "m" : "s";
}

/* -------------------------------------------------------------------------- */
/* Medir                                                                       */
/* -------------------------------------------------------------------------- */

function medida(steps: readonly Step[], unidad: Unidad, mult = 1): number {
  let t = 0;
  for (const s of steps) {
    if (s.type === "repeat") {
      t += medida(s.children ?? [], unidad, mult * Math.max(1, s.reps ?? 1));
      continue;
    }
    t += ((unidad === "m" ? s.distance_m : s.duration_s) ?? 0) * mult;
  }
  return t;
}

function leer(texto: string, disciplina: DisciplineCode): Step[] | null {
  const limpio = texto.trim();
  if (!limpio) return null;
  const r = parseWorkoutDescription(limpio, disciplina);
  return r.status === "parsed" && r.structure ? r.structure.steps : null;
}

/** ¿Mide todo en la unidad? (fuera del agua, ninguna pieza en metros: sin ritmo no hay segundos). */
function todoEnLaUnidad(steps: readonly Step[], unidad: Unidad): boolean {
  return steps.every((s) =>
    s.type === "repeat"
      ? todoEnLaUnidad(s.children ?? [], unidad)
      : unidad === "m"
        ? s.distance_m != null || s.type === "rest"
        : s.duration_s != null || (s.type === "rest" && s.distance_m == null),
  );
}

/** «r=100Z1» en el agua mide metros; un descanso de tiempo, no. */
const LINEA_DE_TIEMPO = /^\s*(\d{1,3})\s*['’′](?:\s*(\d{1,2})\s*["”″])?\s*(?:P?Z(\d)(?:\s*-\s*P?Z?(\d))?)?/i;
const LINEA_DE_METROS = /^\s*(\d{2,5})\s*(?:m\b)?\s*(?:P?Z(\d)(?:\s*-\s*P?Z?(\d))?)?/i;

/**
 * Lo que mide UNA línea del marco en la unidad, o null. Con el lector; y si
 * no la lee, la forma «N′ Z1-Z2» que escribe «Pide un entreno» (el lector no
 * lee las bandas): una línea guardada nunca deja de contar.
 */
export function medidaDeLinea(linea: string, disciplina: DisciplineCode): { cantidad: number; zonas: ZoneCode[] } | null {
  const unidad = unidadDe(disciplina);
  const steps = leer(linea, disciplina);
  if (steps && todoEnLaUnidad(steps, unidad)) {
    const cantidad = medida(steps, unidad);
    if (cantidad > 0) return { cantidad, zonas: zonasDe(steps) };
  }
  const m = (unidad === "s" ? LINEA_DE_TIEMPO : LINEA_DE_METROS).exec(linea);
  if (!m) return null;
  const cantidad = unidad === "s" ? Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0) : Number(m[1]);
  const [desde, hasta] = unidad === "s" ? [m[3], m[4]] : [m[2], m[3]];
  const zonas: ZoneCode[] = [];
  if (desde) for (let z = Number(desde); z <= Number(hasta ?? desde); z++) zonas.push(`Z${z}` as ZoneCode);
  return cantidad > 0 ? { cantidad, zonas } : null;
}

function zonasDe(steps: readonly Step[]): ZoneCode[] {
  const out = new Set<ZoneCode>();
  const ver = (ss: readonly Step[]) => {
    for (const s of ss) {
      if (s.type === "repeat") ver(s.children ?? []);
      for (const t of [s.target, s.ramp_from, s.ramp_to]) {
        const z = asZoneCode(t?.zone ?? null);
        if (z) out.add(z);
      }
    }
  };
  ver(steps);
  return [...out];
}

/** Lo que miden unas líneas (null si alguna no se mide). */
export function medidaDeLineas(lineas: readonly string[], disciplina: DisciplineCode): number | null {
  let t = 0;
  for (const l of lineasLimpias(lineas)) {
    const m = medidaDeLinea(l, disciplina);
    if (!m) return null;
    t += m.cantidad;
  }
  return t;
}

/* -------------------------------------------------------------------------- */
/* La principal                                                                */
/* -------------------------------------------------------------------------- */

/** Una serie sin recuperación: UNA repetición de piezas sueltas, sin descanso ni salida. */
function serieSinRecuperacion(steps: readonly Step[]): Step | null {
  if (steps.length !== 1) return null;
  const s = steps[0]!;
  if (s.type !== "repeat" || (s.reps ?? 1) < 2) return null;
  const hijos = s.children ?? [];
  if (hijos.length === 0) return null;
  if (hijos.some((h) => h.type === "repeat" || h.type === "rest" || h.send_off_s != null)) return null;
  return s;
}

/** Las islas de la principal que son una serie sin recuperación (donde se escribe la que falta). */
function islasSinRecuperacion(texto: string, disciplina: DisciplineCode): Array<{ fin: number; serie: Step }> {
  const out: Array<{ fin: number; serie: Step }> = [];
  for (const isla of splitIslands(texto)) {
    const steps = leer(isla.text, disciplina);
    const serie = steps ? serieSinRecuperacion(steps) : null;
    if (serie) out.push({ fin: isla.start + isla.text.trimEnd().length, serie });
  }
  return out;
}

const NUM_ZONA = (z: string | null | undefined) => (asZoneCode(z ?? null) ? Number(z!.slice(1)) : 0);

/** Lo que el lector lee de la principal (`texto` = el cuerpo, sin la cabecera del Libre). */
export function leerPrincipal(texto: string | null | undefined, disciplina: DisciplineCode): PrincipalLeida {
  const unidad = unidadDe(disciplina);
  const vacio: PrincipalLeida = {
    unidad,
    cantidad: null,
    huecos: 0,
    zonaDeLasSeries: null,
    piezaS: null,
    trabajoDeLasSeriesS: 0,
    conCalentamiento: false,
    conVuelta: false,
  };
  const t = (texto ?? "").trim();
  const steps = leer(t, disciplina);
  if (!steps || !todoEnLaUnidad(steps, unidad)) return vacio;
  const cantidad = medida(steps, unidad);
  if (!(cantidad > 0)) return vacio;
  let huecos = 0;
  let zona: ZoneCode | null = null;
  let piezaS: number | null = null;
  let trabajo = 0;
  for (const { serie } of islasSinRecuperacion(t, disciplina)) {
    const reps = Math.max(1, serie.reps ?? 1);
    huecos += reps;
    for (const z of zonasDe(serie.children ?? [])) if (NUM_ZONA(z) > NUM_ZONA(zona)) zona = z;
    const s = medida(serie.children ?? [], "s");
    trabajo += s * reps;
    if (s > 0 && (piezaS == null || s > piezaS)) piezaS = s;
  }
  // Su calentamiento y su vuelta escritos: una pieza suave suelta al principio
  // o al final de una sesión de varias partes (un «90'Z1» solo es la sesión).
  const varias = steps.length >= 2;
  return {
    unidad,
    cantidad,
    huecos,
    zonaDeLasSeries: zona,
    piezaS,
    trabajoDeLasSeriesS: trabajo,
    conCalentamiento: varias && esPiezaSuave(steps[0]!),
    conVuelta: varias && esPiezaSuave(steps[steps.length - 1]!),
  };
}

/** ⚠️ PARÁMETRO — la zona más alta de una pieza suave (calentamiento o vuelta escritos). */
export const ZONA_MAXIMA_DE_LO_SUAVE = 2;

/** Una pieza suelta suave: Z1-Z2, o «suave», «progresivo», «fácil». */
function esPiezaSuave(s: Step): boolean {
  if (s.type === "repeat" || s.type === "rest") return false;
  const zonas = [s.target?.zone, s.ramp_from?.zone, s.ramp_to?.zone].map((z) => NUM_ZONA(z)).filter((n) => n > 0);
  if (zonas.length > 0) return zonas.every((n) => n <= ZONA_MAXIMA_DE_LO_SUAVE);
  return /suave|progresiv|f[aá]cil/i.test(`${s.target?.modifier ?? ""} ${s.note ?? ""}`);
}

/* -------------------------------------------------------------------------- */
/* Escribir en su notación                                                     */
/* -------------------------------------------------------------------------- */

/** 600 → «10′», 90 → «1′30″», 45 → «45″». */
export function tiempoEnSuNotacion(segundos: number): string {
  const s = Math.max(0, Math.round(segundos));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r}″`;
  return r === 0 ? `${m}′` : `${m}′${String(r).padStart(2, "0")}″`;
}

function cantidadEnSuNotacion(v: number, unidad: Unidad): string {
  return unidad === "m" ? `${Math.round(v)}` : tiempoEnSuNotacion(v);
}

/** Una fila → su línea: «10′ progresivo Z1 a Z2», «10′ Z1», «400 progresivo Z1 a Z2». */
export function lineaDeFila(f: Pick<FilaDelMarco, "cantidad" | "zona">, unidad: Unidad): string {
  const q = cantidadEnSuNotacion(f.cantidad, unidad);
  return f.zona === "progresivo" ? `${q} progresivo Z1 a Z2` : `${q} ${f.zona}`;
}

/** La recuperación → su marca: «r=4′ Z1», «r=100 Z1». */
export function lineaDeRecuperacion(r: RecuperacionDelMarco, unidad: Unidad): string {
  return `r=${cantidadEnSuNotacion(r.cantidad, unidad)} ${r.zona}`;
}

/** Una línea guardada → su fila, si es UNA pieza que se mide (si no, `null`: se respeta tal cual). */
export function filaDeLinea(linea: string, disciplina: DisciplineCode, papel: FilaDelMarco["papel"]): FilaDelMarco | null {
  const unidad = unidadDe(disciplina);
  const steps = leer(linea, disciplina);
  if (steps && steps.length === 1 && steps[0]!.type !== "repeat" && steps[0]!.type !== "rest") {
    const s = steps[0]!;
    const cantidad = (unidad === "m" ? s.distance_m : s.duration_s) ?? 0;
    if (cantidad > 0) {
      if (s.type === "ramp" || /progresiv/i.test(s.target?.modifier ?? "")) return { papel, cantidad, zona: "progresivo" };
      const z = asZoneCode(s.target?.zone ?? null);
      if (z) return { papel, cantidad, zona: z };
    }
  }
  const m = medidaDeLinea(linea, disciplina);
  // «N′ Z1-Z2»: una banda suave es su progresivo.
  if (m && m.zonas.length > 1 && m.zonas.every((z) => NUM_ZONA(z) <= 2)) return { papel, cantidad: m.cantidad, zona: "progresivo" };
  return null;
}

/** La marca de recuperación guardada → la recuperación, o null. */
export function recuperacionDeLinea(linea: string | null | undefined, disciplina: DisciplineCode): RecuperacionDelMarco | null {
  const t = (linea ?? "").trim().replace(/^[rR]\s*[’']?\s*[=:]\s*/, "");
  if (!t) return null;
  const m = medidaDeLinea(t, disciplina);
  if (!m) return null;
  return { cantidad: m.cantidad, zona: m.zonas[0] ?? ZONA_DE_LA_RECUPERACION };
}

/**
 * La principal con la recuperación del marco escrita detrás de cada serie
 * que no la tiene: «4x22' faciles» + «r=4′ Z1» → «4x22' faciles r=4′ Z1».
 * Se comprueba con el lector (lo nuevo mide lo de antes + una recuperación
 * por repetición); si no lo lee así, la principal sale tal cual.
 */
export function principalConRecuperacion(texto: string, recuperacion: string | null | undefined, disciplina: DisciplineCode): string {
  const rec = (recuperacion ?? "").trim();
  if (!rec) return texto;
  const r = recuperacionDeLinea(rec, disciplina);
  if (!r) return texto;
  const islas = islasSinRecuperacion(texto, disciplina);
  if (islas.length === 0) return texto;
  let nuevo = texto;
  for (const { fin } of [...islas].sort((a, b) => b.fin - a.fin)) nuevo = `${nuevo.slice(0, fin)} ${rec}${nuevo.slice(fin)}`;
  const antes = leerPrincipal(texto, disciplina);
  const despues = leerPrincipal(nuevo, disciplina);
  if (antes.cantidad == null || despues.cantidad == null) return texto;
  return Math.abs(despues.cantidad - (antes.cantidad + antes.huecos * r.cantidad)) < 1 ? nuevo : texto;
}

/** La principal con el marco guardado: su recuperación, si la lleva. */
export function principalConMarco(texto: string, marco: Pick<MarcoEditado, "recuperacion"> | null | undefined, disciplina: DisciplineCode): string {
  return marco?.recuperacion ? principalConRecuperacion(texto, marco.recuperacion, disciplina) : texto;
}

/**
 * La sesión entera en texto, una parte por línea: la cabecera del Libre si la
 * tiene («Ciclismo · …»), lo de antes, la principal con su recuperación y lo
 * de después. Lo que enseña la ficha del entreno (`assignment-detail-sheet.tsx`).
 */
export function sesionEnteraConMarco(texto: string, marco: MarcoEditado, disciplina: DisciplineCode | null): string {
  const p = partirLibre(texto);
  const principal = disciplina ? principalConMarco(p.cuerpo, marco, disciplina) : p.cuerpo;
  return [...(p.cabecera ? [p.cabecera] : []), ...lineasLimpias(marco.antes), ...lineasLimpias([principal]), ...lineasLimpias(marco.despues)].join("\n");
}

/* -------------------------------------------------------------------------- */
/* Del marco guardado a las filas, y vuelta                                    */
/* -------------------------------------------------------------------------- */

/** Lo guardado → las filas del editor. */
export function marcoDeLoGuardado(m: MarcoEditado, disciplina: DisciplineCode): MarcoDelEntreno {
  const partir = (lineas: readonly string[], papel: FilaDelMarco["papel"]) => {
    const filas: FilaDelMarco[] = [];
    const otras: string[] = [];
    for (const l of lineasLimpias(lineas)) {
      const f = filaDeLinea(l, disciplina, papel);
      if (f) filas.push(f);
      else otras.push(l);
    }
    return { filas, otras };
  };
  const a = partir(m.antes, "calentamiento");
  const d = partir(m.despues, "vuelta");
  return {
    unidad: unidadDe(disciplina),
    antes: a.filas,
    recuperacion: recuperacionDeLinea(m.recuperacion, disciplina),
    despues: d.filas,
    ...(a.otras.length > 0 ? { otrasAntes: a.otras } : {}),
    ...(d.otras.length > 0 ? { otrasDespues: d.otras } : {}),
  };
}

/** Las filas → lo que se guarda (`marco_editado`). */
export function marcoAGuardar(m: MarcoDelEntreno): MarcoEditado {
  const lineas = (filas: readonly FilaDelMarco[]) => filas.filter((f) => f.cantidad > 0).map((f) => lineaDeFila(f, m.unidad));
  return {
    antes: [...(m.otrasAntes ?? []), ...lineas(m.antes)],
    despues: [...lineas(m.despues), ...(m.otrasDespues ?? [])],
    ...(m.recuperacion && m.recuperacion.cantidad > 0 ? { recuperacion: lineaDeRecuperacion(m.recuperacion, m.unidad) } : {}),
  };
}

/** El marco vacío: «sin marco», decidido por él. */
export const MARCO_VACIO: MarcoEditado = { antes: [], despues: [] };

/**
 * Lo que mide el entreno con su marco: la principal (con la recuperación) +
 * lo de antes + lo de después. null si la principal no se mide.
 */
export function totalConMarco(principal: PrincipalLeida, m: MarcoDelEntreno | null): number | null {
  if (principal.cantidad == null) return null;
  if (!m) return principal.cantidad;
  const suma = (fs: readonly FilaDelMarco[]) => fs.reduce((t, f) => t + Math.max(0, f.cantidad), 0);
  const rec = m.recuperacion ? principal.huecos * Math.max(0, m.recuperacion.cantidad) : 0;
  return principal.cantidad + rec + suma(m.antes) + suma(m.despues);
}

/** Lo que mide el entreno con un marco GUARDADO (sus líneas, con el lector). */
export function totalConMarcoGuardado(texto: string, marco: MarcoEditado, disciplina: DisciplineCode): number | null {
  const p = leerPrincipal(principalConMarco(texto, marco, disciplina), disciplina);
  const a = medidaDeLineas(marco.antes, disciplina);
  const d = medidaDeLineas(marco.despues, disciplina);
  if (p.cantidad == null || a == null || d == null) return null;
  return p.cantidad + a + d;
}

/* -------------------------------------------------------------------------- */
/* Lo que se teclea en una fila                                                */
/* -------------------------------------------------------------------------- */

/**
 * Lo tecleado en la casilla de una fila → su cantidad: fuera del agua,
 * minutos («10», «1:30», «1'30», «1,5»); en el agua, metros («400»). `null` =
 * vacío; `false` = no vale.
 */
export function leerCantidadDelMarco(texto: string, unidad: Unidad): number | null | false {
  const t = texto.trim().replace(/["”″]/g, "");
  if (!t) return null;
  if (unidad === "m") return /^\d{1,5}$/.test(t) ? Number(t) : false;
  const ms = /^(\d{1,3})\s*[:'’′]\s*(\d{1,2})$/.exec(t);
  if (ms) return Number(ms[2]) < 60 ? Number(ms[1]) * 60 + Number(ms[2]) : false;
  if (/^\d{1,3}(?:[.,]\d+)?\s*['’′]?$/.test(t)) return Math.round(Number(t.replace(/['’′]/g, "").replace(",", ".")) * 60);
  return false;
}

/** La cantidad de una fila como se teclea: «10», «1:30»; «400» en el agua. */
export function cantidadEnTexto(v: number, unidad: Unidad): string {
  if (unidad === "m") return String(Math.round(v));
  const s = Math.max(0, Math.round(v));
  return s % 60 === 0 ? String(s / 60) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* -------------------------------------------------------------------------- */
/* La propuesta                                                                */
/* -------------------------------------------------------------------------- */

function abajo(v: number, grano: number): number {
  return Math.max(0, Math.floor(v / grano) * grano);
}
function cerca(v: number, grano: number): number {
  return Math.max(0, Math.round(v / grano) * grano);
}

/**
 * La recuperación que se propone, o `null` donde no hay de dónde sacarla.
 *   · agua: de SU lista {50, 100, 200}, la más cercana a lo despejado;
 *   · bici y carrera con horquilla suya en esa zona: lo despejado, acotado a
 *     sus extremos y en su rejilla;
 *   · sin horquilla (un «PROG», un «faciles»): solo si él YA escribió su
 *     calentamiento y su vuelta —entonces lo que falta ES lo de entre series,
 *     la resta de `derivarDescansoAbierto`—, y nunca más de
 *     `RATIO_MAXIMO_DERIVADO` veces lo que trabajan esas series.
 */
function recuperacionPropuesta(args: {
  disciplina: DisciplineCode;
  zona: string | null;
  principal: PrincipalLeida;
  /** Lo despejado por hueco, o null si no queda nada. */
  despejada: number | null;
  /** ¿Lo que falta es solo lo de entre series? */
  soloEntreSeries: boolean;
}): RecuperacionDelMarco | null {
  const { disciplina, principal: p } = args;
  const d = args.despejada != null && args.despejada > 0 ? args.despejada : null;
  if (disciplina === "natacion") {
    const lista = repertorioDeDescansoM(disciplina);
    if (!lista || lista.length === 0) return null;
    return { cantidad: d != null ? delRepertorio(d, lista) : Math.min(...lista), zona: ZONA_DE_LA_RECUPERACION };
  }
  const h = args.zona ? horquillaDeDescanso(disciplina, args.zona, p.piezaS) : null;
  if (h) return { cantidad: descansoEnSuRejilla(Math.min(h.techo, Math.max(h.suelo, d ?? h.suelo))), zona: ZONA_DE_LA_RECUPERACION };
  if (!args.soloEntreSeries || d == null) return null;
  const r = descansoEnSuRejilla(d);
  if (!(r > 0) || p.huecos * r > RATIO_MAXIMO_DERIVADO * p.trabajoDeLasSeriesS) return null;
  return { cantidad: r, zona: ZONA_DE_LA_RECUPERACION };
}

/**
 * EL MARCO PROPUESTO para una principal escrita, o `null` si no falta nada
 * (o no se puede medir: sin principal legible o sin lo planificado en su unidad).
 * `planificado` = segundos en bici y carrera, metros en el agua. Lo que él ya
 * escribió (su calentamiento, su vuelta) no se vuelve a proponer.
 */
export function proponerMarco(args: {
  disciplina: DisciplineCode;
  texto: string | null | undefined;
  planificado: number | null | undefined;
  /** La zona del entreno (la del hueco); sin ella, la de sus series. */
  zona?: string | null;
  /** El nivel (el factor del calentamiento); sin él, 10 como «Pide un entreno». */
  nivel?: number | null;
}): MarcoDelEntreno | null {
  const { disciplina } = args;
  const unidad = unidadDe(disciplina);
  const T = args.planificado;
  if (T == null || !(T > 0)) return null;
  const p = leerPrincipal(args.texto, disciplina);
  if (p.cantidad == null) return null;
  const grano = unidad === "s" ? GRANO_DEL_MARCO_S : GRANO_DEL_MARCO_M;
  const ajuste = unidad === "s" ? GRANO_DEL_AJUSTE_S : GRANO_DEL_AJUSTE_M;
  const D = T - p.cantidad;
  // Menos de un grano solo se propone si hay series sin recuperación (lo que falta es eso).
  if (!(D > 0) || (D < grano && p.huecos === 0)) return null;

  const zonaDelEntreno = asZoneCode(args.zona ?? null) ?? p.zonaDeLasSeries;
  const W0 = p.conCalentamiento ? 0 : calentamientoDeDoctrina(disciplina, zonaDelEntreno ?? "", args.nivel ?? 10);
  const C0 = p.conVuelta || unidad === "m" ? 0 : VUELTA_A_LA_CALMA_S;
  const soloEntreSeries = p.conCalentamiento && (p.conVuelta || unidad === "m");

  // Las recuperaciones: despejadas de lo que queda, con su doctrina.
  let rec =
    p.huecos > 0
      ? recuperacionPropuesta({
          disciplina,
          zona: p.zonaDeLasSeries ?? zonaDelEntreno,
          principal: p,
          despejada: D - W0 - C0 > 0 ? (D - W0 - C0) / p.huecos : null,
          soloEntreSeries,
        })
      : null;
  // Si las recuperaciones solas ya no caben, se encogen a lo que cabe (y no hay calentamiento ni vuelta).
  if (rec && p.huecos * rec.cantidad > D) {
    const cabe = unidad === "s" ? abajo(D / p.huecos, GRANO_DE_DESCANSO_S.fino) : abajo(D / p.huecos, GRANO_DEL_AJUSTE_M);
    rec = cabe > 0 && p.huecos * cabe <= D ? { ...rec, cantidad: cabe } : null;
  }
  if (!rec && D < grano) return null;
  const R = rec ? p.huecos * rec.cantidad : 0;
  const A = D - R; // lo que queda para calentamiento + vuelta

  let W = 0;
  let C = 0;
  // Lo que queda por debajo de un grano no merece una fila.
  if (A >= grano || !(rec || soloEntreSeries)) {
    if (A >= W0 + C0) {
      // Sobra: el resto alarga el calentamiento (su parte) y la vuelta.
      W = W0 + cerca((A - W0 - C0) * PARTE_DEL_RESTO_ANTES, grano);
    } else {
      // Falta: se encogen los dos, en su grano, a su parte de lo que queda.
      const parte = W0 + C0 > 0 ? W0 / (W0 + C0) : PARTE_DEL_RESTO_ANTES;
      W = Math.min(W0, abajo(A * parte, grano));
    }
    // La vuelta se lleva lo que quede: la suma cuadra con lo planificado.
    C = Math.max(0, cerca(A - W, ajuste));
  }

  const antes: FilaDelMarco[] = W > 0 ? [{ papel: "calentamiento", cantidad: W, zona: ZONA_DEL_CALENTAMIENTO }] : [];
  const despues: FilaDelMarco[] = C > 0 ? [{ papel: "vuelta", cantidad: C, zona: ZONA_DE_LA_VUELTA }] : [];
  if (antes.length === 0 && despues.length === 0 && !rec) return null;
  return { unidad, antes, recuperacion: rec, despues };
}
