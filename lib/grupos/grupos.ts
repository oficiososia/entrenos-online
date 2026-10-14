/**
 * grupos.ts — Reglas puras de los grupos de atletas: validar lo que escribe el
 * entrenador (nombre, color, lo que el grupo decide) y formatear lo heredado
 * para pantalla. Sin BD.
 *
 * Lo llaman `lib/grupos/grupos-escritura.ts` (validación antes de escribir),
 * `app/(app)/athletes/grupos-actions.ts` y los componentes de
 * `components/grupos/` (formateo).
 */

import { esColorDeGrupo, type ColorDeGrupo } from "./colores";

export const NOMBRE_GRUPO_MAX = 80;

/** Valor de `?grupo=` que filtra la lista a los atletas SIN grupo. */
export const FILTRO_SIN_GRUPO = "ninguno";

/** Ciclos que ofrece la ficha del grupo (N del patrón «N+1»). */
export const CICLOS_DE_GRUPO = [2, 3, 4] as const;

/** Nombre limpio, o el error en el idioma del entrenador. */
export function validarNombreGrupo(raw: unknown): { ok: true; nombre: string } | { ok: false; error: string } {
  const nombre = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  if (nombre.length === 0) return { ok: false, error: "Ponle un nombre al grupo." };
  if (nombre.length > NOMBRE_GRUPO_MAX) {
    return { ok: false, error: `El nombre es demasiado largo (máx. ${NOMBRE_GRUPO_MAX}).` };
  }
  return { ok: true, nombre };
}

export function validarColor(raw: unknown): { ok: true; color: ColorDeGrupo } | { ok: false; error: string } {
  return esColorDeGrupo(raw) ? { ok: true, color: raw } : { ok: false, error: "Color no válido." };
}

/** Lo que el grupo decide y sus atletas heredan. */
export interface HerenciaDelGrupo {
  /** N del patrón «N+1»; null = el grupo no lo decide (cada atleta, su ficha). */
  recovery_cycle_weeks: number | null;
  /** Días de referencia 1..7; null = el grupo no los decide. */
  available_days: number[] | null;
  /** Horas/semana de referencia; null = el grupo no las decide. */
  weekly_hours_target: number | null;
}

export function validarHerencia(
  raw: { recovery_cycle_weeks?: unknown; available_days?: unknown; weekly_hours_target?: unknown },
): { ok: true; herencia: HerenciaDelGrupo } | { ok: false; error: string } {
  let ciclo: number | null = null;
  if (raw.recovery_cycle_weeks != null && raw.recovery_cycle_weeks !== "") {
    const n = Number(raw.recovery_cycle_weeks);
    if (!Number.isInteger(n) || n < 1 || n > 8) {
      return { ok: false, error: "El ciclo debe ser de 1 a 8 semanas de carga por descarga." };
    }
    ciclo = n;
  }

  let dias: number[] | null = null;
  if (Array.isArray(raw.available_days) && raw.available_days.length > 0) {
    const limpios = [...new Set(raw.available_days.map(Number))].sort((a, b) => a - b);
    if (limpios.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
      return { ok: false, error: "Días no válidos." };
    }
    dias = limpios;
  }

  let horas: number | null = null;
  if (raw.weekly_hours_target != null && raw.weekly_hours_target !== "") {
    const h = Number(String(raw.weekly_hours_target).replace(",", "."));
    if (!Number.isFinite(h) || h < 0 || h > 40) {
      return { ok: false, error: "Las horas/semana deben estar entre 0 y 40." };
    }
    horas = Math.round(h * 10) / 10;
  }

  return { ok: true, herencia: { recovery_cycle_weeks: ciclo, available_days: dias, weekly_hours_target: horas } };
}

/* -------------------------------------------------------------------------- */
/* Formateo                                                                    */
/* -------------------------------------------------------------------------- */

/** «3+1» o «Por fase» (null: el ciclo lo decide la fase del bloque). */
/**
 * La pregunta de «Borrar grupo». Dice TODO lo que se va: el grupo, sus
 * carreras y su plan de temporada (con sus huecos) se borran en cascada; los
 * atletas, sus carreras propias y sus planes se quedan.
 */
export function textoBorrarGrupo(nombre: string, miembros: number): string {
  const atletas =
    miembros === 0
      ? ""
      : miembros === 1
        ? "Su atleta queda sin grupo y vuelve a mandar su ficha. "
        : `Sus ${miembros} atletas quedan sin grupo y vuelve a mandar la ficha de cada uno. `;
  return (
    `¿Borrar «${nombre}»? ${atletas}` +
    "Las carreras del grupo y su plan de temporada (con sus huecos) se borran con él; " +
    "las carreras propias de cada atleta y sus planes se quedan como están."
  );
}

export function textoCiclo(n: number | null | undefined): string {
  return n != null ? `${n}+1` : "Por fase";
}

const LETRA_DIA = ["L", "M", "X", "J", "V", "S", "D"] as const;

/** «L M X V» o «—». */
export function textoDias(dias: readonly number[] | null | undefined): string {
  if (!dias || dias.length === 0) return "—";
  return [...dias].sort((a, b) => a - b).map((d) => LETRA_DIA[d - 1] ?? "?").join(" ");
}

/** «8 h» / «7,5 h» o «—». */
export function textoHoras(h: number | null | undefined): string {
  if (h == null) return "—";
  return `${String(h).replace(".", ",")} h`;
}

/* -------------------------------------------------------------------------- */
/* Mover atletas entre grupos (deshacible)                                     */
/* -------------------------------------------------------------------------- */

/** Una fila de pertenencia tal y como está en BD (para poder devolverla). */
export interface PertenenciaCruda {
  athlete_id: string;
  group_id: string;
  ciclo_propio: boolean;
  dias_horas_propios: boolean;
}

/**
 * Qué filas escribir para mover `ids` a `destino` (null = sacarlos de su
 * grupo). Un atleta que YA está en `destino` se deja tal cual, con sus
 * excepciones; uno que cambia de grupo entra limpio (sus excepciones eran
 * frente al grupo anterior). Puro: la escritura la hace `grupos-escritura.ts`.
 */
export function planDeMovimiento(
  ids: readonly string[],
  destino: string | null,
  actuales: readonly PertenenciaCruda[],
): { borrar: string[]; escribir: PertenenciaCruda[]; sinCambio: string[] } {
  const porAtleta = new Map(actuales.map((p) => [p.athlete_id, p]));
  const unicos = [...new Set(ids)].filter((id) => typeof id === "string" && id.length > 0);
  if (destino == null) {
    return {
      borrar: unicos.filter((id) => porAtleta.has(id)),
      escribir: [],
      sinCambio: unicos.filter((id) => !porAtleta.has(id)),
    };
  }
  const escribir: PertenenciaCruda[] = [];
  const sinCambio: string[] = [];
  for (const id of unicos) {
    if (porAtleta.get(id)?.group_id === destino) {
      sinCambio.push(id);
      continue;
    }
    escribir.push({
      athlete_id: id,
      group_id: destino,
      ciclo_propio: false,
      dias_horas_propios: false,
    });
  }
  return { borrar: [], escribir, sinCambio };
}

/**
 * Campos en los que un atleta puede tener excepción frente a su grupo. Las
 * CARRERAS no son un campo de todo-o-nada: cada carrera del grupo se cambia
 * una a una en su ficha (va / no va, su prioridad) — `objetivos_propios` se
 * retiró el 14-oct-2026 (lib/carreras/carreras-efectivas.ts).
 */
export const CAMPOS_DE_EXCEPCION = {
  ciclo: "ciclo_propio",
  diasHoras: "dias_horas_propios",
} as const;

export type CampoDeExcepcion = keyof typeof CAMPOS_DE_EXCEPCION;

export function esCampoDeExcepcion(v: unknown): v is CampoDeExcepcion {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(CAMPOS_DE_EXCEPCION, v);
}
