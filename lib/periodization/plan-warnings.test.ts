import { describe, it, expect } from "vitest";

import {
  appendPlanWarning,
  calendarCoverageGapDetail,
  catalogAssignmentFailedWarning,
  partialCopyWarning,
  clonedDayAvailabilityWarning,
  computePlanWarnings,
  dayAvailabilityChangedWarning,
  ctlUnknownWarning,
  findCalendarCoverageGapWeeks,
  generatedContentWarning,
  levelGapWarning,
  schedulerAdjustedWarning,
  noLadderBlockWarning,
  repeatedWorkoutWarning,
  replaceWarning,
  restrictionContentAdjustedWarning,
  gymSharedDayWarning,
  gymTrimmedWarning,
  volumeTrimmedWarning,
  frequencyTrimmedWarning,
  CTL_UNKNOWN_WARNING_CODE,
  type CalendarCoverageWeek,
  type LevelGapCoord,
} from "./plan-warnings";

const BASE = {
  weeks: 24,
  distance: "ironman",
  hasEvent: true,
  weeklyHoursTarget: 16,
  declaredLevelsCount: 3,
};

describe("computePlanWarnings (degradación CON aviso, P1 it01)", () => {
  it("plan completo y con datos → sin avisos", () => {
    expect(computePlanWarnings(BASE)).toEqual([]);
  });

  it("IM a 8 semanas → ventana_insuficiente (el motor ya no miente por omisión)", () => {
    const w = computePlanWarnings({ ...BASE, weeks: 8 });
    expect(w.map((x) => x.code)).toContain("ventana_insuficiente");
  });

  it("ventana justa pero ≥ mínimo → sin aviso de ventana (20 para IM)", () => {
    const w = computePlanWarnings({ ...BASE, weeks: 20 });
    expect(w.map((x) => x.code)).not.toContain("ventana_insuficiente");
  });

  it("sin horas objetivo → horas_asumidas; sin niveles → nivel_asumido", () => {
    const w = computePlanWarnings({
      ...BASE,
      weeklyHoursTarget: null,
      declaredLevelsCount: 0,
    });
    const codes = w.map((x) => x.code);
    expect(codes).toContain("horas_asumidas");
    expect(codes).toContain("nivel_asumido");
  });

  it("sin evento → sin_evento (y NO evalúa ventana: no hay distancia que exigir)", () => {
    const w = computePlanWarnings({ ...BASE, hasEvent: false, distance: null, weeks: 6 });
    const codes = w.map((x) => x.code);
    expect(codes).toContain("sin_evento");
    expect(codes).not.toContain("ventana_insuficiente");
  });

  it("distancia sin mínimo definido (custom) → sin aviso de ventana", () => {
    const w = computePlanWarnings({ ...BASE, distance: "custom", weeks: 4 });
    expect(w.map((x) => x.code)).not.toContain("ventana_insuficiente");
  });

  it("dial de intensidad que cruza el techo Z5+ → dial_fuera_doctrina", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: true, maxZ5PlusPct: 16.9 });
    expect(w.map((x) => x.code)).toContain("dial_fuera_doctrina");
  });

  it("dial de intensidad DENTRO del techo → sin aviso", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: true, maxZ5PlusPct: 10 });
    expect(w.map((x) => x.code)).not.toContain("dial_fuera_doctrina");
  });

  it("Z5+ alto SIN dial (doctrina base) → z5_fuera_doctrina, NO dial_fuera_doctrina", () => {
    // El techo es del PLAN, no del dial. Antes la condición exigía
    // `hasIntensityDial`, así que un plan cuya METODOLOGÍA ya se pasaba de Z5+
    // no podía disparar el aviso nunca: el guardarraíl solo miraba una de las
    // dos formas de romperlo.
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: false, maxZ5PlusPct: 20 });
    const codes = w.map((x) => x.code);
    expect(codes).toContain("z5_fuera_doctrina");
    expect(codes).not.toContain("dial_fuera_doctrina");
    expect(w.find((x) => x.code === "z5_fuera_doctrina")!.message).toContain("metodología");
  });

  it("Z5+ dentro del techo y sin dial → ningún aviso de Z5", () => {
    const w = computePlanWarnings({ ...BASE, hasIntensityDial: false, maxZ5PlusPct: 10 });
    const codes = w.map((x) => x.code);
    expect(codes).not.toContain("z5_fuera_doctrina");
    expect(codes).not.toContain("dial_fuera_doctrina");
  });

  it("evento SIN meso de descarga (tier C) → sin_taper_train_through", () => {
    const w = computePlanWarnings({ ...BASE, hasTaperMeso: false });
    expect(w.map((x) => x.code)).toContain("sin_taper_train_through");
  });

  it("evento CON taper → sin aviso de train-through", () => {
    const w = computePlanWarnings({ ...BASE, hasTaperMeso: true });
    expect(w.map((x) => x.code)).not.toContain("sin_taper_train_through");
  });

  it("SIN evento → no evalúa taper (ya avisa sin_evento)", () => {
    const w = computePlanWarnings({ ...BASE, hasEvent: false, distance: null, hasTaperMeso: false });
    expect(w.map((x) => x.code)).not.toContain("sin_taper_train_through");
  });
});

describe("volumen_fuera_de_banda (coherencia volumen ↔ distancia: avisar, NUNCA bloquear)", () => {
  it("19 h/semana para un OLÍMPICO → aviso con el valor puesto y la banda típica", () => {
    const w = computePlanWarnings({ ...BASE, distance: "olympic", weeks: 12, weeklyHoursTarget: 19 });
    const warn = w.find((x) => x.code === "volumen_fuera_de_banda");
    expect(warn).toBeDefined();
    expect(warn?.message).toContain("19 h/semana");
    expect(warn?.message).toContain("8-14 h/semana");
    // Doctrina: es informativo, se puede ignorar. Nunca bloquea.
    expect(warn?.message).toContain("ignorarlo");
  });

  it("horas DENTRO de la banda → sin aviso (10h olímpico, 16h IM, 8h sprint, 13h 70.3)", () => {
    const dentro: Array<[string, number]> = [
      ["olympic", 10],
      ["ironman", 16],
      ["sprint", 8],
      ["70.3", 13],
    ];
    for (const [distance, weeklyHoursTarget] of dentro) {
      const w = computePlanWarnings({ ...BASE, distance, weeks: 24, weeklyHoursTarget });
      expect(w.map((x) => x.code), `${distance} @ ${weeklyHoursTarget}h`).not.toContain(
        "volumen_fuera_de_banda",
      );
    }
  });

  it("los límites de la banda son INCLUSIVOS (9h en sprint, 14h en olímpico → sin aviso)", () => {
    expect(
      computePlanWarnings({ ...BASE, distance: "sprint", weeks: 12, weeklyHoursTarget: 9 }).map((x) => x.code),
    ).not.toContain("volumen_fuera_de_banda");
    expect(
      computePlanWarnings({ ...BASE, distance: "olympic", weeks: 12, weeklyHoursTarget: 14 }).map((x) => x.code),
    ).not.toContain("volumen_fuera_de_banda");
  });

  it("también avisa por DEBAJO (6h para un Ironman) — el aviso es bidireccional", () => {
    const w = computePlanWarnings({ ...BASE, weeklyHoursTarget: 6 });
    const warn = w.find((x) => x.code === "volumen_fuera_de_banda");
    expect(warn).toBeDefined();
    expect(warn?.message).toContain("DEBAJO");
  });

  it("SIN distancia declarada (band 'all') → nunca avisa: no hay incoherencia que detectar", () => {
    // Sin evento, y con evento pero distancia null o fuera de la tabla (custom,
    // distancias de carrera pura): ninguna dispara el aviso.
    for (const input of [
      { ...BASE, hasEvent: false, distance: null, weeklyHoursTarget: 30 },
      { ...BASE, distance: null, weeklyHoursTarget: 30 },
      { ...BASE, distance: "custom", weeklyHoursTarget: 30 },
      { ...BASE, distance: "marathon", weeklyHoursTarget: 30 },
    ]) {
      expect(computePlanWarnings(input).map((x) => x.code)).not.toContain("volumen_fuera_de_banda");
    }
  });

  it("sin horas declaradas → horas_asumidas, pero NO volumen_fuera_de_banda", () => {
    const codes = computePlanWarnings({ ...BASE, weeklyHoursTarget: null }).map((x) => x.code);
    expect(codes).toContain("horas_asumidas");
    expect(codes).not.toContain("volumen_fuera_de_banda");
  });

  it("horas del BLOQUE: ficha vacía pero todos los bloques con horas → NO horas_asumidas; uno sin ellas → sí", () => {
    const todos = computePlanWarnings({ ...BASE, weeklyHoursTarget: null, horasPorBloque: [10, 12] });
    expect(todos.map((x) => x.code)).not.toContain("horas_asumidas");
    const uno = computePlanWarnings({ ...BASE, weeklyHoursTarget: null, horasPorBloque: [10, null] });
    expect(uno.map((x) => x.code)).toContain("horas_asumidas");
  });

  it("horas del BLOQUE fuera de banda avisan aunque la ficha esté dentro", () => {
    const enBanda = computePlanWarnings({ ...BASE, horasPorBloque: [BASE.weeklyHoursTarget] });
    expect(enBanda.map((x) => x.code)).not.toContain("volumen_fuera_de_banda");
    const w = computePlanWarnings({ ...BASE, horasPorBloque: [BASE.weeklyHoursTarget, 60] });
    const aviso = w.find((x) => x.code === "volumen_fuera_de_banda");
    expect(aviso?.message).toContain("60 h/semana");
  });
});

// ---------------------------------------------------------------------------
// limitador_sin_efecto — el control que era INERTE EN SILENCIO
//
// computeGapNormalizado ya devolvía `hasEnoughData: false` cuando falta el nivel
// del limitador o el de las demás disciplinas (discipline-volume.ts): el bonus
// se aplicaba con efecto CERO y nadie se enteraba. El coach creía haber
// priorizado natación y el reparto salía idéntico. Aquí se comprueba que esa
// señal llega al coach, y que NO molesta cuando no aplica.
// ---------------------------------------------------------------------------

describe("computePlanWarnings — limitador_sin_efecto (prioridad que no mueve el reparto)", () => {
  const LEVELS_3 = { natacion: 4, ciclismo: 7, carrera: 7 } as const;

  it("CON niveles (limitante + otras) → SIN aviso: el sesgo sí se está aplicando", () => {
    const codes = computePlanWarnings({
      ...BASE,
      limiterDisciplines: ["natacion", "natacion", "natacion"],
      disciplineLevels: { ...LEVELS_3 },
    }).map((x) => x.code);
    expect(codes).not.toContain("limitador_sin_efecto");
  });

  it("SIN niveles y con limitante elegida → avisa (qué falta, qué hace y dónde se arregla)", () => {
    const w = computePlanWarnings({
      ...BASE,
      declaredLevelsCount: 0,
      limiterDisciplines: ["natacion", "natacion"],
      disciplineLevels: {},
    });
    const warn = w.find((x) => x.code === "limitador_sin_efecto");
    expect(warn).toBeDefined();
    expect(warn?.message).toContain("Natación");
    expect(warn?.message).toContain("niveles por disciplina");
    expect(warn?.message).toContain("NO está moviendo el reparto");
    expect(warn?.message).toContain("Niveles por disciplina");
  });

  it("sin limitante elegida (todo none/null/vacío) → NO molesta, aunque no haya ningún nivel", () => {
    for (const limiterDisciplines of [[], ["none" as const], [null], [undefined]]) {
      const codes = computePlanWarnings({
        ...BASE,
        declaredLevelsCount: 0,
        limiterDisciplines,
        disciplineLevels: {},
      }).map((x) => x.code);
      expect(codes).not.toContain("limitador_sin_efecto");
    }
  });

  it("campos ausentes (callers que no los pasan) → sin aviso: no se inventa un limitador", () => {
    expect(computePlanWarnings({ ...BASE, declaredLevelsCount: 0 }).map((x) => x.code)).not.toContain(
      "limitador_sin_efecto",
    );
  });

  it("brecha 0 con niveles completos NO es 'sin efecto': el dato existe, el sesgo es 0 por doctrina", () => {
    const codes = computePlanWarnings({
      ...BASE,
      limiterDisciplines: ["ciclismo"],
      disciplineLevels: { natacion: 5, ciclismo: 5, carrera: 5 },
    }).map((x) => x.code);
    expect(codes).not.toContain("limitador_sin_efecto");
  });

  it("nivel SOLO de la limitante (sin ninguna otra) → sigue siendo inerte y lo dice", () => {
    const w = computePlanWarnings({
      ...BASE,
      declaredLevelsCount: 1,
      limiterDisciplines: ["natacion"],
      disciplineLevels: { natacion: 4 },
    });
    expect(w.map((x) => x.code)).toContain("limitador_sin_efecto");
  });

  it("varios bloques con prioridades distintas → un solo aviso que las lista sin repetir", () => {
    const w = computePlanWarnings({
      ...BASE,
      limiterDisciplines: ["natacion", "natacion", "carrera", "none", null],
      disciplineLevels: {},
    });
    const found = w.filter((x) => x.code === "limitador_sin_efecto");
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("Natación, Carrera");
    expect(found[0]!.message).toContain("disciplinas limitantes");
  });

  it("solo avisa de la INERTE cuando conviven una con datos y otra sin ellos", () => {
    // ciclismo tiene nivel y hay otras → su sesgo se aplica; gimnasio no existe
    // como limitador. Solo 'natacion' (sin nivel propio) queda inerte.
    const w = computePlanWarnings({
      ...BASE,
      limiterDisciplines: ["ciclismo", "natacion"],
      disciplineLevels: { ciclismo: 5, carrera: 7 },
    });
    const warn = w.find((x) => x.code === "limitador_sin_efecto");
    expect(warn?.message).toContain("Natación");
    expect(warn?.message).not.toContain("Bici");
  });
});

describe("ctlUnknownWarning (sin CTL de partida no se proyecta carga)", () => {
  it("CTL conocido → sin aviso", () => {
    expect(ctlUnknownWarning(55)).toBeNull();
  });

  // LA SALIDA QUE OFRECE TIENE QUE EXISTIR. Este aviso mandaba a «conectar
  // Strava» y a «introducir el CTL a mano en su ficha»: comprobado en la app,
  // NINGUNA de las dos cosas existe (cero controles de alta de Strava, ningún
  // campo de CTL en la ficha). La única salida cableada es el PMC del atleta.
  it("CTL null → manda a la pantalla que SÍ existe (ficha → PMC → TSS real)", () => {
    const w = ctlUnknownWarning(null);
    expect(w?.code).toBe(CTL_UNKNOWN_WARNING_CODE);
    const m = w!.message.toLowerCase();
    expect(m).toContain("pestaña «pmc»");
    // «Análisis y carga» se partió en PMC, Carga y Actividades (24-oct-2026).
    expect(m).not.toContain("análisis y carga");
    expect(m).toContain("«tss real»");
    // El botón «Recalcular PMC» se retiró con el PMC guardado (2026-10-11):
    // el CTL se calcula al vuelo y no hay nada que pulsar.
    expect(m).not.toContain("recalcular");
    // Y NO manda a los dos sitios que no existen.
    expect(m).not.toContain("strava");
    expect(m).not.toContain("a mano");
  });

  it("CTL 0 → avisa, y el mensaje aclara que el 0 no es un CTL real", () => {
    const w = ctlUnknownWarning(0);
    expect(w?.code).toBe(CTL_UNKNOWN_WARNING_CODE);
    expect(w?.message).toContain("0");
    // Un 0 y un null tienen origen distinto: el mensaje NO es el mismo.
    expect(w?.message).not.toBe(ctlUnknownWarning(null)?.message);
  });

  it("computePlanWarnings lo incluye cuando el caller pasa el CTL crudo", () => {
    expect(computePlanWarnings({ ...BASE, currentCtl: 0 }).map((x) => x.code)).toContain(
      CTL_UNKNOWN_WARNING_CODE,
    );
    expect(computePlanWarnings({ ...BASE, currentCtl: null }).map((x) => x.code)).toContain(
      CTL_UNKNOWN_WARNING_CODE,
    );
    expect(computePlanWarnings({ ...BASE, currentCtl: 62 }).map((x) => x.code)).not.toContain(
      CTL_UNKNOWN_WARNING_CODE,
    );
  });

  it("caller que no consultó el CTL (undefined) → no se inventa aviso", () => {
    expect(computePlanWarnings(BASE).map((x) => x.code)).not.toContain(
      CTL_UNKNOWN_WARNING_CODE,
    );
  });
});

describe("generatedContentWarning (honestidad de contenido generado — Capa 3)", () => {
  it("0 generados → sin aviso", () => {
    expect(generatedContentWarning(0)).toBeNull();
    expect(generatedContentWarning(-3)).toBeNull();
  });

  it("N>0 → aviso contenido_generado con el conteo en el mensaje", () => {
    const w = generatedContentWarning(26);
    expect(w?.code).toBe("contenido_generado");
    expect(w?.message).toContain("26");
    expect(w?.message.toLowerCase()).toContain("provisional");
  });

  it("singular vs plural", () => {
    expect(generatedContentWarning(1)?.message).toContain("1 sesión ");
    expect(generatedContentWarning(2)?.message).toContain("2 sesiones");
  });
});

describe("restrictionContentAdjustedWarning (F1 · lesión — qué se adaptó DE VERDAD en el calendario)", () => {
  it("las tres cuentas en 0 → sin aviso (atleta sin restricciones activas en este plan)", () => {
    expect(
      restrictionContentAdjustedWarning({ excludedCount: 0, zoneCappedCount: 0, zoneCapGapCount: 0 }),
    ).toBeNull();
  });

  it("cuentas negativas (defensivo) → sin aviso", () => {
    expect(
      restrictionContentAdjustedWarning({ excludedCount: -1, zoneCappedCount: -1, zoneCapGapCount: -1 }),
    ).toBeNull();
  });

  it("solo excludedCount > 0 → menciona el hueco por disciplina excluida, no las otras dos causas", () => {
    const w = restrictionContentAdjustedWarning({ excludedCount: 4, zoneCappedCount: 0, zoneCapGapCount: 0 });
    expect(w?.code).toBe("restriccion_adaptada");
    expect(w?.message).toContain("4");
    expect(w?.message).toContain("excluida por una lesión");
    expect(w?.message).not.toContain("zona más baja");
    expect(w?.message).not.toContain("se han quedado");
  });

  it("solo zoneCappedCount > 0 → menciona el contenido servido en zona más baja, marcado para validar", () => {
    const w = restrictionContentAdjustedWarning({ excludedCount: 0, zoneCappedCount: 2, zoneCapGapCount: 0 });
    expect(w?.code).toBe("restriccion_adaptada");
    expect(w?.message).toContain("2");
    expect(w?.message).toContain("zona más baja");
    expect(w?.message.toLowerCase()).toContain("validación");
  });

  it("solo zoneCapGapCount > 0 → menciona el hueco sin entreno ni al tope de zona", () => {
    const w = restrictionContentAdjustedWarning({ excludedCount: 0, zoneCappedCount: 0, zoneCapGapCount: 3 });
    expect(w?.code).toBe("restriccion_adaptada");
    expect(w?.message).toContain("3");
    expect(w?.message).toContain("sin entreno");
  });

  it("las tres a la vez → un único aviso que combina las tres causas", () => {
    const w = restrictionContentAdjustedWarning({ excludedCount: 1, zoneCappedCount: 2, zoneCapGapCount: 1 });
    expect(w?.code).toBe("restriccion_adaptada");
    expect(w?.message).toContain("excluida por una lesión");
    expect(w?.message).toContain("zona más baja");
    expect(w?.message).toContain("sin entreno");
  });

  it("singular vs plural en cada causa", () => {
    expect(
      restrictionContentAdjustedWarning({ excludedCount: 1, zoneCappedCount: 0, zoneCapGapCount: 0 })?.message,
    ).toContain("1 sesión no se ha generado");
    expect(
      restrictionContentAdjustedWarning({ excludedCount: 2, zoneCappedCount: 0, zoneCapGapCount: 0 })?.message,
    ).toContain("2 sesiones no se han generado");
  });
});

describe("clonedDayAvailabilityWarning (clonado: día conservado que el destino no tiene disponible)", () => {
  it("0 asignaciones afectadas → sin aviso", () => {
    expect(clonedDayAvailabilityWarning(0)).toBeNull();
    expect(clonedDayAvailabilityWarning(-1)).toBeNull();
  });

  it("N>0 → aviso dia_no_disponible_clonado con el conteo, y deja claro que NO se movieron solas", () => {
    const w = clonedDayAvailabilityWarning(19);
    expect(w?.code).toBe("dia_no_disponible_clonado");
    expect(w?.message).toContain("19");
    expect(w?.message.toLowerCase()).toContain("día");
  });

  it("singular vs plural", () => {
    expect(clonedDayAvailabilityWarning(1)?.message).toContain("1 sesión cayó");
    expect(clonedDayAvailabilityWarning(2)?.message).toContain("2 sesiones cayeron");
  });
});

// ---------------------------------------------------------------------------
// catalogAssignmentFailedWarning — CAPA 3 FALLIDA (calendario y/o fuerza)
// ---------------------------------------------------------------------------
//
// El bug que cierra: antes un `ok: false` de assignCatalogWorkouts/
// assignStrengthSessions (o una excepción cualquiera) desaparecía sin dejar
// NINGÚN rastro mientras `fillFotoGridCore` seguía devolviendo `ok: true` y
// el toast anunciaba éxito ("N semanas · M celdas"). Este aviso es lo que
// hace que un éxito PARCIAL diga qué NO se generó.

describe("catalogAssignmentFailedWarning (Capa 3 fallida: calendario y/o fuerza)", () => {
  it("sin motivos → sin aviso", () => {
    expect(catalogAssignmentFailedWarning([])).toBeNull();
  });

  it("solo falló el calendario → menciona el calendario, no la fuerza", () => {
    const w = catalogAssignmentFailedWarning([
      { step: "calendario", detail: "Catálogo vacío (sin workouts)." },
    ]);
    expect(w?.code).toBe("capa3_fallida");
    expect(w?.message).toContain("calendario de sesiones");
    expect(w?.message).toContain("Catálogo vacío (sin workouts).");
    expect(w?.message).not.toContain("fuerza");
  });

  it("solo falló la fuerza → menciona la fuerza, no el calendario", () => {
    const w = catalogAssignmentFailedWarning([{ step: "fuerza", detail: "boom" }]);
    expect(w?.message).toContain("fuerza");
    expect(w?.message).not.toContain("calendario de sesiones");
  });

  it("fallan las DOS → un solo aviso combinando ambos motivos", () => {
    const w = catalogAssignmentFailedWarning([
      { step: "calendario", detail: "timeout" },
      { step: "fuerza", detail: "boom" },
    ]);
    expect(w?.message).toContain("calendario de sesiones");
    expect(w?.message).toContain("fuerza");
  });

  it("nunca dice que el rellenado entero falló (rejilla+horas SÍ se guardaron)", () => {
    const w = catalogAssignmentFailedWarning([{ step: "calendario", detail: "x" }]);
    expect(w?.message).toMatch(/rejilla.*horas.*SÍ se guardaron/i);
  });
});

// ---------------------------------------------------------------------------
// noLadderBlockWarning — bloque sin escalera / entreno repetido en la semana
// ---------------------------------------------------------------------------
//
// Dos señales que comparten raíz (poca profundidad de catálogo en una
// coordenada) pero YA NO comparten aviso: sesiones de semana de TRABAJO
// servidas por un bloque que no puede subir de peldaño (collectFamilyRungs ≤1),
// y sesiones que tuvieron que REPETIR un entreno ya usado esa misma semana
// porque la exclusión de assign-catalog-workouts.ts agotó todos los tiers
// (P0 "dos días el mismo entreno").
//
// El de escalera cuenta SOLO Z3+: en Z1/Z2 un único peldaño es doctrina, no
// carencia, y contarlos juntos hacía que la cabecera del plan gritara por lo
// que la pestaña «Progresiones» declara correcto a un clic de distancia.

// ---------------------------------------------------------------------------
// findCalendarCoverageGapWeeks / calendarCoverageGapDetail — COBERTURA DE
// CALENDARIO (el hueco que capa3_fallida NO cubría)
// ---------------------------------------------------------------------------
//
// El bug real que esto cierra: plan "Ironman Vitoria 2027" (00d6cfc5), 19
// semanas con la rejilla en 8 sesiones/semana y CERO asignaciones de catálogo,
// sin que `ok:false` ni `unresolved` lo hubieran contado nunca — esas semanas
// habían quedado fuera de `calendarMicrocycleIds` aunque la rejilla SÍ las
// cubría (ver assign-catalog-workouts.ts:1464, "Semana fuera del alcance").

describe("findCalendarCoverageGapWeeks (rejilla vs calendario real)", () => {
  const week = (over: Partial<CalendarCoverageWeek>): CalendarCoverageWeek => ({
    microcycleId: "mc1",
    gridSessions: 0,
    realAssignments: 0,
    ...over,
  });

  it("sin rejilla (gridSessions=0) → nunca es hueco, aunque no haya calendario", () => {
    expect(findCalendarCoverageGapWeeks([week({ gridSessions: 0, realAssignments: 0 })])).toEqual([]);
  });

  it("rejilla de 8 sesiones y CERO en el calendario → hueco (el caso real)", () => {
    const w = week({ microcycleId: "mc-especifico", gridSessions: 8, realAssignments: 0 });
    expect(findCalendarCoverageGapWeeks([w])).toEqual([w]);
  });

  it("rejilla de 8 y calendario completo → sin hueco", () => {
    expect(findCalendarCoverageGapWeeks([week({ gridSessions: 8, realAssignments: 8 })])).toEqual([]);
  });

  it("rejilla de 8 con solo 1-2 sin resolver → SIN hueco (degradación parcial normal, no esto)", () => {
    expect(findCalendarCoverageGapWeeks([week({ gridSessions: 8, realAssignments: 6 })])).toEqual([]);
  });

  it("rejilla de 8 con la mayoría sin cubrir (2 de 8) → SÍ es hueco", () => {
    const w = week({ gridSessions: 8, realAssignments: 2 });
    expect(findCalendarCoverageGapWeeks([w])).toEqual([w]);
  });

  it("mezcla: solo devuelve las semanas realmente huecas", () => {
    const ok = week({ microcycleId: "ok", gridSessions: 8, realAssignments: 8 });
    const hueco = week({ microcycleId: "hueco", gridSessions: 8, realAssignments: 0 });
    expect(findCalendarCoverageGapWeeks([ok, hueco])).toEqual([hueco]);
  });
});

describe("calendarCoverageGapDetail (mensaje para catalogAssignmentFailedWarning)", () => {
  it("sin huecos → null", () => {
    expect(
      calendarCoverageGapDetail([{ microcycleId: "mc1", gridSessions: 8, realAssignments: 8 }]),
    ).toBeNull();
  });

  it("con huecos → menciona el nº de semanas y el total esperado/real", () => {
    const detail = calendarCoverageGapDetail([
      { microcycleId: "mc1", gridSessions: 8, realAssignments: 0 },
      { microcycleId: "mc2", gridSessions: 8, realAssignments: 0 },
      { microcycleId: "mc3", gridSessions: 8, realAssignments: 8 }, // no cuenta: sin hueco
    ]);
    expect(detail).toContain("2 semanas");
    expect(detail).toContain("0 de 16");
  });

  it("singular correcto para una sola semana", () => {
    const detail = calendarCoverageGapDetail([{ microcycleId: "mc1", gridSessions: 8, realAssignments: 0 }]);
    expect(detail).toContain("1 semana tiene");
  });

  it("integrado en catalogAssignmentFailedWarning produce el código capa3_fallida", () => {
    const detail = calendarCoverageGapDetail([{ microcycleId: "mc1", gridSessions: 8, realAssignments: 0 }]);
    expect(detail).not.toBeNull();
    const w = catalogAssignmentFailedWarning([{ step: "calendario", detail: detail! }]);
    expect(w?.code).toBe("capa3_fallida");
    expect(w?.message).toContain("calendario de sesiones");
  });
});

describe("noLadderBlockWarning (bloque sin escalera)", () => {
  it("sin sesiones de Z3+ planas → sin aviso", () => {
    expect(noLadderBlockWarning({ noLadderCount: 0, noLadderByDesignCount: 0 })).toBeNull();
  });

  it("cuentas negativas (defensivo) → sin aviso", () => {
    expect(noLadderBlockWarning({ noLadderCount: -1, noLadderByDesignCount: -1 })).toBeNull();
  });

  // LA REGLA QUE ARREGLA LA CONTRADICCIÓN con la pestaña «Progresiones»: los
  // rodajes de Z1/Z2 no llevan escalera POR DISEÑO, así que solos no levantan
  // nada. Contarlos como hueco era lo que hacía gritar a la cabecera por 28
  // sesiones que la pantalla de al lado declara correctas.
  it("SOLO rodajes de Z1/Z2 → sin aviso, por muchos que sean", () => {
    expect(noLadderBlockWarning({ noLadderCount: 0, noLadderByDesignCount: 28 })).toBeNull();
  });

  it("hueco real → aviso con código estable y el conteo de Z3+", () => {
    const w = noLadderBlockWarning({ noLadderCount: 5, noLadderByDesignCount: 0 });
    expect(w?.code).toBe("bloque_sin_escalera");
    expect(w?.message).toContain("5");
    expect(w?.message.toLowerCase()).toContain("escalera");
    expect(w?.message).not.toContain("rodajes");
  });

  it("hueco real + rodajes → la alarma cuenta solo el hueco y NOMBRA los rodajes aparte", () => {
    const w = noLadderBlockWarning({ noLadderCount: 2, noLadderByDesignCount: 28 });
    expect(w?.message).toContain("2 sesiones de carga usan");
    expect(w?.message).toContain("otras 28 son rodajes");
    // El 28 nunca puede leerse como parte de la alarma.
    expect(w?.message).not.toContain("28 sesiones de carga");
  });

  it("singular vs plural", () => {
    expect(noLadderBlockWarning({ noLadderCount: 1, noLadderByDesignCount: 0 })?.message).toContain("1 sesión de carga usa");
    expect(noLadderBlockWarning({ noLadderCount: 2, noLadderByDesignCount: 0 })?.message).toContain("2 sesiones de carga usan");
  });
});

describe("replaceWarning (el persistido no puede ganarle al estado de hoy)", () => {
  const persistido = [
    { code: "ctl_desconocido", message: "texto VIEJO" },
    { code: "entreno_repetido", message: "2 sesiones repitieron…" },
  ];

  it("sustituye el persistido por el derivado, EN SU SITIO", () => {
    const out = replaceWarning(persistido, "ctl_desconocido", {
      code: "ctl_desconocido",
      message: "texto NUEVO",
    });
    expect(out.map((w) => w.code)).toEqual(["ctl_desconocido", "entreno_repetido"]);
    expect(out[0].message).toBe("texto NUEVO");
  });

  it("derivado null → el persistido DESAPARECE (ya no procede)", () => {
    const out = replaceWarning(persistido, "ctl_desconocido", null);
    expect(out.map((w) => w.code)).toEqual(["entreno_repetido"]);
  });

  it("no había persistido → el derivado se añade al final", () => {
    const out = replaceWarning(persistido, "bloque_sin_escalera", {
      code: "bloque_sin_escalera",
      message: "3 sesiones…",
    });
    expect(out.map((w) => w.code)).toEqual([
      "ctl_desconocido",
      "entreno_repetido",
      "bloque_sin_escalera",
    ]);
  });

  it("no toca los avisos de OTROS códigos", () => {
    const out = replaceWarning(persistido, "ctl_desconocido", null);
    expect(out.find((w) => w.code === "entreno_repetido")?.message).toBe(
      "2 sesiones repitieron…",
    );
  });

  it("es pura: no muta la lista de entrada", () => {
    const original = [...persistido];
    replaceWarning(persistido, "ctl_desconocido", null);
    expect(persistido).toEqual(original);
  });
});

describe("repeatedWorkoutWarning (entreno repetido)", () => {
  it("cuenta en 0 (o negativa) → sin aviso", () => {
    expect(repeatedWorkoutWarning({ repeatedCount: 0 })).toBeNull();
    expect(repeatedWorkoutWarning({ repeatedCount: -1 })).toBeNull();
  });

  it("código PROPIO, separado del de escalera", () => {
    const w = repeatedWorkoutWarning({ repeatedCount: 3 });
    expect(w?.code).toBe("entreno_repetido");
    expect(w?.message).toContain("3");
    expect(w?.message.toLowerCase()).toContain("repit");
    expect(w?.message.toLowerCase()).not.toContain("sin escalera");
  });

  it("singular vs plural", () => {
    expect(repeatedWorkoutWarning({ repeatedCount: 1 })?.message).toContain("1 sesión repitió");
    expect(repeatedWorkoutWarning({ repeatedCount: 2 })?.message).toContain("2 sesiones repitieron");
  });
});

// ---------------------------------------------------------------------------
// levelGapWarning — el fallback de NIVEL deja de ser mudo
// ---------------------------------------------------------------------------
//
// Medido en el plan real decdbf61 (atleta ~N8): 27 asignaciones de nado Z3 con
// pieza N3, 11 de bici Z5 con N10 y 2 de bici Z4 con N10; las otras 164
// clavaban el nivel. El aviso tiene que salir UNA vez, agregado por coordenada
// y con el conteo — no 40 veces.

function gap(overrides: Partial<LevelGapCoord> = {}): LevelGapCoord {
  return {
    discipline: "natacion",
    zone: "Z3",
    requestedLevelN: 8,
    assignedLevelN: 3,
    count: 27,
    hasFamily: true,
    ...overrides,
  };
}

describe("levelGapWarning (brecha de nivel: la biblioteca no tiene el nivel del atleta)", () => {
  it("sin brechas → sin aviso", () => {
    expect(levelGapWarning([])).toBeNull();
  });

  it("brecha de 1 peldaño → NO avisa (ruido normal del catálogo)", () => {
    expect(levelGapWarning([gap({ assignedLevelN: 7 })])).toBeNull();
    expect(levelGapWarning([gap({ assignedLevelN: 9 })])).toBeNull();
  });

  it("brecha ≥ 2 → UN aviso con código estable, la coordenada, pedido vs asignado y el conteo", () => {
    const w = levelGapWarning([gap()]);
    expect(w?.code).toBe("brecha_nivel");
    expect(w?.message).toContain("Natación Z3");
    expect(w?.message).toContain("N8");
    expect(w?.message).toContain("N3");
    expect(w?.message).toContain("27 sesiones");
  });

  it("brecha POR ARRIBA también avisa (pasarse en calidad es caro)", () => {
    const w = levelGapWarning([gap({ discipline: "ciclismo", zone: "Z5", assignedLevelN: 10, count: 11 })]);
    expect(w?.message).toContain("Bici Z5");
    expect(w?.message).toContain("N10");
    expect(w?.message).toContain("11 sesiones");
  });

  it("AGREGA por coordenada: 40 asignaciones en 3 coordenadas → 1 aviso con 3 cláusulas", () => {
    const w = levelGapWarning([
      gap(),
      gap({ discipline: "ciclismo", zone: "Z5", assignedLevelN: 10, count: 11 }),
      gap({ discipline: "ciclismo", zone: "Z4", assignedLevelN: 10, count: 2 }),
    ]);
    expect(w?.message).toContain("En 3 coordenadas");
    // Ordenado por impacto: la de más sesiones va primero.
    expect(w!.message.indexOf("Natación Z3")).toBeLessThan(w!.message.indexOf("Bici Z5"));
    expect(w!.message.indexOf("Bici Z5")).toBeLessThan(w!.message.indexOf("Bici Z4"));
  });

  it("misma coordenada servida con DOS niveles distintos → sigue siendo UNA cláusula, con la suma", () => {
    const w = levelGapWarning([
      gap({ assignedLevelN: 3, count: 20 }),
      gap({ assignedLevelN: 5, count: 7 }),
    ]);
    expect(w?.message).toContain("En 1 coordenada");
    expect(w?.message).toContain("se asignaron N3 y N5");
    expect(w?.message).toContain("27 sesiones");
  });

  it("ACCIÓN — zona de tier MEDIDO (Z4+) con familia → propagar la familia desde tus datos", () => {
    const w = levelGapWarning([gap({ discipline: "ciclismo", zone: "Z5", assignedLevelN: 10, hasFamily: true })]);
    expect(w?.message).toContain("propaga la familia");
    expect(w?.message).toContain("biblioteca → bloque → escalado");
    expect(w?.message).not.toContain("copiloto de biblioteca");
  });

  it("ACCIÓN — Z1-Z3 → generar los niveles con el copiloto o crear la familia (aunque haya familia)", () => {
    const w = levelGapWarning([gap({ zone: "Z2", hasFamily: true })]);
    expect(w?.message).toContain("copiloto de biblioteca");
    expect(w?.message).not.toContain("propaga la familia");
  });

  it("ACCIÓN — Z4+ SIN familia → tampoco se puede propagar: crear la familia", () => {
    const w = levelGapWarning([gap({ zone: "Z5", hasFamily: false })]);
    expect(w?.message).toContain("crea la familia");
    expect(w?.message).not.toContain("propaga la familia");
  });

  it("cada coordenada recibe SU acción cuando se mezclan los dos casos", () => {
    const w = levelGapWarning([
      gap({ discipline: "ciclismo", zone: "Z5", assignedLevelN: 10, count: 11, hasFamily: true }),
      gap(),
    ]);
    expect(w?.message).toContain("En Bici Z5, propaga la familia");
    expect(w?.message).toContain("En Natación Z3, genera los niveles");
  });

  it("es determinista y no depende del orden de entrada", () => {
    const a = [gap(), gap({ discipline: "ciclismo", zone: "Z5", assignedLevelN: 10, count: 11 })];
    expect(levelGapWarning(a)).toEqual(levelGapWarning([...a].reverse()));
  });

  it("descarta entradas sin sesiones (defensivo)", () => {
    expect(levelGapWarning([gap({ count: 0 })])).toBeNull();
  });
});

describe("appendPlanWarning (P2 auditoría: upsert por periodization_id+code, no INSERT plano)", () => {
  it("hace upsert con onConflict periodization_id,code — evita fila duplicada en regeneraciones solapadas (doble clic)", async () => {
    const calls: Array<{ table: string; payload: unknown; opts: unknown }> = [];
    const supabase = {
      from(table: string) {
        return {
          upsert(payload: unknown, opts: unknown) {
            calls.push({ table, payload, opts });
            return Promise.resolve({ error: null });
          },
        };
      },
    };

    const err = await appendPlanWarning(supabase, "periodization-1", {
      code: "contenido_generado",
      message: "3 sesiones generadas",
    });

    expect(err).toBeNull();
    expect(calls).toHaveLength(1);
    expect(calls[0].table).toBe("plan_warnings");
    expect(calls[0].payload).toEqual({
      periodization_id: "periodization-1",
      code: "contenido_generado",
      message: "3 sesiones generadas",
    });
    expect(calls[0].opts).toEqual({ onConflict: "periodization_id,code" });
  });

  it("propaga el mensaje de error si el upsert falla (contrato no-fatal: string, no throw)", async () => {
    const supabase = {
      from() {
        return { upsert: () => Promise.resolve({ error: { message: "boom" } }) };
      },
    };

    const err = await appendPlanWarning(supabase, "p1", { code: "x", message: "y" });
    expect(err).toBe("boom");
  });

  it("re-asignar NO duplica el aviso: dos upserts del mismo código dejan UNA fila (unique periodization_id,code)", async () => {
    // Fake que honra el `onConflict` real de la tabla (20260711130000_plan_warnings.sql).
    const table: Array<{ periodization_id: string; code: string; message: string }> = [];
    const supabase = {
      from() {
        return {
          upsert(payload: { periodization_id: string; code: string; message: string }) {
            const i = table.findIndex(
              (r) => r.periodization_id === payload.periodization_id && r.code === payload.code,
            );
            if (i >= 0) table[i] = payload;
            else table.push(payload);
            return Promise.resolve({ error: null });
          },
        };
      },
    };

    const warn = levelGapWarning([gap()])!;
    await appendPlanWarning(supabase, "p1", warn);
    await appendPlanWarning(supabase, "p1", warn);

    expect(table).toHaveLength(1);
    expect(table[0].code).toBe("brecha_nivel");
  });
});


describe("schedulerAdjustedWarning — el aviso dice QUÉ se rompió, no solo que costó", () => {
  const zero = {
    weeksWithWarnings: 0,
    twoHardSameDay: 0,
    overCapacity: 0,
    strengthWithHard: 0,
    sameSystemTooClose: 0,
    outsideAllowedDays: 0,
    details: [] as string[],
  };

  it("sin nada que avisar → null", () => {
    expect(schedulerAdjustedWarning(zero)).toBeNull();
    expect(schedulerAdjustedWarning(0)).toBeNull();
  });

  it("compat: el recuento pelado sigue dando el mensaje de siempre", () => {
    const w = schedulerAdjustedWarning(3);
    expect(w?.code).toBe("calendario_ajustado");
    expect(w?.message).toContain("3 semanas");
  });

  it("nombra la fuerza junto a una dura y la separa de la heurística", () => {
    const w = schedulerAdjustedWarning({ ...zero, strengthWithHard: 2 });
    expect(w?.message).toMatch(/fuerza/i);
    // La regla CON evidencia se afirma; no se la disfraza de criterio.
    expect(w?.message).toMatch(/interferencia demostrada/i);
  });

  it("marca la regla de dos duras como criterio NO medido (honestidad de evidencia)", () => {
    const w = schedulerAdjustedWarning({ ...zero, twoHardSameDay: 1 });
    expect(w?.message).toMatch(/no medido en la literatura/i);
  });

  it("incluye ejemplos concretos cuando los hay", () => {
    const w = schedulerAdjustedWarning({
      ...zero,
      overCapacity: 1,
      details: ["semana del 2026-08-18 — martes: 3 sesiones en un día (tope 2)"],
    });
    expect(w?.message).toContain("2026-08-18");
  });

  it("dice que NO está resuelto (no se traga el problema)", () => {
    const w = schedulerAdjustedWarning({ ...zero, overCapacity: 1 });
    expect(w?.message).toMatch(/NO está resuelto/);
  });
});

describe("dayAvailabilityChangedWarning", () => {
  it("0 sesiones en conflicto → null", () => {
    expect(dayAvailabilityChangedWarning(0, [1, 2, 3])).toBeNull();
  });

  it("avisa con el número y los días actuales, y deja la decisión al coach", () => {
    const w = dayAvailabilityChangedWarning(4, [2, 4, 6]);
    expect(w?.code).toBe("dias_disponibles_cambiados");
    expect(w?.message).toContain("4 sesiones");
    expect(w?.message).toContain("martes");
    expect(w?.message).toMatch(/esa decisión es tuya/i);
  });
});

describe("dias_asumidos — hermano de horas_asumidas", () => {
  // Hasta la migración `20260815140000_athletes_available_days_nullable.sql`
  // este aviso era IMPOSIBLE de escribir: `available_days` era NOT NULL DEFAULT
  // '{1..7}', así que "aún no me lo ha dicho" y "entrena los siete días" se
  // guardaban en la misma fila y el motor no podía distinguirlos.
  it("días NO declarados (null) → dias_asumidos", () => {
    const w = computePlanWarnings({ ...BASE, availableDays: null });
    expect(w.map((x) => x.code)).toContain("dias_asumidos");
    const aviso = w.find((x) => x.code === "dias_asumidos")!;
    // El aviso tiene que decir QUÉ se asumió y QUÉ consecuencia tiene, no solo
    // que falta un dato.
    expect(aviso.message).toContain("7 días");
    expect(aviso.message).toContain("duras");
  });

  it("días declarados → sin aviso, aunque sean los 7 a propósito", () => {
    expect(
      computePlanWarnings({ ...BASE, availableDays: [1, 2, 3, 4, 5, 6, 7] }).map((x) => x.code),
    ).not.toContain("dias_asumidos");
    expect(
      computePlanWarnings({ ...BASE, availableDays: [2, 4, 6] }).map((x) => x.code),
    ).not.toContain("dias_asumidos");
  });

  it("caller que NO consultó al atleta (undefined) → sin aviso", () => {
    // Misma convención que `currentCtl`: un plan sin atleta resuelto no debe
    // llenarse de avisos que el coach no puede accionar.
    expect(computePlanWarnings({ ...BASE }).map((x) => x.code)).not.toContain("dias_asumidos");
    expect(
      computePlanWarnings({ ...BASE, availableDays: undefined }).map((x) => x.code),
    ).not.toContain("dias_asumidos");
  });

  it("un atleta sin NADA declarado acumula los tres avisos de suposición", () => {
    const codes = computePlanWarnings({
      ...BASE,
      weeklyHoursTarget: null,
      declaredLevelsCount: 0,
      availableDays: null,
    }).map((x) => x.code);
    expect(codes).toContain("horas_asumidas");
    expect(codes).toContain("dias_asumidos");
    expect(codes).toContain("nivel_asumido");
  });
});

describe("modalidad_asumida / modalidad_contradictoria — la ficha manda y el motor lo dice", () => {
  // Precedencia ficha → evento → aviso (decisión del entrenador 2026-08-29).
  // El origen y la contradicción los calcula `resolverModalidad` (modalidad.ts);
  // aquí solo se comprueba que este canal los CUENTA — que era justo lo que no
  // pasaba: la modalidad se asumía en silencio.
  it("modalidad asumida (ni ficha ni evento) → modalidad_asumida", () => {
    const w = computePlanWarnings({ ...BASE, modalidadOrigen: "asumida" });
    expect(w.map((x) => x.code)).toContain("modalidad_asumida");
    const aviso = w.find((x) => x.code === "modalidad_asumida")!;
    // Dice QUÉ se asumió y QUÉ consecuencia tiene, como sus hermanos.
    expect(aviso.message).toMatch(/triatlón/i);
    expect(aviso.message).toMatch(/ficha/i);
  });

  it("modalidad dictada por la ficha o por el evento → sin aviso", () => {
    expect(
      computePlanWarnings({ ...BASE, modalidadOrigen: "ficha" }).map((x) => x.code),
    ).not.toContain("modalidad_asumida");
    expect(
      computePlanWarnings({ ...BASE, modalidadOrigen: "evento" }).map((x) => x.code),
    ).not.toContain("modalidad_asumida");
  });

  it("caller que no resolvió la modalidad (undefined) → sin aviso", () => {
    expect(computePlanWarnings({ ...BASE }).map((x) => x.code)).not.toContain(
      "modalidad_asumida",
    );
  });

  it("ficha y evento en contradicción → modalidad_contradictoria, nombrando a las dos", () => {
    const w = computePlanWarnings({
      ...BASE,
      modalidadOrigen: "ficha",
      modalidadContradiccion: { ficha: "running", evento: "triathlon" },
    });
    const aviso = w.find((x) => x.code === "modalidad_contradictoria");
    expect(aviso).toBeDefined();
    expect(aviso!.message).toContain("running");
    expect(aviso!.message).toContain("triathlon");
  });

  it("sin contradicción → sin aviso", () => {
    expect(
      computePlanWarnings({ ...BASE, modalidadOrigen: "ficha", modalidadContradiccion: null }).map(
        (x) => x.code,
      ),
    ).not.toContain("modalidad_contradictoria");
  });
});

// ---------------------------------------------------------------------------
// REPARTO DEL GIMNASIO — un aviso por cada escalón del orden de cesión
// ---------------------------------------------------------------------------

describe("avisos del reparto del gimnasio — su condición PUEDE ser falsa", () => {
  it("los cuatro devuelven null con sus contadores a cero (ninguno salta siempre)", () => {
    expect(gymSharedDayWarning({ semanas: 0, sesiones: 0 })).toBeNull();
    expect(gymTrimmedWarning({ semanas: 0, sesionesRecortadas: 0 })).toBeNull();
    expect(
      volumeTrimmedWarning({ semanas: 0, recortePctMax: 0, crecimientoSesionPctMax: 0 }),
    ).toBeNull();
    expect(frequencyTrimmedWarning({ semanas: 0, sesionesPerdidas: 0 })).toBeNull();
  });

  it("un contador a medias (semanas sin sesiones) tampoco produce un aviso vacío", () => {
    expect(gymSharedDayWarning({ semanas: 3, sesiones: 0 })).toBeNull();
    expect(gymTrimmedWarning({ semanas: 3, sesionesRecortadas: 0 })).toBeNull();
    expect(frequencyTrimmedWarning({ semanas: 3, sesionesPerdidas: 0 })).toBeNull();
  });

  it("gym_comparte_dia dice CUÁNTAS, con qué zona y cómo separarlas", () => {
    const w = gymSharedDayWarning({ semanas: 4, sesiones: 12 });
    expect(w?.code).toBe("gym_comparte_dia");
    expect(w?.message).toContain("12 sesiones de fuerza comparten");
    expect(w?.message).toContain("4 semanas");
    expect(w?.message).toMatch(/Z1\/Z2/);
    expect(w?.message).toContain("Doma & Deakin 2014");
    expect(w?.message).toContain("3 h");
    expect(w?.message).toContain("6");
  });

  it("gym_recortado manda REDISTRIBUIR el volumen y NO bajar la carga", () => {
    const w = gymTrimmedWarning({ semanas: 2, sesionesRecortadas: 2 });
    expect(w?.code).toBe("gym_recortado");
    expect(w?.message).toContain("redistribuye el volumen");
    expect(w?.message).toContain("80% de 1RM");
    expect(w?.message).toContain("Spiering 2021");
    expect(w?.message).toContain("Llanos-Lagos 2024");
  });

  it("volumen_recortado distingue «media plana» de «la media sube igual»", () => {
    const plana = volumeTrimmedWarning({
      semanas: 5,
      recortePctMax: 10,
      crecimientoSesionPctMax: 0,
    });
    expect(plana?.code).toBe("volumen_recortado");
    expect(plana?.message).toContain("se queda plana");
    expect(plana?.message).not.toContain("AUN ASÍ");

    const sube = volumeTrimmedWarning({
      semanas: 5,
      recortePctMax: 20,
      crecimientoSesionPctMax: 14.3,
    });
    expect(sube?.message).toContain("AUN ASÍ");
    expect(sube?.message).toContain("14.3%");
    expect(sube?.message).toContain("Ristolainen 2014");
    expect(sube?.message).toContain("Frandsen 2025");
  });

  it("frecuencia_recortada se declara ÚLTIMO recurso y prohíbe el 6º día", () => {
    const w = frequencyTrimmedWarning({ semanas: 3, sesionesPerdidas: 7 });
    expect(w?.code).toBe("frecuencia_recortada");
    expect(w?.message).toContain("ÚLTIMO recurso");
    expect(w?.message).toContain("7 sesiones");
    expect(w?.message).toContain("Ristolainen 2014");
    expect(w?.message).toContain("NO resuelve esto añadiendo un día");
  });

  it("singular y plural correctos (una semana, una sesión)", () => {
    expect(gymSharedDayWarning({ semanas: 1, sesiones: 1 })?.message).toContain(
      "1 sesión de fuerza comparte día",
    );
    expect(gymSharedDayWarning({ semanas: 1, sesiones: 1 })?.message).toContain("1 semana.");
    expect(frequencyTrimmedWarning({ semanas: 1, sesionesPerdidas: 1 })?.message).toContain(
      "se ha quitado 1 sesión",
    );
  });

  it("los cuatro códigos son distintos entre sí y no chocan con los existentes", () => {
    const nuevos = [
      gymSharedDayWarning({ semanas: 1, sesiones: 1 })!.code,
      gymTrimmedWarning({ semanas: 1, sesionesRecortadas: 1 })!.code,
      volumeTrimmedWarning({ semanas: 1, recortePctMax: 10, crecimientoSesionPctMax: 0 })!.code,
      frequencyTrimmedWarning({ semanas: 1, sesionesPerdidas: 1 })!.code,
    ];
    expect(new Set(nuevos).size).toBe(4);
    const existentes = computePlanWarnings({
      ...BASE,
      hasEvent: false,
      distance: null,
      weeklyHoursTarget: null,
      declaredLevelsCount: 0,
      availableDays: null,
      currentCtl: null,
    }).map((w) => w.code);
    for (const c of nuevos) expect(existentes).not.toContain(c);
  });
});

// ---------------------------------------------------------------------------
// partialCopyWarning — COPIA INCOMPLETA (clonar a otro atleta · plantilla)
// ---------------------------------------------------------------------------
// El bug que cierra: `clonePeriodizationToAthlete` y `applyTemplateToAthlete`
// declaraban NO FATAL todo lo posterior a la estructura y devolvían `ok: true`
// a secas; cada pérdida moría en un `console.error(… "(non-fatal)")` que solo
// existe en los logs de Vercel, mientras el diálogo pintaba un toast VERDE.

describe("partialCopyWarning (copia incompleta: clon o plantilla)", () => {
  it("sin partes perdidas → sin aviso (el camino normal no ensucia el plan)", () => {
    expect(partialCopyWarning([], "clon")).toBeNull();
    expect(partialCopyWarning([], "plantilla")).toBeNull();
  });

  it("nombra CADA parte con su motivo y dice qué se salvó", () => {
    const w = partialCopyWarning(
      [
        { parte: "la semana tipo", motivo: "No tienes permiso para esta operación." },
        { parte: "el detalle de gimnasio", motivo: "La base de datos ha rechazado el dato." },
      ],
      "clon",
    );
    expect(w?.code).toBe("copia_incompleta");
    expect(w?.message).toContain("la semana tipo");
    expect(w?.message).toContain("el detalle de gimnasio");
    expect(w?.message).toContain("No tienes permiso para esta operación.");
    expect(w?.message).toContain("2 partes no llegaron");
    // Y dice lo que SÍ se copió: sin eso el aviso se lee como "no se ha hecho nada".
    expect(w?.message).toContain("estructura del plan");
  });

  it("una sola parte va en singular", () => {
    const w = partialCopyWarning([{ parte: "las horas", motivo: "se agotó el tiempo" }], "clon");
    expect(w?.message).toContain("1 parte no llegó");
    expect(w?.message).not.toContain("partes no llegaron");
  });

  it("distingue el origen: clonar dice 'se copió' y la plantilla dice 'se creó desde la plantilla'", () => {
    const partes = [{ parte: "las horas", motivo: "x" }];
    expect(partialCopyWarning(partes, "clon")!.message).toContain("SÍ se copió");
    expect(partialCopyWarning(partes, "plantilla")!.message).toContain("desde la plantilla");
  });

  it("dice qué se recupera solo y qué hay que rehacer a mano (un aviso sin salida no sirve)", () => {
    const w = partialCopyWarning([{ parte: "las horas", motivo: "x" }], "clon");
    expect(w?.message).toContain("Rellenar foto");
    expect(w?.message).toContain("a mano");
  });

  it("NO promete que «Rellenar foto» recupere el % de zona — verificado: ese botón se niega sin zonas", () => {
    // `fillFotoGridCore` LEE `microcycle_zone_targets` y aborta con "No hay
    // objetivos de zona (%)" si la tabla está vacía para el plan: no las
    // siembra. Mandarle ahí cuando lo que falta son las zonas sería mandarle a
    // un botón que se niega — la misma clase de mentira que este aviso existe
    // para cerrar, solo que en el remedio.
    const w = partialCopyWarning([{ parte: "el % de zona", motivo: "x" }], "clon");
    expect(w?.message).toContain("No hay objetivos de zona");
    expect(w?.message).toContain("vuelve a hacerla");
  });

  it("su código no choca con ninguno de los que ya emite el motor", () => {
    const existentes = computePlanWarnings({
      ...BASE,
      hasEvent: false,
      distance: null,
      weeklyHoursTarget: null,
      declaredLevelsCount: 0,
      availableDays: null,
      currentCtl: null,
    }).map((w) => w.code);
    expect(existentes).not.toContain("copia_incompleta");
  });
});
