import { describe, expect, it } from "vitest";

import type { CambioVisible, HuecoVista } from "@/lib/grupos/plan-del-grupo-queries";
import { diasDeLaSemanaDelGrupo, porRevisar } from "./semana-del-grupo";

function hueco(p: Partial<HuecoVista> & { id: string; dia: number }): HuecoVista {
  return {
    microcycleId: "s1",
    weekStart: "2027-01-04",
    orden: 0,
    hora: null,
    disciplina: "natacion",
    zona: "Z2",
    familyId: null,
    peldano: null,
    workoutId: null,
    nivelRef: null,
    titulo: null,
    fijado: false,
    notas: null,
    revision: 1,
    borrado: false,
    tituloVisible: "Técnica",
    escalera: null,
    textoEscalera: "peldaño 2/8",
    duracionS: null,
    metros: 3000,
    ...p,
  } as HuecoVista;
}

const cambio = (p: Partial<CambioVisible>): CambioVisible =>
  ({ athleteId: "a1", nombre: "Ana", slotId: "h1", tipo: "cambiado", conflicto: false, frase: "le cambiaste el entreno", fecha: "2027-01-04", carga: { tipo: "ninguna" }, ...p }) as CambioVisible;

describe("diasDeLaSemanaDelGrupo", () => {
  const huecos = [hueco({ id: "h1", dia: 1 }), hueco({ id: "h2", dia: 3, disciplina: "carrera", metros: null, duracionS: 3600 }), hueco({ id: "h3", dia: 3, borrado: true })];

  it("siete días con las sesiones del grupo como tarjetas de dos líneas; las borradas fuera", () => {
    const dias = diasDeLaSemanaDelGrupo({ lunes: "2027-01-04", microcycleId: "s1", huecos, recibe: null, hoy: "2027-01-06" });
    expect(dias).toHaveLength(7);
    expect(dias[0].rotulo).toBe("Lun 4");
    expect(dias[2].esHoy).toBe(true);
    expect(dias[0].sesiones[0]).toMatchObject({ titulo: "Natación", detalle: "3000 m · Z2", etiqueta: "peldaño 2/8", choca: false });
    expect(dias[2].sesiones.map((s) => s.id)).toEqual(["h2"]);
    expect(dias[2].sesiones[0].titulo).toBe("Carrera");
  });

  it("«Ver como»: lo que recibe ese atleta y lo que choca con el grupo", () => {
    const dias = diasDeLaSemanaDelGrupo({
      lunes: "2027-01-04",
      microcycleId: "s1",
      huecos,
      recibe: { h1: { workoutId: 9, titulo: "Técnica N3", texto: "peldaño 2/8 · N3", nota: null, metros: 2500, enSuPlan: null }, h2: { workoutId: null, titulo: "x", texto: null, nota: null, enSuPlan: null, noLeLlega: true } },
      cambiosDe: new Map([["h1", { tipo: "cambiado" as const, conflicto: true }]]),
      hoy: "2027-01-01",
    });
    expect(dias[0].sesiones[0]).toMatchObject({ detalle: "2500 m · Z2", etiqueta: "Choca con el grupo", choca: true, texto: "Técnica N3" });
    expect(dias[2].sesiones[0]).toMatchObject({ etiqueta: "No le llega", noLeLlega: true });
  });
});

describe("porRevisar", () => {
  it("solo los choques, por fecha y nombre", () => {
    const r = porRevisar([
      cambio({ athleteId: "a2", nombre: "Luis", fecha: "2027-01-10", conflicto: true }),
      cambio({ nombre: "Ana", fecha: "2027-01-10", conflicto: true }),
      cambio({ nombre: "Bea", fecha: "2027-01-05", conflicto: false }),
      cambio({ nombre: "Zoe", fecha: "2027-01-03", conflicto: true }),
    ]);
    expect(r.map((x) => x.nombre)).toEqual(["Zoe", "Ana", "Luis"]);
  });
});

describe("sesión opcional del grupo (decisión 15)", () => {
  it("lleva «Opcional» delante de su etiqueta; sin la marca (o sin la columna), no", () => {
    const dias = diasDeLaSemanaDelGrupo({
      lunes: "2027-01-04",
      microcycleId: "s1",
      huecos: [hueco({ id: "h1", dia: 1, opcional: true }), hueco({ id: "h2", dia: 2, opcional: false }), hueco({ id: "h3", dia: 3 })],
      recibe: null,
      hoy: "2027-01-06",
    });
    expect(dias[0].sesiones[0]).toMatchObject({ opcional: true, etiqueta: "Opcional · peldaño 2/8" });
    expect(dias[1].sesiones[0]).toMatchObject({ opcional: false, etiqueta: "peldaño 2/8" });
    expect(dias[2].sesiones[0].opcional).toBe(false);
  });
});
