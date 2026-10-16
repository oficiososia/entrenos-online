/**
 * Orquestador del copiloto: decide qué agente (biblioteca, planificación o natación) responde cada turno,
 * con heurísticas léxicas baratas y, si el turno es ambiguo, un clasificador rápido (modelo en lib/ai/model-config.ts).
 * También compone el toolset de cada agente (`agentToolNames`) a partir de lib/ai/agent-tools.ts.
 * Lo llaman app/api/chat/route.ts (enrutado y selección de tools) y app/(app)/agentes/page.tsx (pinta el toolset).
 * Es server-only; el registro de agentes vive en lib/ai/agent-identity.ts y se reexporta aquí.
 */
import "server-only";

import { z } from "zod";

import { modelFor } from "@/lib/ai/model-config";
import { recordAiUsage } from "@/lib/ai/usage-recorder";
import { generateObjectGuarded } from "@/lib/ai/generate-object-guarded";
import {
  PLANNING_ONLY_TOOLS,
  LIBRARY_ONLY_TOOLS,
  NATACION_TOOLS,
  MODIFICATION_TOOLS,
  SHARED_TOOLS,
  ALTERNATIVE_TOOLS,
  toolEncendida,
} from "@/lib/ai/agent-tools";
import type { AgentId } from "@/lib/ai/agent-identity";
import type { ClaveFuncionEnReserva } from "@/lib/ajustes/funciones-en-reserva";

/**
 * Orquestador del copiloto: decide qué AGENTE especialista responde cada turno
 * dentro de un MISMO hilo. Por ahora enruta, dentro del copiloto de Biblioteca,
 * entre el agente general y el especialista de natación. Ampliable a más
 * especialistas (ciclismo, carrera) añadiéndolos al registro.
 *
 * Estrategia (decisión del coach): heurística barata primero; solo cuando el
 * turno es ambiguo se cae a una clasificación rápida con gpt-5-nano.
 *
 * EL REGISTRO DE AGENTES YA NO VIVE AQUÍ: se mudó a `lib/ai/agent-identity.ts`
 * porque este módulo es `server-only` (importa el SDK de IA para el
 * clasificador) y el hilo del chat, que necesita saber QUIÉN responde para
 * pintarlo, es cliente. Se re-exporta abajo para no romper a quien ya lo
 * importaba desde aquí. `agentToolNames` sí se queda: compone el toolset a
 * partir de los conjuntos de `lib/ai/agent-tools.ts`, y tanto la ruta del chat
 * (que selecciona las tools reales) como `/agentes` LEEN DE AQUÍ.
 */

export {
  AGENT_META,
  AGENT_IDS,
  isAgentId,
  type AgentId,
  type AgentMeta,
  type AgentKnowledgeScope,
} from "@/lib/ai/agent-identity";

/**
 * Composición del toolset de cada agente a partir de los conjuntos de
 * `lib/ai/agent-tools.ts`. FUENTE ÚNICA: la ruta del chat selecciona las tools
 * reales con esto (`selectTools`) y `/agentes` pinta exactamente lo mismo.
 */
const AGENT_TOOL_SETS: Record<AgentId, ReadonlyArray<ReadonlySet<string>>> = {
  biblioteca: [LIBRARY_ONLY_TOOLS, MODIFICATION_TOOLS, ALTERNATIVE_TOOLS, SHARED_TOOLS],
  planificacion: [PLANNING_ONLY_TOOLS, MODIFICATION_TOOLS, SHARED_TOOLS],
  natacion: [NATACION_TOOLS, MODIFICATION_TOOLS, ALTERNATIVE_TOOLS, SHARED_TOOLS],
};

/**
 * Nombres de las tools que este agente puede invocar (sin duplicados), con
 * las funciones en reserva que el entrenador ha encendido. Sin ellas (por
 * defecto, y si su lectura falla) las tools de `TOOLS_EN_RESERVA` no están:
 * el copiloto no escribe la estructura del plan por detrás del mapa.
 */
export function agentToolNames(
  id: AgentId,
  encendidas: readonly ClaveFuncionEnReserva[] = [],
): string[] {
  const visibles = new Set(encendidas);
  return [...new Set(AGENT_TOOL_SETS[id].flatMap((set) => [...set]))].filter((t) =>
    toolEncendida(t, visibles),
  );
}

/** Intención de CREAR o VARIAR un entreno (verbos típicos del coach). */
const CREATE_INTENT_RE =
  /(gen[eé]r|crea|cre[aá]|dame|prepara|monta|dise[nñ]a|hazme|haz un|propon|prop[oó]n|invent|nuev|otra distinta|otro distinto|var[ií]a|variaci|variad|versi[oó]n|trabaj|enfoca|adapta|corrig|mejora)/i;

/** Señales léxicas de natación (estilos, material, técnica, notación). */
const SWIM_RE =
  /\b(nataci[oó]n|nad(?:ar|o|amos)|piscina|crol|espalda|braza|mariposa|estilos|pull[- ]?buoy|palas|aletas|tabla|snorkel|patada|brazada|viraje|respiraci[oó]n|deslizamiento|rolido|calle\s*\d|c\/\d)/i;

/**
 * EL DEPORTE NOMBRADO, no su material. Es un subconjunto ESTRICTO de `SWIM_RE`
 * y existe para una sola cosa: decidir si un turno puede salirse de la
 * disciplina que el entrenador tiene delante en pantalla.
 *
 * ── Por qué hacen falta dos varas (medido en su propio fallo, 2026-08-27) ───
 * Abrió el copiloto DENTRO de la rejilla de carrera·Z7·desarrollo·N10 y pidió
 * *«quiero que este bloque de activar y recuperar generes uno nuevo con aletas
 * y palas en base a este»*. Le contestó **Swim Pro**, que además le preguntó si
 * la piscina era de 25 o de 50 m — en un catálogo de CARRERA.
 *
 * Con una sola vara no hay forma de evitarlo: `SWIM_RE` mete en el mismo saco
 * la palabra «natación» y la palabra «palas», y «palas» es material, no
 * deporte. Frente a una disciplina activa que se sabe con certeza (sale de la
 * coordenada del bloque, leída en servidor), el material es la evidencia
 * DÉBIL: en la rejilla de carrera lo que hay que hacer es decírselo, no
 * cambiar de agente. Nombrar el deporte sí es evidencia fuerte y sigue mandando
 * — el entrenador puede preguntar por natación desde donde quiera.
 */
const SWIM_SPORT_RE =
  /\b(nataci[oó]n|nad(?:ar|o|amos|a)|piscina|crol|braza|mariposa|estilos)\b/i;

/**
 * Señales de que el coach pide UNA PIEZA suelta (bloque), no una sesión:
 * calentamiento, técnica/drill, serie principal, pull, kick, vuelta a la calma.
 * Estos términos también son de natación, así que enrutan al agente natación
 * aunque no se mencione "natación" explícitamente.
 */
const SWIM_BLOCK_RE =
  /\b(calentamiento|vuelta a la calma|enfriamiento|cooldown|pre[- ]?serie|serie principal|serie de t[eé]cnica|t[eé]cnica|drill|bloque|pieza|kick|pull)\b/i;

/** El coach pide explícitamente una SESIÓN/entreno completo (no una pieza). */
const SWIM_SESSION_RE = /\b(sesi[oó]n|entreno|entrenamiento)\s+(completa?|entera?|de nataci[oó]n)?/i;

/**
 * Intención de PARTIR DE un entreno referenciado para generar uno NUEVO e
 * independiente (semilla/plantilla): "haz uno parecido a / basado en / como
 * este / usa este de plantilla / haz otro como este". NO modifica el original.
 */
const SEEDED_FROM_RE =
  /(basad[oa]\s+en|bas[aá]ndote\s+en|a partir de|partiendo de|parecid[oa]\s+a|similar\s+a|como\s+(?:este|ese|el de|la de)|al estilo de|inspir[aá]|de plantilla|como plantilla|usa(?:ndo)?\s+(?:este|ese)\s+(?:como|de)\s+(?:base|plantilla|ejemplo)|otr[oa]\s+(?:como|parecid[oa]|similar|en la l[ií]nea|en plan)|en la l[ií]nea de|en plan)/i;

/**
 * Intención de MODIFICAR/variar el entreno referenciado preservándolo (vary):
 * "modifica/mejora/varía/corrige/ajusta/adapta este". Tiene PRIORIDAD sobre la
 * de plantilla cuando ambas aparecen, salvo que se pida explícitamente "uno
 * nuevo / otro distinto".
 */
const MODIFY_INTENT_RE =
  /(modific|mejora|mejór|var[ií]a|variaci|corrig|corr[ií]ge|ajusta|aj[uú]sta|adapta|ad[aá]pta|cambia|c[aá]mbia|reescrib|retoca|toca\b)/i;

/**
 * Verbos de TRANSFORMAR un entreno que ya existe (cambiarle un eje: material,
 * estilo, modo) sin crear uno nuevo. No estaban en `CREATE_INTENT_RE` —"me vas
 * a CAMBIAR este entreno para HACERLO con pull y palas" no contiene ningún
 * verbo de crear— y por eso un pegado con instrucción caía al clasificador LLM
 * en vez de al agente de natación.
 */
const TRANSFORM_INTENT_RE =
  /(c[aá]mbia\w*|c[aá]mbi[aá]r\w*|transf[oó]rma\w*|transformar|convi[eé]rte\w*|convertir|p[aá]sa(?:lo|la|los|las|melo)?\b|h[aá]z(?:lo|la|melo|los)\b|reh[aá]z\w*|p[oó]nle\b|qu[ií]tale\b|a[ñn][aá]dele\b|con\s+pull\b|con\s+palas\b|sin\s+material\b)/i;

/**
 * Distancia NADABLE suelta: múltiplo de 25 entre 25 y 4000 m. Es la firma que
 * distingue un entreno de natación pegado de uno de bici o carrera (que van en
 * minutos/vatios), sin depender de que el coach diga "natación".
 */
const SWIMMABLE_DISTANCE_RE = /\b(?:25|50|75|100|125|150|200|250|300|400|500|600|800|1000|1200|1500|2000|3000)\b/;

/** Notación de set: "8x100", "10 x 50", "4x(25+25)". */
const SET_NOTATION_RE = /\d+\s*[x×]\s*\(?\s*\d{2,4}/;

/** Salida/descanso de natación: "c/1'45", "r=20"", "R=100". */
const SWIM_REST_RE = /[cC]\s*\/\s*\d|[rR]\s*=\s*\d/;

/**
 * ¿El mensaje trae un ENTRENO DE NATACIÓN PEGADO? El coach copia un entreno de
 * donde sea y lo suelta en el chat con (o sin) una instrucción: eso es una
 * petición de natación aunque no escriba la palabra "natación" ni un verbo de
 * crear.
 *
 * Criterio deliberadamente ESPECÍFICO de nado (no vale "hay números"): al menos
 * dos señales entre notación de set, distancia nadable y salida/descanso de
 * piscina, o bien varias líneas con notación de set. Un entreno de bici
 * ("3x10' Z4 r=5'") no las cumple: sus distancias no son múltiplos de piscina y
 * sus tiempos van en minutos.
 */
export function looksLikePastedWorkout(text: string): boolean {
  const raw = (text ?? "").trim();
  if (raw.length < 8) return false;

  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const setLines = lines.filter((l) => SET_NOTATION_RE.test(l) || SWIM_REST_RE.test(l));
  if (setLines.length >= 2) return true;

  const signals = [
    SET_NOTATION_RE.test(raw),
    SWIMMABLE_DISTANCE_RE.test(raw),
    SWIM_REST_RE.test(raw),
  ].filter(Boolean).length;
  return signals >= 2;
}

/** Señal explícita de "quiero uno NUEVO/distinto" (gana a modificar). */
const WANTS_NEW_RE =
  /(uno\s+nuevo|una\s+nueva|otro\s+distinto|otra\s+distinta|nuev[oa]\s+(?:entreno|sesi[oó]n|bloque|serie)|independiente|desde\s+cero|aparte)/i;

/**
 * Sobre un entreno REFERENCIADO, ¿el coach quiere PARTIR DE él (semilla) para
 * generar uno NUEVO, en vez de MODIFICAR el original? Testeable sin LLM. Lo usa
 * el agente natación para elegir entre `based_on_workout_id` (generación
 * sembrada) y `vary_*` (variación que preserva y ata al original).
 *
 * Reglas:
 * - "modifica/mejora/varía este" → false (vary), salvo que también pida "uno
 *   nuevo/distinto" explícitamente.
 * - "basado en / parecido a / como este / de plantilla / haz otro como" → true.
 */
export function wantsSeededFromWorkout(userText: string): boolean {
  const text = (userText ?? "").trim();
  if (text.length === 0) return false;
  const seeded = SEEDED_FROM_RE.test(text);
  const modify = MODIFY_INTENT_RE.test(text);
  const wantsNew = WANTS_NEW_RE.test(text);

  // Petición explícita de uno nuevo/distinto → siembra aunque diga "modifica".
  if (wantsNew && (seeded || modify)) return true;
  // "modifica/mejora/varía este" manda → es vary, no siembra.
  if (modify) return false;
  return seeded;
}

/**
 * ¿El turno pide una PIEZA suelta (bloque) en vez de una sesión completa? Lo usa
 * el agente natación para elegir entre generate_swim_block y
 * generate_swim_session. Si menciona "sesión/entreno completo" → NO es bloque.
 */
export function wantsSwimBlock(userText: string): boolean {
  const text = (userText ?? "").trim();
  if (text.length === 0) return false;
  if (SWIM_SESSION_RE.test(text)) return false;
  return SWIM_BLOCK_RE.test(text);
}

/**
 * Señales de que el turno pide una PIEZA/edición de Swim Pro que SOLO tiene el
 * agente natación: un bloque de técnica por una carencia vista en el agua, o
 * cambiar UNA parte de una sesión dejando el resto. Deliberadamente léxicas y
 * deterministas (sin LLM): son las intenciones que en `/chat` caían al agente
 * de planificación (que no tiene `generate_swim_technique_block` ni
 * `edit_swim_part`) y devolvían prosa o "sin resultados".
 */
const SWIM_TECHNIQUE_RE =
  /\b(t[eé]cnica|drill|ejercicios?\s+de\s+t[eé]cnica)\b/i;
const EDIT_PART_RE =
  /\b(?:solo|s[oó]lo)\s+(?:el|la|los|las)\s+(?:main|calentamiento|t[eé]cnica|serie|vuelta a la calma|enfriamiento|cooldown|pull|kick|patada)\b|\b(?:cambia|c[aá]mbia|regenera|regen[eé]ra|reh[aá]z|quita|qu[ií]ta|otro|otra)\b[^\n]{0,40}\b(?:dejando|manteniendo|conservando|el resto|lo dem[aá]s|verbatim|igual)\b|\b(?:main|calentamiento|serie principal)\b[^\n]{0,30}\b(?:dejando|manteniendo|el resto|lo dem[aá]s)\b/i;

/**
 * ¿Este turno de `/chat` debe atenderlo el AGENTE NATACIÓN (que tiene las tools
 * de Swim Pro: generate_swim_technique_block, edit_swim_part, transform, etc.)?
 *
 * `/chat` no trae contexto de biblioteca, así que no pasa por `routeLibraryAgent`
 * y por defecto todo cae al agente de planificación. Pero una petición de
 * NATACIÓN (crear/variar una serie, un bloque de técnica por una carencia,
 * editar una parte, pegar/transformar un entreno) necesita el agente natación:
 * el de planificación selecciona del catálogo, no genera técnica ni edita partes.
 *
 * Reglas (todas deterministas, sin LLM — es un filtro barato ANTES de la rama
 * de planificación):
 * - Bloque de TÉCNICA de natación (léxico de técnica + señal de natación/pieza
 *   o carencia descrita): sí.
 * - "cámbiame solo el main / la técnica dejando el resto" → edición de parte: sí.
 * - Crear/variar/pegar natación: reutiliza las mismas señales que el router de
 *   biblioteca (natación + intención, pieza de natación + intención, o pegado).
 *
 * NO se dispara para otras disciplinas (bici/carrera) ni para intenciones de
 * planificación pura (proponer semana, resumir microciclo, etc.).
 */
export function isSwimAgentIntent(userText: string): boolean {
  const text = (userText ?? "").trim();
  if (text.length === 0) return false;

  const mentionsOtherSport = /\b(ciclismo|bici|rodillo|carrera|correr|running|run|trote)\b/i.test(text);
  if (mentionsOtherSport) return false;

  const mentionsSwim = SWIM_RE.test(text);
  const mentionsSwimPiece = SWIM_BLOCK_RE.test(text);
  const wantsCreate = CREATE_INTENT_RE.test(text) || SEEDED_FROM_RE.test(text);
  const wantsTransform = TRANSFORM_INTENT_RE.test(text);

  // Técnica: "hazme técnica, se le cae el codo" / "un bloque de técnica de
  // respiración". El léxico de técnica ya es señal de natación (pieza), así que
  // basta con que aparezca junto a una intención de crear, o con una carencia
  // descrita (verbos de "ver en el agua" no siempre son de crear).
  if (SWIM_TECHNIQUE_RE.test(text) && (wantsCreate || mentionsSwim || mentionsSwimPiece)) {
    return true;
  }

  // Editar UNA parte dejando el resto ("cámbiame solo el main").
  if (EDIT_PART_RE.test(text)) return true;

  // Crear/variar/pegar natación (mismas señales de alta confianza del router
  // de biblioteca, sin la desambiguación por LLM: en `/chat` preferimos el
  // agente de planificación cuando hay ambigüedad).
  if (mentionsSwim && wantsCreate) return true;
  if (mentionsSwimPiece && wantsCreate) return true;
  if ((mentionsSwim || mentionsSwimPiece) && wantsTransform) return true;
  if (looksLikePastedWorkout(text)) return true;

  return false;
}

/**
 * VERBOS DE LA REJILLA: hacerla crecer por una columna (dosis) o progresar una
 * fila. Son las palabras de la pantalla, no las del deporte.
 *
 * Deliberadamente NO lleva «celda» ni «bloque»: su vocabulario y el del código
 * están CRUZADOS —su «celda» es la `casilla` del código y su «bloque» es la
 * `celda`—, así que esas dos palabras no distinguen nada. «rejilla», «matriz»,
 * «columna», «fila», «casilla» y «dosis» sí: ninguna es de natación.
 */
const GRID_OP_RE =
  /\b(rejilla|matriz|columna|columnas|fila|filas|casilla|casillas|dosis|pelda[ñn]\w*)\b/i;

/** ¿Este turno es una operación SOBRE la rejilla abierta? */
export function esTurnoDeRejilla(userText: string): boolean {
  return GRID_OP_RE.test(userText ?? "");
}

/**
 * Enruta un turno del copiloto de Biblioteca a un agente. Devuelve el id del
 * agente que debe responder.
 */
export async function routeLibraryAgent(opts: {
  userText: string;
  discipline?: string | null;
  /** ¿Hay una REJILLA abierta en pantalla? (`libraryContext.grid != null`) */
  hasGrid?: boolean;
}): Promise<AgentId> {
  const text = (opts.userText ?? "").trim();
  if (text.length === 0) return "biblioteca";

  // ── LA REJILLA ABIERTA MANDA SOBRE EL DEPORTE ────────────────────────────
  // `grow_cell_matrix` la tiene SOLO el agente de biblioteca (a propósito: la
  // rejilla es de cualquier disciplina y su motor no sabe de piscinas). Pero
  // en una rejilla de NATACIÓN la puerta de disciplina de abajo no cierra
  // —solo cierra en ciclismo y carrera— y entonces
  // `discipline==="natacion" && wantsCreate` mandaba el turno a Swim Pro, que
  // NO lleva la tool que la pantalla acababa de ofrecer. El chip «Añadir una
  // columna» (`components/library/library-copilot-panel.tsx`) escribe
  // literalmente «Añade una columna nueva a esta rejilla…»: «nueva» y
  // «propones» disparan `CREATE_INTENT_RE` y el turno se iba entero.
  //
  // Es EXACTAMENTE la frase de los dos turnos del 27-ago. Carrera y bici se
  // salvaban de casualidad, por la puerta de disciplina.
  //
  // Esta puerta va la PRIMERA y no admite la escapatoria de nombrar el deporte
  // (`SWIM_SPORT_RE`), al revés que la de disciplina. Y es deliberado: aquélla
  // decide QUIÉN SABE del tema, y ésta decide QUIÉN TIENE LA HERRAMIENTA. «Añade
  // una columna de 8x100 crol» sigue siendo una operación de rejilla, y el
  // esqueleto lo pone la aritmética de la celda —anclada en SUS peldaños—, no
  // el generador de natación.
  if (opts.hasGrid === true && esTurnoDeRejilla(text)) {
    return "biblioteca";
  }

  // ── LA DISCIPLINA QUE TIENE DELANTE MANDA ────────────────────────────────
  // En un catálogo de ciclismo o de carrera NO puede contestar Swim Pro, y da
  // igual con qué palabras haya escrito el turno: «bloque», «pieza»,
  // «calentamiento» y «técnica» son del catálogo entero, y «palas» o «aletas»
  // son material. La única llave que saca el turno de la disciplina activa es
  // NOMBRAR el deporte (ver `SWIM_SPORT_RE`), porque preguntar por natación
  // desde una rejilla de carrera es legítimo y no hay que impedirlo.
  //
  // Va lo PRIMERO a propósito: puesta más abajo, la rama ambigua acabaría en
  // el clasificador de gpt-5-nano — pagando una llamada para decidir algo que
  // la coordenada del bloque ya deja resuelto sin ninguna duda.
  //
  // `discipline` sale de `libraryContext.discipline`, que en la rejilla se
  // resuelve en SERVIDOR desde `workout_blocks` (ver `getGridContext`). Un
  // `null`/`undefined` —vista sin disciplina conocida— no activa esta puerta:
  // aquí solo se cierra con una disciplina AFIRMADA, nunca con una ausencia.
  if (
    (opts.discipline === "ciclismo" || opts.discipline === "carrera") &&
    !SWIM_SPORT_RE.test(text)
  ) {
    return "biblioteca";
  }

  // "haz uno basado en / parecido a este" también es intención de crear (sembrada).
  const wantsCreate = CREATE_INTENT_RE.test(text) || SEEDED_FROM_RE.test(text);
  const mentionsSwim = SWIM_RE.test(text);
  const mentionsOtherSport = /\b(ciclismo|bici|rodillo|carrera|correr|running|run|trote)\b/i.test(text);
  // Pedir una PIEZA suelta de natación (calentamiento, drill, kick...) también
  // es natación, aunque no se diga "natación". No cuenta si es de otra disciplina.
  const mentionsSwimPiece = SWIM_BLOCK_RE.test(text) && !mentionsOtherSport;

  // Heurísticas de alta confianza → sin llamada al LLM.
  if (mentionsSwim && wantsCreate) return "natacion";
  if (mentionsSwimPiece && wantsCreate) return "natacion";
  // ENTRENO PEGADO: el coach copia un entreno de natación en el mensaje (con o
  // sin instrucción de cambio). Es natación aunque no diga la palabra ni use un
  // verbo de crear — antes esto caía al clasificador LLM, que lo mandaba a
  // biblioteca por no ser "un entreno nuevo".
  const pasted = looksLikePastedWorkout(text);
  const wantsTransform = TRANSFORM_INTENT_RE.test(text);
  if (pasted && !mentionsOtherSport) return "natacion";
  // "cámbiame este entreno para hacerlo con palas": transformar un entreno de
  // natación referenciado, sin pegarlo.
  if ((mentionsSwim || mentionsSwimPiece) && wantsTransform && !mentionsOtherSport) {
    return "natacion";
  }
  if (opts.discipline === "natacion" && wantsCreate && !mentionsOtherSport) {
    return "natacion";
  }
  // Intención de crear pero NO de natación (otra disciplina o contenido genérico
  // de biblioteca) → agente general.
  if (wantsCreate && !mentionsSwim) return "biblioteca";
  // Ni natación ni intención de crear → agente general.
  if (!mentionsSwim) return "biblioteca";

  // Único caso ambiguo: menciona natación sin verbo claro de crear
  // ("una de natación", "algo de crol"). Clasificación rápida con gpt-5-nano.
  // generateObjectGuarded (no generateObject crudo, audit motores-duplicados
  // 2026-08-11): sin guarda esta llamada podía colgarse para siempre y el
  // catch de abajo (pensado para errores normales) nunca se disparaba. Ahora
  // el timeout SÍ cae en este catch y usa el mismo fallback determinista.
  try {
    const { object, usage } = await generateObjectGuarded({
      model: modelFor("workout_parse"), // gpt-5-nano
      schema: z.object({ agent: z.enum(["natacion", "biblioteca"]) }),
      system:
        "Eres un router. Decides qué agente responde al entrenador. 'natacion' si quiere CREAR/generar un entreno o serie de NATACIÓN nueva, TRANSFORMAR un entreno de natación que ha pegado o referenciado (cambiarle el material/estilo/modo manteniendo el objetivo), o que le propongan CALENTAMIENTOS/vueltas a la calma para un entreno de natación. 'biblioteca' en cualquier otro caso (buscar, editar, dudas, otras disciplinas, contenido reutilizable).",
      prompt: `Disciplina activa: ${opts.discipline ?? "(desconocida)"}\nMensaje del entrenador: "${text}"\nResponde solo el agente.`,
    });
    await recordAiUsage({ task: "workout_parse", usage });
    return object.agent;
  } catch {
    // Fallback determinista si el LLM falla (incluido timeout).
    return opts.discipline === "natacion" && wantsCreate ? "natacion" : "biblioteca";
  }
}
