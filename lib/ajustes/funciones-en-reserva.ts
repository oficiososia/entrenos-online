/**
 * Funciones EN RESERVA — el catálogo y sus reglas puras.
 *
 * Decisión del entrenador (12-oct-2026): funciones de planificación
 * construidas y sin uso se ARCHIVAN, no se borran. Salen de la vista diaria y
 * Ajustes › En reserva las lista con un interruptor para volver a enseñar cada
 * una. Su código servidor y sus tablas siguen en pie: ocultar es SOLO no
 * pintar la entrada.
 *
 * Las cuatro primeras (12-oct; tablas vacías el 14-oct: `ai_workout_proposals`,
 * `plan_templates` + `template_blocks` + `template_week_pattern`,
 * `period_objectives`, `microcycle_tests`) vivían en la pantalla del plan
 * (`/periodization/[id]`). El 15-oct esa pantalla desapareció («Periodización»
 * sale del menú: todo vive en Atletas y se edita en el mapa de temporada) y
 * sus piezas que no eran vistas puras entraron aquí también: objetivos de los
 * bloques, individualización, «Cuéntame la temporada», «Por validar», el motor
 * de la Foto, clonar, comparar y los avisos por semana.
 *
 * Por defecto TODAS ocultas: lo que se guarda es la lista de las que él ha
 * vuelto a encender (`profiles.funciones_en_reserva_visibles`, migración
 * 20261014120000). Sin la columna, la lista vale vacía y todo sigue oculto.
 *
 * Dónde aparece cada una encendida (`donde`): casi todas en el menú «Más» de
 * la temporada del atleta (`components/periodization/mas-del-plan.tsx`), que
 * lleva a su sección de `/athletes/[id]/temporada/reserva?plan=<id>`; la fila
 * «Test», en la Foto del atleta (`periodization-foto.tsx`); y «Comparar
 * atletas», también en `/periodization/comparar` (que sin ella redirige a la
 * temporada del equipo).
 *
 * Este módulo es puro (cliente y servidor). La lectura y la escritura viven en
 * `funciones-en-reserva-queries.ts`; la pantalla, en
 * `components/settings/funciones-en-reserva-card.tsx`.
 */

const EN_MAS = "Temporada del atleta › Más.";

export const FUNCIONES_EN_RESERVA = [
  {
    clave: "generar_semanas_ia",
    nombre: "Generar semanas con IA",
    queHace:
      "La IA propone los entrenos de todas las semanas de un bloque y los deja pendientes de que los revises.",
    donde: EN_MAS,
  },
  {
    clave: "plantillas",
    nombre: "Plantillas de plan",
    queHace:
      "Guarda los bloques y la semana tipo de un plan para aplicarlos después a otro atleta.",
    donde: EN_MAS,
  },
  {
    clave: "objetivos_periodo",
    nombre: "Objetivos por periodo",
    queHace:
      "Un objetivo en texto libre para una disciplina y un tramo de semanas, traducido a un ajuste del reparto por zonas.",
    donde: "Temporada del atleta › Más › Individualización y Objetivos de los bloques.",
  },
  {
    clave: "semana_test",
    nombre: "Semana de test",
    queHace: "Apuntar en una semana qué test toca hacer (por ejemplo, FTP 20 min).",
    donde: "La Foto del atleta, en la fila «Test».",
  },
  {
    clave: "objetivos_bloques",
    nombre: "Objetivos de los bloques",
    queHace:
      "Modo, punto débil, frase y énfasis de calidad por deporte de cada bloque; el patrón semanal (qué día va la larga y la calidad); y componer un bloque nuevo desde un brief.",
    donde: EN_MAS,
  },
  {
    clave: "individualizacion",
    nombre: "Individualización",
    queHace: "Los diales de todo el plan (volumen frente a intensidad…) y el modo de cada bloque.",
    donde: EN_MAS,
  },
  {
    clave: "cuentame_temporada",
    nombre: "Cuéntame la temporada",
    queHace: "Cuentas la temporada con tus palabras y la IA la traduce a una propuesta sobre los bloques.",
    donde: EN_MAS,
  },
  {
    clave: "por_validar",
    nombre: "Por validar",
    queHace: "Los entrenos que el motor adaptó de una zona vecina, para aceptarlos, editarlos o descartarlos.",
    donde: EN_MAS,
  },
  {
    clave: "motor_foto",
    nombre: "Motor de la Foto",
    queHace:
      "Rellenar la Foto, regenerar el calendario desde ella y sus ajustes (volumen global, periodización inversa).",
    donde: EN_MAS,
  },
  {
    clave: "avisos_por_semana",
    nombre: "Avisos por semana",
    queHace: "Los avisos del motor semana a semana: carga que sube de golpe, poca intensidad…",
    donde: EN_MAS,
  },
  {
    clave: "clonar_plan",
    nombre: "Clonar a otro atleta",
    queHace: "Copia un plan entero a otros atletas, adaptando el nivel de cada uno.",
    donde: EN_MAS,
  },
  {
    clave: "comparar_atletas",
    nombre: "Comparar atletas",
    queHace: "Los planes de varios atletas lado a lado: CTL objetivo, horas por deporte y rampa.",
    donde: EN_MAS,
  },
] as const;

export type FuncionEnReserva = (typeof FUNCIONES_EN_RESERVA)[number];
export type ClaveFuncionEnReserva = FuncionEnReserva["clave"];

const CLAVES: ReadonlySet<string> = new Set(FUNCIONES_EN_RESERVA.map((f) => f.clave));

export function esClaveFuncionEnReserva(valor: unknown): valor is ClaveFuncionEnReserva {
  return typeof valor === "string" && CLAVES.has(valor);
}

/**
 * Lo que venga de la base (array de texto, null o basura) a una lista limpia:
 * solo claves conocidas, sin repetir y en el orden del catálogo. Una clave que
 * ya no existe en el catálogo se ignora en silencio — no rompe nada y no se
 * enseña.
 */
export function normalizarVisibles(raw: unknown): ClaveFuncionEnReserva[] {
  if (!Array.isArray(raw)) return [];
  const presentes = new Set(raw.filter(esClaveFuncionEnReserva));
  return FUNCIONES_EN_RESERVA.map((f) => f.clave).filter((c) => presentes.has(c));
}

/** La lista tras encender o apagar UNA función (normalizada). */
export function conmutarVisible(
  actuales: readonly ClaveFuncionEnReserva[],
  clave: ClaveFuncionEnReserva,
  visible: boolean,
): ClaveFuncionEnReserva[] {
  const resto = actuales.filter((c) => c !== clave);
  return normalizarVisibles(visible ? [...resto, clave] : resto);
}

/**
 * Estado leído de la base.
 *  - `ok`: leído; `visibles` es lo que él encendió.
 *  - `error`: la lectura falló — todo oculto (son funciones sin uso:
 *    ocultarlas por error no le quita nada), los interruptores no guardan y
 *    Ajustes lo dice.
 */
export interface EstadoFuncionesEnReserva {
  estado: "ok" | "error";
  visibles: ClaveFuncionEnReserva[];
}

export const ESTADO_TODO_OCULTO: EstadoFuncionesEnReserva = {
  estado: "ok",
  visibles: [],
};

export function esVisible(
  estado: Pick<EstadoFuncionesEnReserva, "visibles">,
  clave: ClaveFuncionEnReserva,
): boolean {
  return estado.visibles.includes(clave);
}
