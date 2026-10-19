/**
 * selector-del-hueco.ts — EL SELECTOR DE TRES PASOS del «＋ Añadir» de un día
 * (deporte → zona → tipo) y lo que enseña al acabar: los peldaños de esa celda
 * en N10 —el nivel en el que él elige—, en SU orden, y cómo queda el peldaño
 * #k en cada nivel. PURO: sin BD, sin React.
 *
 * Lo usan los dos diálogos del hueco: el del atleta
 * (components/periodization/panel-del-hueco.tsx) y el del grupo
 * (components/grupos/plan-del-grupo/panel-hueco-grupo.tsx), a través de
 * components/periodization/selector-del-hueco.tsx. Los datos los traen
 * `selector-del-hueco-datos.ts` (el menú, del índice del catálogo que el
 * sugeridor ya ha leído) y `leerCeldaDerivable` (la celda, sus diez niveles).
 *
 * Vocabulario del CÓDIGO: celda = disciplina × zona × objetivo (su «bloque»);
 * el «tipo» del selector es el objetivo, con el nombre de su biblioteca
 * (`objectives.name`: «Desarrollo», «Activar y recuperar»…). «#k» es el
 * `variation_index` del peldaño, y el MISMO peldaño en otro nivel es el del
 * mismo índice (`peldanoEn`, lib/library/derivar/celda.ts), no el de la misma
 * posición: en las celdas cuyo índice empieza en 2 la posición mentiría.
 */

import { peldanoEn, peldanosDelNivel, type CeldaDerivable, type PeldanoDeCelda } from "@/lib/library/derivar/celda";
import { SCAFFOLD_OBJECTIVES } from "@/lib/library/catalog-scaffold";
import { esDeMaquina } from "@/lib/library/version-lineage";
import { zoneNumber } from "@/lib/zones";
import { esPatronDeDescarga, type PatronDeDescarga } from "@/lib/periodization/mapa-temporada/descargas";

/* -------------------------------------------------------------------------- */
/* El menú: lo que existe en su biblioteca                                     */
/* -------------------------------------------------------------------------- */

/** Los deportes del primer paso, en este orden. La fuerza no tiene catálogo. */
export const DEPORTES_DEL_HUECO = ["natacion", "ciclismo", "carrera", "fuerza"] as const;
export type DeporteDelHueco = (typeof DEPORTES_DEL_HUECO)[number];

/** Los que tienen celdas (zona × objetivo) en la biblioteca. */
const DEPORTES_CON_CATALOGO: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);

/** El nivel en el que él elige siempre (su referencia). */
export const NIVEL_DE_REFERENCIA = 10;

export interface TipoDeLaBiblioteca {
  /** `objectives.code`. */
  objetivo: string;
  /** `objectives.name`, el de su biblioteca. */
  nombre: string;
}

export interface ZonaDeLaBiblioteca {
  zona: string;
  tipos: TipoDeLaBiblioteca[];
}

/** deporte → sus zonas → sus tipos: SOLO lo que existe en su biblioteca. */
export type MenuDeLaBiblioteca = Partial<Record<DeporteDelHueco, ZonaDeLaBiblioteca[]>>;

/** Lo mínimo de una fila del índice del catálogo (`CatalogBlockRow`). */
export interface FilaDelMenu {
  disciplineId: number;
  zoneCode: string;
  objectiveId: number;
}

const ORDEN_DEL_OBJETIVO = new Map(SCAFFOLD_OBJECTIVES.map((o, i) => [o.code, i] as const));

/**
 * El menú desde el índice del catálogo (`loadCatalogIndex`, el que el
 * sugeridor del hueco ya ha cargado): una celda existe si tiene al menos un
 * peldaño en algún nivel. Zonas de Z1 a Z8; tipos en el orden de su rejilla
 * (`SCAFFOLD_OBJECTIVES`).
 */
export function menuDeLaBiblioteca(
  filas: readonly FilaDelMenu[],
  t: {
    disciplinaPorId: ReadonlyMap<number, string>;
    objetivoPorId: ReadonlyMap<number, { code: string; name: string }>;
  },
): MenuDeLaBiblioteca {
  const porDeporte = new Map<DeporteDelHueco, Map<string, Map<string, string>>>();
  for (const f of filas) {
    const d = t.disciplinaPorId.get(f.disciplineId);
    const o = t.objetivoPorId.get(f.objectiveId);
    if (!d || !DEPORTES_CON_CATALOGO.has(d) || !o || zoneNumber(f.zoneCode) == null) continue;
    const zonas = porDeporte.get(d as DeporteDelHueco) ?? new Map<string, Map<string, string>>();
    const tipos = zonas.get(f.zoneCode) ?? new Map<string, string>();
    tipos.set(o.code, o.name);
    zonas.set(f.zoneCode, tipos);
    porDeporte.set(d as DeporteDelHueco, zonas);
  }
  const menu: MenuDeLaBiblioteca = {};
  for (const [deporte, zonas] of porDeporte) {
    menu[deporte] = [...zonas]
      .sort(([a], [b]) => (zoneNumber(a) ?? 99) - (zoneNumber(b) ?? 99))
      .map(([zona, tipos]) => ({
        zona,
        tipos: [...tipos]
          .map(([objetivo, nombre]) => ({ objetivo, nombre }))
          .sort(
            (a, b) =>
              (ORDEN_DEL_OBJETIVO.get(a.objetivo) ?? 99) - (ORDEN_DEL_OBJETIVO.get(b.objetivo) ?? 99) ||
              a.nombre.localeCompare(b.nombre, "es"),
          ),
      }));
  }
  return menu;
}

/* -------------------------------------------------------------------------- */
/* La selección: tres pasos en cascada                                         */
/* -------------------------------------------------------------------------- */

export interface SeleccionDelHueco {
  deporte: DeporteDelHueco | null;
  zona: string | null;
  objetivo: string | null;
}

export const SIN_SELECCION: SeleccionDelHueco = Object.freeze({ deporte: null, zona: null, objetivo: null });

/**
 * Un toque en un paso: elige ese valor y vacía los pasos de debajo; tocar el
 * ya elegido lo quita (y también los de debajo). Un paso sin el de arriba
 * elegido no hace nada.
 */
export function elegirEnElHueco(
  sel: SeleccionDelHueco,
  paso: "deporte" | "zona" | "objetivo",
  valor: string,
): SeleccionDelHueco {
  if (paso === "deporte") {
    if (sel.deporte === valor) return SIN_SELECCION;
    return (DEPORTES_DEL_HUECO as readonly string[]).includes(valor)
      ? { deporte: valor as DeporteDelHueco, zona: null, objetivo: null }
      : sel;
  }
  if (paso === "zona") {
    if (sel.deporte == null) return sel;
    return { deporte: sel.deporte, zona: sel.zona === valor ? null : valor, objetivo: null };
  }
  if (sel.deporte == null || sel.zona == null) return sel;
  return { ...sel, objetivo: sel.objetivo === valor ? null : valor };
}

/** Las zonas de su biblioteca para el deporte elegido (ninguna sin deporte). */
export function zonasDelDeporte(menu: MenuDeLaBiblioteca | null, deporte: DeporteDelHueco | null): ZonaDeLaBiblioteca[] {
  return deporte && menu ? (menu[deporte] ?? []) : [];
}

/** Los tipos de su biblioteca para el deporte y la zona elegidos. */
export function tiposDeLaZona(
  menu: MenuDeLaBiblioteca | null,
  deporte: DeporteDelHueco | null,
  zona: string | null,
): TipoDeLaBiblioteca[] {
  return zonasDelDeporte(menu, deporte).find((z) => z.zona === zona)?.tipos ?? [];
}

/** La celda elegida, cuando están los tres pasos (y el deporte tiene catálogo). */
export function celdaElegida(
  sel: SeleccionDelHueco,
): { disciplina: "natacion" | "ciclismo" | "carrera"; zona: string; objetivo: string } | null {
  if (!sel.deporte || !DEPORTES_CON_CATALOGO.has(sel.deporte) || !sel.zona || !sel.objetivo) return null;
  return { disciplina: sel.deporte as "natacion" | "ciclismo" | "carrera", zona: sel.zona, objetivo: sel.objetivo };
}

/** ¿Tiene catálogo (buscador) el deporte? Sin deporte, sí: todos. */
export function deporteConCatalogo(deporte: DeporteDelHueco | null): boolean {
  return deporte == null || DEPORTES_CON_CATALOGO.has(deporte);
}

/**
 * Las sugerencias que deja la selección: sin deporte, todas como estaban; con
 * deporte, solo las suyas; con zona, solo las de esa zona.
 */
export function sugerenciasDeLaSeleccion<S extends { zona: string | null }, G extends { disciplina: string; sugerencias: S[] }>(
  grupos: readonly G[],
  sel: SeleccionDelHueco,
): G[] {
  if (sel.deporte == null) return [...grupos];
  return grupos
    .filter((g) => g.disciplina === sel.deporte)
    .map((g) => (sel.zona == null ? g : { ...g, sugerencias: g.sugerencias.filter((s) => s.zona === sel.zona) }));
}

/* -------------------------------------------------------------------------- */
/* La celda elegida: sus peldaños en N10 y el peldaño #k en cada nivel         */
/* -------------------------------------------------------------------------- */

/** Sus peldaños en N10, en SU orden (`variation_index`). */
export function peldanosDeReferencia(celda: CeldaDerivable): PeldanoDeCelda[] {
  return peldanosDelNivel(celda, NIVEL_DE_REFERENCIA);
}

/** Un nivel que se enseña en la tabla, con quién está en él. */
export interface NivelConNombres {
  nivel: number;
  nombres: string[];
}

/**
 * Los niveles que hay en el grupo en una disciplina, con los nombres de quien
 * está en cada uno, de mayor a menor. Quien no tiene nivel declarado no sale.
 */
export function nivelesDelGrupo(
  miembros: readonly { nombre: string; niveles: Partial<Record<string, number>> }[],
  disciplina: string,
): NivelConNombres[] {
  const porNivel = new Map<number, string[]>();
  for (const m of miembros) {
    const n = m.niveles[disciplina];
    if (typeof n !== "number" || !Number.isFinite(n)) continue;
    porNivel.set(n, [...(porNivel.get(n) ?? []), m.nombre]);
  }
  return [...porNivel]
    .sort(([a], [b]) => b - a)
    .map(([nivel, nombres]) => ({ nivel, nombres: [...nombres].sort((a, b) => a.localeCompare(b, "es")) }));
}

/** Una fila de la tabla «nivel → texto» del peldaño #k. */
export interface FilaDelPeldano {
  nivel: number;
  nombres: string[];
  /** El peldaño #k de ese nivel; `null` = no existe («—»). */
  peldano: PeldanoDeCelda | null;
  maquina: boolean;
}

/**
 * Cómo queda el peldaño #k (`indice`) en cada nivel: N10 de referencia y los
 * `niveles` pedidos (los del grupo, o el del atleta), de mayor a menor, sin
 * repetir — si alguien está en N10, sus nombres van en esa fila.
 */
export function filasDelPeldano(
  celda: CeldaDerivable,
  indice: number,
  niveles: readonly NivelConNombres[],
): FilaDelPeldano[] {
  return nivelesDeLaTabla(niveles).map(({ nivel, nombres }) => {
    const peldano = peldanoEn(celda, nivel, indice);
    return { nivel, nombres, peldano, maquina: peldano != null && esDeMaquina(peldano.source) };
  });
}

/**
 * Las filas de la tabla «nivel → texto»: N10 de referencia y los `niveles`
 * pedidos, de mayor a menor, sin repetir (los nombres de un nivel repetido se
 * juntan). La MISMA tabla para un peldaño de su biblioteca (`filasDelPeldano`)
 * y para lo que propone «Pide un entreno».
 */
export function nivelesDeLaTabla(niveles: readonly NivelConNombres[]): NivelConNombres[] {
  const porNivel = new Map<number, string[]>([[NIVEL_DE_REFERENCIA, []]]);
  for (const n of niveles) porNivel.set(n.nivel, [...(porNivel.get(n.nivel) ?? []), ...n.nombres]);
  return [...porNivel].sort(([a], [b]) => b - a).map(([nivel, nombres]) => ({ nivel, nombres }));
}

/* -------------------------------------------------------------------------- */
/* El bloque de la semana, para «Pide un entreno»                              */
/* -------------------------------------------------------------------------- */

/** El deporte elegido, como lo lee «Pide un entreno»: la fuerza no tiene catálogo (`null`). */
export function disciplinaDelPedido(deporte: DeporteDelHueco | null): "natacion" | "ciclismo" | "carrera" | null {
  return deporte === "natacion" || deporte === "ciclismo" || deporte === "carrera" ? deporte : null;
}

/**
 * Con qué arranca escrito «Pide un entreno» (H16): lo que la mini semana del
 * bloque dice de este día. Con un deporte elegido, su sesión; sin él, la
 * primera del día. `""` si ese día no hay sesión tipo (o el deporte elegido no
 * tiene) — el campo arranca en blanco, como siempre. PURA.
 */
export function textoInicialDelDia(
  pedidos: readonly { disciplina: string; texto: string }[] | null | undefined,
  deporte: DeporteDelHueco | null,
): string {
  const lista = pedidos ?? [];
  if (deporte == null) return lista[0]?.texto ?? "";
  return lista.find((x) => x.disciplina === deporte)?.texto ?? "";
}

/** La semana del hueco tal como llega con las sugerencias. */
export interface SemanaParaElBloque {
  weekInBlock: number;
  loadWeeksInBlock: number;
  weeksInBlock?: number | null;
}

/**
 * El bloque en el que cae el hueco, como lo pide «Pide un entreno» (en la
 * semana 1, la IA escribe también la escalera): la semana, las semanas del
 * bloque y su patrón. El patrón sale de la racha de carga: si el bloque tiene
 * más semanas que la racha, es «N+1» (el vocabulario de `loading_pattern`);
 * si no, «sin». Sin las semanas del bloque, la racha.
 */
export function bloqueDelHueco(
  semana: SemanaParaElBloque | null | undefined,
): { semana: number; semanas: number; patron: PatronDeDescarga | null } | null {
  if (!semana || !(semana.weekInBlock >= 1)) return null;
  const carga = Math.max(1, Math.floor(semana.loadWeeksInBlock || 1));
  const semanas = Math.max(semana.weekInBlock, Math.floor(semana.weeksInBlock ?? carga));
  const n = `${carga}+1`;
  const patron: PatronDeDescarga | null = semanas > carga ? (esPatronDeDescarga(n) ? n : null) : "sin";
  return { semana: Math.min(52, semana.weekInBlock), semanas: Math.min(52, semanas), patron };
}

/**
 * La versión que se pone: el peldaño #k en el nivel del atleta (en el grupo,
 * en N10: cada atleta recibe el suyo al «Aplicar»). `null` = ese nivel no
 * tiene #k, o no hay nivel: no se pone nada.
 */
export function versionAPoner(celda: CeldaDerivable, indice: number, nivel: number | null): PeldanoDeCelda | null {
  return nivel == null ? null : peldanoEn(celda, nivel, indice);
}
