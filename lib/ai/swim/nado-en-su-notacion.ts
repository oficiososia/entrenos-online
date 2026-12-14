/**
 * nado-en-su-notacion.ts — SWIM-PRO ESCRIBE UN NADO EN SU NOTACIÓN (la de sus
 * TrainingPeaks): líneas como las suyas, no segmentos. Juicio del coordinador
 * del 26-oct-2026: mientras swim-pro devolviera una lista de segmentos que
 * reescribía `stringifyStructure`, no podía escribir «8x50/10" 25PMD-25prog» ni
 * «6x100/10" 75Z1-25DESC»: troceaba y perdía sus PROG.
 *
 * Aquí el modelo SOLO escribe; lo que vale lo decide el código
 * (`comprobarEnSuNotacion`, lib/grupos/nado-en-su-notacion.ts) y, si no pasa,
 * el que llama reintenta una vez diciéndole qué falló. La gramática la deduce
 * de SUS nados de la misma función (los ejemplos, de su repertorio), no de una
 * lista de reglas; las reglas de fuera (`REGLAS_DE_COMPOSICION_EN_SUAVE`) van
 * como guía de la forma, nunca de lo innegociable.
 *
 * El vocabulario sale de su glosario y SOLO lo que el lector lee entero
 * (`vocabularioDeNatacion`, el de «Pide un entreno»), sin lo no confirmado
 * (`CODIGOS_SIN_CONFIRMAR`, vacío desde el 26-oct).
 *
 * Coste: una llamada de swim-pro (`swim_session`, gpt-5) registrada en
 * `ai_usage` con la herramienta que diga quien llama; devuelve lo que costó.
 *
 * Quién lo llama: `lib/grupos/alternativas-del-hueco-queries.ts` («Otra con swim-pro»).
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "@/lib/database.types";
import { modelFor } from "@/lib/ai/model-config";
import { generateSwimObject } from "@/lib/ai/swim-generator";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { vocabularioDeNatacion } from "@/lib/library/pedido/natacion";
import { REGLAS_DE_COMPOSICION_EN_SUAVE, SUB_TROZO_MAXIMO_M, composicionPorNivel } from "@/lib/grupos/alternativas-del-hueco";
import { CODIGOS_SIN_CONFIRMAR, PALAS_MAXIMO, PRE_SERIE_MAXIMA_DEL_NADO, ZONA_DEL_TROZO_SUYO, type RangoDeSusNados } from "@/lib/grupos/nado-en-su-notacion";
import { MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO, MINIMO_DE_CONDICIONES, ZONA_DEL_DESCANSO_MINIMO, numeroDeZona as zonaNumero } from "@/lib/ai/swim/main-quality";

type Db = SupabaseClient<Database>;

export interface PedidoEnSuNotacion {
  zona: string;
  metros: number;
  nivel: number;
  /** Su nado del hueco, tal cual. */
  original: string;
  /** Sus nados de la misma función (de su repertorio): la gramática sale de aquí. */
  ejemplos: readonly string[];
  /** Sus piezas del original que tienen que seguir (al menos la mitad). */
  piezas: readonly string[];
  /** Metros con material del original (para «±25 %»). */
  metrosConMaterial: number;
  rango: RangoDeSusNados;
  /** Lo que no puede repetir (lo ya propuesto y lo nadado ese día antes). */
  evitar: readonly string[];
  /** En una zona de trabajo, su principal: metros en zona y sus descansos (s), innegociables. */
  enZona?: { metros: number; descansos: readonly number[]; /** Su trozo más largo en la zona (m). */ trozoMaximo?: number | null } | null;
  /** El foco técnico del grupo ese día (el hilo de la sesión): sus carencias y ejercicios suyos para ellas. */
  foco?: { carencias: readonly string[]; ejercicios: readonly string[] } | null;
  /** Por qué falló el intento anterior (para el reintento). */
  fallo?: string | null;
}

export interface NadoEscrito {
  texto: string;
  costeUsd: number | null;
  /** El hilo que dice swim-pro (una frase; no se enseña: sirve para leerlo y juzgarlo). */
  objetivo?: string | null;
}

const SALIDA = z.object({
  objetivo: z.string().describe("UNA frase: el hilo de la sesión, el objetivo técnico al que va toda su técnica y su material."),
  lineas: z.array(z.string()).describe("Las líneas del nado, una por bloque, en su notación. Sin la cabecera «Natación»."),
  // Mejoras IA (14-dic-2026): la suma era el fallo más repetido con Claude (3 de 4 alternativas
  // rechazadas por ±5 %). Obligarle a escribir la cuenta antes de cerrar le hace contar; el código
  // NO se fía de ella (mide las líneas él), solo sirve para que cuadre.
  cuenta: z
    .string()
    .describe("La cuenta de metros, línea a línea, ANTES de dar las líneas por buenas: «8x50 = 400; 6x100 = 600; 2x(100+200) = 600 … total 3.100». Tiene que dar el total pedido (±5 %)."),
});

function vocabulario(): string {
  const v = vocabularioDeNatacion();
  const fuera = new Set(CODIGOS_SIN_CONFIRMAR);
  const grupos = v.grupos
    .map((g) => {
      const entradas = g.entradas
        .map((e) => ({ ...e, siglas: e.siglas.filter((s) => !fuera.has(s.toUpperCase())) }))
        .filter((e) => e.siglas.length > 0);
      return entradas.length > 0 ? `  ${g.titulo}: ${entradas.map((e) => `${e.siglas.join("/")} (${e.etiqueta})`).join(", ")}` : null;
    })
    .filter(Boolean);
  const marcas = [...v.marcas.respiracion, ...v.marcas.contraste].map((m) => `\`${m.ejemplo}\` (${m.etiqueta})`);
  return [...grupos, marcas.length > 0 ? `  marcas: ${marcas.join(", ")}` : null, "  y: PROG 1-3 (progresivo dentro de la zona), Z1…Z8, la salida «/10\"», «2x» … «-----» para repetir una sección."]
    .filter(Boolean)
    .join("\n");
}

const SISTEMA = `Eres swim-pro, el ayudante de natación de un entrenador de triatlón. Escribes UN nado NUEVO para su grupo, en SU notación de TrainingPeaks, para que él lo lea como suyo. Devuelves solo las líneas del nado.

Cómo escribe él (míralo en sus ejemplos y cópiale la GRAMÁTICA, no las piezas):
- una línea por bloque: repeticiones x metros / salida, y detrás el contenido: «8x50/10" 25PMD-25Z1», «6x100/10" AL Z1», «4x150/15" 50Z1-25BZ»;
- el reparto va DENTRO de la repetición («25 ejercicio - 25 Z1», «1Z1-1PROG»), nunca como dos trozos con un descanso en medio;
- un progresivo cierra un bloque («8x25/10" PROG 1-4»);
- si repite una sección, «2x» en su línea, sus bloques y «-----» al final.
En las líneas NUNCA escribas frases, focos ni explicaciones: solo su notación (la única frase, el hilo, va aparte en «objetivo»). Solo puedes usar estas siglas (las suyas, que la app lee):
${"{VOCABULARIO}"}`;

/**
 * ⚠️ PARÁMETRO — un hueco es «solo la serie» cuando sus metros en la zona de
 * trabajo son al menos todos menos esta parte (el redondeo de lo planificado).
 */
export const TOLERANCIA_SOLO_LA_SERIE = 0.05;

/** El texto del pedido para el modelo. PURA (se exporta para el test). */
export function promptEnSuNotacion(p: PedidoEnSuNotacion): string {
  const reglas = REGLAS_DE_COMPOSICION_EN_SUAVE.map((r) => `- ${r.regla}`).join("\n");
  // Un hueco que es SOLO la serie («5x400/20" Z2 BR PA»: todos sus metros en la zona) no lleva marco:
  // pedirle la vuelta en Z1 le hacía quitar metros de la zona, y se rechazaba dos veces (26-oct, en vivo).
  const soloLaSerie = p.zona !== "Z1" && !!p.enZona && p.enZona.metros >= p.metros * (1 - TOLERANCIA_SOLO_LA_SERIE);
  return [
    `SU NADO DE ESTE HUECO (el que hay que variar):\n${p.original}`,
    "",
    "LO INNEGOCIABLE:",
    `- zona ${p.zona}: la de más metros${p.zona === "Z1" ? "; en suave TODO en Z1, también la técnica y los progresivos: nada escrito en Z2 ni por encima" : "; nada escrito por encima"};`,
    `- la sesión entera suma ${Math.round(p.metros)} m (±5 %): cuenta bien cada línea;`,
    p.enZona && p.enZona.metros > 0
      ? `- su principal en ${p.zona}: ${Math.round(p.enZona.metros)} m en ${p.zona} (±5 %)${p.enZona.descansos.length > 0 ? ` con SU descanso exacto, ${p.enZona.descansos.map((d) => `${d}"`).join("/")}, entre repeticiones` : ""}: la densidad es suya; puedes cambiar la forma, no el descanso${
          zonaNumero(p.zona) >= ZONA_DEL_TROZO_SUYO && p.enZona.trozoMaximo
            ? `, y ningún trozo en ${p.zona} más largo que los suyos (${p.enZona.trozoMaximo} m): con su descanso, un trozo más largo ya no es ${p.zona}`
            : " (la distancia de cada repetición sí)"
        };`
      : null,
    p.zona !== "Z1"
      ? `- su principal NO es plana: cumple al menos ${MINIMO_DE_CONDICIONES} de estas 4 — progresión (un PROG, «25prog ${p.zona}-75Z1»), alternancia de estilo, material o modo («1y2 BR PA 3 pa 4 N», un trozo de ESP o PN dentro de la serie), bloque anidado («3x» con la serie y un trozo suave, hasta su «-----»), cambio de distancia entre repeticiones (con su mismo descanso);`
      : null,
    zonaNumero(p.zona) >= ZONA_DEL_DESCANSO_MINIMO
      ? `- en ${p.zona}, con un descanso corto como el suyo, como mucho ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO} repeticiones seguidas: si son más, en series («3x» con ${MAXIMO_SEGUIDOS_CON_DESCANSO_CORTO}x50 y su trozo suave, hasta su «-----»), nunca «24x50» de un tirón: eso es un umbral, no ${p.zona};`
      : null,
    p.zona !== "Z1"
      ? `- lo de antes de la principal (calentamiento, técnica y activación) no pesa más del ${Math.round(PRE_SERIE_MAXIMA_DEL_NADO * 100)} % del nado, salvo que el suyo lleve más: la principal es la idea de la sesión;`
      : null,
    soloLaSerie
      ? `- su nado es SOLO la serie: TODO en ${p.zona}, cada línea con su ${p.zona} escrito; sin calentamiento ni vuelta en Z1 (no hay sitio: cada metro fuera de ${p.zona} se lo quita a su serie);`
      : p.zona !== "Z1"
        ? `- después de la serie en ${p.zona}, la vuelta a la calma es SUAVE: Z1 ("200 Z1"), nunca un PROG ni nada que suba;`
        : null,
    `- entre ${p.rango.bloques[0]} y ${p.rango.bloques[1]} bloques; ningún trozo de más de ${p.rango.trozoMaximo} m;`,
    p.metrosConMaterial > 0 ? `- unos ${Math.round(p.metrosConMaterial)} m con material (±25 %), pegado a la serie con su función; palas como mucho el ${Math.round(PALAS_MAXIMO * 100)} %;` : null,
    p.piezas.length > 0 ? `- de sus piezas (${p.piezas.join(", ")}), conserva al menos la mitad;` : null,
    `- respiración c3 sí, c5 alguna; ni c7; la apnea solo como él: trozos de SUB OND de ${SUB_TROZO_MAXIMO_M} m como mucho, con su descanso («4x25/20" AL OND SUB», «25 OND SUB-25Z1»), ninguna más larga; RESP solo en un trozo a crol: nunca con tubo, ni en braza, espalda o pies (PN);`,
    "- VML son virajes muy largos: va en un trozo de nado («4x150/15\" AL VML»), nunca como respiración ni como foco; REM (remada) es de varios tipos, con o sin palas o material;",
    "- un «PROG 1-N» entre repeticiones va en múltiplos de N: «8x25/10\" PROG 1-4», «6x50/10\" PROG 1-3» (no «8x50 PROG 1-3»).",
    "- el reparto de dentro de una repetición suma su dosis: «8x50/10\" 25PMD-25Z1» (25+25 = 50); con «1- A 1- B», cada grupo es UNA repetición entera: «6x100/15\" 1- 25 REM-75 Z1 1- 100 Z1», nunca «1- 50 Z1» en 100.",
    "",
    // La calidad (encargo del 26-oct: «sesiones que un buen entrenador firmaría»): la forma, no lo innegociable.
    "LA CALIDAD (lo que firmaría un buen entrenador):",
    p.foco && p.foco.carencias.length > 0
      ? `- EL HILO: el foco técnico del grupo esta semana es ${p.foco.carencias.join(" y ")}. Toda la técnica de la sesión va a él${p.foco.ejercicios.length > 0 ? `; ejercicios suyos para eso: ${p.foco.ejercicios.join(", ")}` : ""}. Dilo en «objetivo» en una frase.`
      : "- EL HILO: un solo objetivo técnico para la sesión (el que se ve en su nado de este hueco) y toda la técnica va a él. Dilo en «objetivo» en una frase.",
    soloLaSerie
      ? `- PROGRESIÓN DENTRO DE LA SERIE, sin salir de ${p.zona}: cambia la forma de un bloque al siguiente (distancia, material, el ejercicio del hilo dentro de la repetición con su ${p.zona} escrito: «25 ejercicio-75 ${p.zona}»); nada en Z1.`
      : "- PROGRESIÓN dentro de la sesión: nado suave → técnica del hilo (ejercicio dentro de la repetición, con nado completo detrás para llevarlo al nado) → un progresivo corto → la serie → la vuelta suave. Cada bloque prepara el siguiente.",
    "- MATERIAL CON FUNCIÓN: cada material va donde sirve al hilo (tubo para la posición y el rolido, palas para el agarre, aletas para la patada y los ejercicios lentos, pull para la brazada); nunca suelto ni para rellenar.",
    soloLaSerie
      ? "- NADA DE RELLENO: cada bloque trabaja algo de la serie."
      : "- NADA DE RELLENO: cada bloque trabaja algo; solo el primero y el último pueden ser nado suave a secas («200 Z1»).",
    "",
    `SUS NADOS DE ESTA FUNCIÓN (la misma estructura, piezas distintas: varía como él):\n${p.ejemplos.map((e, i) => `[${i + 1}] ${e}`).join("\n")}`,
    "",
    `CÓMO COMPONER (guía de la forma, de fuentes de natación; lo innegociable manda):\n${reglas}\n- ${composicionPorNivel(p.nivel)}`,
    "",
    p.evitar.length > 0 ? `NO REPITAS ninguno de estos:\n${p.evitar.slice(0, 12).join("\n")}` : null,
    p.fallo ? `\nEL INTENTO ANTERIOR SE RECHAZÓ: ${p.fallo}. Corrígelo.` : null,
  ]
    .filter((x) => x != null)
    .join("\n");
}

/** Una llamada a swim-pro: el nado en su notación (sin comprobar: eso lo hace quien llama). */
export async function escribirNadoEnSuNotacion(
  supabase: Db,
  p: PedidoEnSuNotacion,
  opts: { usageTool: string; timeoutMs?: number },
): Promise<NadoEscrito> {
  const { object, usage } = await generateSwimObject({
    model: modelFor("swim_session"),
    schema: SALIDA,
    system: SISTEMA.replace("{VOCABULARIO}", vocabulario()),
    prompt: promptEnSuNotacion(p),
    timeoutMs: opts.timeoutMs,
  });
  const coste = await recordAiUsage({ task: "swim_session", tool: opts.usageTool, usage, supabase });
  const lineas = (object.lineas ?? []).map((l) => l.trim()).filter((l) => l && !/^nataci[oó]n$/i.test(l));
  return { texto: lineas.join("\n"), costeUsd: coste?.costUsd ?? null, objetivo: object.objetivo?.trim() || null };
}
