/**
 * quien-manda.ts — EL ÚNICO RESOLVEDOR de «quién manda» entre el grupo y el
 * atleta. Puro: sin BD, sin fechas «ahora», sin imports de servidor.
 *
 * ── LA REGLA (decisión del dueño, 12-oct-2026) ──────────────────────────────
 *   excepción explícita del atleta → grupo → ficha del atleta
 * «Al generar y al progresar, si está en un grupo, manda el grupo.» Un
 * atleta pertenece a UN grupo o a ninguno. La excepción es una bandera de la
 * pertenencia (`athlete_group_members.<campo>_propio(s)`) que dice «para este
 * atleta manda su ficha»: el VALOR sigue siendo el de la ficha, no hay un
 * segundo número guardado en otra parte.
 *
 * Por encima de todo esto queda lo que el entrenador fija EN UN PLAN concreto
 * (`periodizations.recovery_cycle_weeks_override`, la carrera vinculada a ese
 * plan): es lo más específico y gana siempre. Eso lo aplican los llamantes
 * del plan (`ciclo-de-recuperacion.ts`, `objetivosEfectivos` abajo) ANTES de
 * preguntar aquí.
 *
 * ── QUIÉN LO USA ────────────────────────────────────────────────────────────
 *   · `lib/periodization/ciclo-de-recuperacion.ts` — el ciclo que usa el motor
 *     (foto, volumen, TSS, asignación, duplicar, análisis).
 *   · `lib/grupos/pertenencia.ts::leerObjetivosEfectivos` — las carreras que
 *     leen el alta, la Foto, el volumen, la reserva del día de carrera, los
 *     diales, la re-siembra, la proyección ATP.
 *   · La ficha del atleta y la del grupo, para ENSEÑAR quién manda y por qué
 *     (nada oculto: el origen viaja siempre con el valor).
 */

/** De dónde sale el valor que se usa. */
export type OrigenHerencia = "excepcion" | "grupo" | "ficha";

/** Lo mínimo del grupo que hace falta para nombrarlo en pantalla. */
export interface GrupoRef {
  id: string;
  nombre: string;
  color: string;
}

export interface HerenciaResuelta<T> {
  /** El valor que manda. `null` = nadie lo fija (el motor hace lo de siempre). */
  valor: T | null;
  origen: OrigenHerencia;
  /** El grupo del atleta, si lo tiene (también cuando manda la excepción). */
  grupo: GrupoRef | null;
}

export interface EntradaHerencia<T> {
  /** El grupo del atleta, o `null` si no está en ninguno. */
  grupo: GrupoRef | null;
  /** Excepción explícita del atleta para ESTE campo. */
  excepcion: boolean;
  /** Lo que decide el grupo (null/undefined = el grupo no lo decide). */
  delGrupo: T | null | undefined;
  /** Lo que dice la ficha del atleta. */
  deLaFicha: T | null | undefined;
  /**
   * Cuándo un valor cuenta. Por defecto, cualquiera que no sea null/undefined.
   * Un valor del grupo NO usable cae a la ficha (el grupo «no lo decide»).
   */
  usable?: (v: T) => boolean;
}

/**
 * La precedencia, en un sitio. Devuelve el valor y su origen:
 *   · sin grupo            → ficha;
 *   · con excepción        → ficha, con origen «excepcion» (se ve que es a propósito);
 *   · grupo con valor      → grupo;
 *   · grupo sin decidirlo  → ficha.
 */
export function quienManda<T>(e: EntradaHerencia<T>): HerenciaResuelta<T> {
  const usable = e.usable ?? ((v: T) => v != null);
  const ficha = e.deLaFicha != null && usable(e.deLaFicha) ? e.deLaFicha : null;
  if (!e.grupo) return { valor: ficha, origen: "ficha", grupo: null };
  if (e.excepcion) return { valor: ficha, origen: "excepcion", grupo: e.grupo };
  if (e.delGrupo != null && usable(e.delGrupo)) {
    return { valor: e.delGrupo, origen: "grupo", grupo: e.grupo };
  }
  return { valor: ficha, origen: "ficha", grupo: e.grupo };
}

/* -------------------------------------------------------------------------- */
/* Objetivos (carreras A/B/C)                                                  */
/* -------------------------------------------------------------------------- */

/** Lo mínimo de una carrera que hace falta para decidir si cuenta. */
export interface CarreraParaHerencia {
  periodization_id?: string | null;
  event_date?: string | null;
}

export interface ObjetivosResueltos<T> {
  /** Las carreras que cuentan. Cuando manda el grupo, por fecha ascendente;
   *  si cuentan las propias, en el orden en que llegaron. */
  eventos: T[];
  origen: OrigenHerencia;
  grupo: GrupoRef | null;
  /**
   * Carreras PROPIAS del atleta que no cuentan mientras manda el grupo.
   * Se devuelven para enseñarlas («no se usan mientras manda el grupo»),
   * nunca para esconderlas.
   */
  propiasSinUso: T[];
}

function porFecha<T extends CarreraParaHerencia>(a: T, b: T): number {
  return (a.event_date ?? "").localeCompare(b.event_date ?? "");
}

/**
 * Las carreras objetivo efectivas de un atleta.
 *
 * Con la MISMA precedencia que `quienManda`, más una regla de plan:
 *   · Las carreras propias VINCULADAS a un plan (`periodization_id` no nulo)
 *     siguen contando siempre: son la carrera de ese plan, una decisión
 *     explícita del entrenador para ese plan, y lo ya planificado no se toca.
 *     Si una de ellas cae el MISMO día que una del grupo, se queda la del plan
 *     (es la instancia de esa carrera para este atleta) y la del grupo no se
 *     duplica.
 *   · Manda el grupo (en grupo, sin excepción y con ≥1 carrera): las del grupo
 *     + las vinculadas a plan. Las propias sueltas van a `propiasSinUso`.
 *   · Grupo sin carreras: cae a la ficha (todas las propias).
 *   · Excepción: todas las propias, origen «excepcion».
 */
export function objetivosEfectivos<T extends CarreraParaHerencia>(e: {
  grupo: GrupoRef | null;
  excepcion: boolean;
  propias: readonly T[];
  delGrupo: readonly T[];
}): ObjetivosResueltos<T> {
  // Sin grupo (o cuando cuentan las propias) se conserva el orden de entrada:
  // el comportamiento de antes, bit a bit, para quien desempate por orden.
  const propias = [...e.propias];
  if (!e.grupo) return { eventos: propias, origen: "ficha", grupo: null, propiasSinUso: [] };
  if (e.excepcion) {
    return { eventos: propias, origen: "excepcion", grupo: e.grupo, propiasSinUso: [] };
  }
  if (e.delGrupo.length === 0) {
    return { eventos: propias, origen: "ficha", grupo: e.grupo, propiasSinUso: [] };
  }
  const deUnPlan = propias.filter((p) => p.periodization_id != null);
  const sueltas = propias.filter((p) => p.periodization_id == null);
  const diasDePlan = new Set(deUnPlan.map((p) => p.event_date ?? ""));
  const delGrupo = e.delGrupo.filter((g) => !diasDePlan.has(g.event_date ?? ""));
  return {
    eventos: [...deUnPlan, ...delGrupo].sort(porFecha),
    origen: "grupo",
    grupo: e.grupo,
    propiasSinUso: sueltas,
  };
}

/* -------------------------------------------------------------------------- */
/* Textos (la herencia se ve)                                                  */
/* -------------------------------------------------------------------------- */

/**
 * La frase corta que se pinta junto a un campo heredado. `valorTexto` es el
 * valor ya formateado («3+1», «A: Ironman Vitoria»…).
 *   · grupo     → «En grupo Élite: manda el grupo (3+1)»
 *   · excepcion → «En grupo Élite: excepción, manda su ficha (4+1)»
 *   · ficha con grupo que no lo decide → «En grupo Élite: el grupo no lo fija; manda su ficha (4+1)»
 *   · sin grupo → null (no hay nada que explicar)
 */
export function fraseDeHerencia(
  r: Pick<HerenciaResuelta<unknown>, "origen" | "grupo">,
  valorTexto: string,
): string | null {
  if (!r.grupo) return null;
  const quien = `En grupo ${r.grupo.nombre}`;
  if (r.origen === "grupo") return `${quien}: manda el grupo (${valorTexto})`;
  if (r.origen === "excepcion") return `${quien}: excepción, manda su ficha (${valorTexto})`;
  return `${quien}: el grupo no lo fija; manda su ficha (${valorTexto})`;
}
