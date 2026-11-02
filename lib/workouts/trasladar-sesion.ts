/**
 * trasladar-sesion.ts — SU MISMA SESIÓN DE TEXTO, en otra disciplina o
 * recortada en la suya. Las dos opciones que la lesión le enseña para una
 * sesión escrita a mano (Libres y huecos de texto del grupo); su decisión del
 * 29-oct-2026: «que elija yo cada vez» (no hay una por defecto).
 *
 *  · `trasladarSesion` — LA MISMA ESTRUCTURA en la disciplina destino. Lo que
 *    va en tiempo, igual; lo que va en metros pasa a segundos con SU ritmo en
 *    la zona de ese trozo (`ritmoDesdeZonas`, de sus zonas de la disciplina de
 *    origen) o, sin dato, con `PARAMETROS_DEL_TRASLADO` (a calibrar). Las zonas
 *    se quedan. La cabecera pasa a la del destino («Ciclismo»).
 *  · `ajustarAlDestino` — lo trasladado, con lo que manda en el destino (ronda 2
 *    de la batería, 2-nov-2026): lo que pasa del tope del destino (o de la zona
 *    suave de su celda) SE QUITA como al recortar —nunca un `3x20"Z2`—; su
 *    tiempo, por partes con `REGLAS_DEL_TRASLADO_Y_EL_RECORTE` (investigación
 *    del 2-nov, `docs/investigacion/lesion-traslado-y-recorte.md` §5.1:
 *    bici→carrera ×0,5, sin esprints máximos; carrera→bici lo suave ×2 y la
 *    calidad ×1), por la fase de su celda y hasta lo que permite el destino;
 *    y si al quitar se fue la parte principal, lo que falta se completa en
 *    suave antes de la vuelta a la calma.
 *  · `recortarSesion` — LA MISMA DISCIPLINA con el tope de zona de su etapa:
 *    los trozos del medio (activación y principal, `classifySession`) que
 *    pasan del tope SE QUITAN —un 3x100 Z8 bajado a Z2 no conserva su función
 *    y solo suma impacto— y el calentamiento y la vuelta a la calma SE QUEDAN
 *    (si alguno pasara del tope, se baja al tope). Si lo que queda dura más de
 *    lo que permite la etapa, el recorte de §5.2 (`llevarATiempo`): lo suave a
 *    su suelo, repeticiones enteras con su pausa, y solo con una el trozo y
 *    su pausa en proporción (con su piso en Z5); en andar-correr, Z4-Z5 → Z1-Z2.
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
import { cambiarDosis, cambiarDosisDeTodas, cambiarRecuperacion, cambiarReps, cambiarVueltas } from "./operadores";
import { parseWorkoutDescription, type DisciplineCode } from "./parser";
import { summarizeWorkload } from "./progression";
import { escribirTiempo, leerSesion, pasoEn, type PiezaLeida } from "./sesion-leida";
import { classifySession, conEsfuerzoMaximoComo, esEsfuerzoMaximo, maxZone } from "./segmentar-sesion";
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
  /**
   * Por debajo de esta fracción de la sesión, su texto es PARCIAL: solo dice la
   * serie (`2x(6x10" ALL OUT)` en una bici de 86′) y el resto va sin escribir.
   * Entonces el tiempo es el de la sesión, no el del texto. Sin respaldo: a calibrar.
   */
  fraccionDeUnTextoParcial: 0.75,
  /**
   * Lo que su texto recortado puede pasarse del tiempo que permite la etapa
   * (el redondeo a minutos enteros). Más, y no cabe: sus descansos no se bajan
   * (la mecánica (b) baja las piezas), así que una sesión de series puede no
   * llegar nunca a un tope corto. A calibrar.
   */
  holguraDelTiempoPermitido: 0.1,
} as const;

/**
 * LAS REGLAS DEL TRASLADO Y EL RECORTE por lesión, de la investigación del
 * 2-nov-2026 (`docs/investigacion/lesion-traslado-y-recorte.md` §5). TODAS son
 * parámetros que el entrenador retoca; cada una lleva su fuente y su grado.
 * Las leen `ajustarAlDestino`/`recortarSesion` (aquí) y la matriz de
 * sustitución (`lib/athletes/lesiones/matriz.ts`): un sitio para los factores.
 */
export const REGLAS_DEL_TRASLADO_Y_EL_RECORTE = {
  /**
   * C1 · Bici → carrera, en CUALQUIER tipo de sesión (series incluidas):
   * `t_carrera = t_bici × 0,5`. Factor ECO de la bici (Cejuela-Anta &
   * Esteve-Lanao 2011, J Hum Sport Exerc 6:218, tablas 2-3; OPINIÓN DE
   * EXPERTO): hasta 0,6 si entrena solo. Sustituye el 1:1 de las series, que
   * duplicaba las ECO.
   */
  biciACarrera: 0.5,
  /**
   * C1 · Tope de seguridad que manda sobre el factor: la carrera trasladada no
   * pasa de 1,10 × su carrera más larga de los últimos 30 días (Frandsen et al.
   * 2025, BJSM 59:e109380; MODERADA como asociación).
   */
  topeSobreSuCarreraMasLarga: 1.1,
  /**
   * C1 · Los esprints máximos de bici (ALL OUT, PMAX, «a tope») NUNCA se corren
   * al máximo en un traslado: pasan a progresivos submáximos ("progresivos") o
   * se quitan ("quitar"). Buchheit & Laursen 2013 (Sports Med 43:927; BAJA).
   */
  sprintsDeBiciACarrera: "progresivos" as "progresivos" | "quitar",
  /** C2 · Carrera → bici, lo SUAVE: ×2 (ECO; White 2003 usó 2:1). 1,7 si entrena solo. */
  carreraABiciSuave: 2,
  /** C2 · Carrera → bici, la CALIDAD: ×1 (INFERENCIA: doblar la calidad no tiene respaldo). */
  carreraABiciCalidad: 1,
  /** C2 · El techo de ese factor de calidad (la investigación da ×1 a ×1,5). */
  carreraABiciCalidadMaximo: 1.5,
  /** C3 · (1) El suelo de lo suave (calentamiento, vuelta a la calma) al recortar, en segundos. */
  sueloDeLoSuaveS: 300,
  /**
   * C3 · (3) Con una sola repetición que aún no cabe, su trozo no baja de esto
   * en Z5 o más (Millet 2003, Can J Appl Physiol 28:410: acortar el trozo hunde
   * el tiempo cerca del VO2max; MODERADA aguda).
   */
  pisoDelTrozoIntensoS: 60,
  /** C3 · (3) La zona desde la que rige ese piso. */
  zonaDelPisoIntenso: 5,
  /** C3 · (3) Un trozo que ya era así de corto (con su pausa corta) no tiene piso. */
  trozoCortoOriginalS: 30,
  /**
   * C3 · En andar-correr (la vuelta que aún limita el tiempo), la intensidad
   * vuelve la última: Z4-Z5 pasan a Z1-Z2 (George et al. 2024, Sports Med
   * 54:2247; MUY BAJA, único consenso disponible).
   */
  andarCorrer: { Z4: "Z1", Z5: "Z2" } as Readonly<Record<string, string>>,
  /** C3 · Las etapas que cuentan como andar-correr cuando además limitan el tiempo de la carrera. */
  etapasDeAndarCorrer: ["vuelta"] as readonly string[],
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

/** El árbol esperado tras trasladar: metros → segundos (los de `segundosPorRuta`). */
function esperado(steps: readonly Step[], segundosPorRuta: ReadonlyMap<string, number>, prefijo = ""): Step[] {
  return steps.map((s, i) => {
    const ruta = prefijo ? `${prefijo}.${i}` : String(i);
    const out: Step = { ...s };
    if (s.distance_m !== undefined) {
      delete out.distance_m;
      out.duration_s = segundosPorRuta.get(ruta);
    }
    if (s.children) out.children = esperado(s.children, segundosPorRuta, ruta);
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
  p: { desde: DisciplineCode; a: DisciplineCode; ritmo?: RitmoPorZona | null },
): SesionTrasladada | null {
  if (!texto.trim() || p.desde === p.a) return null;
  const { cabecera, cuerpo } = partirLibre(texto);
  const leida = leerSesion(cuerpo, p.desde);
  if (!leida || leida.dosisSinMedir) return null;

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
  // El lector es el verificador: la misma forma, todo en tiempo y con los segundos pedidos.
  const leido = parseWorkoutDescription(nuevo, p.a);
  if (!leido.structure || leido.status === "unparsed") return null;
  if (leida.status === "parsed" && leido.status !== "parsed") return null;
  const quiero = esperado(leida.structure.steps, segundosPorRuta);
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
    texto: `${cabeceraDe(cabecera, p.a)}\n${nuevo}`,
    duracionS: w.total_duration_s,
    zona: zonaDelTexto(nuevo),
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
  /** Se bajó en proporción (factor de volumen o tope de duración); en un texto parcial, solo el tiempo. */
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
 * Lo que dura SU TEXTO (con o sin cabecera), los metros con su ritmo en la zona
 * de cada trozo o, sin dato, con el de partida. `null` = no se lee o no se mide.
 */
export function duracionDelTexto(texto: string, disciplina: DisciplineCode, ritmo?: RitmoPorZona | null): number | null {
  const cuerpo = partirLibre(texto).cuerpo.replace(/\r\n/g, "\n").trim();
  return cuerpo ? tiempoDe(cuerpo, disciplina, ritmo) : null;
}

/**
 * Su texto solo dice la serie de una sesión más larga (`2x(6x10" ALL OUT)` en
 * una bici de 86′): lo escrito dura menos de `fraccionDeUnTextoParcial` de la
 * sesión. Entonces manda el tiempo de la sesión, no el del texto.
 */
export function esTextoParcial(duracionDelTextoS: number | null, duracionDeLaSesionS: number | null): boolean {
  if (duracionDelTextoS == null || duracionDeLaSesionS == null || duracionDeLaSesionS <= 0) return false;
  return duracionDelTextoS < duracionDeLaSesionS * PARAMETROS_DEL_TRASLADO.fraccionDeUnTextoParcial;
}

/** Lo que permite la etapa: su fracción del volumen (en múltiplos de 5′) y su tope de duración; null = sin límite. */
export function tiempoPermitido(p: { factor: number; duracionS: number | null; topeS?: number | null }): number | null {
  const porFactor = p.factor < 1 && p.duracionS != null ? Math.max(300, Math.round((p.duracionS * p.factor) / 300) * 300) : null;
  const tope = p.topeS ?? null;
  if (porFactor == null) return tope;
  return tope == null ? porFactor : Math.min(porFactor, tope);
}

/**
 * Su texto recortado cabe en lo que permite la etapa (con la holgura del
 * redondeo). `false` = ni recortado cabe: quien llama no lo enseña como si cupiera.
 */
export function cabeEnElTiempo(r: Pick<SesionRecortada, "duracionS">, permitido: number | null): boolean {
  return permitido == null || r.duracionS == null || r.duracionS <= permitido * (1 + PARAMETROS_DEL_TRASLADO.holguraDelTiempoPermitido);
}

/**
 * LA MISMA DISCIPLINA, con el tope de zona, el factor y el tope de duración de
 * su etapa. Un trozo AL MÁXIMO sin zona («ALL OUT», `esEsfuerzoMaximo`) pasa
 * cualquier tope: se quita (no se puede bajar al tope), también en los bordes.
 * Lo que aún dura más de lo que permite la etapa se recorta en el orden de la
 * investigación del 2-nov (`llevarATiempo`, C3): lo suave hasta su suelo,
 * repeticiones enteras, y solo con una el trozo y su pausa en proporción. En
 * andar-correr (`andarCorrer`), Z4-Z5 pasan a Z1-Z2. Si su texto es PARCIAL
 * (`esTextoParcial`), lo escrito no se encoge: baja el tiempo de la sesión.
 * `null` = no queda nada que hacer, no se lee, o no cambia nada.
 */
export function recortarSesion(
  texto: string,
  p: {
    disciplina: DisciplineCode;
    tope: string | null;
    factor: number;
    duracionS: number | null;
    ritmo?: RitmoPorZona | null;
    /** Tope de duración de la etapa (`tope_duracion`), en segundos. */
    topeS?: number | null;
    /** La etapa es de andar-correr (la vuelta que aún limita el tiempo): Z4-Z5 → Z1-Z2. */
    andarCorrer?: boolean;
  },
): SesionRecortada | null {
  if (!texto.trim()) return null;
  const { cabecera, cuerpo: crudo, volver } = partirLibre(texto);
  const cuerpo = crudo.replace(/\r\n/g, "\n").trim();
  const q = quitarLoQuePasaDelTope(cuerpo, p.disciplina, p.tope);
  if (!q) return null;
  const { base, quitados } = q;
  let cuerpoNuevo = q.cuerpo;
  if (cuerpoNuevo.trim() === "") return null;
  const leido = parseWorkoutDescription(cuerpoNuevo, p.disciplina);
  if (!leido.structure || leido.status === "unparsed") return null;

  let duracionS = tiempoDe(cuerpoNuevo, p.disciplina, p.ritmo);
  let enProporcion = false;
  const permitido = tiempoPermitido(p);
  if (esTextoParcial(tiempoDe(cuerpo, p.disciplina, p.ritmo), p.duracionS)) {
    // Su texto solo dice la serie: lo escrito se queda; el tiempo es el de la sesión, hasta lo que permita la etapa.
    duracionS = permitido != null && permitido < p.duracionS! ? permitido : p.duracionS;
    enProporcion = duracionS !== p.duracionS;
  } else if (permitido != null && duracionS != null && duracionS > permitido) {
    const llevado = llevarATiempo(cuerpoNuevo, p.disciplina, permitido, p.ritmo ?? null);
    if (llevado !== cuerpoNuevo) {
      cuerpoNuevo = llevado;
      duracionS = tiempoDe(cuerpoNuevo, p.disciplina, p.ritmo);
      enProporcion = true;
    } else duracionS = permitido;
  }
  // La puerta de andar-correr: la intensidad vuelve la última (George 2024).
  if (p.andarCorrer) cuerpoNuevo = aAndarCorrer(cuerpoNuevo);
  if (quitados.length === 0 && !enProporcion && cuerpoNuevo === base) return null;
  return {
    texto: cabecera ? volver(cuerpoNuevo) : cuerpoNuevo,
    duracionS: duracionS ?? permitido,
    zona: zonaDelTexto(cuerpoNuevo),
    quitados,
    enProporcion,
  };
}

/** Las zonas de calidad que en andar-correr pasan a suaves (`REGLAS_DEL_TRASLADO_Y_EL_RECORTE.andarCorrer`). */
function aAndarCorrer(texto: string): string {
  const mapa = REGLAS_DEL_TRASLADO_Y_EL_RECORTE.andarCorrer as Readonly<Record<string, string>>;
  return texto.replace(ZONA_EN_TEXTO, (m, z: string, n: string) => {
    const a = mapa[`Z${n}`];
    return a ? `${z}${a.slice(1)}` : m;
  });
}

/**
 * Los trozos que pasan del tope, fuera: los del medio (activación y principal,
 * `classifySession`) se quitan; el calentamiento y la vuelta a la calma se
 * quedan bajados al tope, salvo un «ALL OUT», que no tiene zona que bajar. Lo
 * comparten `recortarSesion` (su disciplina) y `ajustarAlDestino` (el
 * traslado). `null` = no se lee o no queda nada.
 */
function quitarLoQuePasaDelTope(
  cuerpo: string,
  disciplina: DisciplineCode,
  tope: string | null,
): { cuerpo: string; base: string; quitados: string[] } | null {
  const c = classifySession(cuerpo, disciplina);
  if (c.islands.length === 0) return null;
  // Los trozos se cortan de SU texto (con sus saltos de línea) si la
  // normalización no movió nada de sitio; si no, del normalizado.
  const base = c.text.length === cuerpo.length ? cuerpo : c.text;
  const t = zoneNumber(tope);
  const quitados: string[] = [];
  let nuevo = "";
  let finAnterior: number | null = null;
  c.islands.forEach((isla, i) => {
    const trozo = base.slice(isla.start, isla.end);
    const z = maxZone(isla.text);
    const alMaximo = t != null && t < 8 && esEsfuerzoMaximo(isla.text);
    const pasa = t != null && ((z != null && z > t) || alMaximo);
    const borde = c.roles[i] === "preparation" || c.roles[i] === "cooldown";
    if (pasa && (!borde || alMaximo)) {
      quitados.push(trozo);
      return;
    }
    // El separador que él escribió delante de este trozo (salto de línea o espacio).
    const sep = finAnterior == null ? "" : base.slice(c.islands[i - 1]!.end, isla.start) || " ";
    nuevo += sep + (pasa ? zonasAlTope(trozo, tope) : trozo);
    finAnterior = isla.end;
  });
  if (nuevo.trim() === "") return null;
  return { cuerpo: nuevo, base, quitados };
}

/**
 * Lo que falta hasta su tiempo, en suave, escrito como él lo escribe
 * (`32' Z1` o `32'Z1`): ANTES de la vuelta a la calma si la hay; si no, al
 * final. `null` = no se lee igual con el trozo nuevo.
 */
function rellenarEnSuave(cuerpo: string, disciplina: DisciplineCode, faltaS: number, zona: string): string | null {
  const min = Math.round(faltaS / 60);
  if (min < 1) return cuerpo;
  const trozo = `${min}'${/\d['’]\s+Z\d/i.test(cuerpo) ? " " : ""}${zona}`;
  const sep = cuerpo.includes("\n") ? "\n" : " ";
  const c = classifySession(cuerpo, disciplina);
  const ultima = c.islands.length > 1 && c.roles[c.islands.length - 1] === "cooldown" ? c.islands[c.islands.length - 1]! : null;
  const base = c.text.length === cuerpo.length ? cuerpo : null;
  const nuevo = ultima && base ? `${base.slice(0, ultima.start).replace(/\s+$/, "")}${sep}${trozo}${sep}${base.slice(ultima.start)}` : `${cuerpo}${sep}${trozo}`;
  const leido = parseWorkoutDescription(nuevo, disciplina);
  return leido.structure && leido.status !== "unparsed" ? nuevo : null;
}

export interface AjusteAlDestino {
  texto: string;
  duracionS: number;
  zona: string | null;
  /** Los trozos quitados por pasar del tope, tal cual estaban escritos. */
  quitados: string[];
  /** Se llevó a su tiempo (sus factores, lo que permite el destino). */
  escalado: boolean;
  /** Lo que se completó en suave al quitar la parte principal (segundos; 0 = nada). */
  rellenoS: number;
  /** Sus esprints máximos pasaron a progresivos (o se quitaron). */
  sprints: boolean;
}

/** Una pieza SUAVE suelta: sin repeticiones, en tiempo, en Z1-Z2 o sin zona («10' suaves»). */
function esSuave(p: PiezaLeida): boolean {
  return p.trabajo && p.unidad === "s" && p.multiplicador === 1 && !!p.dosis && (zoneNumber(p.zona) ?? 0) <= 2;
}

/** Una pieza de CALIDAD: Z3 o más. */
function esDeCalidad(p: PiezaLeida): boolean {
  return (zoneNumber(p.zona) ?? 0) >= 3;
}

/** Cada pieza suave × `factor` (con el suelo de lo suave si baja). */
function escalarLoSuave(cuerpo: string, disciplina: DisciplineCode, factor: number): string {
  if (factor === 1) return cuerpo;
  const s = leerSesion(cuerpo, disciplina);
  if (!s) return cuerpo;
  const suelo = REGLAS_DEL_TRASLADO_Y_EL_RECORTE.sueloDeLoSuaveS;
  const nuevas = new Map<number, { dosis: number }>();
  for (const p of s.piezas.filter(esSuave)) {
    const d = redondeoRecorte(p.valor * factor, "s");
    nuevas.set(p.indice, { dosis: factor < 1 ? Math.max(Math.min(p.valor, suelo), d) : d });
  }
  return cambiarDosisDeTodas(s, nuevas)?.texto ?? cuerpo;
}

/** Cada pieza de calidad × `factor` (solo para subir: la calidad no se encoge por pieza, C1). */
function escalarLaCalidad(cuerpo: string, disciplina: DisciplineCode, factor: number): string {
  if (factor <= 1) return cuerpo;
  const s = leerSesion(cuerpo, disciplina);
  if (!s) return cuerpo;
  const nuevas = new Map(s.piezas.filter((p) => esDeCalidad(p) && p.dosis).map((p) => [p.indice, { dosis: redondeoRecorte(p.valor * factor, p.unidad) }] as const));
  return cambiarDosisDeTodas(s, nuevas)?.texto ?? cuerpo;
}

/** El tiempo de lo suave suelto de un cuerpo (lo demás es su calidad, sus progresivos y sus pausas). */
function tiempoSuave(cuerpo: string, disciplina: DisciplineCode): number {
  const s = leerSesion(cuerpo, disciplina);
  return s ? s.piezas.filter(esSuave).reduce((t, p) => t + p.valor, 0) : 0;
}

/**
 * Su sesión YA TRASLADADA, con lo que manda en el destino y la investigación
 * del 2-nov (`docs/investigacion/lesion-traslado-y-recorte.md` §5.1):
 *  · sus esprints máximos, si el destino es carrera, a progresivos (o fuera);
 *  · fuera lo que pasa de `tope` (como al recortar);
 *  · su tiempo: lo suave × `factorSuave`, la calidad × `factorCalidad`, por
 *    `factorDeFase` (el pico de su celda) y hasta lo que permite el destino
 *    (`factorDelDestino`, `topeS`). Lo suave se escala; la calidad conserva
 *    su trozo y su zona (sube solo si su factor pasa de 1); si aún sobra, el
 *    recorte de C3 (`llevarATiempo`: lo suave a su suelo, repeticiones enteras);
 *  · si se quitó algo y lo que queda se queda corto, lo que falta en suave
 *    antes de la vuelta a la calma; y lo suave seguido de la misma zona, junto.
 * Un texto PARCIAL no se encoge ni se rellena: su tiempo es el de la sesión
 * por sus factores. `{ noCabe }` = no queda nada o no se puede llevar a su tiempo.
 */
export function ajustarAlDestino(
  texto: string,
  p: {
    disciplina: DisciplineCode;
    tope: string | null;
    duracionDeLaSesionS: number;
    zonaDeRelleno: string;
    factorSuave: number;
    factorCalidad: number;
    factorDeFase?: number;
    factorDelDestino?: number;
    topeS?: number | null;
    sprints?: "progresivos" | "quitar" | null;
  },
): AjusteAlDestino | { noCabe: string } {
  const { cabecera, volver, cuerpo: crudo } = partirLibre(texto);
  let cuerpo = crudo.replace(/\r\n/g, "\n").trim();
  const enTexto = tiempoDe(cuerpo, p.disciplina, null);
  if (!cuerpo || enTexto == null) return { noCabe: "no la leo entera para pasarla" };
  // 1 · Sus esprints máximos no se corren al máximo (Buchheit & Laursen 2013).
  let sprints = false;
  let tope = p.tope;
  if (p.sprints && esEsfuerzoMaximo(cuerpo)) {
    sprints = true;
    if (p.sprints === "progresivos") cuerpo = conEsfuerzoMaximoComo(cuerpo, "progresivos");
    else if (zoneNumber(tope) == null || zoneNumber(tope)! >= 8) tope = "Z7";
  }
  // 2 · Lo que pasa del tope, fuera.
  const q = quitarLoQuePasaDelTope(cuerpo, p.disciplina, tope);
  if (!q) return { noCabe: tope ? `no queda nada por debajo de ${tope}` : "no la leo entera para pasarla" };
  let nuevo = q.cuerpo;
  const fuera = (x: Omit<AjusteAlDestino, "zona">): AjusteAlDestino => ({ ...x, texto: cabecera ? volver(x.texto) : x.texto, zona: zonaDelTexto(x.texto) });
  // 3 · Su tiempo: sus partes por sus factores, hasta lo que permite el destino.
  const fase = p.factorDeFase ?? 1;
  const conPermiso = (t: number) => {
    const permitido = tiempoPermitido({ factor: p.factorDelDestino ?? 1, duracionS: t, topeS: p.topeS ?? null });
    return permitido != null ? Math.min(t, permitido) : t;
  };
  if (esTextoParcial(enTexto, p.duracionDeLaSesionS)) {
    const objetivo = conPermiso(Math.round((p.duracionDeLaSesionS * p.factorSuave * fase) / 60) * 60);
    return fuera({ texto: nuevo, duracionS: objetivo, quitados: q.quitados, escalado: objetivo !== p.duracionDeLaSesionS, rellenoS: 0, sprints });
  }
  const suave = tiempoSuave(cuerpo, p.disciplina);
  const objetivo = conPermiso(Math.round(((suave * p.factorSuave + (enTexto - suave) * p.factorCalidad) * fase) / 60) * 60);
  nuevo = escalarLaCalidad(escalarLoSuave(nuevo, p.disciplina, p.factorSuave), p.disciplina, p.factorCalidad);
  let duracionS = tiempoDe(nuevo, p.disciplina, null);
  if (duracionS == null) return { noCabe: "no la leo entera para pasarla" };
  const h = PARAMETROS_DEL_TRASLADO.holguraDelTiempoPermitido;
  if (duracionS > objetivo * (1 + h)) {
    nuevo = llevarATiempo(nuevo, p.disciplina, objetivo, null);
    duracionS = tiempoDe(nuevo, p.disciplina, null) ?? duracionS;
    if (duracionS > objetivo * (1 + h)) return { noCabe: `no puedo llevarla a ${Math.round(objetivo / 60)}′` };
  }
  // 4 · Se fue la parte principal: lo que falta, en suave, antes de la vuelta a la calma.
  let rellenoS = 0;
  if (q.quitados.length > 0 && duracionS < objetivo - 60) {
    const r = rellenarEnSuave(nuevo, p.disciplina, objetivo - duracionS, p.zonaDeRelleno);
    const d = r && r !== nuevo ? tiempoDe(r, p.disciplina, null) : null;
    if (r && d != null) {
      rellenoS = d - duracionS;
      nuevo = r;
      duracionS = d;
    }
  }
  // Tras quitar o completar, lo suave seguido de la misma zona va junto: «20'Z1 39'Z1 10'Z1» → «69'Z1».
  if (q.quitados.length > 0 || rellenoS > 0) nuevo = juntarLoSuave(nuevo, p.disciplina);
  // Un tope de duración es DURO: lo que el redondeo de los trozos deja por encima (dentro de la holgura) no pasa a la sesión.
  if (p.topeS != null) duracionS = Math.min(duracionS, p.topeS);
  return fuera({ texto: nuevo, duracionS, quitados: q.quitados, escalado: nuevo !== q.cuerpo, rellenoS, sprints });
}

/**
 * C3 · el recorte a un tope de tiempo, en el orden de la investigación del
 * 2-nov (§5.2; Millet 2003, Seiler 2013): (1) lo suave hasta su suelo
 * (`sueloDeLoSuaveS`), en proporción; (2) repeticiones ENTERAS con su pausa de
 * la serie (Z3 arriba o sus vueltas), la que deje la sesión más cerca de su
 * tiempo, una a una; (3) solo si queda una y aún no cabe, el trozo y su pausa
 * en la misma proporción, nunca por debajo de `pisoDelTrozoIntensoS` en Z5
 * arriba (salvo que el trozo ya fuera corto). Nunca deja una pieza a 0.
 */
function llevarATiempo(cuerpo: string, disciplina: DisciplineCode, objetivoS: number, ritmo: RitmoPorZona | null): string {
  const R = REGLAS_DEL_TRASLADO_Y_EL_RECORTE;
  const tope = objetivoS * (1 + PARAMETROS_DEL_TRASLADO.holguraDelTiempoPermitido);
  const dur = (t: string) => tiempoDe(t, disciplina, ritmo);
  let texto = cuerpo;
  const sobra = () => (dur(texto) ?? 0) > tope;
  if (!sobra()) return texto;
  // 1 · Lo suave, hasta su suelo.
  {
    const s = leerSesion(texto, disciplina);
    const suaves = s ? s.piezas.filter((p) => esSuave(p) && p.valor > R.sueloDeLoSuaveS) : [];
    const reducible = suaves.reduce((t, p) => t + (p.valor - R.sueloDeLoSuaveS), 0);
    if (s && reducible > 0) {
      const k = Math.min(1, ((dur(texto) ?? 0) - objetivoS) / reducible);
      const nuevas = new Map(suaves.map((p) => [p.indice, { dosis: Math.max(R.sueloDeLoSuaveS, redondeoRecorte(p.valor - (p.valor - R.sueloDeLoSuaveS) * k, "s")) }] as const));
      const a = cambiarDosisDeTodas(s, nuevas);
      if (a) texto = a.texto;
    }
  }
  // 2 · Repeticiones enteras de la serie, con su pausa, mientras sobre.
  for (let i = 0; i < 40 && sobra(); i++) {
    const d = dur(texto)!;
    const s = leerSesion(texto, disciplina);
    if (!s) break;
    const deLaSerie = s.piezas.filter(esDeCalidad);
    if (deLaSerie.length === 0) break;
    const candidatos = [
      ...deLaSerie.filter((x) => x.reps && !x.reps.fijo && x.repsValor > 1).map((x) => cambiarReps(s, x, x.repsValor - 1)),
      s.vueltas && s.vueltas.valor > 1 ? cambiarVueltas(s, s.vueltas.valor - 1) : null,
    ]
      .filter((x): x is NonNullable<typeof x> => x != null)
      .map((x) => ({ texto: x.texto, d: dur(x.texto) }))
      .filter((x): x is { texto: string; d: number } => x.d != null && x.d < d);
    if (candidatos.length === 0) break;
    candidatos.sort((a, b) => Math.abs(a.d - objetivoS) - Math.abs(b.d - objetivoS));
    texto = candidatos[0]!.texto;
  }
  // 3 · Una sola repetición que aún no cabe: su trozo y su pausa en proporción, con su piso.
  if (sobra()) {
    const s = leerSesion(texto, disciplina);
    const una = s?.piezas.find((x) => esDeCalidad(x) && x.unidad === "s" && x.dosis && x.repsValor === 1 && x.multiplicador === 1);
    if (s && una) {
      const pausa = una.recuperacion && !una.recuperacion.fijo && una.recuperacion.campo === "duration_s" ? una.recuperacion.valor : 0;
      const total = una.valor + pausa;
      const f = Math.max(0, (total - ((dur(texto) ?? 0) - objetivoS)) / total);
      const piso = (zoneNumber(una.zona) ?? 0) >= R.zonaDelPisoIntenso && una.valor > R.trozoCortoOriginalS ? R.pisoDelTrozoIntensoS : 5;
      const dosis = Math.max(piso, redondeoRecorte(una.valor * f, "s"));
      const a = cambiarDosis(s, una, dosis);
      if (a) {
        texto = a.texto;
        if (pausa > 0) {
          const s2 = leerSesion(texto, disciplina);
          const p2 = s2?.piezas[una.indice];
          const r = s2 && p2 ? cambiarRecuperacion(s2, p2, redondeoRecorte(pausa * (dosis / una.valor), "s")) : null;
          if (r) texto = r.texto;
        }
      }
    }
  }
  return texto;
}

/** Dos trozos suaves sueltos seguidos, en tiempo y de la misma zona: `20'Z1 39'Z1`, `20' Z1\n39' Z1`. */
const SUAVE_SUELTO = /(^|\s)(\d+)(['’])( ?)(Z[12])(\s+)(\d+)['’] ?\5(?=\s|$)/;

/**
 * Los trozos suaves seguidos de la misma zona, en uno (`20'Z1 39'Z1 10'Z1` →
 * `69'Z1`). Una vuelta a la calma escrita a su manera (`10' suaves`) se queda
 * aparte: no dice zona. Si lo juntado no dura lo mismo, se queda como estaba.
 */
function juntarLoSuave(cuerpo: string, disciplina: DisciplineCode): string {
  let texto = cuerpo;
  for (let i = 0; i < 20; i++) {
    const nuevo = texto.replace(
      SUAVE_SUELTO,
      (_m, antes: string, a: string, ap: string, esp: string, zona: string, _sep: string, b: string) => `${antes}${Number(a) + Number(b)}${ap}${esp}${zona}`,
    );
    if (nuevo === texto) break;
    texto = nuevo;
  }
  if (texto === cuerpo) return cuerpo;
  const antes = tiempoDe(cuerpo, disciplina, null);
  const despues = tiempoDe(texto, disciplina, null);
  return antes != null && despues === antes ? texto : cuerpo;
}

/** El tramo continuo de trabajo más largo (segundos) de un cuerpo; null = no se lee. */
function tramoMasLargo(cuerpo: string, disciplina: DisciplineCode): number | null {
  const p = parseWorkoutDescription(cuerpo, disciplina);
  if (!p.structure || p.status === "unparsed") return null;
  let max = 0;
  const visitar = (steps: readonly Step[]) => {
    for (const s of steps) {
      if (s.type === "repeat") visitar(s.children ?? []);
      else if (s.type !== "rest" && s.duration_s !== undefined) max = Math.max(max, s.duration_s);
    }
  };
  visitar(p.structure.steps);
  return max;
}

/** Un tramo suelto en tiempo, con su zona o su «suave(s)»: `65'Z1`, `12' Z1`, `10' suaves`. */
const TRAMO_SUELTO = /(^|\s)(\d+)(['’])(\s?)(Z[1-8]|suaves?)(?=[\s,.;]|$)/gi;

/**
 * Su `tope_bloque`: cada tramo SUELTO más largo que `topeS` pasa a bloques de
 * `topeS` (en minutos enteros) con `pausaS` entre ellos —`65'Z1` con 8′ →
 * `8x8'Z1 r=1'`—; lo demás, igual. Devuelve el texto (el mismo si no hay nada
 * que partir) o `null` si queda algún tramo continuo que no sé partir (dentro
 * de una serie, en metros) o no se lee igual. Lo llama
 * `lib/athletes/lesiones/por-zona.ts`.
 */
export function partirEnBloques(texto: string, disciplina: DisciplineCode, topeS: number, pausaS: number): string | null {
  const { cabecera, cuerpo: crudo, volver } = partirLibre(texto);
  const cuerpo = crudo.replace(/\r\n/g, "\n").trim();
  const antes = tramoMasLargo(cuerpo, disciplina);
  if (antes == null) return null;
  if (antes <= topeS) return texto;
  const bloqueMin = Math.max(1, Math.floor(topeS / 60));
  const pausa = pausaS % 60 === 0 ? `${pausaS / 60}'` : `${pausaS}"`;
  const nuevo = cuerpo.replace(TRAMO_SUELTO, (m, antesDe: string, min: string, ap: string, esp: string, zona: string) => {
    const total = Number(min);
    if (total * 60 <= topeS) return m;
    const n = Math.max(2, Math.round(total / bloqueMin));
    return `${antesDe}${n}x${bloqueMin}${ap}${esp}${zona} r=${pausa}`;
  });
  const despues = tramoMasLargo(nuevo, disciplina);
  if (despues == null || despues > topeS) return null;
  return cabecera ? volver(nuevo) : nuevo;
}
