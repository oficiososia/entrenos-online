/**
 * retoque-de-la-copia.ts — los RETOQUES RÁPIDOS de una copia en la vista previa
 * de «Duplicar semana» del grupo (29-oct-2026, «que el prediálogo sea
 * interactivo para editar cosas rápido, no solo el texto»): duración − / +,
 * repeticiones de la serie principal − / +, el trozo de un nado por series
 * − / + y zona, sin escribir. PURO.
 *
 * Cada control REESCRIBE SU TEXTO con la gramática de siempre (los operadores
 * de `lib/workouts/operadores.ts`, a través de los retoques de
 * `lib/periodization/progresar-texto.ts`) y mueve con él la duración y la
 * distancia; el resultado viaja como una edición «texto» más
 * (`EdicionDeLaCopia`, duplicar-huecos.ts), así que lo que se ve es lo que
 * escribe `duplicarHuecos`, con la misma huella. Lo que el lector no mide no
 * tiene control: si no hay serie que leer, no hay − / + de series.
 *
 * Los granos son los suyos, ya medidos: el de su rodaje
 * (`SUBIDA_DEL_RODAJE_LARGO.granoS`: bici 15’, carrera 5’, nado 5’) y, en un
 * nado escrito en metros, el de su trozo (`granoAlEscalar`: 100 m desde 400).
 * Una serie no tiene − / + de duración (su palanca son las series); un NADO
 * por series en metros tiene además el − / + de su TROZO (31-oct-2026, «sí,
 * sustituir y retocar»: `5x400/20"` → `5x500/20"`, `cambiarElTrozo`, en el
 * mismo grano del trozo), que es lo que él mueve en el agua.
 * Una sesión cuyo texto el lector no lee (o sin texto) y con duración
 * planificada mueve solo esa duración, en el mismo grano (y la distancia en
 * proporción).
 *
 * Lo pinta `components/grupos/plan-del-grupo/duplicar-semana-del-grupo.tsx`
 * (el editor de cada copia). El día y «Quitar» no reescriben nada: son
 * `EdicionDeLaCopia.dia` y la acción «quitar».
 */

import { partirLibre } from "@/lib/periodization/disciplina-del-libre";
import {
  cambiarElTrozo,
  cambiarLaPiezaDelRodaje,
  cambiarLaSerie,
  SUBIDA_DEL_RODAJE_LARGO,
  zonasDelTexto,
  type TextoProgresado,
} from "@/lib/periodization/progresar-texto";
import { medidaDelTexto } from "@/lib/periodization/progresar-por-tendencia";
import type { DisciplineCode } from "@/lib/workouts/parser";
import { granoAlEscalar } from "@/lib/workouts/grano";
import { leerSesion } from "@/lib/workouts/sesion-leida";

/** Lo que deja un control: el texto ENTERO (con su cabecera), su duración y su distancia. */
export interface Retoque {
  titulo: string;
  duracionS: number | null;
  distanciaM: number | null;
}

/** Los controles de una copia; `null` = ese control no sale. */
export interface ControlesDeLaCopia {
  /** − / + en su grano; `menos`/`mas` null = ese lado no se puede. */
  duracion: { menos: Retoque | null; mas: Retoque | null } | null;
  /** − / + a las repeticiones de su serie principal; `valor` = las que lleva. */
  series: { valor: number; menos: Retoque | null; mas: Retoque | null } | null;
  /** − / + a los metros del trozo de su serie principal (un nado por series); `valor` = los que lleva. */
  trozo: { valor: number; menos: Retoque | null; mas: Retoque | null } | null;
  /** Su zona de trabajo y las zonas a las que puede pasar (la suya incluida). */
  zona: { actual: string; opciones: Array<{ zona: string; retoque: Retoque }> } | null;
}

const SIN_CONTROLES: ControlesDeLaCopia = Object.freeze({ duracion: null, series: null, trozo: null, zona: null });

const DEPORTES: ReadonlySet<string> = new Set(["natacion", "ciclismo", "carrera"]);

/** La copia tal como la enseña la vista previa. */
export interface CopiaARetocar {
  /** Lo que se escribe, en su notación (con la cabecera del Libre si la lleva). */
  texto?: string | null;
  disciplina?: string | null;
  duracionS?: number | null;
  distanciaM?: number | null;
}

/** El grano de su rodaje en tiempo (s). */
function granoDeTiempo(d: DisciplineCode): number {
  return SUBIDA_DEL_RODAJE_LARGO.granoS[d];
}

function escalar(distanciaM: number | null, factor: number): number | null {
  if (distanciaM == null || !(factor > 0)) return distanciaM;
  return Math.round((distanciaM * factor) / 10) * 10;
}

/** Los controles que salen para una copia, con lo que deja cada uno. PURA. */
export function controlesDeLaCopia(c: CopiaARetocar): ControlesDeLaCopia {
  const disciplina = c.disciplina ?? "";
  if (!DEPORTES.has(disciplina)) return SIN_CONTROLES;
  const d = disciplina as DisciplineCode;
  const texto = (c.texto ?? "").trim();
  const duracionS = c.duracionS ?? null;
  const distanciaM = c.distanciaM ?? null;
  const libre = partirLibre(texto);
  const cuerpo = libre.cuerpo.trim();
  const retoque = (r: TextoProgresado | null): Retoque | null =>
    r ? { titulo: libre.volver(r.texto), duracionS: r.duracionS, distanciaM: r.distanciaM } : null;

  const leido = cuerpo ? leerSesion(cuerpo, d, {}) : null;
  // ── Duración ── (un rodaje de una pieza; o solo la planificada, si el texto no se lee)
  let duracion: ControlesDeLaCopia["duracion"] = null;
  if (cuerpo && leido) {
    const enMetros = d === "natacion" && leido.unidad === "m";
    const valor = enMetros ? medidaDelTexto(cuerpo, d) : null;
    const grano = enMetros ? (valor != null ? granoAlEscalar(valor) : null) : granoDeTiempo(d);
    if (grano != null) {
      const paso = (delta: number) => retoque(cambiarLaPiezaDelRodaje({ texto: cuerpo, disciplina: d, delta, duracionS, distanciaM }));
      const mas = paso(grano);
      // Bajando, el grano del trozo que queda (de 400 a 350, no a 300).
      const menos = paso(-(enMetros && valor != null ? granoAlEscalar(valor - 1) : grano));
      if (mas || menos) duracion = { menos, mas };
    }
  } else if (duracionS != null && duracionS > 0) {
    const g = granoDeTiempo(d);
    const paso = (delta: number): Retoque | null => {
      const nueva = duracionS + delta;
      return nueva < 60 ? null : { titulo: texto, duracionS: nueva, distanciaM: escalar(distanciaM, nueva / duracionS) };
    };
    duracion = { menos: paso(-g), mas: paso(g) };
  }

  // ── Series ── (la serie principal, si el lector la mide)
  let series: ControlesDeLaCopia["series"] = null;
  if (cuerpo) {
    const mas = cambiarLaSerie({ texto: cuerpo, disciplina: d, delta: 1, duracionS, distanciaM });
    const menos = cambiarLaSerie({ texto: cuerpo, disciplina: d, delta: -1, duracionS, distanciaM });
    const valor = mas?.valor ?? menos?.valor;
    if (valor != null && (mas?.cambio || menos?.cambio)) series = { valor, menos: retoque(menos?.cambio ?? null), mas: retoque(mas?.cambio ?? null) };
  }

  // ── Trozo ── (un nado por series en metros: los metros de su trozo principal)
  let trozo: ControlesDeLaCopia["trozo"] = null;
  if (cuerpo && d === "natacion") {
    const mas = cambiarElTrozo({ texto: cuerpo, disciplina: d, sentido: 1, duracionS, distanciaM });
    const menos = cambiarElTrozo({ texto: cuerpo, disciplina: d, sentido: -1, duracionS, distanciaM });
    const valor = mas?.valor ?? menos?.valor;
    if (valor != null && (mas?.cambio || menos?.cambio)) trozo = { valor, menos: retoque(menos?.cambio ?? null), mas: retoque(mas?.cambio ?? null) };
  }

  // ── Zona ── (la única que escribe, o la de su pieza principal)
  let zona: ControlesDeLaCopia["zona"] = null;
  const z = cuerpo ? zonasDelTexto(cuerpo, d) : null;
  if (z) {
    zona = {
      actual: z.actual,
      opciones: z.opciones.map((o) => ({
        zona: o.zona,
        retoque: { titulo: libre.volver(o.texto), duracionS, distanciaM },
      })),
    };
  }
  return { duracion, series, trozo, zona };
}
