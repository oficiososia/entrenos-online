/**
 * dosis.ts — LAS DOSIS DE LA PRINCIPAL PROPUESTA, escritas con SUS números y
 * no con los de la IA. Puro.
 *
 * Por qué (revisión del 16-oct, B2/R5): `descansos.ts` ya pone los descansos
 * de la IA con su doctrina, pero el TAMAÑO de cada pieza no lo miraba nadie:
 * `3x5’ PZ4`, `4x6’ PZ4` y piezas de `55"` pasaban en ciclismo·Z4, donde él
 * solo escribe minutos de su lista (`SUS_DOSIS_EN_TIEMPO`, `grano.ts`).
 *
 * Aquí NO hay una regla nueva: la de la rejilla derivada, la misma con que
 * baja y sube sus peldaños (`lib/library/derivar-nivel.ts`):
 *   · la pieza de una SERIE (todas las de trabajo en la zona pedida miden lo
 *     mismo: `4x6’`, `3x(5’ r=2’)`) va a la MÁS CERCANA de sus dosis de esa
 *     magnitud en esa zona (`susDosisDeEsaMagnitud`: las de la banda de
 *     `granoSuyo`, de la celda o de su disciplina·zona; en empate, la
 *     menor): `6’` → `7’` en ciclismo·Z4;
 *   · si no hay bastantes de esa magnitud, a SU GRANO (`redondeoDeSuGrano`:
 *     el suyo si manda, la piscina en el agua, si no `dosisEnSuRejilla`):
 *     `55"` → `1’` en ciclismo·Z4, `180` → `175` en el agua;
 *   · una pirámide o escalera (piezas distintas en la zona) y las piezas de
 *     OTRA zona van solo a su grano: su forma es la relación entre piezas, y
 *     su vocabulario medido no las recoge. Medido con sus N10 (el test):
 *     su `2x(10+8+6+4+2’Z3 r=3’Z1)r=2’Z1` de carrera·Z3 lleva 10’ y 4’, que
 *     `SUS_DOSIS_EN_TIEMPO` no trae (solo cuenta la dosis con la zona pegada
 *     detrás), y a lo más cercano salía `8+8+6+2+2`;
 *   · una pieza que ya es un número suyo en esa zona no se toca.
 * Si su pedido DIJO la pieza («tres series de 5 minutos», o la pieza escrita
 * en su notación), manda lo que dijo y no se toca nada.
 *
 * PISCINA DE 50 (17-oct, `pedido.piscina`, dicha o guardada): al final, cada
 * distancia que no vaya de 50 en 50 se lleva a la más cercana con
 * `redondearAPiscina(v, 50)` (grano.ts, «LA PISCINA MANDA»; no hay otra
 * regla). Con 25, como estaba.
 *
 * El número se cambia con `cambiarDosis` (`lib/workouts/operadores.ts`), que
 * re-lee el texto y comprueba que solo ha cambiado eso; nunca se compone a
 * mano. Si el lector no lo deja, la pieza se queda como estaba. Los descansos
 * no se tocan (son de `descansos.ts`), ni la salida `C/` del agua.
 *
 * Quién lo llama: `lib/ai/pedido-de-entreno.ts` (`verificarPropuesta`),
 * detrás de `corregirLaPrincipal`.
 */

import { notacionDeDosis, pasoDePiscina, redondearAPiscina, SUS_DOSIS_EN_TIEMPO } from "@/lib/workouts/grano";
import { cambiarDosis } from "@/lib/workouts/operadores";
import { leerSesion, type PiezaLeida } from "@/lib/workouts/sesion-leida";
import type { DisciplineCode } from "@/lib/workouts/parser";
import {
  contextoDeCelda,
  redondeoDeSuGrano,
  susDosisDeEsaMagnitud,
  type ContextoDeCelda,
} from "@/lib/library/derivar-nivel";
import type { Pedido } from "./leer-pedido";

export interface DosisCorregidas {
  texto: string;
  /** Cada cambio, literal («6' → 7': lo más cercano de lo que él escribe en ciclismo·Z4»). */
  correcciones: string[];
}

/** ¿Dijo él la pieza? La serie con su trabajo, o la pieza escrita en su notación. */
function piezaDicha(pedido: Pick<Pedido, "serie" | "pieza"> | null | undefined): boolean {
  return pedido?.serie?.trabajo != null || (pedido?.pieza ?? null) != null;
}

/** Sus peldaños como celda: el contexto de la rejilla derivada, con su vocabulario. */
function contexto(disciplina: DisciplineCode, zona: string, suyos: readonly string[]): ContextoDeCelda {
  return contextoDeCelda({
    disciplina,
    zona,
    objetivo: "",
    niveles: [],
    peldanos: suyos.map((texto, i) => ({ workout_id: -1 - i, nivel: 10, variation_index: i + 1, texto, source: "coach_imported" })),
  });
}

/** ¿Es ya un número suyo en la zona de la pieza? */
function esSuya(ctx: ContextoDeCelda, p: PiezaLeida): boolean {
  const zona = (p.zona ?? ctx.celda.zona).toUpperCase();
  if (ctx.vocabulario.get(`${p.unidad}|${zona}`)?.includes(p.valor)) return true;
  return p.unidad === "s" && (SUS_DOSIS_EN_TIEMPO[ctx.celda.disciplina]?.[zona]?.includes(p.valor) ?? false);
}

/**
 * El número suyo para esa pieza y por qué; `null` si se queda. `deSerie`: la
 * pieza es la de una serie de la zona pedida (ver cabecera).
 */
function suNumero(ctx: ContextoDeCelda, p: PiezaLeida, deSerie: boolean): { valor: number; porque: string } | null {
  if (esSuya(ctx, p)) return null;
  const celda = `${ctx.celda.disciplina}·${(p.zona ?? ctx.celda.zona).toUpperCase()}`;
  const muestra = deSerie ? susDosisDeEsaMagnitud(ctx, p, p.valor) : null;
  if (muestra?.enBanda) {
    const valor = [...muestra.valores]
      .sort((a, b) => a - b)
      .reduce((a, b) => (Math.abs(b - p.valor) < Math.abs(a - p.valor) ? b : a));
    return { valor, porque: `lo más cercano de lo que él escribe en ${celda}` };
  }
  const valor = redondeoDeSuGrano(ctx, p, p.valor)(p.valor, "cercana");
  return { valor, porque: `su grano en ${celda}` };
}

/**
 * Lleva cada pieza de trabajo de la principal a SUS números (ver cabecera).
 * `suyos`: sus peldaños de esa disciplina·zona (texto), si los hay; su
 * vocabulario se suma al de la disciplina·zona.
 */
export function corregirLasDosis(
  principal: string,
  disciplina: DisciplineCode,
  zona: string,
  suyos?: readonly string[] | null,
  pedido?: (Pick<Pedido, "serie" | "pieza"> & Partial<Pick<Pedido, "piscina">>) | null,
): DosisCorregidas {
  const correcciones: string[] = [];
  let texto = principal.trim();
  if (piezaDicha(pedido)) return { texto, correcciones };
  const ctx = contexto(disciplina, zona, suyos ?? []);
  const leida = leerSesion(texto, disciplina, { zonaDeCelda: zona });
  if (!leida) return { texto, correcciones };
  const enLaZona = (p: PiezaLeida) => p.trabajo && (p.zona ?? zona).toUpperCase() === zona.toUpperCase();
  const deSerie = new Set(leida.piezas.filter(enLaZona).map((p) => `${p.unidad}|${p.valor}`)).size === 1;
  // Una pieza cada vez, re-leyendo: cada cambio mueve las posiciones del texto.
  for (let i = 0; i < leida.piezas.length; i++) {
    const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
    const p = s?.piezas[i];
    if (!s || !p || !p.trabajo || !p.dosis) continue;
    const nuevo = suNumero(ctx, p, deSerie && enLaZona(p));
    if (!nuevo || nuevo.valor === p.valor) continue;
    const aplicado = cambiarDosis(s, p, nuevo.valor);
    if (!aplicado) continue;
    correcciones.push(`${notacionDeDosis(p.valor, p.unidad)} → ${notacionDeDosis(nuevo.valor, p.unidad)}: ${nuevo.porque}`);
    texto = aplicado.texto;
  }
  if (disciplina === "natacion" && pedido?.piscina === 50) {
    for (let i = 0; i < leida.piezas.length; i++) {
      const s = leerSesion(texto, disciplina, { zonaDeCelda: zona });
      const p = s?.piezas[i];
      if (!s || !p || !p.dosis || p.unidad !== "m" || pasoDePiscina([p.valor]) === 50) continue;
      const valor = redondearAPiscina(p.valor, 50);
      const aplicado = cambiarDosis(s, p, valor);
      if (!aplicado) continue;
      correcciones.push(`${p.valor} → ${valor}: piscina de 50`);
      texto = aplicado.texto;
    }
  }
  return { texto, correcciones };
}
