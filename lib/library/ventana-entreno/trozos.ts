/**
 * LOS TROZOS DE LA VENTANA «METER UN ENTRENO» — lo que el entrenador ajusta
 * sobre la lectura antes de guardar, y LA regla de qué se guarda.
 *
 * Qué hace: parte de la lectura automática (`leerEntreno`, que ya une las
 * series principales seguidas de una zona) y le aplica lo que él decide en la
 * columna «Cómo lo he leído» (su decisión 7 del 20-dic):
 *   · separar una serie de varios bloques en sus bloques, y volver a unirlos;
 *   · unir dos partes seguidas en una sola serie;
 *   · cambiar el papel de cada parte (principal, calentamiento, activación,
 *     vuelta a la calma);
 *   · elegir cuál es la principal, la que va al peldaño.
 * Y dice qué se guarda (`queSeGuarda`): el texto del peldaño, las piezas y
 * los motivos por los que todavía no se puede guardar (un botón apagado tiene
 * que decir por qué).
 *
 * Es UNA regla: la usan todas las puertas que abren la ventana (rejilla,
 * pantalla de niveles, «+ Nuevo», copiloto, planificación y la hoja). Quien
 * escribe en la base es `escribirEntreno`; esto solo decide qué le manda.
 *
 * Quién lo llama: `components/library/ventana-entreno/ventana-de-entreno.tsx`.
 * PURO y apto para el navegador. Test al lado.
 */

import type { LecturaDeEntreno, Entendida } from "@/lib/library/lectura-de-entreno";
import { measureLevelVolume } from "@/lib/workouts/level-volume";
import { notacionDeVolumen } from "@/lib/workouts/grano";
import { parseWorkoutDescription, type DisciplineCode } from "@/lib/workouts/parser";
import type { RolSegmento } from "@/lib/workouts/segmentar-sesion";

/** Una parte de lo escrito, con el papel que él le da. */
export interface Trozo {
  texto: string;
  papel: RolSegmento | null;
  /** Si es una serie de varios bloques, el texto de cada uno (para separarla). */
  bloques?: string[];
  entendida: Entendida;
  atascoEn: string | null;
}

export interface Trozos {
  trozos: Trozo[];
  /** El índice del trozo que va al peldaño, o `null` si no hay ninguno. */
  principal: number | null;
}

/** Lo leído, tal cual, como punto de partida. */
export function trozosDeLaLectura(lectura: LecturaDeEntreno): Trozos {
  if (lectura.estado !== "uno") return { trozos: [], principal: null };
  const trozos = lectura.partes.map((p) => ({
    texto: p.texto,
    papel: p.papel,
    ...(p.bloques ? { bloques: p.bloques } : {}),
    entendida: p.entendida,
    atascoEn: p.atascoEn,
  }));
  const i = lectura.partes.findIndex((p) => p.esPrincipal);
  return { trozos, principal: i >= 0 ? i : null };
}

/** Separa una serie de varios bloques en sus bloques; la principal pasa al primero. */
export function separar(t: Trozos, i: number, disciplina: DisciplineCode): Trozos {
  const trozo = t.trozos[i];
  if (!trozo?.bloques || trozo.bloques.length < 2) return t;
  const nuevos: Trozo[] = trozo.bloques.map((texto) => ({
    texto,
    papel: trozo.papel,
    ...entendidaDe(texto, disciplina),
  }));
  const trozos = [...t.trozos.slice(0, i), ...nuevos, ...t.trozos.slice(i + 1)];
  const extra = nuevos.length - 1;
  const principal = t.principal === null ? null : t.principal > i ? t.principal + extra : t.principal;
  return { trozos, principal };
}

/**
 * Une el trozo `i` con el siguiente en UNA serie: los textos con « + », como
 * los escribe él, y los bloques de los dos para poder volver a separarlos.
 * La unión es principal y pasa a ser la que va al peldaño.
 */
export function unirConElSiguiente(t: Trozos, i: number, disciplina: DisciplineCode): Trozos {
  const a = t.trozos[i];
  const b = t.trozos[i + 1];
  if (!a || !b) return t;
  const texto = `${a.texto} + ${b.texto}`;
  const unido: Trozo = {
    texto,
    papel: "main",
    bloques: [...(a.bloques ?? [a.texto]), ...(b.bloques ?? [b.texto])],
    ...entendidaDe(texto, disciplina),
  };
  const trozos = [...t.trozos.slice(0, i), unido, ...t.trozos.slice(i + 2)];
  return { trozos, principal: i };
}

/**
 * Cambia el papel de un trozo. Si deja de ser principal el que iba al peldaño,
 * pasa la principal a la siguiente serie principal que haya (o a ninguna). Si
 * se marca principal y no había ninguna, va ésta.
 */
export function cambiarPapel(t: Trozos, i: number, papel: RolSegmento): Trozos {
  if (!t.trozos[i]) return t;
  const trozos = t.trozos.map((x, k) => (k === i ? { ...x, papel } : x));
  let principal = t.principal;
  if (papel !== "main" && principal === i) {
    const otra = trozos.findIndex((x) => x.papel === "main");
    principal = otra >= 0 ? otra : null;
  } else if (papel === "main" && principal === null) {
    principal = i;
  }
  return { trozos, principal };
}

/** Elige el trozo que va al peldaño (y lo marca como serie principal). */
export function elegirPrincipal(t: Trozos, i: number): Trozos {
  if (!t.trozos[i]) return t;
  const trozos = t.trozos.map((x, k) => (k === i ? { ...x, papel: "main" as const } : x));
  return { trozos, principal: i };
}

function entendidaDe(texto: string, disciplina: DisciplineCode): Pick<Trozo, "entendida" | "atascoEn"> {
  try {
    const p = parseWorkoutDescription(texto, disciplina);
    if (p.status === "parsed") return { entendida: "entera", atascoEn: null };
    const resto = p.unparsedRemainder?.trim() || null;
    return p.status === "partial"
      ? { entendida: "a_medias", atascoEn: resto && resto !== texto.trim() ? resto : null }
      : { entendida: "no", atascoEn: texto.trim() };
  } catch {
    return { entendida: "no", atascoEn: texto.trim() };
  }
}

/* -------------------------------------------------------------------------- */
/* Lo que se pinta de cada trozo                                               */
/* -------------------------------------------------------------------------- */

export interface Medida {
  /** Volumen en zona, en su notación (`900 m`, `48'`), o `null` si no se mide. */
  enZona: string | null;
  /** Lo suave entre bloques (`350 m`), o `null` si no hay. */
  suave: string | null;
}

/** Cuánto hay en zona y cuánto suave en un texto. */
export function medir(texto: string, disciplina: DisciplineCode, zona?: string | null): Medida {
  try {
    const p = parseWorkoutDescription(texto, disciplina);
    if (!p.structure) return { enZona: null, suave: null };
    const m = measureLevelVolume(p.structure, zona ? { cellZone: zona } : {});
    if (!m.measurable || !m.unit) return { enZona: null, suave: null };
    const enZona = m.workAmount > 0 ? notacionDeVolumen(Math.round(m.workAmount), m.unit) : null;
    const rec = m.sameUnitRecoveryAmount ?? 0;
    const suave = rec > 0 ? notacionDeVolumen(Math.round(rec), m.unit) : null;
    return { enZona, suave };
  } catch {
    return { enZona: null, suave: null };
  }
}

/** Una fila del desglose de una serie de varios bloques. */
export interface FilaDeSerie {
  tipo: "bloque" | "suave";
  /** «Bloque 2», «Suave entre bloques». */
  etiqueta: string;
  texto: string;
  /** Lo que mide esa fila (`300 m`), o `null`. */
  cantidad: string | null;
  /** Un suave que ya está guardado como pieza del peldaño (se pinta desde ella). */
  pieza?: boolean;
}

/** El descanso de serie al final de un bloque: `… R=200Z1`, `… R':2'`, `… R;150`. */
const COLA_DE_DESCANSO = /^(.*?)\s+R\s*(?:=|':|:|;|')\s*(\S.*)$/;

/** Un suave entre bloques y su hueco: `posicion` k = entre el bloque k y el k+1. */
export interface SuaveEnHueco {
  posicion: number;
  texto: string;
}

/**
 * Los suaves ENTRE los bloques de una serie (lo que él escribe tras `R=` al
 * final de cada bloque menos el último), con su hueco. Es lo que se guarda
 * como pieza `suave` y se cuelga del peldaño (`peldano_suaves`, M16).
 */
export function suavesDeLaSerie(bloques: readonly string[] | undefined): SuaveEnHueco[] {
  if (!bloques || bloques.length < 2) return [];
  const suaves: SuaveEnHueco[] = [];
  bloques.forEach((b, k) => {
    if (k >= bloques.length - 1) return;
    const m = COLA_DE_DESCANSO.exec(b.trim());
    if (m && m[2].trim()) suaves.push({ posicion: k + 1, texto: m[2].trim() });
  });
  return suaves;
}

/**
 * El desglose de una serie de varios bloques: cada bloque y el suave que lo
 * sigue (lo que él escribe tras `R=`). Vacío si el trozo no tiene bloques.
 * `guardados` (hueco → texto): los suaves que ya están guardados como pieza
 * del peldaño; se pintan desde ahí y salen marcados.
 */
export function filasDeLaSerie(
  trozo: Trozo,
  disciplina: DisciplineCode,
  guardados?: ReadonlyMap<number, string>,
): FilaDeSerie[] {
  if (!trozo.bloques || trozo.bloques.length < 2) return [];
  const filas: FilaDeSerie[] = [];
  trozo.bloques.forEach((b, k) => {
    const m = COLA_DE_DESCANSO.exec(b.trim());
    const cuerpo = m ? m[1].trim() : b.trim();
    filas.push({ tipo: "bloque", etiqueta: `Bloque ${k + 1}`, texto: cuerpo, cantidad: cantidadDe(cuerpo, disciplina) });
    if (m && k < trozo.bloques!.length - 1) {
      const pieza = guardados?.get(k + 1);
      const suave = pieza ?? m[2].trim();
      filas.push({
        tipo: "suave",
        etiqueta: "Suave entre bloques",
        texto: suave,
        cantidad: cantidadDe(suave, disciplina),
        ...(pieza != null ? { pieza: true } : {}),
      });
    }
  });
  return filas;
}

/** Todo lo que mide un texto (trabajo y suave juntos): para las filas del desglose. */
function cantidadDe(texto: string, disciplina: DisciplineCode): string | null {
  const m = medir(texto, disciplina);
  return m.enZona ?? m.suave;
}

/* -------------------------------------------------------------------------- */
/* LA REGLA: qué se guarda                                                     */
/* -------------------------------------------------------------------------- */

export interface QueSeGuarda {
  /** El texto del peldaño, o `null` si no hay principal. */
  principal: string | null;
  /** Las series del calentamiento (preparación y activación, en su orden). */
  calentamiento: string[];
  /** Las series de la vuelta a la calma. */
  vuelta: string[];
  /** Series principales que NO van al peldaño: se avisa, no se tiran en silencio. */
  sinGuardar: string[];
  /** Los suaves entre los bloques de la principal: van como piezas del peldaño (M16). */
  suaves: SuaveEnHueco[];
  /** Por qué todavía no se puede guardar. Vacío = se puede. */
  motivos: string[];
}

export function queSeGuarda(
  t: Trozos,
  dondeVa: { zona: string | null; objetivo: string | null },
): QueSeGuarda {
  const principal = t.principal !== null ? (t.trozos[t.principal]?.texto.trim() ?? null) : null;
  const calentamiento: string[] = [];
  const vuelta: string[] = [];
  const sinGuardar: string[] = [];
  t.trozos.forEach((x, k) => {
    if (k === t.principal) return;
    if (x.papel === "preparation" || x.papel === "activation") calentamiento.push(x.texto);
    else if (x.papel === "cooldown") vuelta.push(x.texto);
    else sinGuardar.push(x.texto);
  });
  const motivos: string[] = [];
  if (t.trozos.length === 0) motivos.push("Escribe el entreno.");
  else if (!principal) motivos.push("Elige cuál es la serie principal: es lo que va al peldaño.");
  if (!dondeVa.zona) motivos.push("Falta la zona.");
  if (!dondeVa.objetivo) motivos.push("Falta el objetivo.");
  const trozoPrincipal = t.principal !== null ? t.trozos[t.principal] : undefined;
  const suaves = principal ? suavesDeLaSerie(trozoPrincipal?.bloques) : [];
  return { principal: principal || null, calentamiento, vuelta, sinGuardar, suaves, motivos };
}
