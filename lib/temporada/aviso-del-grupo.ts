/**
 * lib/temporada/aviso-del-grupo.ts — EL AVISO «El grupo cambió 3 sesiones el
 * 20-dic» de la Temporada del atleta (fase 4, decisión 6: los cambios del
 * grupo llegan solos, con aviso). Puro: sin BD, sin React, sin reloj.
 *
 *   · `cambiosDelAtleta(acciones, …)` — lo que una aplicación AUTOMÁTICA le
 *     escribió a un atleta (entra / cambia / sale, con su fecha y título), a
 *     partir de las acciones del planificador de «Aplicar»
 *     (`lib/grupos/aplicar-plan.ts`). Se guarda en el `resumen` de la
 *     aplicación (`por_atleta[].cambios`) para que el aviso no recalcule nada;
 *   · `cambiosEnElResumen(resumen, athleteId)` — lo lee de vuelta del jsonb,
 *     sin fiarse de su forma;
 *   · `avisosSinVer(aplicaciones, vistas)` — los avisos que le quedan: uno por
 *     día (hora de Madrid), con las aplicaciones que junta y su frase;
 *   · `fraseDelAviso(n, dia)`.
 *
 * Lo llaman `lib/grupos/plan-del-grupo-escritura.ts` (al aplicar solo) y
 * `lib/temporada/aviso-del-grupo-queries.ts` (al leer los avisos); lo pinta
 * `components/temporada/aviso-del-grupo.tsx`. Test: `aviso-del-grupo.test.ts`.
 */

import type { AccionDeAplicar } from "@/lib/grupos/aplicar-plan";

export type TipoDeCambioDelGrupo = "entra" | "cambia" | "sale";

/** Una sesión que el grupo le cambió a un atleta. */
export interface CambioDelGrupo {
  huecoId: string;
  tipo: TipoDeCambioDelGrupo;
  /** Fecha de la sesión en SU calendario (`YYYY-MM-DD`). */
  fecha: string;
  titulo: string | null;
}

/** Una aplicación automática leída para un atleta. */
export interface AplicacionParaElAviso {
  id: string;
  /** `creado_en` (ISO con zona). */
  creadoEn: string;
  cambios: readonly CambioDelGrupo[];
  /** Sesiones contadas en el resumen sin su detalle (aplicaciones sin `cambios`). */
  sinDetalle: number;
}

export interface AvisoDelGrupo {
  /** El día del aviso (`YYYY-MM-DD`, hora de Madrid). */
  dia: string;
  /** Las aplicaciones que junta: «Entendido» las marca todas. */
  aplicaciones: string[];
  /** Lo que cambió, por fecha de la sesión. */
  cambios: CambioDelGrupo[];
  /** Cuántas sesiones cambiaron (con las que no traen detalle). */
  sesiones: number;
  frase: string;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «2026-12-20» → «20-dic». */
export function diaCorto(iso: string): string {
  const mes = MESES[Number(iso.slice(5, 7)) - 1] ?? "";
  return `${Number(iso.slice(8, 10))}-${mes}`;
}

/** «El grupo cambió 3 sesiones el 20-dic». */
export function fraseDelAviso(sesiones: number, dia: string): string {
  return `El grupo cambió ${sesiones} ${sesiones === 1 ? "sesión" : "sesiones"} el ${diaCorto(dia)}`;
}

/** El día de Madrid de un instante ISO (el aviso de las 00:30 es de ese día, no del anterior en UTC). */
export function diaEnMadrid(instante: string): string {
  const d = new Date(instante);
  if (Number.isNaN(d.getTime())) return instante.slice(0, 10);
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const v = (t: string) => partes.find((p) => p.type === t)?.value ?? "";
  return `${v("year")}-${v("month")}-${v("day")}`;
}

/**
 * Lo que la aplicación le escribe a UN atleta: solo lo que de verdad cambia su
 * calendario (crear, reemplazar, quitar y lo «por lesión» que se escribe).
 * Lo respetado, los choques, lo pasado y lo que no le toca no entran.
 */
export function cambiosDelAtleta(
  acciones: readonly AccionDeAplicar[],
  titulo: (workoutId: number | null, texto: string | null) => string | null,
  filaQuitada: (assignmentId: string) => { workoutId: number | null; titulo: string | null } | null,
): CambioDelGrupo[] {
  const out: CambioDelGrupo[] = [];
  for (const a of acciones) {
    if (a.tipo === "crear") out.push({ huecoId: a.huecoId, tipo: "entra", fecha: a.fecha, titulo: titulo(a.entreno.workoutId, a.entreno.titulo) });
    else if (a.tipo === "reemplazar") out.push({ huecoId: a.huecoId, tipo: "cambia", fecha: a.fecha, titulo: titulo(a.entreno.workoutId, a.entreno.titulo) });
    else if (a.tipo === "quitar") {
      const f = filaQuitada(a.assignmentId);
      out.push({ huecoId: a.huecoId, tipo: "sale", fecha: a.fecha, titulo: f ? titulo(f.workoutId, f.titulo) : null });
    } else if (a.tipo === "por_lesion" && a.escritura) {
      out.push({
        huecoId: a.huecoId,
        tipo: a.assignmentId ? "cambia" : "entra",
        fecha: a.fecha,
        titulo: titulo(a.delGrupo.entreno.workoutId, a.delGrupo.entreno.titulo),
      });
    }
  }
  return ordenar(out);
}

function ordenar(cs: CambioDelGrupo[]): CambioDelGrupo[] {
  return cs.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.huecoId.localeCompare(b.huecoId));
}

const TIPOS = new Set<TipoDeCambioDelGrupo>(["entra", "cambia", "sale"]);
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lo de UN atleta en el `resumen` (jsonb) de una aplicación. Sin `cambios`
 * (una aplicación de antes), cuenta entran + cambian + quitan como sesiones
 * sin detalle. Nada que no tenga la forma esperada se cuela.
 */
export function cambiosEnElResumen(resumen: unknown, athleteId: string): { cambios: CambioDelGrupo[]; sinDetalle: number } {
  const porAtleta = (resumen as { por_atleta?: unknown } | null)?.por_atleta;
  if (!Array.isArray(porAtleta)) return { cambios: [], sinDetalle: 0 };
  const suyo = porAtleta.find((x) => (x as { athlete_id?: unknown } | null)?.athlete_id === athleteId) as Record<string, unknown> | undefined;
  if (!suyo) return { cambios: [], sinDetalle: 0 };
  if (Array.isArray(suyo.cambios)) {
    const cambios: CambioDelGrupo[] = [];
    for (const c of suyo.cambios as Array<Record<string, unknown>>) {
      if (!c || typeof c.huecoId !== "string" || !TIPOS.has(c.tipo as TipoDeCambioDelGrupo)) continue;
      if (typeof c.fecha !== "string" || !FECHA.test(c.fecha)) continue;
      cambios.push({ huecoId: c.huecoId, tipo: c.tipo as TipoDeCambioDelGrupo, fecha: c.fecha, titulo: typeof c.titulo === "string" ? c.titulo : null });
    }
    return { cambios: ordenar(cambios), sinDetalle: 0 };
  }
  const n = (k: string) => (typeof suyo[k] === "number" && Number.isFinite(suyo[k]) ? Math.max(0, suyo[k] as number) : 0);
  return { cambios: [], sinDetalle: n("entran") + n("cambian") + n("quitan") };
}

/**
 * Dos cambios de la misma sesión el mismo día son uno: el último manda, salvo
 * que una sesión que ENTRÓ ese día y luego cambió sigue siendo «entra», y la
 * que entró y salió el mismo día no le ha cambiado nada.
 */
function fundir(antes: CambioDelGrupo | undefined, ahora: CambioDelGrupo): CambioDelGrupo | null {
  if (!antes) return ahora;
  if (antes.tipo === "entra" && ahora.tipo === "sale") return null;
  if (antes.tipo === "entra") return { ...ahora, tipo: "entra" };
  return ahora;
}

/**
 * Los avisos que le quedan por ver: las aplicaciones automáticas que no están
 * en `vistas`, juntadas por día (de Madrid), del más reciente al más antiguo.
 * Un día sin ninguna sesión cambiada no avisa.
 */
export function avisosSinVer(aplicaciones: readonly AplicacionParaElAviso[], vistas: ReadonlySet<string>): AvisoDelGrupo[] {
  const porDia = new Map<string, AplicacionParaElAviso[]>();
  for (const ap of aplicaciones) {
    if (vistas.has(ap.id)) continue;
    const dia = diaEnMadrid(ap.creadoEn);
    porDia.set(dia, [...(porDia.get(dia) ?? []), ap]);
  }
  const avisos: AvisoDelGrupo[] = [];
  for (const [dia, aps] of porDia) {
    const cronologicas = [...aps].sort((a, b) => a.creadoEn.localeCompare(b.creadoEn));
    const porSesion = new Map<string, CambioDelGrupo | null>();
    let sinDetalle = 0;
    for (const ap of cronologicas) {
      sinDetalle += ap.sinDetalle;
      for (const c of ap.cambios) {
        const antes = porSesion.get(c.huecoId);
        porSesion.set(c.huecoId, antes === null ? c : fundir(antes, c));
      }
    }
    const cambios = ordenar([...porSesion.values()].filter((c): c is CambioDelGrupo => c != null));
    const sesiones = cambios.length + sinDetalle;
    if (sesiones === 0) continue;
    avisos.push({ dia, aplicaciones: cronologicas.map((a) => a.id), cambios, sesiones, frase: fraseDelAviso(sesiones, dia) });
  }
  return avisos.sort((a, b) => b.dia.localeCompare(a.dia));
}

/** «Entra» / «Cambia» / «Sale», para la lista de «Ver». */
export const ETIQUETA_DEL_CAMBIO: Record<TipoDeCambioDelGrupo, string> = { entra: "Entra", cambia: "Cambia", sale: "Sale" };
