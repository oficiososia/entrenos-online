/**
 * lib/temporada/rellenar.ts — «RELLENAR LA SEMANA» (decisiones 13, 14 y 16),
 * lo puro: qué orígenes ofrece el panel para una semana y DE DÓNDE VIENE su
 * semana tipo. La semana tipo es una sola con herencia entrenador → grupo →
 * temporada → bloque, y la decide `semana-tipo-herencia.ts` (aquí solo se le
 * pone texto): el bloque con la suya manda; sin ella, la de su temporada, la
 * de su grupo o la del entrenador; sin ninguna, no hay semana tipo que poner.
 *
 * Lo llama `components/temporada/rellenar-la-semana.tsx` desde las dos
 * páginas de Temporada (que leen los niveles de arriba con
 * `leerNivelesDeArriba`, semana-tipo-herencia-queries.ts); lo prueba
 * `rellenar.test.ts`.
 */

import type { MiniSemanaDelBloque } from "@/lib/periodization/mini-semana";
import type { NivelesDeArribaLeidos } from "./semana-tipo-herencia-queries";
import { resolverSemanaTipo } from "./semana-tipo-herencia";

export type DeDondeVieneLaSemanaTipo = "bloque" | "temporada" | "grupo" | "entrenador" | "ninguna";

export interface OrigenDeLaSemanaTipo {
  de: DeDondeVieneLaSemanaTipo;
  /** «La del bloque Base · 6 sesiones», «La de su grupo»… */
  texto: string;
}

const POR_DIA = "(larga y calidad por día)";

/** De dónde sale la semana tipo de una semana del bloque `bloqueId`. PURA. */
export function origenDeLaSemanaTipo(args: {
  bloqueId: string | null;
  bloqueNombre: string | null;
  miniSemanas: readonly MiniSemanaDelBloque[] | null;
  /** Los niveles por encima del bloque (`leerNivelesDeArriba`); `null` o fallo = no se pudieron leer. */
  arriba: NivelesDeArribaLeidos | null;
  dueno: "atleta" | "grupo";
}): OrigenDeLaSemanaTipo {
  const propio = args.bloqueId ? args.miniSemanas?.find((b) => b.mesocicloId === args.bloqueId) : undefined;
  // El bloque cuenta si la suya TIENE sesiones: una propia vacía no tiene nada
  // que poner («Poner la semana» la rechaza), así que se mira arriba.
  const bloque = propio?.propia && propio.sesiones.length > 0 ? propio.sesiones : null;
  const leido = args.arriba?.ok ? args.arriba : null;
  const r = resolverSemanaTipo({
    dueno: leido?.dueno ?? (args.dueno === "grupo" ? "grupo" : "atleta"),
    niveles: { ...(leido?.niveles ?? {}), bloque },
  });
  switch (r.nivel) {
    case "bloque": {
      const n = r.sesiones.length;
      return { de: "bloque", texto: `La del bloque ${args.bloqueNombre ?? ""} · ${n} ${n === 1 ? "sesión" : "sesiones"}`.replace("  ", " ") };
    }
    case "temporada":
      return { de: "temporada", texto: `La de su temporada ${POR_DIA}` };
    case "grupo":
      return { de: "grupo", texto: args.dueno === "grupo" ? `La de la temporada del grupo ${POR_DIA}` : `La de su grupo ${POR_DIA}` };
    case "entrenador":
      return { de: "entrenador", texto: `La tuya por defecto ${POR_DIA}` };
    case "ninguna":
      return leido
        ? { de: "ninguna", texto: "Sin semana tipo en el bloque ni en la temporada" }
        : { de: "ninguna", texto: "No he podido leer la semana tipo de la temporada" };
  }
}

export type OrigenDeRellenar = "semana_tipo" | "copiar" | "foto" | "ia";

/**
 * Los orígenes del panel, en su orden. El grupo no tiene Foto ni IA (los dos
 * motores son de un atleta: sus zonas y su forma); la Foto pide además que la
 * semana tenga objetivos de zona: sin ellos el motor se niega, así que no se
 * ofrece. «Copiar otra semana» pide una semana de antes con sesiones. PURA.
 */
export function origenesDeRellenar(args: {
  dueno: "atleta" | "grupo";
  semanaTipo: OrigenDeLaSemanaTipo;
  anteriorConSesiones: boolean;
  /** ¿Puede el motor de zonas con esta semana? (`fetchSemanasQueSePuedenCompletar`). */
  puedeCompletar: boolean;
}): OrigenDeRellenar[] {
  const out: OrigenDeRellenar[] = [];
  if (args.semanaTipo.de !== "ninguna") out.push("semana_tipo");
  if (args.anteriorConSesiones) out.push("copiar");
  if (args.dueno === "atleta") {
    if (args.puedeCompletar) out.push("foto");
    out.push("ia");
  }
  return out;
}
