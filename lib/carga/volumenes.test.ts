/**
 * La tabla de volúmenes (`volumenes.ts`): una prueba por regla — filas por
 * semana y por mes con sus bordes, la natación con el tiempo transcurrido, la
 * fuerza y «otros», el TSS que es el del PMC (con la corrección del
 * entrenador), el dato que falta (nunca un 0), la Δ con el anterior y el plan
 * que sale de la cuenta única.
 */
import { describe, expect, it } from "vitest";

import type { AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { totalesDeAsignaciones } from "@/lib/periodization/totales-por-disciplina";
import { cargaDiaria, type CorreccionDeCarga } from "@/lib/actividades/metrics";
import { leerPeriodoCurva } from "./periodo-curva";
import {
  agrupacionPorDefecto,
  columnaDeLoHecho,
  celdaVacia,
  conservarAlComparar,
  etiquetaDeFila,
  hrefDeAgrupacion,
  leerAgrupacion,
  muestraPlan,
  periodosDelRango,
  segundosDeLoHecho,
  tablaDeVolumenes,
  textoDeDelta,
  textoDeDeltaHoras,
  conUnidad,
  textoDePctDelta,
  textoDeDeltaSesiones,
  textoDeHoras,
  textoDeKm,
  textoDeMetros,
  textoDeTss,
  ventanaDeVolumenes,
  type ActividadDeVolumen,
  type Agrupacion,
  type EntradaDeVolumenes,
} from "./volumenes";

/** Viernes. */
const HOY = "2026-10-16";
/** 90 d: del domingo 19-jul al viernes 16-oct, comparando. */
const P90 = leerPeriodoCurva({ curva: "90d" }, HOY);
/** Dos semanas enteras: la del 5-oct y la del 12-oct (la de hoy). */
const DOS_SEMANAS = leerPeriodoCurva({ curva: "fechas", desde: "2026-10-05", hasta: HOY }, HOY);

function act(dia: string, sport: string | null, o: Partial<ActividadDeVolumen> = {}): ActividadDeVolumen {
  return {
    start_date_local: `${dia}T08:00:00Z`,
    sport_type: sport,
    moving_time_s: 3600,
    elapsed_time_s: null,
    distance_m: null,
    total_elevation_gain: null,
    tss: null,
    matched_assignment_id: null,
    ...o,
  };
}

let n = 1;
/** Un entreno directo del catálogo puesto en el plan. */
function puesta(
  dia: string,
  disc: string,
  o: { duracion?: number | null; metros?: number | null; planned_tss?: number | null; generated_status?: string | null } = {},
): AsignacionConCarga {
  const id = n++;
  return {
    scheduled_date: dia,
    planned_tss: o.planned_tss ?? null,
    generated_status: o.generated_status ?? null,
    session: null,
    workout: {
      id,
      description: `bloque ${id}`,
      structure: null,
      block: {
        id,
        disc_code: disc,
        zone_code: "Z2",
        target_duration_seconds: o.duracion ?? null,
        target_volume_meters: o.metros ?? null,
      },
    },
  } as unknown as AsignacionConCarga;
}

function tabla(o: Partial<EntradaDeVolumenes> & { agrupacion?: Agrupacion } = {}) {
  return tablaDeVolumenes({
    periodo: P90,
    agrupacion: "semanas",
    hoy: HOY,
    actividades: [],
    correcciones: [],
    asignaciones: [],
    ...o,
  });
}

describe("filas por semana y por mes — enteras, el borde de cada periodo", () => {
  it("semanas ISO enteras que tocan el periodo: del lunes antes de `desde` al domingo después de `hasta`", () => {
    const semanas = periodosDelRango("2026-07-19", "2026-10-16", "semanas");
    expect(semanas[0]).toEqual({ inicio: "2026-07-13", fin: "2026-07-19" });
    expect(semanas.at(-1)).toEqual({ inicio: "2026-10-12", fin: "2026-10-18" });
    expect(semanas).toHaveLength(14);
  });

  it("meses naturales enteros (febrero bisiesto acaba el 29)", () => {
    expect(periodosDelRango("2028-01-31", "2028-03-01", "meses")).toEqual([
      { inicio: "2028-01-01", fin: "2028-01-31" },
      { inicio: "2028-02-01", fin: "2028-02-29" },
      { inicio: "2028-03-01", fin: "2028-03-31" },
    ]);
  });

  it("el domingo cae en su semana y el lunes en la siguiente; lo hecho no pasa de hoy; la más reciente arriba", () => {
    const t = tabla({
      actividades: [
        act("2026-07-12", "Run"), // antes de la primera fila: fuera
        act("2026-07-19", "Run"), // domingo: semana del 13
        act("2026-07-20", "Run"), // lunes: semana del 20
        act("2026-10-16", "Run"), // hoy
        act("2026-10-17", "Run"), // mañana: lo hecho no pasa de hoy
      ],
    });
    expect(t.filas[0].inicio).toBe("2026-10-12");
    expect(t.filas.at(-1)!.inicio).toBe("2026-07-13");
    const semana = (lunes: string) => t.filas.find((f) => f.inicio === lunes)!;
    expect(semana("2026-07-13").hecho.columnas.carrera.sesiones).toBe(1);
    expect(semana("2026-07-20").hecho.columnas.carrera.sesiones).toBe(1);
    expect(semana("2026-10-12").hecho.columnas.carrera.sesiones).toBe(1);
    expect(t.total.hecho.sesiones).toBe(3);
  });

  it("lo planificado cubre la fila ENTERA: lo puesto el resto de la semana y del mes en curso cuenta", () => {
    const asignaciones = [puesta("2026-10-17", "ciclismo", { duracion: 3600 }), puesta("2026-10-26", "carrera", { duracion: 1800 })];
    const porSemana = tabla({ asignaciones });
    expect(porSemana.filas[0].plan?.columnas.ciclismo.sesiones).toBe(1);
    // El 26-oct es de la semana siguiente: no hay fila para él.
    expect(porSemana.filas.reduce((n, f) => n + (f.plan?.sesiones ?? 0), 0)).toBe(1);
    const porMes = tabla({ asignaciones, agrupacion: "meses" });
    expect(porMes.filas[0].inicio).toBe("2026-10-01");
    expect(porMes.filas[0].plan?.sesiones).toBe(2);
    expect(porMes.filas[0].plan?.segundos.valor).toBe(5400);
  });

  it("«todo»: las filas empiezan con el primer dato que haya", () => {
    const todo = leerPeriodoCurva({ curva: "todo" }, HOY);
    const t = tabla({ periodo: todo, agrupacion: "meses", actividades: [act("2026-08-03", "Ride"), act("2026-10-01", "Ride")] });
    expect(t.filas.map((f) => f.inicio)).toEqual(["2026-10-01", "2026-09-01", "2026-08-01"]);
    expect(t.anterior).toBeNull();
  });

  it("por defecto: semanas hasta 26 semanas, meses si es más largo; la URL manda", () => {
    expect(agrupacionPorDefecto(P90)).toBe("semanas");
    expect(agrupacionPorDefecto({ desde: "2026-04-18", hasta: "2026-10-16" })).toBe("semanas"); // 182 días
    expect(agrupacionPorDefecto(leerPeriodoCurva({ curva: "6m" }, HOY))).toBe("meses"); // 183 días
    expect(agrupacionPorDefecto(leerPeriodoCurva({ curva: "todo" }, HOY))).toBe("meses");
    expect(leerAgrupacion({ vol: "meses" }, P90)).toBe("meses");
    expect(leerAgrupacion({ vol: "años" }, P90)).toBe("semanas");
    expect(hrefDeAgrupacion("/a", P90, "meses")).toBe("/a?curva=90d&vol=meses");
    // «Comparar» conserva la agrupación pedida; sin pedirla, nada que conservar.
    expect(conservarAlComparar({ curva: "90d", vol: "meses" })).toEqual({ vol: "meses" });
    expect(conservarAlComparar({ curva: "90d" })).toEqual({});
  });

  it("etiquetas con UN nombre de mes: «12 oct» (otro año, «13 oct 25»), «oct 26», septiembre «sep» en las dos; el anterior, el rango de la curva", () => {
    expect(etiquetaDeFila({ inicio: "2026-10-12", fin: "2026-10-18" }, "semanas", HOY)).toBe("12 oct");
    expect(etiquetaDeFila({ inicio: "2025-10-13", fin: "2025-10-19" }, "semanas", HOY)).toBe("13 oct 25");
    expect(etiquetaDeFila({ inicio: "2026-09-28", fin: "2026-10-04" }, "semanas", HOY)).toBe("28 sep");
    expect(etiquetaDeFila({ inicio: "2026-09-01", fin: "2026-09-30" }, "meses", HOY)).toBe("sep 26");
    expect(etiquetaDeFila({ inicio: "2026-10-01", fin: "2026-10-31" }, "meses", HOY)).toBe("oct 26");
    expect(tabla({}).anterior!.etiqueta).toBe("8 abr 2026 – 12 jul 2026");
  });
});

describe("la Media — sin la fila en curso", () => {
  it("la semana de hoy (a medias) cuenta en el Total y no en la Media: 2 h en 13 semanas acabadas", () => {
    const t = tabla({
      actividades: [act("2026-10-05", "Ride", { moving_time_s: 7200 }), act("2026-10-14", "Ride", { moving_time_s: 3600 })],
    });
    expect(t.filas).toHaveLength(14);
    expect(textoDeHoras(t.total.hecho.columnas.ciclismo.segundos)).toBe("3:00");
    // 7200 s / 13 semanas = 554 s → «0:09» (con la de hoy serían 10800 / 14 → «0:13»).
    expect(textoDeHoras(t.media!.hecho.columnas.ciclismo.segundos)).toBe("0:09");
  });

  it("sin ninguna fila acabada (solo la de hoy) no hay Media", () => {
    const soloHoy = leerPeriodoCurva({ curva: "fechas", desde: "2026-10-13", hasta: HOY }, HOY);
    expect(tabla({ periodo: soloHoy, actividades: [act("2026-10-14", "Ride")] }).media).toBeNull();
  });

  it("un periodo pasado (sin la fila de hoy) promedia todas sus filas", () => {
    const pasado = leerPeriodoCurva({ curva: "fechas", desde: "2026-09-07", hasta: "2026-09-20" }, HOY);
    const t = tabla({ periodo: pasado, actividades: [act("2026-09-08", "Ride", { moving_time_s: 7200 })] });
    expect(t.filas).toHaveLength(2);
    expect(textoDeHoras(t.media!.hecho.columnas.ciclismo.segundos)).toBe("1:00");
  });
});

describe("el brick — las horas de carrera de una sesión de bici se ven en su columna", () => {
  it("la carrera del brick no es una sesión de carrera, pero su celda no se oculta y lleva su plan", () => {
    const brick = {
      scheduled_date: "2026-10-14",
      planned_tss: null,
      generated_status: null,
      workout: null,
      session: {
        id: "s-brick",
        name: "Brick",
        notes: null,
        total_duration_estimate_s: null,
        discipline: { id: 2, code: "ciclismo", name: "Ciclismo" },
        segments: [
          { id: "g1", position: 1, segment_kind: "main", workout: null, custom_description: null, duration_seconds: 3600, volume_meters: null, notes: null, discipline_code: "ciclismo" },
          { id: "g2", position: 2, segment_kind: "main", workout: null, custom_description: null, duration_seconds: 1200, volume_meters: null, notes: null, discipline_code: "carrera" },
        ],
      },
    } as unknown as AsignacionConCarga;
    const t = tabla({ asignaciones: [brick] });
    const plan = t.filas[0].plan!;
    expect(plan.columnas.carrera.sesiones).toBe(0);
    expect(textoDeHoras(plan.columnas.carrera.segundos)).toBe("0:20");
    expect(muestraPlan(plan, "carrera")).toBe(true);
    expect(celdaVacia(t.filas[0].hecho, plan, "carrera")).toBe(false);
    // Sin nada de carrera a ningún lado, la celda sí se oculta.
    expect(celdaVacia(t.filas[1].hecho, t.filas[1].plan, "carrera")).toBe(true);
  });
});

describe("las horas: la natación con el tiempo transcurrido", () => {
  it("nado: `elapsed_time_s` si lo trae (incluye los descansos); si no, el de movimiento", () => {
    expect(segundosDeLoHecho(act("2026-10-01", "Swim", { moving_time_s: 1800, elapsed_time_s: 2400 }))).toBe(2400);
    expect(segundosDeLoHecho(act("2026-10-01", "Swim", { moving_time_s: 1800, elapsed_time_s: null }))).toBe(1800);
  });
  it("bici y carrera: siempre el de movimiento", () => {
    expect(segundosDeLoHecho(act("2026-10-01", "Run", { moving_time_s: 1800, elapsed_time_s: 2400 }))).toBe(1800);
  });
  it("en la tabla, la columna Nado suma el transcurrido", () => {
    const t = tabla({ actividades: [act("2026-10-13", "Swim", { moving_time_s: 1800, elapsed_time_s: 2400, distance_m: 2000 })] });
    expect(textoDeHoras(t.filas[0].hecho.columnas.natacion.segundos)).toBe("0:40");
    expect(textoDeMetros(t.filas[0].hecho.columnas.natacion.metros)).toBe("2000");
  });
});

describe("fuerza y otros — el puente con el `gimnasio` planificado", () => {
  it("la fuerza hecha va a «fuerza»; lo que no es disciplina ni fuerza, a «otros»", () => {
    expect(columnaDeLoHecho("WeightTraining")).toBe("fuerza");
    expect(columnaDeLoHecho("Crossfit")).toBe("fuerza");
    expect(columnaDeLoHecho("Yoga")).toBe("otros");
    expect(columnaDeLoHecho("Workout")).toBe("otros");
    expect(columnaDeLoHecho(null)).toBe("otros");
    expect(columnaDeLoHecho("VirtualRide")).toBe("ciclismo");
  });

  it("fuerza hecha y gimnasio planificado en la misma columna; «otros» se queda en la suya", () => {
    const t = tabla({
      actividades: [
        act("2026-10-13", "WeightTraining", { moving_time_s: 2700 }),
        act("2026-10-14", "Yoga", { moving_time_s: 1800 }),
        act("2026-10-14", "Ride", { moving_time_s: 3600 }),
      ],
      asignaciones: [puesta("2026-10-13", "gimnasio"), puesta("2026-10-14", "ciclismo", { duracion: 3600 })],
    });
    const f = t.filas[0];
    expect(f.hecho.columnas.fuerza.sesiones).toBe(1);
    expect(f.plan?.columnas.fuerza.sesiones).toBe(1);
    expect(f.hecho.columnas.otros.sesiones).toBe(1);
    expect(textoDeHoras(f.hecho.columnas.otros.segundos)).toBe("0:30");
    // El plan de fuerza no tiene horas (la cuenta única solo cuenta sesiones): sin dato, no 0.
    expect(textoDeHoras(f.plan!.columnas.fuerza.segundos)).toBe("—");
    expect(t.hayOtros).toBe(true);
    expect(tabla({ actividades: [act("2026-10-13", "Run")] }).hayOtros).toBe(false);
  });

  it("el Total con la MISMA base a los dos lados: h:mm de natación + bici + carrera; ses con fuerza; «otros» fuera", () => {
    const t = tabla({
      actividades: [
        act("2026-10-13", "WeightTraining", { moving_time_s: 2700 }),
        act("2026-10-14", "Yoga", { moving_time_s: 1800 }),
        act("2026-10-14", "Ride", { moving_time_s: 3600 }),
        act("2026-10-15", "Swim", { moving_time_s: 1500, elapsed_time_s: 1800 }),
      ],
      asignaciones: [puesta("2026-10-13", "gimnasio"), puesta("2026-10-14", "ciclismo", { duracion: 3600 })],
    });
    const f = t.filas[0];
    // Hecho: 1 h de bici + 30 min de nado; ni los 45 min de fuerza ni los 30 de yoga.
    expect(textoDeHoras(f.hecho.segundos)).toBe("1:30");
    // Sesiones: bici + nado + fuerza; el yoga no.
    expect(f.hecho.sesiones).toBe(3);
    // Plan: 1 h de bici; la fuerza cuenta como sesión y no tiene horas.
    expect(textoDeHoras(f.plan!.segundos)).toBe("1:00");
    expect(f.plan!.sesiones).toBe(2);
  });
});

describe("TSS — el mismo que el PMC para los mismos días", () => {
  const actividades = [
    act("2026-10-13", "Ride", { tss: 100, matched_assignment_id: "as-1" }), // la corrige el entrenador
    act("2026-10-13", "Run", { tss: 50 }),
    act("2026-10-14", "Run", { tss: null }), // sin TSS
    act("2026-10-14", "Swim", { tss: 0 }), // TSS 0: tampoco aporta
    act("2026-10-15", "WeightTraining", { tss: 40 }), // el PMC no cuenta el gimnasio: ni suma ni es «sin»
    act("2026-10-05", "Ride", { tss: 70 }), // otra semana
  ];
  const correcciones: CorreccionDeCarga[] = [{ assignment_id: "as-1", scheduled_date: "2026-10-13", discipline_id: 2, actual_tss: 130 }];

  it("la fila suma `cargaDiaria` de sus días, con la corrección del entrenador mandando", () => {
    const t = tabla({ actividades, correcciones });
    const carga = cargaDiaria(actividades, correcciones);
    let esperado = 0;
    for (const [dia, d] of carga) if (dia >= "2026-10-12" && dia <= "2026-10-18") esperado += (d[1] ?? 0) + (d[2] ?? 0) + (d[3] ?? 0);
    expect(t.filas[0].hecho.tss.valor).toBe(esperado);
    expect(t.filas[0].hecho.tss.valor).toBe(180); // 130 corregido + 50
    expect(t.filas[1].hecho.tss.valor).toBe(70);
  });

  it("«(n sin)»: las de natación, bici o carrera que no aportan carga, legible sin pasar el dedo", () => {
    const t = tabla({ actividades, correcciones });
    expect(t.filas[0].hecho.tss.sinDato).toBe(2);
    expect(textoDeTss(t.filas[0].hecho.tss)).toBe("180 (2 sin)");
    expect(textoDeTss(t.filas[1].hecho.tss)).toBe("70");
    expect(textoDeTss({ valor: 0, conDato: 0, sinDato: 3 })).toBe("— (3 sin)");
  });
});

describe("sin dato no es cero", () => {
  it("D+ que no traen (TrainingPeaks) → «—»; unos sí y otros no → «≥»", () => {
    const soloTp = tabla({ actividades: [act("2026-10-13", "Ride", { total_elevation_gain: null, distance_m: 40000 })] });
    expect(textoDeMetros(soloTp.filas[0].hecho.columnas.ciclismo.desnivel)).toBe("—");
    expect(textoDeKm(soloTp.filas[0].hecho.columnas.ciclismo.metros)).toBe("40");
    const mezcla = tabla({
      actividades: [
        act("2026-10-13", "Ride", { total_elevation_gain: null }),
        act("2026-10-14", "Ride", { total_elevation_gain: 500 }),
      ],
    });
    expect(textoDeMetros(mezcla.filas[0].hecho.columnas.ciclismo.desnivel)).toBe("≥500");
    // Un desnivel 0 SÍ es un dato (llano o rodillo).
    const llano = tabla({ actividades: [act("2026-10-13", "Run", { total_elevation_gain: 0 })] });
    expect(textoDeMetros(llano.filas[0].hecho.columnas.carrera.desnivel)).toBe("0");
  });
});

describe("Comparar — el anterior y la Δ", () => {
  it("el anterior: los mismos días que las filas hasta hoy (13-jul → 16-oct, 96), justo antes de la primera", () => {
    const v = ventanaDeVolumenes(P90, "semanas", HOY);
    expect(v.anterior).toEqual({ desde: "2026-04-08", hasta: "2026-07-12" });
    // UNA lectura de lo hecho que cubre anterior..hoy.
    expect(v.hecho).toEqual({ desde: "2026-04-08", hasta: HOY });
    expect(v.plan).toEqual({ desde: "2026-07-13", hasta: "2026-10-18" });
    expect(ventanaDeVolumenes({ ...P90, comparar: false }, "semanas", HOY).anterior).toBeNull();
  });

  it("unas «Fechas» con un año absurdo no lanzan (antes, «26-09-14» tumbaba la ficha)", () => {
    const absurdo = { preset: "fechas" as const, desde: "1026-10-01", hasta: HOY, comparar: true };
    expect(() => ventanaDeVolumenes(absurdo, "meses", HOY)).not.toThrow();
    expect(ventanaDeVolumenes(absurdo, "meses", HOY).anterior!.desde).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("Δ de datos incompletos («≥» o «(n sin)» a cualquier lado): «~» delante; si falta del todo, «—»", () => {
    const exacto = { valor: 4800, conDato: 2, sinDato: 0 };
    const parcial = { valor: 4800, conDato: 1, sinDato: 1 };
    expect(textoDeDelta(exacto, { valor: 0, conDato: 0, sinDato: 0 })).toBe("+4800");
    expect(textoDeDelta(parcial, { valor: 0, conDato: 0, sinDato: 0 })).toBe("~+4800");
    expect(textoDeDelta(exacto, { valor: 800, conDato: 1, sinDato: 3 })).toBe("~+4000");
    expect(textoDeDeltaHoras({ valor: 7200, conDato: 1, sinDato: 1 }, { valor: 3600, conDato: 1, sinDato: 0 })).toBe("~+1:00");
    // El TSS con «(2 sin)» de un lado: aproximado.
    expect(textoDeDelta({ valor: 412, conDato: 5, sinDato: 2 }, { valor: 300, conDato: 4, sinDato: 0 })).toBe("~+112");
    expect(textoDeDelta({ valor: 0, conDato: 0, sinDato: 2 }, parcial)).toBe("—");
    // En la tabla: el D+ del anterior es de TrainingPeaks (sin dato) en parte.
    const t = tabla({
      actividades: [
        act("2026-05-04", "Ride", { total_elevation_gain: null }),
        act("2026-05-05", "Ride", { total_elevation_gain: 200 }),
        act("2026-10-13", "Ride", { total_elevation_gain: 700 }),
      ],
    });
    expect(textoDeDelta(t.total.hecho.columnas.ciclismo.desnivel, t.anterior!.hecho.columnas.ciclismo.desnivel)).toBe("~+500");
  });

  it("Δ con signo: «+3:20», «+45», «+2»", () => {
    const t = tabla({
      actividades: [
        // Anterior: 1 h y 30 km de bici.
        act("2026-05-04", "Ride", { moving_time_s: 3600, distance_m: 30000 }),
        // Ahora: 4 h 20 min y 75 km en tres salidas.
        act("2026-10-13", "Ride", { moving_time_s: 7200, distance_m: 40000 }),
        act("2026-10-14", "Ride", { moving_time_s: 4800, distance_m: 20000 }),
        act("2026-09-01", "Ride", { moving_time_s: 3600, distance_m: 15000 }),
      ],
    });
    expect(t.anterior).not.toBeNull();
    const a = t.total.hecho.columnas.ciclismo;
    const b = t.anterior!.hecho.columnas.ciclismo;
    expect(textoDeDeltaHoras(a.segundos, b.segundos)).toBe("+3:20");
    expect(textoDeDelta(a.metros, b.metros, "km")).toBe("+45");
    expect(textoDeDeltaSesiones(a.sesiones, b.sesiones)).toBe("+2");
    expect(textoDeDeltaSesiones(1, 3)).toBe("-2");
    // A uno de los dos le falta TODO el dato: no hay Δ.
    expect(textoDeDelta({ valor: 0, conDato: 0, sinDato: 2 }, { valor: 300, conDato: 1, sinDato: 0 })).toBe("—");
  });
});

describe("el plan — sale de la cuenta única (`totalesDeAsignaciones`)", () => {
  const semana = [
    puesta("2026-10-12", "natacion", { metros: 3000 }),
    puesta("2026-10-13", "ciclismo", { duracion: 5400, planned_tss: 80 }),
    puesta("2026-10-14", "carrera", { duracion: 2700, metros: 8000 }),
    puesta("2026-10-15", "gimnasio"),
    puesta("2026-10-16", "carrera", { duracion: 3600, generated_status: "pending" }), // propuesta de IA: fuera
  ];

  it("horas, metros y sesiones de cada fila son los de `totalesDeAsignaciones` de sus asignaciones", () => {
    const t = tabla({ asignaciones: semana });
    const plan = t.filas[0].plan!;
    const cuenta = totalesDeAsignaciones(semana);
    expect(plan.segundos.valor).toBe(cuenta.duracionTotal);
    expect(plan.sesiones).toBe(cuenta.sesionesTotales);
    expect(plan.columnas.natacion.metros.valor).toBe(cuenta.natacion.volume);
    expect(plan.columnas.ciclismo.segundos.valor).toBe(cuenta.ciclismo.duration);
    expect(plan.columnas.carrera.sesiones).toBe(cuenta.carrera.sessions);
    expect(plan.columnas.fuerza.sesiones).toBe(cuenta.fuerza.sessions);
    // La natación sin duración NO suma 0 h: el total lleva «≥» y la columna Nado «—».
    expect(textoDeHoras(plan.segundos)).toBe("≥2:15");
    expect(textoDeHoras(plan.columnas.natacion.segundos)).toBe("—");
  });

  // 45 min de carrera en Z2: 0,75 h × 0,88² × 100 = 58 (21-oct-2026: IF = centro de la banda de la zona (ifDeLaZona, lib/zones.ts); antes 0,70 → 37).
  it("su TSS: `planned_tss` (80) + el estimado por duración y zona (45 min en Z2 → 58); el nado sin nada que estimar es «sin»", () => {
    const t = tabla({ asignaciones: semana });
    expect(t.filas[0].plan!.tss.valor).toBe(138);
    expect(t.filas[0].plan!.tss.sinDato).toBe(1);
    expect(textoDeTss(t.filas[0].plan!.tss)).toBe("138 (1 sin)");
  });

  it("la línea del plan solo con sesiones planificadas de ESE deporte: un plan solo de nado no pone «0:00» de plan bajo la carrera hecha", () => {
    // Dos semanas, las dos con plan de nado y carrera hecha.
    const t = tabla({
      periodo: DOS_SEMANAS,
      asignaciones: [puesta("2026-10-06", "natacion", { metros: 2000 }), puesta("2026-10-13", "natacion", { metros: 3000 })],
      actividades: [act("2026-10-07", "Run", { moving_time_s: 3600 }), act("2026-10-14", "Run", { moving_time_s: 2700 })],
    });
    for (const fila of t.filas) {
      expect(muestraPlan(fila.plan, "natacion")).toBe(true);
      expect(muestraPlan(fila.plan, null)).toBe(true);
      expect(muestraPlan(fila.plan, "carrera")).toBe(false);
    }
    // Ni el Total ni la Media llevan plan en Carrera (ni en Bici ni en Fuerza); sí en Nado y en el grupo Total.
    for (const agregado of [t.total.plan, t.media!.plan]) {
      expect(muestraPlan(agregado, "carrera")).toBe(false);
      expect(muestraPlan(agregado, "ciclismo")).toBe(false);
      expect(muestraPlan(agregado, "fuerza")).toBe(false);
      expect(muestraPlan(agregado, "natacion")).toBe(true);
      expect(muestraPlan(agregado, null)).toBe(true);
    }
    expect(t.total.plan!.columnas.natacion.metros.valor).toBe(5000);
    expect(t.total.hecho.columnas.carrera.sesiones).toBe(2);
  });

  it("Total y Media llevan plan SOLO si todas las filas lo tienen; si no, solo lo hecho (las filas siguen con el suyo)", () => {
    const unaSola = tabla({
      periodo: DOS_SEMANAS,
      asignaciones: [puesta("2026-10-13", "natacion", { metros: 3000 })],
      actividades: [act("2026-10-07", "Run"), act("2026-10-14", "Run")],
    });
    expect(unaSola.filas.map((f) => f.inicio)).toEqual(["2026-10-12", "2026-10-05"]);
    expect(unaSola.filas[0].plan!.sesiones).toBe(1);
    expect(unaSola.filas[1].plan).toBeNull();
    expect(unaSola.total.plan).toBeNull();
    expect(unaSola.media!.plan).toBeNull();
    const lasDos = tabla({
      periodo: DOS_SEMANAS,
      asignaciones: [puesta("2026-10-06", "natacion", { metros: 2000 }), puesta("2026-10-13", "natacion", { metros: 3000 })],
    });
    expect(lasDos.total.plan!.sesiones).toBe(2);
    expect(lasDos.media!.plan).not.toBeNull();
  });

  it("una fila sin nada puesto no tiene plan (solo lo hecho), y el plan que no se pudo leer tampoco", () => {
    const t = tabla({ asignaciones: semana });
    expect(t.filas[1].plan).toBeNull();
    expect(tabla({ asignaciones: null }).total.plan).toBeNull();
    expect(tabla({ asignaciones: null }).filas.every((f) => f.plan === null)).toBe(true);
  });
});

describe("la fila Δ — cada diferencia con la unidad de su columna y su %", () => {
  it("unidad pegada al número; «—» se queda solo", () => {
    expect(conUnidad("-17:28", "h")).toBe("-17:28 h");
    expect(conUnidad("-80", "km")).toBe("-80 km");
    expect(conUnidad("—", "km")).toBe("—");
  });
  it("el % frente al anterior; sin base, nada", () => {
    expect(textoDePctDelta(79229, 159560)).toBe("-50 %");
    expect(textoDePctDelta(12, 10)).toBe("+20 %");
    expect(textoDePctDelta(5, 0)).toBe("");
  });
});

describe("el TSS por deporte (lo lee la gráfica de barras semanales)", () => {
  it("lo hecho: el del PMC de cada disciplina; las sesiones sin TSS, «sin» en su columna", () => {
    const t = tabla({
      periodo: DOS_SEMANAS,
      agrupacion: "semanas",
      actividades: [
        act("2026-10-13", "Ride", { tss: 90 }),
        act("2026-10-13", "Run", { tss: 40 }),
        act("2026-10-14", "Run", { tss: null }),
        act("2026-10-14", "Swim", { tss: 30 }),
      ],
    });
    const semana = t.filas[0].hecho;
    expect(semana.columnas.ciclismo.tss.valor).toBe(90);
    expect(semana.columnas.carrera.tss).toEqual({ valor: 40, conDato: 1, sinDato: 1 });
    expect(semana.columnas.natacion.tss.valor).toBe(30);
    // Las tres columnas suman el TSS del Total.
    expect(semana.tss.valor).toBe(160);
  });

  it("lo planificado: el TSS de cada sesión puesta en la columna de su disciplina", () => {
    const t = tabla({
      periodo: DOS_SEMANAS,
      agrupacion: "semanas",
      asignaciones: [puesta("2026-10-15", "ciclismo", { duracion: 3600, planned_tss: 70 }), puesta("2026-10-16", "carrera", { duracion: 1800, planned_tss: 35 })],
    });
    const plan = t.filas[0].plan!;
    expect(plan.columnas.ciclismo.tss.valor).toBe(70);
    expect(plan.columnas.carrera.tss.valor).toBe(35);
    expect(plan.tss.valor).toBe(105);
  });
});
