/**
 * TEMPORAL — «Mejoras de los atletas»: los fallos e ideas que mandan desde Nexo
 * («Mandar una mejora»). Se quita entera con `QUITAR-SUGERENCIAS.md` (raíz).
 *
 * Puro: el filtro por tipo y la forma de una fila. Lo usan
 * `sugerencias-queries.ts` y `app/(app)/sugerencias/page.tsx`. La tabla es
 * `nexo_sugerencias` (migración 20261109100000); el entrenador solo lee las de
 * sus atletas (RLS).
 */

export type TipoDeSugerencia = "fallo" | "idea";
export type FiltroDeTipo = TipoDeSugerencia | "todas";

export const FILTROS: readonly { id: FiltroDeTipo; etiqueta: string }[] = [
  { id: "todas", etiqueta: "Todas" },
  { id: "fallo", etiqueta: "Fallos" },
  { id: "idea", etiqueta: "Ideas" },
];

export function leerFiltro(valor: unknown): FiltroDeTipo {
  return valor === "fallo" || valor === "idea" ? valor : "todas";
}

export interface SugerenciaDeAtleta {
  id: string;
  createdAt: string;
  atleta: string;
  tipo: TipoDeSugerencia;
  pantalla: string;
  texto: string;
}

/** Una fila de PostgREST (con `athletes` embebido) → la de la tabla. */
export function filaDeSugerencia(f: Record<string, unknown>): SugerenciaDeAtleta {
  const a = (Array.isArray(f.athletes) ? f.athletes[0] : f.athletes) as
    | { first_name?: string | null; last_name?: string | null }
    | null
    | undefined;
  const atleta = [a?.first_name, a?.last_name].filter((x) => typeof x === "string" && x.trim()).join(" ").trim();
  return {
    id: String(f.id),
    createdAt: String(f.created_at ?? ""),
    atleta: atleta || "—",
    tipo: f.tipo === "idea" ? "idea" : "fallo",
    pantalla: typeof f.pantalla === "string" && f.pantalla ? f.pantalla : "—",
    texto: typeof f.texto === "string" ? f.texto : "",
  };
}

/** «09/11/26 18:42», en hora de Madrid. */
export function fechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Madrid",
  }).replace(",", "");
}
