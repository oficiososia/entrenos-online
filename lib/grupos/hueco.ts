/**
 * hueco.ts — EL HUECO del plan del grupo y cómo se convierte en el entreno de
 * UN atleta. Puro: sin BD, sin reloj, sin LLM.
 *
 * ── QUÉ ES UN HUECO (D1, dueño 13-oct-2026) ─────────────────────────────────
 * Una coordenada de su doctrina, no un entreno concreto: día de la semana,
 * disciplina, ESCALERA (familia del catálogo) y PELDAÑO (posición 1-based en
 * la escalera). Lleva además el entreno de referencia que él eligió al
 * ponerlo (lo que ve en la vista del grupo) y su nivel. Cada atleta recibe el
 * peldaño de esa misma escalera en SU nivel de esa disciplina.
 *
 * «Peldaño relativo» = la posición dentro de la escalera de cada nivel: el
 * peldaño 3 del N4 y el peldaño 3 del N7 son la misma posición de la misma
 * familia. Es el mismo criterio posicional que ya usa «Clonar adaptando el
 * nivel» (`clone-level-adaptation.ts`); `athlete_family_progress` no se usa
 * como ancla porque sigue con 0 filas (no hay progreso por familia que leer).
 *
 * `fijado` = «este entreno exacto para todos» (un test): no se resuelve por
 * nivel. Un hueco sin entreno de catálogo (fuerza, «test en pista») es texto
 * libre y llega tal cual.
 *
 * ── LA SEMANA DEL ATLETA (D7) ───────────────────────────────────────────────
 * Con ciclo propio, un atleta puede estar en descarga cuando el grupo carga
 * (o al revés). Manda SU semana: en su descarga el peldaño baja uno (la misma
 * garantía de descarga del motor, que nunca sube en una REC), y si el grupo
 * descarga y él carga, sube uno. Siempre dentro de su escalera y dicho.
 *
 * Lo usan `aplicar-plan.ts` (vista previa y escritura) y la vista del grupo
 * («ver como Luis»).
 */

import { collectFamilyRungs } from "@/lib/periodization/assign-catalog-workouts";
import type { CatalogBlockRow } from "@/lib/periodization/resolve-catalog-workout";
import type { MarcoEditado } from "@/lib/workouts/marco-editado";
import type { TipoDeSesion } from "@/lib/periodization/mini-semana";
import { ajusteDelNivel, type AjustesPorNivel } from "./ajustes-por-nivel";

/** Un hueco del plan del grupo, tal como lo usa la lógica (ver `group_plan_slots`). */
export interface HuecoDelGrupo {
  id: string;
  microcycleId: string;
  /** Lunes ISO de la semana del grupo. */
  weekStart: string;
  /** 1 = lunes … 7 = domingo. */
  dia: number;
  orden: number;
  hora: string | null;
  /** Código de disciplina (`natacion`, `ciclismo`, `carrera`, `gimnasio`…). */
  disciplina: string;
  zona: string | null;
  familyId: string | null;
  /** Posición 1-based en la escalera de la familia. */
  peldano: number | null;
  /** Entreno de referencia (el que él eligió al poner el hueco). */
  workoutId: number | null;
  /** Nivel N del entreno de referencia. */
  nivelRef: number | null;
  /** Texto libre cuando no hay entreno de catálogo. */
  titulo: string | null;
  fijado: boolean;
  notas: string | null;
  /** Sube en cada cambio del hueco. */
  revision: number;
  /** Borrado en blando: «Aplicar» quita a los atletas lo que el grupo quitó. */
  borrado: boolean;
  /**
   * null = para todo el grupo. Si no, SOLO para los miembros que van a esa
   * carrera (el mismo entreno para el subgrupo de un campeonato; ver
   * `aplicar-plan.ts`).
   */
  carreraId?: string | null;
  /**
   * La duración que pidió al ponerlo («Pide un entreno»: «2 h bici series
   * Z4» = 7200 s); null = no la dijo, o falta la migración 20261016200000.
   * «Aplicar» la lleva a `planned_duration_s` de cada atleta, como el camino
   * del atleta (el resto en Z1-Z2 lo pone `lib/library/pedido/relleno.ts`).
   */
  duracionPedidaS?: number | null;
  /**
   * La distancia que pidió (m), p. ej. la planificada en TrainingPeaks; null =
   * no la dijo. «Aplicar» la lleva a `planned_distance_m` de cada atleta
   * (migración 20261025082031, `distancia_pedida_m`).
   */
  distanciaPedidaM?: number | null;
  /**
   * El marco que editó en «lo que se copia» al ponerlo (lo de antes y lo de
   * después de la principal; `lib/workouts/marco-editado.ts`); null = el
   * calculado, o falta la migración 20261017200000. «Aplicar» lo lleva a
   * `marco_editado` de cada atleta, alrededor de la principal de SU nivel.
   */
  marcoEditado?: MarcoEditado | null;
  /**
   * El tipo de sesión guardado al ponerlo (`tipo_sesion`, migración
   * 20261022120000; decisión 7 de la gestión de lesiones). null = hueco viejo
   * o tipo no dicho: «Aplicar» lo deduce (`deducirTipoDeSesion`) y lo dice.
   */
  tipoSesion?: TipoDeSesion | null;
  /**
   * Lo que corrigió a un NIVEL concreto (`ajustes-por-nivel.ts`, migración
   * 20261025200000): le llega a cada atleta de ese nivel en vez de lo que le
   * daría la escalera. null/ausente = ninguno, o falta la migración.
   */
  ajustesPorNivel?: AjustesPorNivel | null;
  /**
   * Atletas a los que este hueco les deja la técnica del grupo tal cual
   * (`tecnica-por-atleta.ts`, migración 20261026220000). Ausente/vacío = a
   * todos la de su carencia, o falta la migración.
   */
  tecnicaComoElGrupo?: readonly string[] | null;
  /**
   * Sesión OPCIONAL del grupo (`group_plan_slots.opcional`, decisión 15,
   * migración 20261220140000): llega opcional a cada atleta al «Aplicar» y no
   * suma a lo previsto. Ausente = la base no tiene la columna (no opcional).
   */
  opcional?: boolean;
}

/**
 * Una fila del índice que es una ALTERNATIVA COLGADA elegida para un hueco
 * («Alternativas» del modal, `alternativas-del-hueco.ts`): no es peldaño
 * (`variationIndex` null, fuera de toda escalera) y `colgadaDe` es la colgada
 * RAÍZ —la del nivel de referencia, la que guarda el hueco—; las de los otros
 * niveles cuelgan de ella. `loadCatalogIndex` no las lee nunca (las colgadas
 * no entran en el plan solas): las añade `colgadasDeLosHuecos`
 * (colgadas-del-hueco.ts) solo para los huecos que las eligieron.
 */
export type FilaDelIndice = CatalogBlockRow & { colgadaDe?: number | null };

/** La escalera ordenada de una familia en un nivel (por `variation_index`). */
export function escaleraDe(
  index: readonly CatalogBlockRow[],
  familyId: string,
  levelId: number,
): CatalogBlockRow[] {
  // `collectFamilyRungs` solo lee `.familyId` y `.levelId` del segundo
  // argumento: un objeto sintético basta (mismo truco que clonar).
  const sintetico = { familyId, levelId } as CatalogBlockRow;
  return [...collectFamilyRungs(index, sintetico)].sort(
    (a, b) => (a.variationIndex ?? 0) - (b.variationIndex ?? 0) || a.workoutId - b.workoutId,
  );
}

/** Las traducciones del catálogo que hacen falta para hablar de niveles. */
export interface NivelesDelCatalogo {
  /** `athlete_levels.n` → `.id`. */
  levelIdByN: ReadonlyMap<number, number>;
  /** `athlete_levels.id` → `.n`. */
  nByLevelId: ReadonlyMap<number, number>;
}

/** La coordenada de un entreno del catálogo: lo que se guarda en el hueco al ponerlo. */
export interface CoordenadaDeEntreno {
  workoutId: number;
  familyId: string | null;
  /** 1-based; null sin familia. */
  peldano: number | null;
  totalPeldanos: number;
  nivel: number | null;
  zona: string | null;
  disciplineId: number;
}

/** Dónde está `workoutId` en su escalera. `null` si no está en el índice. PURA. */
export function coordenadaDeEntreno(
  index: readonly CatalogBlockRow[],
  workoutId: number,
  niveles: NivelesDelCatalogo,
): CoordenadaDeEntreno | null {
  const block = index.find((r) => r.workoutId === workoutId);
  if (!block) return null;
  const nivel = niveles.nByLevelId.get(block.levelId) ?? null;
  if (!block.familyId) {
    return {
      workoutId,
      familyId: null,
      peldano: null,
      totalPeldanos: 0,
      nivel,
      zona: block.zoneCode || null,
      disciplineId: block.disciplineId,
    };
  }
  const escalera = escaleraDe(index, block.familyId, block.levelId);
  const pos = escalera.findIndex((r) => r.workoutId === workoutId);
  return {
    workoutId,
    familyId: block.familyId,
    peldano: pos >= 0 ? pos + 1 : null,
    totalPeldanos: escalera.length,
    nivel,
    zona: block.zoneCode || null,
    disciplineId: block.disciplineId,
  };
}

/** Por qué el atleta recibe lo que recibe. Vocabulario cerrado. */
export type MotivoDeResolucion =
  /** El mismo entreno para todos (fijado). */
  | "fijado"
  /** Texto libre: llega tal cual. */
  | "texto"
  /** Su nivel coincide con el de referencia: el mismo entreno. */
  | "mismo_nivel"
  /** El peldaño de la misma escalera en su nivel. */
  | "su_nivel"
  /** La escalera no tiene ese nivel: se queda el de referencia y se avisa. */
  | "sin_equivalente"
  /** El entreno de referencia no tiene familia: llega tal cual. */
  | "sin_familia"
  /** Lo corrigió para SU nivel (`ajustesPorNivel`): manda sobre la escalera y sobre «fijado». */
  | "ajuste_nivel";

export interface EntrenoResuelto {
  workoutId: number | null;
  titulo: string | null;
  /** Nivel N del entreno que recibe (null si no es de catálogo). */
  nivel: number | null;
  peldano: number | null;
  totalPeldanos: number;
  motivo: MotivoDeResolucion;
  /** Lo que la pantalla tiene que decir de esta resolución (null = nada). */
  nota: string | null;
  /**
   * Lo planificado para SU nivel (un ajuste con duración o distancia); ausente
   * = lo del hueco. «Aplicar» y el modal lo usan en vez de la pedida del hueco.
   */
  duracionS?: number | null;
  distanciaM?: number | null;
}

/**
 * Ajuste de peldaño por la semana DEL ATLETA frente a la del grupo (D7):
 * −1 si él descarga y el grupo no, +1 si el grupo descarga y él no, 0 si van
 * igual. PURA.
 */
export function ajusteDeSemana(semanaDelGrupoDescarga: boolean, semanaDelAtletaDescarga: boolean): -1 | 0 | 1 {
  if (semanaDelAtletaDescarga === semanaDelGrupoDescarga) return 0;
  return semanaDelAtletaDescarga ? -1 : 1;
}

/**
 * El entreno de un hueco para un atleta. Determinista: mismo hueco, mismo
 * nivel y misma semana → mismo entreno. Nunca inventa contenido: si no hay
 * equivalente, deja el de referencia y lo dice.
 */
export function resolverHueco(args: {
  hueco: Pick<HuecoDelGrupo, "workoutId" | "titulo" | "fijado" | "familyId" | "peldano" | "nivelRef"> &
    Partial<Pick<HuecoDelGrupo, "ajustesPorNivel">>;
  index: readonly FilaDelIndice[];
  niveles: NivelesDelCatalogo;
  /** Nivel N del atleta en la disciplina del hueco (null = no declarado). */
  nivelDelAtleta: number | null;
  /** Nivel que se usa si no tiene (la media de sus otras disciplinas, o 6). */
  nivelPorDefecto: number;
  /** `ajusteDeSemana(...)`. */
  ajuste?: -1 | 0 | 1;
}): EntrenoResuelto {
  const r = resolverSinAjusteDeNivel(args);
  const n = args.nivelDelAtleta ?? args.nivelPorDefecto;
  const delNivel = ajusteDelNivel(args.hueco.ajustesPorNivel, n);
  if (!delNivel) return r;
  // Lo que corrigió para SU nivel: el entreno (o el texto) y lo planificado.
  const medida = {
    ...(delNivel.duracionS != null ? { duracionS: delNivel.duracionS } : {}),
    ...(delNivel.distanciaM != null ? { distanciaM: delNivel.distanciaM } : {}),
  };
  if (delNivel.workoutId != null) {
    const levelId = args.niveles.levelIdByN.get(n);
    const fila = args.index.find((x) => x.workoutId === delNivel.workoutId);
    const escalera = fila?.familyId && levelId != null ? escaleraDe(args.index, fila.familyId, levelId) : [];
    const pos = escalera.findIndex((x) => x.workoutId === delNivel.workoutId);
    return {
      workoutId: delNivel.workoutId,
      titulo: args.hueco.titulo,
      nivel: n,
      peldano: pos >= 0 ? pos + 1 : null,
      totalPeldanos: escalera.length,
      motivo: "ajuste_nivel",
      nota: null,
      ...medida,
    };
  }
  if (delNivel.titulo) {
    return { workoutId: null, titulo: delNivel.titulo, nivel: n, peldano: null, totalPeldanos: 0, motivo: "ajuste_nivel", nota: null, ...medida };
  }
  // Solo lo planificado: el entreno sigue siendo el de la escalera (o el fijado).
  return { ...r, ...medida };
}

/** `resolverHueco` sin mirar los ajustes por nivel (la regla de la escalera). */
function resolverSinAjusteDeNivel(args: Parameters<typeof resolverHueco>[0]): EntrenoResuelto {
  const { hueco, index, niveles } = args;
  const ajuste = args.ajuste ?? 0;

  if (hueco.workoutId == null) {
    return {
      workoutId: null,
      titulo: hueco.titulo,
      nivel: null,
      peldano: null,
      totalPeldanos: 0,
      motivo: "texto",
      nota: null,
    };
  }
  const ref = coordenadaDeEntreno(index, hueco.workoutId, niveles);
  const nivelRef = hueco.nivelRef ?? ref?.nivel ?? null;

  if (hueco.fijado) {
    return {
      workoutId: hueco.workoutId,
      titulo: hueco.titulo,
      nivel: nivelRef,
      peldano: ref?.peldano ?? hueco.peldano,
      totalPeldanos: ref?.totalPeldanos ?? 0,
      motivo: "fijado",
      nota: null,
    };
  }

  // Una alternativa colgada: la de SU nivel, colgada de la misma raíz. No es
  // escalera, así que no hay peldaño que bajar en su descarga (se dice).
  const raiz = index.find((r) => r.workoutId === hueco.workoutId)?.colgadaDe ?? null;
  if (raiz != null) {
    const nivel = args.nivelDelAtleta ?? args.nivelPorDefecto;
    const levelId = niveles.levelIdByN.get(nivel);
    const suya = levelId != null ? index.find((r) => r.colgadaDe === raiz && r.levelId === levelId) : undefined;
    if (!suya) {
      return {
        workoutId: hueco.workoutId,
        titulo: hueco.titulo,
        nivel: nivelRef,
        peldano: null,
        totalPeldanos: 0,
        motivo: "sin_equivalente",
        nota: `La alternativa no tiene N${nivel}: le llega la de referencia (N${nivelRef ?? "?"}).`,
      };
    }
    return {
      workoutId: suya.workoutId,
      titulo: hueco.titulo,
      nivel,
      peldano: null,
      totalPeldanos: 0,
      motivo: nivelRef != null && nivel === nivelRef ? "mismo_nivel" : "su_nivel",
      nota: ajuste !== 0 ? "Alternativa sin escalera: no cambia con su semana de ciclo propio." : null,
    };
  }

  const familyId = hueco.familyId ?? ref?.familyId ?? null;
  const peldano = hueco.peldano ?? ref?.peldano ?? null;
  if (!familyId || peldano == null) {
    return {
      workoutId: hueco.workoutId,
      titulo: hueco.titulo,
      nivel: nivelRef,
      peldano,
      totalPeldanos: ref?.totalPeldanos ?? 0,
      motivo: "sin_familia",
      nota: "Sin escalera en la biblioteca: le llega el mismo entreno que al grupo.",
    };
  }

  const nivel = args.nivelDelAtleta ?? args.nivelPorDefecto;
  const levelId = niveles.levelIdByN.get(nivel);
  const escalera = levelId != null ? escaleraDe(index, familyId, levelId) : [];
  if (escalera.length === 0) {
    return {
      workoutId: hueco.workoutId,
      titulo: hueco.titulo,
      nivel: nivelRef,
      peldano,
      totalPeldanos: ref?.totalPeldanos ?? 0,
      motivo: "sin_equivalente",
      nota: `La escalera no tiene N${nivel}: le llega el de referencia (N${nivelRef ?? "?"}).`,
    };
  }

  const base = Math.min(Math.max(peldano, 1), escalera.length);
  const destino = Math.min(Math.max(base + ajuste, 1), escalera.length);
  const elegido = escalera[destino - 1]!;
  const notas: string[] = [];
  if (peldano > escalera.length) {
    notas.push(`Su escalera en N${nivel} tiene ${escalera.length} peldaños: se queda en el último.`);
  }
  if (destino !== base) {
    notas.push(
      ajuste < 0
        ? "Su semana es de descarga (ciclo propio): un peldaño menos."
        : "El grupo descarga y él no (ciclo propio): un peldaño más.",
    );
  }
  return {
    workoutId: elegido.workoutId,
    titulo: hueco.titulo,
    nivel,
    peldano: destino,
    totalPeldanos: escalera.length,
    motivo: nivelRef != null && nivel === nivelRef && destino === base ? "mismo_nivel" : "su_nivel",
    nota: notas.length > 0 ? notas.join(" ") : null,
  };
}

/** «peldaño 3/8 · N5» — lo que la vista del grupo pinta de la escalera. PURA. */
export function textoDeEscalera(peldano: number | null, total: number, nivel: number | null): string | null {
  const partes: string[] = [];
  if (peldano != null && total > 0) partes.push(`peldaño ${peldano}/${total}`);
  else if (peldano != null) partes.push(`peldaño ${peldano}`);
  if (nivel != null) partes.push(`N${nivel}`);
  return partes.length > 0 ? partes.join(" · ") : null;
}
