/**
 * Funciones EN RESERVA — el catálogo y sus reglas puras.
 *
 * Decisión del entrenador (12-oct-2026): cuatro funciones de planificación
 * construidas y nunca usadas (sus tablas, vacías: `ai_workout_proposals`,
 * `plan_templates` + `template_blocks` + `template_week_pattern`,
 * `period_objectives` y `microcycle_tests`, 0 filas el 14-oct) se ARCHIVAN,
 * no se borran. Salen de la vista diaria y Ajustes › En reserva las lista con
 * un interruptor para volver a enseñar cada una donde estaba. Su código
 * servidor y sus tablas siguen en pie: ocultar es SOLO no pintar la entrada.
 *
 * Por defecto TODAS ocultas: lo que se guarda es la lista de las que él ha
 * vuelto a encender (`profiles.funciones_en_reserva_visibles`, migración
 * 20261014120000). Sin la columna en la base, la lista vale vacía y todo sigue
 * oculto — la app funciona igual antes y después de aplicarla.
 *
 * Este módulo es puro (cliente y servidor). La lectura y la escritura viven en
 * `funciones-en-reserva-queries.ts`; la pantalla, en
 * `components/settings/funciones-en-reserva-card.tsx`; y los puntos de
 * entrada que preguntan «¿se ve?» son: la cabecera de bloque de
 * `periodization-timeline.tsx` (generar semanas), `/periodization` y el plan
 * (plantillas), `coach-dials-panel.tsx` (objetivos por periodo) y la fila
 * «Test» de `periodization-foto.tsx` (semana de test).
 */

export const FUNCIONES_EN_RESERVA = [
  {
    clave: "generar_semanas_ia",
    nombre: "Generar semanas con IA",
    queHace:
      "La IA propone los entrenos de todas las semanas de un bloque y los deja pendientes de que los revises.",
    dondeEstaba: "Plan › Semanas, en la cabecera de cada bloque.",
  },
  {
    clave: "plantillas",
    nombre: "Plantillas de plan",
    queHace:
      "Guarda los bloques y la semana tipo de un plan para aplicarlos después a otro atleta.",
    dondeEstaba:
      "Periodizaciones (sección «Plantillas» y «Desde plantilla») y el botón «Guardar como plantilla» de cada plan.",
  },
  {
    clave: "objetivos_periodo",
    nombre: "Objetivos por periodo",
    queHace:
      "Un objetivo en texto libre para una disciplina y un tramo de semanas, traducido a un ajuste del reparto por zonas.",
    dondeEstaba: "Plan › Resumen › Individualización, en «Objetivos activos».",
  },
  {
    clave: "semana_test",
    nombre: "Semana de test",
    queHace: "Apuntar en una semana qué test toca hacer (por ejemplo, FTP 20 min).",
    dondeEstaba: "Plan › Foto, en la fila «Test».",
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
 *  - `sin_columna`: la migración aún no está aplicada — todo oculto y los
 *    interruptores no pueden guardar.
 *  - `error`: la lectura falló por otra cosa — todo oculto (son funciones sin
 *    uso: ocultarlas por error no le quita nada) y Ajustes lo dice.
 */
export interface EstadoFuncionesEnReserva {
  estado: "ok" | "sin_columna" | "error";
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
