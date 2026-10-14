import { describe, expect, it } from "vitest";

import { ventanaDeCarrera } from "@/lib/carreras/ventana-de-carrera";
import { borradorEnBlanco } from "@/lib/periodization/mapa-temporada/borrador";
import { carreraDeReferencia, carrerasDelMapa, carrerasParaElMotor, entradaDelMapa, type ParticipacionLeida } from "./mapa-del-grupo";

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
