/**
 * Cómo se llama cada herramienta del copiloto PARA EL ENTRENADOR. Los nombres
 * de `lib/ai/agent-tools.ts` (`create_library_piece`, `abrir_escribir_entreno`…)
 * son identificadores del modelo, no palabras suyas: la pantalla `/agentes`
 * los enseñaba tal cual (QA 9-nov, ENT-17). Aquí tienen su rótulo en español;
 * el identificador sigue disponible como `title` por si hay que citarlo.
 *
 * Lo usa `app/(app)/agentes/page.tsx`. Un nombre sin rótulo cae a una versión
 * legible del propio identificador (nunca se rompe la pantalla), y el test
 * `tool-labels.test.ts` falla si una herramienta nueva no trae el suyo.
 */

const ETIQUETAS: Readonly<Record<string, string>> = {
  // Planificación
  get_active_methodology: "Ver la metodología activa",
  list_my_athletes: "Listar mis atletas",
  get_athlete_profile: "Ver el perfil de un atleta",
  get_active_periodization: "Ver el plan en curso",
  summarize_microcycle: "Resumir una semana",
  propose_assignment: "Proponer un entreno en un día",
  propose_session: "Proponer una sesión",
  propose_microcycle_plan: "Proponer el plan de una semana",
  list_recent_assignments: "Ver los entrenos recientes",
  get_mesocycle_targets: "Ver los objetivos del bloque",
  cancel_proposals_in_batch: "Descartar propuestas en bloque",
  shape_foto_distribution: "Dar forma al reparto de la temporada",
  adjust_plan_volume: "Ajustar el volumen del plan",
  adjust_global_volume: "Ajustar el volumen global",
  adjust_microcycle_load: "Ajustar la carga de una semana",
  set_period_objective: "Fijar el objetivo de un periodo",
  set_inverse: "Invertir el orden de las cargas",
  compose_mesocycle: "Componer un bloque",
  // Biblioteca
  abrir_escribir_entreno: "Abrir el panel de escribir entreno",
  create_library_piece: "Crear una pieza de la biblioteca",
  create_library_session: "Crear una sesión de la biblioteca",
  edit_ladder: "Editar una escalera de niveles",
  // Natación
  generate_swim_session: "Generar una sesión de natación",
  vary_swim_session: "Variar una sesión de natación",
  generate_swim_block: "Generar un bloque de natación",
  vary_swim_block: "Variar un bloque de natación",
  generate_swim_ladder: "Generar una escalera de natación",
  transform_swim_workout: "Transformar un entreno de natación pegado",
  propose_swim_warmups: "Proponer calentamientos de natación",
  generate_swim_technique_block: "Generar un bloque de técnica de natación",
  edit_swim_part: "Cambiar una parte de la sesión de natación",
  // Modificación
  explain_workout: "Explicar un entreno",
  progress_workout: "Progresar un entreno",
  generate_variation: "Generar una variación",
  modify_workout: "Modificar un entreno",
  // Compartidas
  search_workouts: "Buscar entrenos",
  search_knowledge: "Consultar la base de conocimiento",
  // Alternativas
  generate_workout_alternative: "Generar una alternativa a un entreno",
  raise_workout_volume: "Subir el volumen de un entreno",
};

/** El rótulo en español de una herramienta; si no lo tiene, su identificador sin guiones bajos. */
export function etiquetaDeHerramienta(nombre: string): string {
  const e = ETIQUETAS[nombre];
  if (e) return e;
  const t = nombre.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function herramientaTieneEtiqueta(nombre: string): boolean {
  return nombre in ETIQUETAS;
}
