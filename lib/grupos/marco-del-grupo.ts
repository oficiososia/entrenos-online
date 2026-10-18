/**
 * marco-del-grupo.ts — EL MARCO COMÚN de una sesión de grupo en bici o
 * carrera: todos calientan y sueltan LO MISMO y solo la principal va por
 * subgrupos (decisión del entrenador, 17-oct-2026: «el volumen total sí debe
 * variar menos que las series, por si salen juntos: que calienten y suelten
 * lo mismo; la idea es hacer subgrupos»).
 *
 * Una fila del atleta que viene de un hueco del grupo con duración pedida
 * («2 h bici series Z4») lleva la principal de SU nivel, pero el calentamiento
 * se escala y el resto se cuenta con el ENTRENO DE REFERENCIA del hueco (el
 * que eligió al ponerlo): mismo calentamiento para todos, y el resto en Z1-Z2
 * absorbe la diferencia de la principal hasta la misma duración.
 *
 * En el agua NO (él, 17-oct: «nadando no»): cada calle va a sus metros. La
 * técnica de natación que rige va en el CALENTAMIENTO que calcula «Pide un
 * entreno» (`lib/library/pedido/tecnica-en-el-calentamiento.ts`, 18-oct) y
 * llega al hueco como su marco editado; un marco que él ya editó manda y nada
 * de aquí ni de allí lo pisa.
 *
 * Puro. Lo llama `componerSesionParaCopiar`
 * (app/(app)/periodization/copiar-sesion-actions.ts).
 */

/** Lo que decide el tamaño del calentamiento y el nivel del resto. */
export interface MedidaDelMarco {
  /** `workout_blocks.target_duration_seconds` / `target_volume_meters` del bloque. */
  tamanoPrincipal: number | null;
  /** `athlete_levels.n` del bloque. */
  nivel: number | null;
}

/** Disciplinas en las que el grupo sale junto y comparte marco. */
const SALEN_JUNTOS: ReadonlySet<string> = new Set(["ciclismo", "carrera"]);

/**
 * ¿Con qué medida se hace el marco de esta fila? La de la referencia del hueco
 * si es bici o carrera, con duración pedida y la referencia es de la misma
 * disciplina; si no, la suya. PURA.
 */
export function medidaDelMarco(args: {
  disciplina: string | null | undefined;
  duracionPedidaS: number | null | undefined;
  propia: MedidaDelMarco;
  referencia: (MedidaDelMarco & { disciplina: string | null }) | null;
}): MedidaDelMarco & { comun: boolean } {
  const { disciplina, duracionPedidaS, propia, referencia } = args;
  const comun =
    disciplina != null &&
    SALEN_JUNTOS.has(disciplina) &&
    duracionPedidaS != null &&
    duracionPedidaS > 0 &&
    referencia != null &&
    referencia.disciplina === disciplina;
  if (!comun) return { ...propia, comun: false };
  return {
    tamanoPrincipal: referencia.tamanoPrincipal ?? propia.tamanoPrincipal,
    nivel: referencia.nivel ?? propia.nivel,
    comun: true,
  };
}
