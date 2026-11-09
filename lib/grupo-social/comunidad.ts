/**
 * LA COMUNIDAD del grupo vista por el ENTRENADOR (pestaña «Comunidad» de la
 * ficha del grupo, `components/grupos/comunidad/`): lo puro que necesita esa
 * pantalla y sus actions — validar lo que escribe (tablón, comentario, meta),
 * cómo se lee cada fila del feed y la tabla entera de los rankings (él la ve
 * completa: `grupo_rankings_semana` con `p_group_id`).
 *
 * Las lecturas y escrituras con Supabase están en `comunidad-queries.ts` y
 * `comunidad-escritura.ts`; los nombres de las RPC, en `contrato.ts`. Solo de
 * la app del entrenador (NO es espejo de Nexo). PURO; lo prueba
 * `comunidad.test.ts`.
 */

import { IMAGE_MIMES, isPathInAthleteFolder } from "@/lib/messages/attachments";
import type { ClaveRanking, FilaFeed, FilaRanking, ItemTipo } from "@/lib/grupo-social/contrato";
import { esClaveInsignia, tituloDeInsignia } from "@/lib/grupo-social/insignias";
import { PARAMETROS_GRUPO_SOCIAL } from "@/lib/grupo-social/parametros";
import { formatearValor, RANKINGS } from "@/lib/grupo-social/rankings";

/** Lo más largo que admite `grupo_tablon_publicar` (y el CHECK de `grupo_tablon.cuerpo`). */
export const TABLON_TEXTO_MAX = 2000;

/** Lo más largo de un comentario: `max_comentario` de `private.grupo_social_parametros`. */
export const COMENTARIO_MAX = 500;

/** Tope de la foto del tablón: el `file_size_limit` del bucket `grupo-adjuntos`. */
export const TABLON_FOTO_MAX_BYTES = 10 * 1024 * 1024;

export type Validado<T> = { ok: true; valor: T } | { ok: false; error: string };

/** El texto de una entrada del tablón: recortado; vacío solo si lleva foto. */
export function validarTextoTablon(cuerpo: unknown, conFoto: boolean): Validado<string> {
  const texto = typeof cuerpo === "string" ? cuerpo.trim() : "";
  if (Array.from(texto).length > TABLON_TEXTO_MAX) return { ok: false, error: `Como mucho ${TABLON_TEXTO_MAX} caracteres.` };
  if (texto === "" && !conFoto) return { ok: false, error: "Escribe algo o añade una foto." };
  return { ok: true, valor: texto };
}

export interface AdjuntoDelTablon {
  path: string;
  mime: string;
  bytes: number;
}

/**
 * La foto ya subida: carpeta de ESTE grupo (`<group_id>/<uuid>.<ext>`, la
 * misma forma que genera `buildAttachmentPath`), una imagen de la lista del
 * bucket y ≤ 10 MB. La RPC y la policy de storage lo vuelven a exigir; esto
 * da un error legible antes.
 */
export function validarAdjuntoTablon(adjunto: unknown, groupId: string): Validado<AdjuntoDelTablon> {
  const a = adjunto as Partial<AdjuntoDelTablon> | null;
  if (!a || typeof a.path !== "string" || typeof a.mime !== "string" || typeof a.bytes !== "number") {
    return { ok: false, error: "La foto no es válida." };
  }
  // `isPathInAthleteFolder` comprueba «<carpeta>/<uuid>.<ext>»: aquí la carpeta es el grupo.
  if (!isPathInAthleteFolder(a.path, groupId)) return { ok: false, error: "La foto no es de este grupo." };
  if (!(IMAGE_MIMES as readonly string[]).includes(a.mime)) return { ok: false, error: "Solo fotos (JPEG, PNG, WebP o HEIC)." };
  if (!Number.isInteger(a.bytes) || a.bytes <= 0 || a.bytes > TABLON_FOTO_MAX_BYTES) {
    return { ok: false, error: "La foto pesa más de 10 MB." };
  }
  return { ok: true, valor: { path: a.path, mime: a.mime, bytes: a.bytes } };
}

/** Un comentario: 1..`COMENTARIO_MAX` caracteres tras recortar. */
export function validarComentario(cuerpo: unknown): Validado<string> {
  const texto = typeof cuerpo === "string" ? cuerpo.trim() : "";
  if (texto === "") return { ok: false, error: "El comentario está vacío." };
  if (Array.from(texto).length > COMENTARIO_MAX) return { ok: false, error: `Como mucho ${COMENTARIO_MAX} caracteres.` };
  return { ok: true, valor: texto };
}

export const ITEM_TIPOS: readonly ItemTipo[] = ["sesion", "actividad", "insignia"];

/** El ítem del feed al que se comenta: tipo de la lista y un id de 1-64 caracteres (los CHECK de la tabla). */
export function validarItem(tipo: unknown, id: unknown): Validado<{ tipo: ItemTipo; id: string }> {
  if (!ITEM_TIPOS.includes(tipo as ItemTipo)) return { ok: false, error: "Ítem no válido." };
  if (typeof id !== "string" || id.length < 1 || id.length > 64) return { ok: false, error: "Ítem no válido." };
  return { ok: true, valor: { tipo: tipo as ItemTipo, id } };
}

/**
 * La meta común del grupo (`athlete_groups.meta_semanal_pct`): un entero
 * 1-100, o vacía = la de los parámetros (`metaDelGrupo`, 85 %).
 */
export function validarMetaSemanal(raw: unknown): Validado<number | null> {
  if (raw === null || raw === undefined) return { ok: true, valor: null };
  const texto = String(raw).trim().replace(/\s*%$/, "");
  if (texto === "") return { ok: true, valor: null };
  const n = Number(texto.replace(",", "."));
  if (!Number.isInteger(n) || n < 1 || n > 100) return { ok: false, error: "La meta es un % entero entre 1 y 100." };
  return { ok: true, valor: n };
}

/** La meta que rige cuando el grupo no tiene la suya: 85. */
export const META_POR_DEFECTO_PCT = Math.round(PARAMETROS_GRUPO_SOCIAL.metaDelGrupo * 100);

// ---------------------------------------------------------------------------
// Cómo se lee una fila del feed
// ---------------------------------------------------------------------------

const ETIQUETA_DEPORTE: Record<string, string> = {
  natacion: "Nado",
  ciclismo: "Bici",
  carrera: "Carrera",
  gimnasio: "Gimnasio",
};

/** «Nado», «Bici», «Carrera», «Gimnasio»; `null` sin deporte. */
export function etiquetaDeDeporte(deporte: string | null | undefined): string | null {
  if (!deporte) return null;
  return ETIQUETA_DEPORTE[deporte] ?? null;
}

/** «45 min», «1 h 05»; `null` sin duración. */
export function formatearDuracion(segundos: number | null | undefined): string | null {
  if (segundos == null || !Number.isFinite(segundos) || segundos <= 0) return null;
  const min = Math.round(segundos / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Nado en metros («2.300 m»), lo demás en km con un decimal («10,5 km»); `null` sin distancia. */
export function formatearDistancia(deporte: string | null | undefined, metros: number | null | undefined): string | null {
  if (metros == null || !Number.isFinite(metros) || metros <= 0) return null;
  if (deporte === "natacion") return `${Math.round(metros).toLocaleString("es-ES")} m`;
  const km = metros / 1000;
  return `${km.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 1 })} km`;
}

const MOMENTO = new Intl.DateTimeFormat("es-ES", {
  timeZone: "Europe/Madrid",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** «3 nov, 18:05» en hora de Madrid (cuándo se publicó o comentó); `""` si no es una fecha. */
export function formatearMomento(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return MOMENTO.format(d).replace(".", "");
}

/** Qué se hizo: el título de la sesión, o el de la insignia, o el deporte. */
export function queDelItem(fila: Pick<FilaFeed, "item_tipo" | "titulo" | "deporte" | "insignia_clave" | "insignia_periodo">): string {
  if (fila.item_tipo === "insignia") {
    return esClaveInsignia(fila.insignia_clave) ? tituloDeInsignia(fila.insignia_clave, fila.insignia_periodo ?? "") : "Insignia";
  }
  return fila.titulo?.trim() || etiquetaDeDeporte(fila.deporte) || "Entreno";
}

// ---------------------------------------------------------------------------
// La tabla entera de los rankings
// ---------------------------------------------------------------------------

export interface CeldaDeRanking {
  puesto: number;
  texto: string;
  /**
   * El valor es un «nada hecho» (Constancia 0 % o Mejora −100 %: no ha entrenado
   * esta semana). El cálculo es correcto —Mejora compara con su media de 4
   * semanas—, pero coronarlo «1º» engaña: la tabla lo pinta sin puesto.
   */
  sinSustancia?: true;
}

/** Constancia 0 % y Mejora −100 % no son un puesto que presumir: son «nada esta semana». */
export function esValorSinSustancia(clave: ClaveRanking, valor: number | string): boolean {
  const n = typeof valor === "number" ? valor : Number(valor);
  if (!Number.isFinite(n)) return false;
  return (clave === "constancia" && n <= 0) || (clave === "mejora" && n <= -100);
}

export interface FilaDeLaTablaDeRankings {
  athleteId: string;
  nombre: string;
  celdas: Record<ClaveRanking, CeldaDeRanking | null>;
}

/**
 * Las filas de `grupo_rankings_semana` (el entrenador: todas) → una fila por
 * atleta y una columna por ranking, en el orden del carrusel. Ordenada por
 * el puesto en Constancia (los que no tienen, al final) y luego por nombre.
 */
export function tablaDeRankings(filas: readonly FilaRanking[]): FilaDeLaTablaDeRankings[] {
  const porAtleta = new Map<string, FilaDeLaTablaDeRankings>();
  for (const f of filas) {
    if (!RANKINGS.some((r) => r.clave === f.ranking)) continue;
    let fila = porAtleta.get(f.athlete_id);
    if (!fila) {
      fila = {
        athleteId: f.athlete_id,
        nombre: f.nombre,
        celdas: { constancia: null, racha: null, mejora: null, anima: null, horas: null },
      };
      porAtleta.set(f.athlete_id, fila);
    }
    fila.celdas[f.ranking] = {
      puesto: f.puesto,
      texto: formatearValor(f.ranking, f.valor),
      ...(esValorSinSustancia(f.ranking, f.valor) ? { sinSustancia: true as const } : {}),
    };
  }
  return [...porAtleta.values()].sort((a, b) => {
    const pa = a.celdas.constancia?.puesto ?? Number.POSITIVE_INFINITY;
    const pb = b.celdas.constancia?.puesto ?? Number.POSITIVE_INFINITY;
    return pa - pb || a.nombre.localeCompare(b.nombre, "es");
  });
}
