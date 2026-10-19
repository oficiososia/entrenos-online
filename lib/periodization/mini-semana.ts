/**
 * mini-semana.ts — LA MINI SEMANA DE UN BLOQUE (mesociclo), lo puro. Lo pidió
 * el entrenador el 19-oct-2026 («para cada mesociclo me salga un mini día de
 * la semana para poner los entrenos que quiero: lunes suave largo nadando, gym
 * y carrera fácil; martes series bici Z4 con nadar Z6…»). Diseño y decisiones
 * (todas aprobadas el 19-oct con la opción recomendada):
 * docs/specs/mini-semana-mesociclo/propuesta.md §4, §6 y §8.
 *
 * El modelo: cada bloque puede tener su mini semana, una lista de SESIONES
 * TIPO (día, orden en el día, deporte, tipo, zonas, carácter base/específico,
 * duración, nota), sin entreno: dice QUÉ y CUÁNDO; el peldaño y la dosis
 * siguen siendo del código. En BD: `mesocycle_week_sessions` +
 * `mesocycles.semana_tipo_propia` (migración 20261018190000). Un bloque SIN
 * mini semana propia usa la semana tipo de la temporada (los días de larga y
 * calidad de `periodization_day_preferences`), como hasta hoy (decisión 17).
 *
 * QUÉ EXPORTA, Y PARA QUIÉN (API estable: la usan F2-F7 del diseño):
 *
 *   Vocabulario y tipos
 *   · `DISCIPLINAS_DE_LA_MINI_SEMANA`, `TIPOS_DE_SESION`, `CARACTERES_DE_SESION`,
 *     `TIPOS_DE_LA_DISCIPLINA(d)` — las listas cerradas (las mismas del CHECK
 *     de la migración);
 *   · `SesionTipo`, `MiniSemanaDelBloque` — la forma en memoria (zonas como
 *     lista; en BD texto «Z4,Z6», `zonasDeFoco`/`zonaDeFocoAColumna`);
 *   · `PARAMETROS_MINI_SEMANA` — los números de doctrina A CALIBRAR con él
 *     (zona de la larga heredada, días de entreno sin aviso, paso de duración).
 *
 *   Lo que RIGE (motores, «＋», «Poner la semana», mapa, MCP)
 *   · `pinesDeLaMiniSemana(sesiones)` — los días de LARGA y de CALIDAD
 *     DERIVADOS (los mismos `DayPreferenceItem` de la semana tipo). Hoy solo
 *     lo llaman sus tests: el «＋» lee las sesiones del día del bloque
 *     (`cargarReglasDelDia`) y no pasa por los pines;
 *   · `esSesionDeCalidad(s)` — `series` con zona ≥ Z3, o sin zona aún;
 *   · `sesionesDelDia(sesiones, dia, disciplina?)` — las de un día, en orden;
 *   · `textoDeLaSesion(s)` — «Nado · larga · Z2 · 1h30» (título de un hueco
 *     sin entreno, texto inicial de «Pide un entreno»);
 *   · `zonasEfectivas(s)` — sus zonas o, si no puso, la de su tipo por
 *     defecto (`PARAMETROS_MINI_SEMANA.zonaPorDefecto`, a calibrar);
 *   · `resumenDeLaMiniSemana(sesiones)` — el pie del panel: por deporte,
 *     sesiones y duración; días de entreno y los de más (decisión 12).
 *
 *   Herencia (decisión 8)
 *   · `bloqueAnterior(bloques, mesocicloId)` — el bloque de antes en el plan;
 *   · `sesionesDesdeLosPines(pines, nuevoId)` — la semana tipo de la
 *     temporada traducida a sesiones (larga → `larga` Z2, calidad → `series`
 *     sin zona);
 *   · `copiarSesiones(sesiones, nuevoId)` — las mismas con ids nuevos;
 *   · `puntoDePartida({ bloque, anterior, pinesDeLaTemporada, nuevoId })` —
 *     de dónde arranca el primer toque de un bloque sin la suya: la del bloque
 *     anterior si la tiene; si no, la de la temporada traducida. Es lo que el
 *     panel enseña en borde de puntos (propuesta) mientras no es suya.
 *
 *   Gestos del panel (puros; el panel guarda TODO tras cada uno, decisión 18)
 *   · `anadirSesion`, `cambiarSesion`, `alternarZonaDeLaSesion`,
 *     `quitarSesion`, `moverSesion` — devuelven `ResultadoDelGesto`;
 *   · `validarMiniSemana(sesiones)` — lo que el servidor exige antes de
 *     escribir (y los gestos nunca producen algo que no pase): enumerados,
 *     gimnasio ⇔ `gym` sin zona ni carácter, (día, orden) único, ids únicos,
 *     duración y nota, y el TOPE de largas por deporte
 *     (`MAX_LONG_PINS_PER_DISCIPLINE`, el mismo de la semana tipo).
 *
 * Lo leen y escriben `mini-semana-queries.ts` (BD), las acciones
 * `app/(app)/periodization/mini-semana-actions.ts`, el panel
 * `components/periodization/mapa-temporada/mini-semana-del-bloque.tsx` y el
 * «＋» (`cargarReglasDelDia`, sugeridor-de-huecos-datos.ts). PURO: sin BD.
 */

import { VALID_ZONE_CODES, type ZoneCode } from "@/lib/library/types";
import { zoneNumber } from "@/lib/zones";
import { MAX_LONG_PINS_PER_DISCIPLINE, type DayPreferenceItem } from "./day-preferences";
import { ZONA_MINIMA_DE_CALIDAD } from "./mapa-temporada/casilla-deducida";
import { zonasDeFoco } from "./mapa-temporada/zonas-de-foco";

/* -------------------------------------------------------------------------- */
/* Vocabulario                                                                 */
/* -------------------------------------------------------------------------- */

/** Los deportes de una sesión tipo (los códigos de `INTENT_DISCIPLINES`). */
export const DISCIPLINAS_DE_LA_MINI_SEMANA = ["natacion", "ciclismo", "carrera", "gimnasio"] as const;
export type DisciplinaDeLaMiniSemana = (typeof DISCIPLINAS_DE_LA_MINI_SEMANA)[number];

/** Los tipos de sesión (decisión 1). `gym` solo en gimnasio, y gimnasio solo `gym`. */
export const TIPOS_DE_SESION = ["suave", "larga", "series", "tecnica", "gym"] as const;
export type TipoDeSesion = (typeof TIPOS_DE_SESION)[number];

/** El carácter de una sesión (decisión 2: uno por sesión). `null` = el de la fase del bloque. */
export const CARACTERES_DE_SESION = ["base", "especifico"] as const;
export type CaracterDeSesion = (typeof CARACTERES_DE_SESION)[number];

/** Longitud máxima de la nota (la del CHECK de la migración). */
export const NOTA_MAXIMA = 200;

/** Una duración por encima de esto es un error de tecleo, no una sesión (12 h). */
export const DURACION_MAXIMA_S = 12 * 3600;

/**
 * Los números de doctrina de la mini semana que NO ha dado el entrenador:
 * todos A CALIBRAR con él (propuesta §4.1, §6.2; decisión 12). Variables con
 * nombre, nunca un número suelto en el código.
 */
export const PARAMETROS_MINI_SEMANA = {
  /** La zona con la que entra una larga heredada de la temporada (§4.5). */
  zonaDeLaLargaHeredada: "Z2" as ZoneCode,
  /** La zona que se entiende si él no pone ninguna, por tipo (§4.1). `series` no tiene. */
  zonaPorDefecto: {
    suave: ["Z2"],
    larga: ["Z2"],
    tecnica: ["Z1", "Z2"],
    series: [],
    gym: [],
  } as Record<TipoDeSesion, ZoneCode[]>,
  /** Días de entreno a partir de los cuales el pie marca el de más (hoy el sistema pide 2 de descanso). */
  diasDeEntrenoSinAviso: 5,
  /** El paso de − / + de la duración en el panel. */
  pasoDeDuracionS: 15 * 60,
} as const;

/** Los tipos que admite un deporte. */
export function TIPOS_DE_LA_DISCIPLINA(d: DisciplinaDeLaMiniSemana): readonly TipoDeSesion[] {
  return d === "gimnasio" ? ["gym"] : ["suave", "larga", "series", "tecnica"];
}

/** Una sesión tipo del bloque. */
export interface SesionTipo {
  /** uuid: lo pone quien la crea (el panel), y se conserva al guardar. */
  id: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  /** Orden dentro del día, desde 0. */
  orden: number;
  disciplina: DisciplinaDeLaMiniSemana;
  tipo: TipoDeSesion;
  /** Zonas, ordenadas y sin repetir; vacío = sin zona (siempre en gimnasio). */
  zonas: ZoneCode[];
  caracter: CaracterDeSesion | null;
  /** `null` = la pone el sistema con las horas del bloque (decisión 4). */
  duracionS: number | null;
  nota: string | null;
}

/** La mini semana de UN bloque del plan, tal como se lee. */
export interface MiniSemanaDelBloque {
  mesocicloId: string;
  inicio: string;
  fin: string;
  /** `true` = tiene la suya (aunque esté vacía); `false` = usa la de la temporada. */
  propia: boolean;
  /** Sus sesiones (vacío si no es propia), ordenadas por día y orden. */
  sesiones: SesionTipo[];
}

export type ResultadoDelGesto = { ok: true; sesiones: SesionTipo[] } | { ok: false; error: string };

const NOMBRE: Record<DisciplinaDeLaMiniSemana, string> = {
  natacion: "Nado",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Gym",
};
const NOMBRE_DEL_TIPO: Record<TipoDeSesion, string> = {
  suave: "suave",
  larga: "larga",
  series: "series",
  tecnica: "técnica",
  gym: "fuerza",
};
const NOMBRE_DEL_CARACTER: Record<CaracterDeSesion, string> = { base: "base", especifico: "específico" };

/* -------------------------------------------------------------------------- */
/* Lectura                                                                     */
/* -------------------------------------------------------------------------- */

/** Por día y orden. PURA (no muta). */
export function ordenarSesiones(sesiones: readonly SesionTipo[]): SesionTipo[] {
  return [...sesiones].sort((a, b) => a.dia - b.dia || a.orden - b.orden);
}

/** Las sesiones de un día (y de un deporte, si se pide), en su orden. PURA. */
export function sesionesDelDia(sesiones: readonly SesionTipo[], dia: number, disciplina?: string): SesionTipo[] {
  return ordenarSesiones(sesiones.filter((s) => s.dia === dia && (disciplina == null || s.disciplina === disciplina)));
}

/** ¿Es una sesión de CALIDAD? `series` con alguna zona ≥ Z3, o `series` aún sin zona (heredada). PURA. */
export function esSesionDeCalidad(s: Pick<SesionTipo, "tipo" | "zonas">): boolean {
  if (s.tipo !== "series") return false;
  if (s.zonas.length === 0) return true;
  return s.zonas.some((z) => (zoneNumber(z) ?? 0) >= ZONA_MINIMA_DE_CALIDAD);
}

/** Sus zonas o, si no puso ninguna, las de su tipo por defecto (a calibrar). PURA. */
export function zonasEfectivas(s: Pick<SesionTipo, "tipo" | "zonas">): ZoneCode[] {
  return s.zonas.length > 0 ? [...s.zonas] : [...PARAMETROS_MINI_SEMANA.zonaPorDefecto[s.tipo]];
}

/**
 * Los días de LARGA y de CALIDAD que DERIVAN de la mini semana, en la forma
 * de la semana tipo (`DayPreferenceItem`): larga = un día con una sesión
 * `larga` de ese deporte; calidad = un día con una sesión de calidad
 * (`esSesionDeCalidad`). Sin gimnasio (la semana tipo no lo tiene). Sin topes:
 * es lo que él puso. Orden determinista (deporte, tipo, día). PURA.
 */
export function pinesDeLaMiniSemana(sesiones: readonly SesionTipo[]): DayPreferenceItem[] {
  const vistos = new Set<string>();
  const out: DayPreferenceItem[] = [];
  for (const s of sesiones) {
    if (s.disciplina === "gimnasio") continue;
    const slotKind = s.tipo === "larga" ? "larga" : esSesionDeCalidad(s) ? "calidad" : null;
    if (!slotKind) continue;
    const k = `${s.disciplina}|${slotKind}|${s.dia}`;
    if (vistos.has(k)) continue;
    vistos.add(k);
    out.push({ disciplineCode: s.disciplina, slotKind, dayOfWeek: s.dia });
  }
  return out.sort(
    (a, b) => a.disciplineCode.localeCompare(b.disciplineCode) || a.slotKind.localeCompare(b.slotKind) || a.dayOfWeek - b.dayOfWeek,
  );
}

/** «1h30», «45'», «2h». PURA. */
export function textoDeDuracion(s: number): string {
  const min = Math.round(s / 60);
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}'`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

/** «Nado · larga · Z2 · base · 1h30» (lo que tenga). PURA. */
export function textoDeLaSesion(s: SesionTipo): string {
  return [
    NOMBRE[s.disciplina],
    s.tipo === "gym" ? null : NOMBRE_DEL_TIPO[s.tipo],
    s.zonas.length > 0 ? s.zonas.join("+") : null,
    s.caracter ? NOMBRE_DEL_CARACTER[s.caracter] : null,
    s.duracionS != null ? textoDeDuracion(s.duracionS) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export interface ResumenDeLaMiniSemana {
  porDisciplina: Array<{ disciplina: DisciplinaDeLaMiniSemana; sesiones: number; duracionS: number; sinDuracion: number }>;
  /** La suma de las duraciones puestas (las que no tienen no cuentan). */
  duracionS: number;
  diasDeEntreno: number;
  /** Días de entreno por encima de `diasDeEntrenoSinAviso` (decisión 12: se marca, no se bloquea). */
  diasDeMas: number;
}

/** El pie del panel. PURA. */
export function resumenDeLaMiniSemana(sesiones: readonly SesionTipo[]): ResumenDeLaMiniSemana {
  const porDisciplina = DISCIPLINAS_DE_LA_MINI_SEMANA.map((disciplina) => {
    const suyas = sesiones.filter((s) => s.disciplina === disciplina);
    return {
      disciplina,
      sesiones: suyas.length,
      duracionS: suyas.reduce((n, s) => n + (s.duracionS ?? 0), 0),
      sinDuracion: suyas.filter((s) => s.duracionS == null).length,
    };
  }).filter((x) => x.sesiones > 0);
  const diasDeEntreno = new Set(sesiones.map((s) => s.dia)).size;
  return {
    porDisciplina,
    duracionS: porDisciplina.reduce((n, x) => n + x.duracionS, 0),
    diasDeEntreno,
    diasDeMas: Math.max(0, diasDeEntreno - PARAMETROS_MINI_SEMANA.diasDeEntrenoSinAviso),
  };
}

/* -------------------------------------------------------------------------- */
/* Herencia (decisión 8)                                                       */
/* -------------------------------------------------------------------------- */

/** El bloque de antes de `mesocicloId` en el plan (por fecha de inicio), o `null`. PURA. */
export function bloqueAnterior<B extends Pick<MiniSemanaDelBloque, "mesocicloId" | "inicio">>(
  bloques: readonly B[],
  mesocicloId: string,
): B | null {
  const orden = [...bloques].sort((a, b) => a.inicio.localeCompare(b.inicio));
  const i = orden.findIndex((b) => b.mesocicloId === mesocicloId);
  return i > 0 ? orden[i - 1]! : null;
}

/** Las mismas sesiones con ids nuevos. PURA. */
export function copiarSesiones(sesiones: readonly SesionTipo[], nuevoId: () => string): SesionTipo[] {
  return ordenarSesiones(sesiones).map((s) => ({ ...s, zonas: [...s.zonas], id: nuevoId() }));
}

/**
 * La semana tipo de la temporada traducida a sesiones (§4.5): cada día de
 * larga → `larga` en `zonaDeLaLargaHeredada` sin duración; cada día de calidad
 * → `series` sin zona (sigue contando como calidad hasta que él la ponga).
 * En cada día, la larga va antes. PURA.
 */
export function sesionesDesdeLosPines(pines: readonly DayPreferenceItem[], nuevoId: () => string): SesionTipo[] {
  const validos = pines
    .filter((p) => p.disciplineCode === "natacion" || p.disciplineCode === "ciclismo" || p.disciplineCode === "carrera")
    .sort(
      (a, b) =>
        a.dayOfWeek - b.dayOfWeek ||
        (a.slotKind === b.slotKind ? 0 : a.slotKind === "larga" ? -1 : 1) ||
        DISCIPLINAS_DE_LA_MINI_SEMANA.indexOf(a.disciplineCode as DisciplinaDeLaMiniSemana) -
          DISCIPLINAS_DE_LA_MINI_SEMANA.indexOf(b.disciplineCode as DisciplinaDeLaMiniSemana),
    );
  const ordenDelDia = new Map<number, number>();
  return validos.map((p) => {
    const orden = ordenDelDia.get(p.dayOfWeek) ?? 0;
    ordenDelDia.set(p.dayOfWeek, orden + 1);
    const larga = p.slotKind === "larga";
    return {
      id: nuevoId(),
      dia: p.dayOfWeek,
      orden,
      disciplina: p.disciplineCode as DisciplinaDeLaMiniSemana,
      tipo: larga ? "larga" : "series",
      zonas: larga ? [PARAMETROS_MINI_SEMANA.zonaDeLaLargaHeredada] : [],
      caracter: null,
      duracionS: null,
      nota: null,
    };
  });
}

/**
 * De dónde arranca la mini semana de `bloque` (decisión 8): la suya si la
 * tiene; si no, una COPIA de la del bloque anterior si ese la tiene; si no,
 * la semana tipo de la temporada traducida. Mientras el bloque no es suyo,
 * esto es lo que se enseña como propuesta, y lo que se guarda (con el cambio)
 * al primer toque. PURA.
 */
export function puntoDePartida(args: {
  bloque: Pick<MiniSemanaDelBloque, "propia" | "sesiones">;
  anterior: Pick<MiniSemanaDelBloque, "propia" | "sesiones"> | null;
  pinesDeLaTemporada: readonly DayPreferenceItem[];
  nuevoId: () => string;
}): { sesiones: SesionTipo[]; origen: "propia" | "bloque_anterior" | "temporada" } {
  if (args.bloque.propia) return { sesiones: ordenarSesiones(args.bloque.sesiones), origen: "propia" };
  if (args.anterior?.propia) return { sesiones: copiarSesiones(args.anterior.sesiones, args.nuevoId), origen: "bloque_anterior" };
  return { sesiones: sesionesDesdeLosPines(args.pinesDeLaTemporada, args.nuevoId), origen: "temporada" };
}

/* -------------------------------------------------------------------------- */
/* Validación                                                                  */
/* -------------------------------------------------------------------------- */

function enLista<T extends string>(lista: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (lista as readonly string[]).includes(v);
}

/** El mensaje del tope de largas («Como mucho 2 largas de bici.»). */
function mensajeDelTope(d: DisciplinaDeLaMiniSemana): string {
  return `Como mucho ${MAX_LONG_PINS_PER_DISCIPLINE} largas de ${NOMBRE[d].toLowerCase()}.`;
}

/**
 * Lo que una mini semana tiene que cumplir para guardarse. Devuelve las
 * sesiones ORDENADAS. PURA.
 */
export function validarMiniSemana(sesiones: readonly SesionTipo[]): ResultadoDelGesto {
  const ids = new Set<string>();
  const posiciones = new Set<string>();
  const largas = new Map<string, number>();
  for (const s of sesiones) {
    if (!s.id || ids.has(s.id)) return { ok: false, error: "Sesión repetida." };
    ids.add(s.id);
    if (!Number.isInteger(s.dia) || s.dia < 1 || s.dia > 7) return { ok: false, error: "Día no válido." };
    if (!Number.isInteger(s.orden) || s.orden < 0 || s.orden > 32_767) return { ok: false, error: "Orden no válido." };
    const pos = `${s.dia}|${s.orden}`;
    if (posiciones.has(pos)) return { ok: false, error: "Dos sesiones en el mismo sitio del día." };
    posiciones.add(pos);
    if (!enLista(DISCIPLINAS_DE_LA_MINI_SEMANA, s.disciplina)) return { ok: false, error: "Deporte no válido." };
    if (!enLista(TIPOS_DE_SESION, s.tipo)) return { ok: false, error: "Tipo no válido." };
    if (!TIPOS_DE_LA_DISCIPLINA(s.disciplina).includes(s.tipo)) return { ok: false, error: "Ese tipo no es de ese deporte." };
    if (!Array.isArray(s.zonas) || s.zonas.some((z) => !enLista(VALID_ZONE_CODES, z))) return { ok: false, error: "Zona no válida." };
    if (s.caracter != null && !enLista(CARACTERES_DE_SESION, s.caracter)) return { ok: false, error: "Carácter no válido." };
    if (s.disciplina === "gimnasio" && (s.zonas.length > 0 || s.caracter != null)) {
      return { ok: false, error: "El gimnasio no lleva zona ni carácter." };
    }
    if (s.duracionS != null && (!Number.isInteger(s.duracionS) || s.duracionS <= 0 || s.duracionS > DURACION_MAXIMA_S)) {
      return { ok: false, error: "Duración no válida." };
    }
    if (s.nota != null && (typeof s.nota !== "string" || s.nota.length > NOTA_MAXIMA)) return { ok: false, error: "Nota demasiado larga." };
    if (s.tipo === "larga") {
      const n = (largas.get(s.disciplina) ?? 0) + 1;
      if (n > MAX_LONG_PINS_PER_DISCIPLINE) return { ok: false, error: mensajeDelTope(s.disciplina) };
      largas.set(s.disciplina, n);
    }
  }
  return { ok: true, sesiones: ordenarSesiones(sesiones) };
}

/* -------------------------------------------------------------------------- */
/* Gestos                                                                      */
/* -------------------------------------------------------------------------- */

/** El día con sus órdenes 0..n-1 (sin huecos), en su orden de ahora. */
function compactarDia(sesiones: SesionTipo[], dia: number): SesionTipo[] {
  const delDia = sesionesDelDia(sesiones, dia).map((s, i) => ({ ...s, orden: i }));
  const porId = new Map(delDia.map((s) => [s.id, s] as const));
  return sesiones.map((s) => porId.get(s.id) ?? s);
}

/** El deporte con el que nace una sesión nueva en ese día: el más frecuente del día; si no hay, natación. PURA. */
export function disciplinaParaAnadir(sesiones: readonly SesionTipo[], dia: number): DisciplinaDeLaMiniSemana {
  const cuenta = new Map<DisciplinaDeLaMiniSemana, number>();
  for (const s of sesiones) if (s.dia === dia) cuenta.set(s.disciplina, (cuenta.get(s.disciplina) ?? 0) + 1);
  let mejor: DisciplinaDeLaMiniSemana = "natacion";
  let n = 0;
  for (const d of DISCIPLINAS_DE_LA_MINI_SEMANA) {
    const c = cuenta.get(d) ?? 0;
    if (c > n) {
      mejor = d;
      n = c;
    }
  }
  return mejor;
}

/** «＋» de un día: una sesión suave (o de fuerza) al final del día. PURA. */
export function anadirSesion(
  sesiones: readonly SesionTipo[],
  args: { dia: number; id: string; disciplina?: DisciplinaDeLaMiniSemana },
): ResultadoDelGesto {
  const disciplina = args.disciplina ?? disciplinaParaAnadir(sesiones, args.dia);
  const orden = sesionesDelDia(sesiones, args.dia).reduce((m, s) => Math.max(m, s.orden + 1), 0);
  const nueva: SesionTipo = {
    id: args.id,
    dia: args.dia,
    orden,
    disciplina,
    tipo: disciplina === "gimnasio" ? "gym" : "suave",
    zonas: [],
    caracter: null,
    duracionS: null,
    nota: null,
  };
  return validarMiniSemana([...sesiones, nueva]);
}

export type CambioDeSesion = Partial<Pick<SesionTipo, "disciplina" | "tipo" | "zonas" | "caracter" | "duracionS" | "nota">>;

/**
 * Cambiar una sesión. Mantiene la regla del gimnasio sola: pasar a gimnasio
 * la vuelve `gym` sin zona ni carácter; salir de gimnasio la vuelve `suave`.
 * Respeta el tope de largas. PURA.
 */
export function cambiarSesion(sesiones: readonly SesionTipo[], id: string, cambio: CambioDeSesion): ResultadoDelGesto {
  const actual = sesiones.find((s) => s.id === id);
  if (!actual) return { ok: false, error: "Esa sesión ya no está." };
  const s: SesionTipo = { ...actual, ...cambio, zonas: cambio.zonas ? zonasDeFoco(cambio.zonas) : actual.zonas };
  if (cambio.nota !== undefined) s.nota = cambio.nota?.trim() ? cambio.nota.trim().slice(0, NOTA_MAXIMA) : null;
  if (cambio.disciplina && cambio.disciplina !== actual.disciplina) {
    if (cambio.disciplina === "gimnasio") s.tipo = "gym";
    else if (actual.disciplina === "gimnasio") s.tipo = cambio.tipo && cambio.tipo !== "gym" ? cambio.tipo : "suave";
  }
  if (s.disciplina === "gimnasio") {
    s.zonas = [];
    s.caracter = null;
  }
  return validarMiniSemana(sesiones.map((x) => (x.id === id ? s : x)));
}

/** Tocar una zona: si estaba, se quita; si no, se añade (el gesto del mapa, `alternarZonaDeFoco`). PURA. */
export function alternarZonaDeLaSesion(sesiones: readonly SesionTipo[], id: string, zona: ZoneCode): ResultadoDelGesto {
  const actual = sesiones.find((s) => s.id === id);
  if (!actual) return { ok: false, error: "Esa sesión ya no está." };
  const zonas = actual.zonas.includes(zona) ? actual.zonas.filter((z) => z !== zona) : [...actual.zonas, zona];
  return cambiarSesion(sesiones, id, { zonas });
}

/** Quitar una sesión (el resto del día se recoloca sin huecos). PURA. */
export function quitarSesion(sesiones: readonly SesionTipo[], id: string): ResultadoDelGesto {
  const actual = sesiones.find((s) => s.id === id);
  if (!actual) return { ok: false, error: "Esa sesión ya no está." };
  return validarMiniSemana(compactarDia(sesiones.filter((s) => s.id !== id), actual.dia));
}

/**
 * Llevar una sesión a `dia`, en la posición `posicion` de ese día (0 = la
 * primera; más allá del final = la última). Los dos días quedan sin huecos. PURA.
 */
export function moverSesion(sesiones: readonly SesionTipo[], id: string, dia: number, posicion: number): ResultadoDelGesto {
  const actual = sesiones.find((s) => s.id === id);
  if (!actual) return { ok: false, error: "Esa sesión ya no está." };
  if (!Number.isInteger(dia) || dia < 1 || dia > 7) return { ok: false, error: "Día no válido." };
  const resto = sesiones.filter((s) => s.id !== id);
  const destino = sesionesDelDia(resto, dia);
  const p = Math.max(0, Math.min(destino.length, Math.trunc(posicion)));
  destino.splice(p, 0, { ...actual, dia });
  const nuevoDestino = new Map(destino.map((s, i) => [s.id, { ...s, orden: i }] as const));
  const sinDestino = resto.filter((s) => s.dia !== dia);
  const todas = [...sinDestino, ...nuevoDestino.values()];
  return validarMiniSemana(actual.dia === dia ? todas : compactarDia(todas, actual.dia));
}
