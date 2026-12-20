/**
 * lib/temporada/rellenar.ts — «RELLENAR LA SEMANA» (decisiones 13, 14 y 16),
 * lo puro: qué orígenes ofrece el panel para una semana y DE DÓNDE VIENE su
 * semana tipo. La semana tipo es una sola con herencia entrenador → grupo →
 * bloque: el bloque con la suya manda; sin ella, la de la temporada (que nace
 * de la del grupo o de la del entrenador al crear el plan, `coach-week-pattern.ts`);
 * sin ninguna, no hay semana tipo que poner.
 *
 * Lo llama `components/temporada/rellenar-la-semana.tsx` desde las dos
 * páginas de Temporada; lo prueba `rellenar.test.ts`.
 */

import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";

export type DeDondeVieneLaSemanaTipo = "bloque" | "temporada" | "ninguna";

export interface OrigenDeLaSemanaTipo {
  de: DeDondeVieneLaSemanaTipo;
  /** «La del bloque Base · 6 sesiones», «La de la temporada del grupo»… */
  texto: string;
}

/** De dónde sale la semana tipo de una semana del bloque `bloqueId`. PURA. */
export function origenDeLaSemanaTipo(args: {
  bloqueId: string | null;
  bloqueNombre: string | null;
  miniSemanas: readonly MiniSemanaDelBloque[] | null;
  /** Días de larga y calidad de la temporada (`pinesDeLaTemporada`). */
  pinesDeLaTemporada: number;
  dueno: "atleta" | "grupo";
}): OrigenDeLaSemanaTipo {
  const propio = args.bloqueId ? args.miniSemanas?.find((b) => b.mesocicloId === args.bloqueId) : undefined;
  if (propio?.propia && propio.sesiones.length > 0) {
    const n = propio.sesiones.length;
    return { de: "bloque", texto: `La del bloque ${args.bloqueNombre ?? ""} · ${n} ${n === 1 ? "sesión" : "sesiones"}`.replace("  ", " ") };
  }
  if (args.pinesDeLaTemporada > 0) {
    return {
      de: "temporada",
      texto: args.dueno === "grupo" ? "La de la temporada del grupo (larga y calidad por día)" : "La de su temporada (larga y calidad por día)",
    };
  }
  return { de: "ninguna", texto: "Sin semana tipo en el bloque ni en la temporada" };
}

export type OrigenDeRellenar = "semana_tipo" | "copiar" | "foto" | "ia";

/**
 * Los orígenes del panel, en su orden. El grupo no tiene Foto ni IA (los dos
 * motores son de un atleta: sus zonas y su forma); «Copiar otra semana» pide
 * una semana de antes con sesiones. PURA.
 */
export function origenesDeRellenar(args: {
  dueno: "atleta" | "grupo";
  semanaTipo: OrigenDeLaSemanaTipo;
  anteriorConSesiones: boolean;
}): OrigenDeRellenar[] {
  const out: OrigenDeRellenar[] = [];
  if (args.semanaTipo.de !== "ninguna") out.push("semana_tipo");
  if (args.anteriorConSesiones) out.push("copiar");
  if (args.dueno === "atleta") out.push("foto", "ia");
  return out;
}
