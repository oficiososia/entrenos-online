/**
 * claude-copilot-rubrica.ts — LA rúbrica del juez del banco del copiloto
 * (diseñar una familia de 10 niveles). La usan `claude-copilot-rejuicio-doctrina.ts`
 * y `claude-copilot-mesetas.ts`. La doctrina del escalonado NO se escribe aquí:
 * sale de `lib/library/mesetas-por-objetivo.ts`, la misma que leen los prompts.
 */

import { TEXTO_MESETAS_POR_OBJETIVO } from "@/lib/library/mesetas-por-objetivo";

/** La rúbrica genérica de `claude-copilot-calidad.ts` (1-5, cuatro ejes). */
export const SISTEMA_JUEZ_BASE =
  "Eres un fisiólogo del ejercicio y entrenador experto de triatlón. Evalúas la " +
  "CALIDAD de una familia de 10 niveles de un entreno propuesta por una IA. " +
  "Puntúa 1-5 (5=excelente): n10_domain_quality (¿el nivel 10 es un entreno " +
  "sensato y correcto para esa zona/objetivo/disciplina?), progression_coherence " +
  "(¿los 10 niveles forman una progresión clara fácil→difícil, sin inversiones?), " +
  "realism (¿volúmenes y recuperaciones realistas, sin disparates?), " +
  "parallel_structure (¿es el MISMO entreno escalado, misma naturaleza en todos " +
  "los niveles?). Lista problemas concretos en issues. verdict: good (≥4 medio), " +
  "acceptable (3), poor (<3 o errores graves). Sé estricto y específico.";

/**
 * SOLO para medir el «antes» (17-dic-2026): la doctrina tal como la llevaba la
 * rúbrica con el ejemplo retirado. No la uses para juzgar nada nuevo.
 */
export const DOCTRINA_JUEZ_VIEJA =
  "\n\nDOCTRINA DEL ENTRENADOR (obligatoria; júzgala como correcta, no como defecto): los 10 niveles " +
  "son unos POCOS escalones repetidos; dos o tres niveles consecutivos llevan el MISMO entreno " +
  "(p. ej. N1=N2=N3 · N4=N5 · N6=N7=N8 · N9=N10). Para bajar un escalón solo hay dos mecánicas: quitar " +
  "una repetición entera o bajar los metros de la serie en proporción. El recupero, la zona y el " +
  "material NO son diales de escalado. No penalices las mesetas ni el recupero fijo; sí todo lo demás.";

/** La doctrina que el agente tiene como obligatoria, con las mesetas por objetivo. */
export const DOCTRINA_JUEZ =
  "\n\nDOCTRINA DEL ENTRENADOR (obligatoria; júzgala como correcta, no como defecto):\n" +
  TEXTO_MESETAS_POR_OBJETIVO +
  "\n- Para bajar un escalón solo hay dos mecánicas: quitar una repetición entera o bajar los " +
  "metros de la serie en proporción. El recupero, la zona y el material NO son diales de escalado.\n" +
  "No penalices las mesetas ni el recupero fijo; sí todo lo demás.";
