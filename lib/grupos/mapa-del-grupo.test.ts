import { describe, expect, it } from "vitest";

import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { medidaDeCarga, tssDeTramo, type AsignacionConCarga } from "@/lib/periodization/carga-del-plan";
import { parseWorkoutDescription } from "@/lib/workouts/parser";
import { borradorEnBlanco } from "@/lib/periodization/mapa-temporada/borrador";
import { computeZoneWeightedTss } from "@/lib/periodization/target-tss";
import {
  cargaDeLosHuecos,
  carreraDeReferencia,
  carrerasDelMapa,
  carrerasParaElMotor,
  entradaDelMapa,
  formaDelGrupo,
  type ParticipacionLeida,
} from "./mapa-del-grupo";
import type { HuecoVista } from "./plan-del-grupo-queries";
import { totalesComoAtleta, totalesDeHuecos } from "./semana-del-grupo";

const conVentana = (p: ParticipacionLeida & { dias_afinamiento?: number | null }) => ({ ...p, ventana: ventanaDeCarrera(p) });

const LIGA = conVentana({ name: "Liga · Duatlón Clubes", event_date: "2027-01-30", priority: "A", distance: "sprint", sport: "duathlon" });
const COPA = conVentana({ name: "Copa del Rey", event_date: "2027-05-15", priority: "A", distance: "sprint", sport: "triathlon" });
const CTO = conVentana({ name: "Cto. España Duatlón", event_date: "2027-03-20", priority: "A", distance: "custom", sport: "duathlon" });
const CTO_B = conVentana({ name: "Cto. España Duatlón", event_date: "2027-03-20", priority: "B", distance: "custom", sport: "duathlon" });

describe("las carreras encima del mapa", () => {
  it("las del grupo para todos (menos quien no va) y las de un subgrupo con quién va; por prioridad", () => {
    const miembros = [
      { athleteId: "ana", nombre: "Ana" },
      { athleteId: "luis", nombre: "Luis" },
      { athleteId: "javi", nombre: "Javi" },
    ];
    const porAtleta = new Map([
      ["ana", [LIGA, COPA, CTO]],
      ["luis", [LIGA, CTO_B]], // no va a la Copa (baja)
      ["javi", [LIGA, COPA]],
    ]);
    const c = carrerasDelMapa({ delGrupo: [LIGA, COPA], porAtleta, miembros });
    expect(c.map((x) => x.nombre)).toEqual(["Liga · Duatlón Clubes", "Cto. España Duatlón", "Copa del Rey"]);
    const copa = c.find((x) => x.nombre === "Copa del Rey")!;
    expect(copa.delGrupo).toBe(true);
    expect(copa.noVan).toEqual(["Luis"]);
    const cto = c.find((x) => x.nombre.startsWith("Cto"))!;
    expect(cto.delGrupo).toBe(false);
    expect(cto.van.map((v) => [v.nombre, v.prioridad])).toEqual([
      ["Ana", "A"],
      ["Luis", "B"],
    ]);
    expect(cto.prioridad).toBe("A");
    expect(cto.noVan).toEqual(["Javi"]);
  });

  it("con el modelo de carreras, la misma carrera es la del mismo carrera_id aunque cambie el nombre", () => {
    const a = conVentana({ name: "Copa", event_date: "2027-05-15", priority: "A", distance: "sprint", carrera_id: "c1" });
    const b = conVentana({ name: "Copa del Rey 2027", event_date: "2027-05-15", priority: "A", distance: "sprint", carrera_id: "c1" });
    const c = carrerasDelMapa({ delGrupo: [a], porAtleta: new Map([["ana", [b]]]), miembros: [{ athleteId: "ana", nombre: "Ana" }] });
    expect(c).toHaveLength(1);
    expect(c[0]!.van.map((v) => v.nombre)).toEqual(["Ana"]);
  });

  it("al motor: días fijados solo si están fijados; si no, los pone la doctrina", () => {
    const fijada = conVentana({ name: "Liga", event_date: "2027-01-30", priority: "A", distance: "sprint", dias_afinamiento: 4 });
    const [x, y] = carrerasParaElMotor([fijada, CTO]);
    expect(x).toMatchObject({ fecha: "2027-01-30", prioridad: "A", distancia: "sprint", dias_afinamiento: 4, dias_transicion: null });
    expect(y).toMatchObject({ distancia: "custom", dias_afinamiento: null });
  });
});

describe("la entrada del motor «viendo como»", () => {
  const r = borradorEnBlanco("2026-10-19", "2027-01-31");
  if (!r.ok) throw new Error(r.error);
  const borrador = r.borrador;
  const mezclas = { short: { base: [{ zone_code: "Z2", target_pct: 100 }] }, long: {}, all: {} };

  it("con un atleta: sus horas, su ciclo, su CTL y sus carreras; la distancia, la de la última A del mapa", () => {
    const e = entradaDelMapa({
      borrador,
      atleta: {
        horas: 9.5,
        horasMaximas: 13,
        ciclo: 3,
        ctl: 42,
        modalidad: "triathlon",
        edad: 23,
        incluyeGimnasio: true,
        carreras: carrerasParaElMotor([LIGA, COPA]),
      },
      grupo: { horas: null, ciclo: null },
      carrerasDelGrupo: [],
      mezclasPorBanda: mezclas,
    });
    expect(e).toMatchObject({ horas_semana_referencia: 9.5, ciclo_semanas_de_carga: 3, ctl_inicial: 42, distancia_referencia: "sprint" });
    expect(e.mezclas_de_zonas).toBe(mezclas.short);
    expect(e.carreras).toHaveLength(2);
  });

  it("sin atleta: el grupo, sin CTL (no tiene forma propia)", () => {
    const e = entradaDelMapa({
      borrador,
      atleta: null,
      grupo: { horas: 8, ciclo: 2 },
      carrerasDelGrupo: carrerasParaElMotor([LIGA]),
      mezclasPorBanda: mezclas,
    });
    expect(e).toMatchObject({ horas_semana_referencia: 8, ciclo_semanas_de_carga: 2, ctl_inicial: null });
  });

  it("la carrera de referencia: la última A dentro; si no, la última dentro; si no, ninguna", () => {
    const cs = carrerasParaElMotor([LIGA, COPA, CTO_B]);
    expect(carreraDeReferencia(cs, "2026-10-19", "2027-04-01")!.nombre).toBe("Liga · Duatlón Clubes");
    expect(carreraDeReferencia(cs, "2027-03-01", "2027-04-01")!.nombre).toBe("Cto. España Duatlón");
    expect(carreraDeReferencia(cs, "2027-06-01", "2027-07-01")).toBeNull();
  });
});

describe("la forma y la carga del GRUPO («ver como» el grupo)", () => {
  it("la forma del grupo es la MEDIANA de las de sus atletas el mismo día (CTL y ATL, y lo real de antes)", () => {
    const f = formaDelGrupo([
      { fecha: "2026-10-15", ctl: 10, atl: 5, pasado: [{ fecha: "2026-10-14", ctl: 9, atl: 4 }] },
      { fecha: "2026-10-15", ctl: 40, atl: 30, pasado: [{ fecha: "2026-10-14", ctl: 41, atl: 31 }] },
      // El que entrena el triple no arrastra al grupo.
      { fecha: "2026-10-15", ctl: 120, atl: 150, pasado: [{ fecha: "2026-10-14", ctl: 119, atl: 149 }] },
    ]);
    expect(f).toEqual({ fecha: "2026-10-15", ctl: 40, atl: 30, pasado: [{ fecha: "2026-10-14", ctl: 41, atl: 31 }] });
    expect(formaDelGrupo([{ fecha: "2026-10-15", ctl: 10, atl: 20 }, { fecha: "2026-10-15", ctl: 30, atl: 40 }])).toMatchObject({ ctl: 20, atl: 30 });
    expect(formaDelGrupo([])).toBeNull();
  });

  it("lo puesto en el grupo son sus huecos: el TSS de su entreno de referencia en su día, sin fuerza ni subgrupos", () => {
    const hora = { version: 1, steps: [{ type: "interval", duration_s: 3600, target: { zone: "Z2" } }] };
    const c = cargaDeLosHuecos(
      [
        { weekStart: "2026-10-19", dia: 2, disciplina: "ciclismo", zona: "Z2", workoutId: 1, borrado: false, carreraId: null },
        // Sin estructura: su duración y su zona (1 h Z4 = IF 1,00 → 100; antes 0,88 → 77).
        { weekStart: "2026-10-19", dia: 4, disciplina: "carrera", zona: "Z4", workoutId: 2, borrado: false, carreraId: null },
        { weekStart: "2026-10-19", dia: 5, disciplina: "gimnasio", zona: null, workoutId: 3, borrado: false, carreraId: null },
        { weekStart: "2026-10-19", dia: 6, disciplina: "carrera", zona: "Z2", workoutId: 2, borrado: false, carreraId: "mundial" },
        { weekStart: "2026-10-19", dia: 7, disciplina: "natacion", zona: null, workoutId: null, borrado: false, carreraId: null },
      ],
      new Map([
        [1, { estructura: hora, duracionS: 3600, zona: "Z2" }],
        [2, { estructura: null, duracionS: 3600, zona: "Z3" }],
        [3, { estructura: null, duracionS: 1800, zona: null }],
      ]),
    );
    // IF = centro de la banda de su zona en su deporte (21-oct-2026, ifDeLaZona):
    // 1 h bici Z2 = 0,755² → 57 (antes 0,70 → 49).
    expect(c.porDia["2026-10-20"]).toBeCloseTo(57, 0);
    expect(c.porDia["2026-10-22"]).toBe(100);
    expect(c.porDia["2026-10-23"]).toBeUndefined();
    expect(c.porDia["2026-10-24"]).toBeUndefined();
    // El nado sin entreno de referencia: «sin TSS», no cero.
    expect(c.porSemana["2026-10-19"]).toEqual({ conTss: 2, sinTss: 1, horas: 2 });
  });

  it("«ver como» el grupo proyecta con SU forma y sus huecos; «ver como» un atleta, con los suyos", () => {
    const borrador = { inicio: "2026-10-19", bloques: [{ clave: "b", id: null, semanas: 4, objetivo: null, horas_semana: 8, fase_sugerida: null, tipos: {}, patron: null }] };
    const grupo = {
      horas: 8,
      ciclo: null,
      forma: { fecha: "2026-10-15", ctl: 40, atl: 30 },
      colocada: { porDia: { "2026-10-20": 100 }, porSemana: { "2026-10-19": { conTss: 1, sinTss: 0, horas: 2 } } },
    };
    const comoGrupo = entradaDelMapa({ borrador: borrador as never, atleta: null, grupo, carrerasDelGrupo: [], mezclasPorBanda: { short: {}, long: {}, all: {} } });
    expect(comoGrupo.ancla).toBe(grupo.forma);
    expect(comoGrupo.carga_colocada).toBe(grupo.colocada);
    const atleta = {
      horas: 8,
      horasMaximas: null,
      ciclo: null,
      ctl: 20,
      forma: { fecha: "2026-10-15", ctl: 20, atl: 25 },
      colocada: { porDia: {}, porSemana: {} },
      modalidad: "triathlon" as const,
      edad: null,
      incluyeGimnasio: true,
      carreras: [],
    };
    const comoAtleta = entradaDelMapa({ borrador: borrador as never, atleta, grupo, carrerasDelGrupo: [], mezclasPorBanda: { short: {}, long: {}, all: {} } });
    expect(comoAtleta.ancla).toBe(atleta.forma);
    expect(comoAtleta.carga_colocada).toBe(atleta.colocada);
  });
});

describe("«2 h bici series Z4»: la duración PEDIDA cuenta igual en el mapa del mes, en el TOTAL y en «ver como»", () => {
  // El entreno de referencia dura 1 h; él pidió 2 h al ponerlo (`duracion_pedida_s` = 7200).
  const SERIES_Z4 = {
    version: 1,
    steps: [{ type: "interval", reps: 4, children: [{ type: "interval", duration_s: 480, target: { zone: "Z4" } }, { type: "rest", duration_s: 120 }] }],
  };
  const pedido = { weekStart: "2026-10-19", dia: 3, disciplina: "ciclismo", zona: "Z4", workoutId: 7, borrado: false, carreraId: null, duracionPedidaS: 7200 };
  const vista = {
    ...pedido,
    id: "h-2h",
    microcycleId: "m-1",
    orden: 0,
    hora: null,
    familyId: null,
    peldano: null,
    nivelRef: 5,
    titulo: null,
    fijado: false,
    notas: null,
    revision: 1,
    tituloVisible: "Series Z4",
    escalera: null,
    textoEscalera: null,
    duracionS: 3600,
    metros: null,
  } satisfies HuecoVista;
  /** La MISMA sesión puesta a un atleta por «Aplicar»: su `planned_duration_s` es la pedida. */
  const delAtleta = (estructura: unknown): AsignacionConCarga =>
    ({
      scheduled_date: "2026-10-21",
      planned_tss: null,
      planned_duration_s: 7200,
      session: null,
      workout: { id: 7, structure: estructura, block: { id: 7, disc_code: "ciclismo", zone_code: "Z4", target_duration_seconds: 3600, target_volume_meters: null } },
    }) as unknown as AsignacionConCarga;

  it("el mapa del mes cuenta 2 h y el TSS de la sesión del atleta con `planned_duration_s` (sin estructura: duración × zona, escala)", () => {
    const c = cargaDeLosHuecos([pedido], new Map([[7, { estructura: null, duracionS: 3600, zona: "Z4" }]]));
    expect(c.porSemana["2026-10-19"]).toEqual({ conTss: 1, sinTss: 0, horas: 2 });
    expect(c.porDia["2026-10-21"]).toBe(medidaDeCarga(delAtleta(null))!.tss);
    expect(c.porDia["2026-10-21"]).toBe(computeZoneWeightedTss(2, [{ zone_code: "Z4", target_pct: 100 }]));
    // Sin la pedida, la de su entreno de referencia: 1 h.
    const sin = cargaDeLosHuecos([{ ...pedido, duracionPedidaS: null }], new Map([[7, { estructura: null, duracionS: 3600, zona: "Z4" }]]));
    expect(sin.porSemana["2026-10-19"]?.horas).toBe(1);
  });

  it("una sesión opcional del grupo (decisión 15) no suma a lo previsto", () => {
    const c = cargaDeLosHuecos([{ ...pedido, opcional: true }], new Map([[7, { estructura: null, duracionS: 3600, zona: "Z4" }]]));
    expect(c.porSemana).toEqual({});
    expect(c.porDia).toEqual({});
  });

  it("con estructura, el mismo TSS que el camino del atleta (los dos por `tssDeTramo`) y las mismas 2 h", () => {
    const c = cargaDeLosHuecos([pedido], new Map([[7, { estructura: SERIES_Z4, duracionS: 3600, zona: "Z4" }]]));
    const atleta = medidaDeCarga(delAtleta(SERIES_Z4))!;
    expect(c.porDia["2026-10-21"]).toBe(atleta.tss);
    expect(c.porSemana["2026-10-19"]?.horas).toBe(atleta.horas);
    expect(atleta.horas).toBe(2);
  });

  it("el TOTAL de la semana y «ver como Luis» (que a su nivel recibe un entreno de 45') cuentan las mismas 2 h", () => {
    expect(totalesDeHuecos([vista]).ciclismo.duration).toBe(7200);
    const luis = totalesComoAtleta(
      [vista],
      { "h-2h": { workoutId: 8, titulo: "Series Z4 N3", texto: null, nota: null, duracionS: 2700, metros: null, enSuPlan: null } },
      new Map(),
    );
    expect(luis.ciclismo.duration).toBe(7200);
  });

  it("con la principal sola en el catálogo, el hueco suma SU RESTO con el mismo número que el atleta (una cuenta)", () => {
    const principal = "4x12' PZ4 r=4' PZ1";
    const estructura = parseWorkoutDescription(principal, "ciclismo").structure;
    const ref = { estructura, duracionS: null, zona: "Z4", principal, nivel: 10 };
    const c = cargaDeLosHuecos([pedido], new Map([[7, ref]]));
    const atleta = medidaDeCarga({
      scheduled_date: "2026-10-21",
      planned_tss: null,
      planned_duration_s: 7200,
      session: null,
      workout: {
        id: 7,
        description: principal,
        structure: estructura,
        block: { id: 7, disc_code: "ciclismo", zone_code: "Z4", level_n: 10, target_duration_seconds: null, target_volume_meters: null },
      },
    } as unknown as AsignacionConCarga)!;
    const soloLaPrincipal = tssDeTramo({ code: "ciclismo", segundos: 7200, estructura, zona: "Z4" })!;
    expect(atleta.tss).toBeGreaterThan(soloLaPrincipal);
    expect(c.porDia["2026-10-21"]).toBe(atleta.tss);
    expect(c.porSemana["2026-10-19"]?.horas).toBe(2);
    // Sin pedida, sin resto: la principal sola, igual que antes.
    const sin = cargaDeLosHuecos([{ ...pedido, duracionPedidaS: null }], new Map([[7, ref]]));
    expect(sin.porDia["2026-10-21"]).toBe(soloLaPrincipal);
  });
});
