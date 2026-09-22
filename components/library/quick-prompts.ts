/**
 * LOS ATAJOS DEL COPILOTO DE BIBLIOTECA — los chips que la pantalla le ofrece.
 *
 * Viven APARTE del panel por una razón concreta: un chip es una PROMESA. Al
 * pulsarlo se manda un texto fijo, ese texto lo enruta `routeLibraryAgent` y el
 * agente que salga tiene que llevar la tool que hace lo que el chip dice. El
 * 27-ago esa cadena estaba rota en su último eslabón —el chip «Añadir una
 * columna», en una rejilla de NATACIÓN, enrutaba a Swim Pro, que no lleva
 * `grow_cell_matrix`— y el turno no podía terminar bien de ninguna manera.
 *
 * Sacados del `.tsx` para que `lib/ai/pantalla-vs-agente.test.ts` pueda cobrar
 * esa promesa SIN montar React: el test enruta cada chip en las tres
 * disciplinas y comprueba que el agente resultante tiene la tool.
 */

export interface QuickPrompt {
  label: string;
  prompt: string;
}

/**
 * Atajos de la REJILLA. El primero es literalmente lo que él pidió —*«que
 * añada una columna nueva de 15 minutos»*— y por eso está escrito como una
 * frase incompleta: la dosis la escribe él, que es de quien tiene que salir.
 *
 * Los dos nombran la rejilla con SUS palabras («rejilla», «columna»,
 * «casillas»), que es justo lo que `GRID_OP_RE` reconoce para no dejar que el
 * turno se vaya a Swim Pro. No es casualidad y no se puede reescribir sin
 * mirar el test.
 */
export const GRID_QUICK_PROMPTS: ReadonlyArray<QuickPrompt> = [
  {
    label: "Añadir una columna",
    prompt:
      "Añade una columna nueva a esta rejilla. Dime primero qué dosis propones y por qué encaja con las que ya hay, sin escribir nada todavía.",
  },
  {
    label: "¿Qué le falta?",
    prompt:
      "Mira esta rejilla: dime qué casillas están en blanco, cuáles chocan con un tope y por dónde la harías crecer.",
  },
];

/** Atajos que se ofrecen al abrir el copiloto DESDE un entreno del catálogo. */
export const ABOUT_QUICK_PROMPTS: ReadonlyArray<QuickPrompt> = [
  {
    label: "Variación más suave",
    prompt: "Hazme una variación más suave de este entreno.",
  },
  {
    label: "Variación más dura",
    prompt: "Hazme una variación más dura de este entreno.",
  },
  {
    label: "¿Por qué está así?",
    prompt:
      "Explícame este entreno: qué estímulo busca, por qué encaja en esta zona y nivel, y qué le sobra o le falta.",
  },
];

/** Atajos de variación que se ofrecen al abrir el copiloto desde una pieza. */
export const IMPROVE_QUICK_PROMPTS: ReadonlyArray<QuickPrompt> = [
  { label: "Con pull + palas", prompt: "Haz una variación de este entreno con pull-buoy y palas." },
  { label: "Con aletas", prompt: "Haz una variación de este entreno con aletas." },
  { label: "Enfócalo a técnica", prompt: "Varía este entreno enfocándolo a técnica." },
  { label: "Con snorkel", prompt: "Haz una variación de este entreno con snorkel, enfocada a la posición." },
];
