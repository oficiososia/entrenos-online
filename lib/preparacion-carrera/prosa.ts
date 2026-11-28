/**
 * NACE EN NEXO y se copia aquí idéntico (`npm run espejo:check` del atleta):
 * `entrenos-atleta/lib/preparacion-carrera/prosa.ts`.
 *
 * LA PROSA DEL INFORME: una sola llamada a la IA por informe (y otra en la
 * regeneración de D-7), que redacta un párrafo corto por sección ENCIMA de las
 * cifras de las reglas, sin cambiar ninguna:
 *
 *   · la IA ve SOLO `entradas_ia` (`modelo.ts`, `entradasParaLaIA`: la carrera,
 *     los tramos y las cifras; nada que identifique a la persona, H-01);
 *   · no puede escribir cifras: las pide con `{{marcador}}` y las pone el código
 *     (H-02); `validarTextoDeIa` (frases-prohibidas.ts) rechaza cualquier dígito,
 *     número en letras, marcador inventado o frase prohibida (H-03);
 *   · cada sección que no pasa —o si no hay IA, o la llamada falla— va con el
 *     texto de las reglas (`textosPorReglas`, informe.ts), marcado `origen: "reglas"`.
 *
 * Puro: la llamada la hace un `Redactor` que se inyecta (en cada app,
 * `redactar-con-ia.ts`, con su modelo de `lib/ai/`; en las pruebas, un modelo
 * de mentira). No registra textos (G-01): solo claves de rechazo.
 */

import { z } from "zod";

import { ponerMarcadores, validarTextoDeIa, type ContextoDelValidador, type Rechazo } from "./frases-prohibidas";
import { marcadoresDelPlan, textosPorReglas } from "./informe";
import {
  CLAVES_DE_SECCION_CON_PROSA,
  type CifrasDelInforme,
  type ClaveDeSeccion,
  type ClaveDeSeccionConProsa,
  type EntradaDelCatalogo,
  type EntradasParaLaIA,
  type SeccionDelInforme,
} from "./modelo";
import type { PlanDelInforme } from "./plan";

/**
 * Lo que devuelve la IA: un texto por sección CON PROSA (vacío = sin nada útil
 * que añadir). Las tablas del 28-nov (logística, día D, material, entorno) no
 * entran: van por reglas y la IA no ve sus datos. Sin `.min()`: un mínimo en un
 * campo ya dejó al modelo atascado.
 */
export const ESQUEMA_DE_LA_PROSA = z.object(
  Object.fromEntries(CLAVES_DE_SECCION_CON_PROSA.map((k) => [k, z.string()])) as Record<ClaveDeSeccionConProsa, z.ZodString>,
);

export type ProsaDeLaIa = z.infer<typeof ESQUEMA_DE_LA_PROSA>;

export interface UsoDeLaIa {
  modelo: string;
  entrada: number;
  salida: number;
  /** Tokens de entrada servidos de caché (más baratos). */
  cache: number;
}

export interface Redaccion {
  prosa: Partial<ProsaDeLaIa> | null;
  uso: UsoDeLaIa | null;
}

/** La llamada al modelo. Nunca lanza: si falla, `prosa: null` (y el uso, si lo hubo). */
export type Redactor = (peticion: { sistema: string; prompt: string }) => Promise<Redaccion>;

export const MAX_CARACTERES_POR_SECCION = 600;

export const SISTEMA_DE_LA_PROSA = `Redactas en español de España, tuteando, los párrafos de un informe para preparar una carrera de resistencia (carrera a pie o triatlón). Recibes un JSON con la carrera (datos públicos de la organización), los tramos que contestó la persona y las cifras YA calculadas por reglas basadas en consensos científicos.

Reglas, sin excepción:
1. NO escribas ninguna cifra: ni dígitos ni números en letras («sesenta gramos», «una hora», «media hora»). Cuando haga falta un número, escribe EXACTAMENTE uno de los marcadores que se te dan, como {{hidratos}}. No inventes marcadores.
2. No añadas consejos, productos, alimentos ni cantidades que no estén en las cifras. No cambies ninguna recomendación.
3. Prohibido: litros por hora, sodio por hora, «bebe todo lo que puedas» o «adelántate a la sed», que el sodio o los electrolitos protejan de la hiponatremia o de los calambres, que beber prevenga el golpe de calor, porcentajes de deshidratación, perder peso o comer menos, dietas, suplementos, medicamentos, sauna o baños calientes, diagnósticos, horas de sueño, «la ciencia dice» o «está demostrado», correr la segunda mitad más rápido como regla, ritmo umbral, marcas comerciales.
4. Si el tiempo es lo típico del mes (clima.origen = "tipico"), no digas que hará calor: di que es lo típico y que el informe se rehace con la previsión {{dia_prevision}} (si ese marcador existe).
5. Como mucho dos frases por sección, sin saludos, sin relleno y sin repetir lo de otra sección. Si no hay nada útil que añadir, deja la sección vacía ("").
6. Secciones: resumen (lo esencial), prueba (el recorrido y lo que pide la organización, en castellano), avituallamientos, nutricion (comer y beber), dias_previos, gestion (ritmo y reparto), tiempo.`;

/** Lo que se le manda a la IA: los marcadores con su texto y las entradas ya minimizadas. */
export function peticionDeLaProsa(entradas: EntradasParaLaIA, marcadores: Record<string, string>): { sistema: string; prompt: string } {
  const lista = Object.entries(marcadores)
    .map(([k, v]) => `{{${k}}} = ${v}`)
    .join("\n");
  return {
    sistema: SISTEMA_DE_LA_PROSA,
    prompt: `Marcadores (úsalos tal cual; su texto lo pone el código):\n${lista}\n\nDatos (JSON):\n${JSON.stringify(entradas)}`,
  };
}

/**
 * Las cifras que ve la IA: las del informe sin las tablas por peso ni las
 * fechas del calendario (las pinta el código; a la IA solo le cuestan tokens),
 * y SIN los bloques del 28-nov (día D, luz, material): llevan horas de la
 * logística oficial y esta tanda la IA no las recibe.
 */
export function cifrasParaLaIA(cifras: CifrasDelInforme): CifrasDelInforme {
  const { dia_d: _d, luz: _l, material: _m, ...sinBloques } = cifras;
  void [_d, _l, _m];
  const plan = sinBloques.plan;
  if (!plan) return sinBloques;
  return {
    ...sinBloques,
    plan: {
      ...plan,
      carga: { ...plan.carga, tabla: [] },
      comida_previa: { ...plan.comida_previa, tabla: [] },
      avituallamientos: { ...plan.avituallamientos, productos: null },
      calendario: plan.calendario.map((d) => ({ ...d, fecha: "" })),
    },
  };
}

export interface ProsaDelInforme {
  secciones: SeccionDelInforme[];
  uso: UsoDeLaIa | null;
  /** Por sección, por qué no pasó la IA (solo claves). Vacío = todo de la IA o todo de reglas sin intentarlo. */
  rechazos: Partial<Record<ClaveDeSeccion, string[]>>;
  /** ¿Se llegó a llamar a la IA y contestó? */
  conIa: boolean;
}

type CarreraDeLaProsa = Pick<EntradaDelCatalogo, "nombre" | "fecha" | "ciudad" | "hora_salida" | "fuentes" | "normativa_url">;

export async function prosaDelInforme(
  entradas: EntradasParaLaIA,
  plan: PlanDelInforme,
  carrera: CarreraDeLaProsa,
  redactor: Redactor | null,
): Promise<ProsaDelInforme> {
  const base = textosPorReglas(plan, carrera);
  if (!redactor) return { secciones: base, uso: null, rechazos: {}, conIa: false };
  const marcadores = marcadoresDelPlan(plan, carrera);
  let r: Redaccion;
  try {
    r = await redactor(peticionDeLaProsa(entradas, marcadores));
  } catch {
    return { secciones: base, uso: null, rechazos: {}, conIa: false };
  }
  if (!r.prosa) return { secciones: base, uso: r.uso, rechazos: {}, conIa: false };
  const ctx: ContextoDelValidador = { hayCarga: plan.carga.aplica, hayPrevision: plan.clima.origen === "prevision" };
  const rechazos: ProsaDelInforme["rechazos"] = {};
  const secciones = base.map((s) => {
    const texto = (r.prosa?.[s.clave as ClaveDeSeccionConProsa] ?? "").trim();
    if (texto === "") return s;
    const no: Rechazo[] = validarTextoDeIa(texto, marcadores, ctx);
    if (texto.length > MAX_CARACTERES_POR_SECCION) no.push({ clave: "demasiado_largo", fragmento: "" });
    if (no.length > 0) {
      rechazos[s.clave] = [...new Set(no.map((x) => x.clave))];
      return s;
    }
    return { ...s, texto: ponerMarcadores(texto, marcadores), origen: "ia" as const };
  });
  return { secciones, uso: r.uso, rechazos, conIa: true };
}
