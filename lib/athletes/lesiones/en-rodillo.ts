/**
 * en-rodillo.ts — LA BICI «SOLO EN RODILLO» POR LESIÓN. PURO: sin BD, sin
 * reloj (hoy entra como argumento), sin LLM.
 *
 * ── LA REGLA (validado por el entrenador 24-oct-2026) ───────────────────────
 * «Clavícula: depende de si tiene rodillo». Con la clavícula lesionada la bici
 * EN RODILLO sí se puede hacer; lo que se veta es la carretera (manillar,
 * caídas). La restricción es `solo_rodillo` (DURA desde ese día, vocabulario
 * de `lib/athletes/injuries.ts`): la sesión de bici NO se quita ni se cambia
 * —mismo contenido— y sale marcada «En rodillo». Si el atleta no tiene rodillo
 * no hay `solo_rodillo` sino `sin:ciclismo`: eso lo decide la plantilla al
 * montarse (`plantillaDeEtapas`, `lib/athletes/lesiones/etapas.ts`).
 *
 * ── DERIVADA AL LEER, NADA SE GUARDA ────────────────────────────────────────
 * Como la línea de gomas (`lib/publish/linea-de-gomas.ts`): la marca no es un
 * dato de la sesión sino «ese día rige una etapa con `solo_rodillo`». Se
 * calcula al publicar, así que si él pasa la lesión de etapa o la da de alta,
 * la siguiente publicación ya sale sin la marca. Nada que migrar ni que borrar.
 *
 * ── LO QUE HACE LA MARCA ────────────────────────────────────────────────────
 * En el evento de intervals.icu (el reloj): `indoor: true` y la línea
 * «En rodillo» arriba de la descripción —en la parte de SU notación, antes del
 * separador, donde una línea sin `-` ni `Nx` no se lee como paso—. Si su
 * notación ya dice que es bajo techo (`BAJO_TECHO`), no se repite la línea.
 *
 * Quién la llama: `lib/publish/eventos-de-la-semana.ts` (el compositor de lo
 * que viaja al reloj, común a «Al reloj» del entrenador y «Mandar a mi reloj»
 * del atleta: las fechas de la semana) y `lib/publish/icu-payload.ts` (la
 * marca en el evento).
 */

import { parseRestrictions, type AthleteInjuryRow } from "@/lib/athletes/injuries";

/** La línea que se añade a la descripción. */
export const LINEA_EN_RODILLO = "En rodillo";

/** Su notación dice que es bajo techo: rodillo, cinta, Zwift. UN sitio: lo lee también `icu-payload.ts`. */
export const BAJO_TECHO = /\b(rodillo|cinta|zwift|indoor)\b/i;

/**
 * ¿Ese día la bici va SOLO en rodillo? Rige la etapa de cada lesión en esa
 * fecha (`parseRestrictions` con `cuando`). Si además rige `sin:ciclismo`,
 * no: gana la exclusión (no hay bici que marcar).
 */
export function biciSoloEnRodillo(lesiones: readonly AthleteInjuryRow[], fecha: string, hoy: string): boolean {
  const c = parseRestrictions(lesiones, null, { fecha, hoy });
  return c.bikeIndoorOnly && !c.excludedDisciplines.has("ciclismo");
}

/** De esas fechas, las que llevan la bici solo en rodillo. */
export function fechasConBiciEnRodillo(lesiones: readonly AthleteInjuryRow[], fechas: Iterable<string>, hoy: string): Set<string> {
  const out = new Set<string>();
  if (lesiones.length === 0) return out;
  for (const f of new Set(fechas)) if (biciSoloEnRodillo(lesiones, f, hoy)) out.add(f);
  return out;
}

/** La descripción con «En rodillo» arriba (si no lo dice ya). */
export function conLineaEnRodillo(descripcion: string | null | undefined): string {
  const d = descripcion ?? "";
  if (BAJO_TECHO.test(d)) return d;
  return d.trim() ? `${LINEA_EN_RODILLO}\n\n${d}` : LINEA_EN_RODILLO;
}
