/**
 * trasladar-sesion.ts — SU MISMA SESIÓN DE TEXTO, en otra disciplina o
 * recortada en la suya. Las dos opciones que la lesión le enseña para una
 * sesión escrita a mano (Libres y huecos de texto del grupo); su decisión del
 * 29-oct-2026: «que elija yo cada vez» (no hay una por defecto).
 *
 *  · `trasladarSesion` — LA MISMA ESTRUCTURA en la disciplina destino. Lo que
 *    va en tiempo, igual; lo que va en metros pasa a segundos con SU ritmo en
 *    la zona de ese trozo (`ritmoDesdeZonas`, de sus zonas de la disciplina de
 *    origen) o, sin dato, con `PARAMETROS_DEL_TRASLADO` (a calibrar). La zona
 *    de cada trozo se mantiene salvo que pase del tope del destino (entonces al
 *    tope). La cabecera pasa a la del destino («Ciclismo»).
 *  · `recortarSesion` — LA MISMA DISCIPLINA con el tope de zona de su etapa:
 *    los trozos del medio (activación y principal, `classifySession`) que
 *    pasan del tope SE QUITAN —un 3x100 Z8 bajado a Z2 no conserva su función
 *    y solo suma impacto— y el calentamiento y la vuelta a la calma SE QUEDAN
 *    (si alguno pasara del tope, se baja al tope). Con el factor de volumen de
 *    la etapa, si lo que queda dura más de lo que permite, se baja todo en
 *    proporción (`bajarTodasEnProporcion`, la mecánica (b) única).
 *
 * No hay gramática aquí: los números los localiza `leerSesion` (el lector es
 * el verificador) y los trozos `splitIslands`; el resultado se vuelve a leer y
 * se comprueba que su forma es la esperada. Si algo no cuadra, `null`: quien
 * llama dice que esa opción no cabe, nunca enseña media sesión.
 *
 * PURO. Lo llama `lib/athletes/lesiones/adaptar.ts`.
 */

import { ETIQUETA_DEL_LIBRE, partirLibre } from "@/lib/periodization/disciplina-del-libre";
import { zoneNumber, type ZoneRange } from "@/lib/zones";
import { bajarTodasEnProporcion } from "./operadores";
import { parseWorkoutDescription, type DisciplineCode } from "./parser";
import { summarizeWorkload } from "./progression";
import { escribirTiempo, leerSesion, pasoEn } from "./sesion-leida";
import { classifySession, maxZone } from "./segmentar-sesion";
import type { Step } from "./structure";

/* -------------------------------------------------------------------------- */
/* Parámetros (A CALIBRAR)                                                     */
/* -------------------------------------------------------------------------- */

export const PARAMETROS_DEL_TRASLADO = {
  /**
   * s/km por zona cuando no consta su umbral de carrera. Un umbral (Z4) de
   * 4:30/km y ±15 s por zona. Sin respaldo: punto de partida.
   */
  ritmoDeCarreraPorDefecto: { Z1: 360, Z2: 330, Z3: 300, Z4: 270, Z5: 255, Z6: 240, Z7: 225, Z8: 210 } as Readonly<Record<string, number>>,
  /** s/100 m por zona cuando no consta su umbral de natación (CSS 1:45/100). Sin respaldo. */
  ritmoDeNadoPorDefecto: { Z1: 130, Z2: 120, Z3: 112, Z4: 105, Z5: 100, Z6: 95, Z7: 90, Z8: 85 } as Readonly<Record<string, number>>,
  /** La zona con la que se mide un trozo en metros que no la dice (un `r=200` es trote: Z1). */
  zonaDeLoQueNoLaDice: "Z1",
} as const;

/** Metros de la unidad del ritmo: carrera por km, natación por 100 m. */
const METROS_DEL_RITMO: Partial<Record<DisciplineCode, number>> = { carrera: 1000, natacion: 100 };

/** Segundos por unidad (s/km en carrera, s/100 m en natación) en una zona; null = no consta. */
export type RitmoPorZona = (zona: string | null) => number | null;

/** Sus ritmos por disciplina (los que tienen metros). Ausente = sin dato: el de por defecto. */
export type RitmosDelAtleta = Partial<Record<"carrera" | "natacion", RitmoPorZona>>;

/**
 * Su ritmo por zona desde sus zonas (`AthleteDisciplineZones.zones`, la
 * cascada única): el punto medio de la banda. `null` = sin zonas.
 */
export function ritmoDesdeZonas(zonas: readonly ZoneRange[] | null | undefined): RitmoPorZona | null {
  if (!zonas || zonas.length === 0) return null;
  const porZona = new Map<number, number>();
  for (const z of zonas) {
    const n = zoneNumber(z.zoneCode);
    const lo = Number.isFinite(z.low) && z.low > 0 ? z.low : null;
    const hi = Number.isFinite(z.high) && z.high > 0 ? z.high : null;
    const v = lo != null && hi != null ? (lo + hi) / 2 : (lo ?? hi);
    if (n != null && v != null) porZona.set(n, v);
  }
  if (porZona.size === 0) return null;
  return (zona) => {
    const n = zoneNumber(zona);
    return n == null ? null : (porZona.get(n) ?? null);
  };
}

/** Sus ritmos de carrera y natación desde sus zonas por disciplina (`zonasDelAtletaCon`). */
export function ritmosDeSusZonas(
  zonas: ReadonlyArray<{ disciplineKind: string; zones: readonly ZoneRange[] }>,
): RitmosDelAtleta {
  const out: RitmosDelAtleta = {};
  for (const d of ["carrera", "natacion"] as const) {
    const r = ritmoDesdeZonas(zonas.find((z) => z.disciplineKind === d)?.zones);
    if (r) out[d] = r;
  }
  return out;
}

function ritmoPorDefecto(disciplina: DisciplineCode): RitmoPorZona {
  const tabla =
    disciplina === "natacion" ? PARAMETROS_DEL_TRASLADO.ritmoDeNadoPorDefecto : PARAMETROS_DEL_TRASLADO.ritmoDeCarreraPorDefecto;
  return (zona) => {
    const n = zoneNumber(zona);
    return n == null ? null : (tabla[`Z${n}`] ?? null);
  };
}

/** Un tiempo estimado, redondeado como él lo escribiría: 5″ por debajo de 2′, 15″ hasta 10′, 30″ por encima. */
export function redondearTiempoEstimado(segundos: number): number {
  const paso = segundos < 120 ? 5 : segundos < 600 ? 15 : 30;
  return Math.max(5, Math.round(segundos / paso) * paso);
}

/* -------------------------------------------------------------------------- */
/* Zonas en el texto                                                           */
/* -------------------------------------------------------------------------- */

const ZONA_EN_TEXTO = /(?<![A-Za-z])([zZ])\s?([1-8])(?!\d)/g;

/** Cada `Zn` del texto que pase de `tope`, al tope. */
function zonasAlTope(texto: string, tope: string | null): string {
  const t = zoneNumber(tope);
  if (t == null) return texto;
  return texto.replace(ZONA_EN_TEXTO, (m, z: string, n: string) => (Number(n) > t ? `${z}${t}` : m));
}

function zonaAlTope(zona: string | undefined, tope: string | null): string | undefined {
  const t = zoneNumber(tope);
  const n = zoneNumber(zona);
  if (zona == null || t == null || n == null || n <= t) return zona;
  return `Z${t}`;
}

/* -------------------------------------------------------------------------- */
/* Trasladar                                                                   */
/* -------------------------------------------------------------------------- */

export interface SesionTrasladada {
  /** El texto entero, con la cabecera del destino. */
  texto: string;
  /** Duración del texto en segundos (todo va en tiempo). */
  duracionS: number;
  /** La zona más alta que queda. */
  zona: string | null;
  /** Hubo zonas por encima del tope del destino (se bajaron). */
  alTope: boolean;
  /** El ritmo con que se pasaron los metros: el suyo o el de por defecto (null = no había metros). */
  ritmo: "suyo" | "por_defecto" | null;
}

function cabeceraDe(cabecera: string | null, destino: DisciplineCode): string {
  const etiqueta = ETIQUETA_DEL_LIBRE[destino];
  if (!cabecera) return etiqueta;
  const partes = cabecera.split(" · ");
  return [etiqueta, ...partes.slice(1)].join(" · ");
}

/** La forma de un árbol para comparar (sin el campo de dosis: tiempo o metros dan igual). */
function huella(steps: readonly Step[]): unknown {
  return steps.map((s) => ({
    t: s.type,
    r: s.reps ?? null,
    z: s.target?.zone ?? null,
    m: s.target?.modifier ?? null,
    zt: s.ramp_to?.zone ?? null,
    zf: s.ramp_from?.zone ?? null,
    n: s.note ?? null,
    c: s.children ? huella(s.children) : null,
  }));
}

/** El árbol esperado tras trasladar: metros → segundos (los de `segundosPorRuta`) y zonas al tope. */
function esperado(steps: readonly Step[], segundosPorRuta: ReadonlyMap<string, number>, tope: string | null, prefijo = ""): Step[] {
  return steps.map((s, i) => {
    const ruta = prefijo ? `${prefijo}.${i}` : String(i);
    const out: Step = { ...s };
    if (s.distance_m !== undefined) {
      delete out.distance_m;
      out.duration_s = segundosPorRuta.get(ruta);
    }
    if (s.target) out.target = { ...s.target, zone: zonaAlTope(s.target.zone, tope) };
    if (s.ramp_to) out.ramp_to = { ...s.ramp_to, zone: zonaAlTope(s.ramp_to.zone, tope) };
    if (s.ramp_from) out.ramp_from = { ...s.ramp_from, zone: zonaAlTope(s.ramp_from.zone, tope) };
    if (s.children) out.children = esperado(s.children, segundosPorRuta, tope, ruta);
    return out;
  });
}

function duraciones(steps: readonly Step[], prefijo = ""): Map<string, number | undefined> {
  const m = new Map<string, number | undefined>();
  steps.forEach((s, i) => {
    const ruta = prefijo ? `${prefijo}.${i}` : String(i);
    if (s.type !== "repeat") m.set(ruta, s.duration_s);
    if (s.children) for (const [k, v] of duraciones(s.children, ruta)) m.set(k, v);
  });
  return m;
}

/**
 * SU MISMA SESIÓN en `destino`. `null` = no se puede con garantías (no se lee,
 * hay una cantidad que el lector no mide, o lo trasladado no se lee igual).
 */
export function trasladarSesion(
  texto: string,
  p: { desde: DisciplineCode; a: DisciplineCode; ritmo?: RitmoPorZona | null; topeEnDestino?: string | null },
): SesionTrasladada | null {
  if (!texto.trim() || p.desde === p.a) return null;
  const { cabecera, cuerpo } = partirLibre(texto);
  const leida = leerSesion(cuerpo, p.desde);
  if (!leida || leida.dosisSinMedir) return null;
  const tope = p.topeEnDestino ?? null;

  // Los metros, a segundos con su ritmo en la zona del trozo.
  const unidad = METROS_DEL_RITMO[p.desde];
  const enMetros = leida.numeros.filter((n) => n.campo === "distance_m");
  if (enMetros.length > 0 && unidad == null) return null;
  const porDefecto = ritmoPorDefecto(p.desde);
  let usoElSuyo = false;
  let usoElDeDefecto = false;
  const segundosPorRuta = new Map<string, number>();
  const sustituciones: Array<{ inicio: number; fin: number; nuevo: string }> = [];
  for (const n of enMetros) {
    const paso = pasoEn(leida.structure.steps, n.rutas[0]!);
    const zonaDelPaso = paso?.type === "ramp" ? (paso.ramp_to?.zone ?? null) : (paso?.target?.zone ?? null);
    const zona = zonaDelPaso ?? PARAMETROS_DEL_TRASLADO.zonaDeLoQueNoLaDice;
    const suyo = p.ritmo?.(zona) ?? null;
    const ritmo = suyo ?? porDefecto(zona);
    if (ritmo == null) return null;
    if (suyo != null) usoElSuyo = true;
    else usoElDeDefecto = true;
    const s = redondearTiempoEstimado((n.valor / unidad!) * ritmo);
    for (const r of n.rutas) segundosPorRuta.set(r, s);
    sustituciones.push({ inicio: n.inicio, fin: n.fin, nuevo: escribirTiempo(s, "", cuerpo) });
  }
  let nuevo = cuerpo;
  for (const s of [...sustituciones].sort((a, b) => b.inicio - a.inicio)) nuevo = nuevo.slice(0, s.inicio) + s.nuevo + nuevo.slice(s.fin);
  const conTope = zonasAlTope(nuevo, tope);

  // El lector es el verificador: la misma forma, todo en tiempo y con los segundos pedidos.
  const leido = parseWorkoutDescription(conTope, p.a);
  if (!leido.structure || leido.status === "unparsed") return null;
  if (leida.status === "parsed" && leido.status !== "parsed") return null;
  const quiero = esperado(leida.structure.steps, segundosPorRuta, tope);
  if (JSON.stringify(huella(quiero)) !== JSON.stringify(huella(leido.structure.steps))) return null;
  const durQuiero = duraciones(quiero);
  const durTengo = duraciones(leido.structure.steps);
  for (const [ruta, d] of durQuiero) {
    const t = durTengo.get(ruta);
    if (d === undefined || t === undefined || Math.abs(d - t) > 1e-6) return null;
  }
  const w = summarizeWorkload(leido.structure);
  if (w.total_distance_m > 0) return null;
  return {
    texto: `${cabeceraDe(cabecera, p.a)}\n${conTope}`,
    duracionS: w.total_duration_s,
    zona: zonaDelTexto(conTope),
    alTope: conTope !== nuevo,
    ritmo: enMetros.length === 0 ? null : usoElSuyo && !usoElDeDefecto ? "suyo" : "por_defecto",
  };
}

function zonaDelTexto(texto: string): string | null {
  const z = maxZone(texto);
  return z == null ? null : `Z${z}`;
}

/* -------------------------------------------------------------------------- */
/* Recortar                                                                    */
/* -------------------------------------------------------------------------- */

export interface SesionRecortada {
  texto: string;
  /** Duración estimada (null = no se puede medir: lleva metros sin ritmo). */
  duracionS: number | null;
  zona: string | null;
  /** Los trozos quitados, tal cual estaban escritos. */
  quitados: string[];
  /** Se bajó en proporción por el factor de volumen. */
  enProporcion: boolean;
}

/** Redondeo de la (b) para lo recortado: minutos enteros desde el minuto, 5″ por debajo. */
function redondeoRecorte(valor: number, unidad: "m" | "s"): number {
  if (unidad === "m") return Math.max(25, Math.round(valor / 25) * 25);
  return valor >= 60 ? Math.max(60, Math.round(valor / 60) * 60) : Math.max(5, Math.round(valor / 5) * 5);
}

function tiempoDe(texto: string, disciplina: DisciplineCode, ritmo: RitmoPorZona | null | undefined): number | null {
  const p = parseWorkoutDescription(texto, disciplina);
  if (!p.structure) return null;
  const unidad = METROS_DEL_RITMO[disciplina];
  const def = ritmoPorDefecto(disciplina);
  const visitar = (steps: readonly Step[]): number | null => {
    let t = 0;
    for (const s of steps) {
      if (s.type === "repeat") {
        const dentro = visitar(s.children ?? []);
        if (dentro == null) return null;
        t += dentro * (s.reps ?? 1);
      } else if (s.duration_s !== undefined) t += s.duration_s;
      else if (s.distance_m !== undefined) {
        if (unidad == null) return null;
        const zona = (s.type === "ramp" ? s.ramp_to?.zone : s.target?.zone) ?? PARAMETROS_DEL_TRASLADO.zonaDeLoQueNoLaDice;
        const r = ritmo?.(zona) ?? def(zona);
        if (r == null) return null;
        t += (s.distance_m / unidad) * r;
      }
    }
    return t;
  };
  const t = visitar(p.structure.steps);
  return t == null ? null : Math.round(t);
}

/**
 * LA MISMA DISCIPLINA, con el tope y el factor de su etapa. `null` = no queda
 * nada que hacer, no se lee, o no cambia nada (ni pasa del tope ni sobra tiempo).
 */
export function recortarSesion(
  texto: string,
  p: { disciplina: DisciplineCode; tope: string | null; factor: number; duracionS: number | null; ritmo?: RitmoPorZona | null },
): SesionRecortada | null {
  if (!texto.trim()) return null;
  const { cabecera, cuerpo: crudo, volver } = partirLibre(texto);
  const cuerpo = crudo.replace(/\r\n/g, "\n").trim();
  const c = classifySession(cuerpo, p.disciplina);
  if (c.islands.length === 0) return null;
  // Los trozos se cortan de SU texto (con sus saltos de línea) si la
  // normalización no movió nada de sitio; si no, del normalizado.
  const base = c.text.length === cuerpo.length ? cuerpo : c.text;
  const t = zoneNumber(p.tope);
  const quitados: string[] = [];
  let cuerpoNuevo = "";
  let finAnterior: number | null = null;
  c.islands.forEach((isla, i) => {
    const trozo = base.slice(isla.start, isla.end);
    const z = maxZone(isla.text);
    const pasa = t != null && z != null && z > t;
    const borde = c.roles[i] === "preparation" || c.roles[i] === "cooldown";
    if (pasa && !borde) {
      quitados.push(trozo);
      return;
    }
    // El separador que él escribió delante de este trozo (salto de línea o espacio).
    const sep = finAnterior == null ? "" : base.slice(c.islands[i - 1]!.end, isla.start) || " ";
    cuerpoNuevo += sep + (pasa ? zonasAlTope(trozo, p.tope) : trozo);
    finAnterior = isla.end;
  });
  if (cuerpoNuevo.trim() === "") return null;
  const leido = parseWorkoutDescription(cuerpoNuevo, p.disciplina);
  if (!leido.structure || leido.status === "unparsed") return null;

  // El factor de volumen: si lo que queda dura más de lo que permite la etapa, en proporción.
  let duracionS = tiempoDe(cuerpoNuevo, p.disciplina, p.ritmo);
  let enProporcion = false;
  const permitido = p.factor < 1 && p.duracionS != null ? Math.max(300, Math.round((p.duracionS * p.factor) / 300) * 300) : null;
  if (permitido != null && duracionS != null && duracionS > permitido) {
    const b = bajarTodasEnProporcion(cuerpoNuevo, permitido / duracionS, p.disciplina, redondeoRecorte);
    if (b) {
      cuerpoNuevo = b.texto;
      duracionS = tiempoDe(cuerpoNuevo, p.disciplina, p.ritmo);
      enProporcion = true;
    } else duracionS = permitido;
  }
  if (quitados.length === 0 && !enProporcion && cuerpoNuevo === base) return null;
  return {
    texto: cabecera ? volver(cuerpoNuevo) : cuerpoNuevo,
    duracionS: duracionS ?? permitido,
    zona: zonaDelTexto(cuerpoNuevo),
    quitados,
    enProporcion,
  };
}
