import { describe, expect, it } from "vitest";

import type { LoLeidoParaElMapa } from "@/lib/corpus/mapa-de-temporada";
import { borradorEnBlanco, dividirBloque, ponerCasilla, type BorradorDelMapa } from "@/lib/periodization/mapa-temporada/borrador";
import { tiposDeSemanaDelBorrador } from "@/lib/periodization/mapa-temporada/cambios-de-bloques";
import { claseDeSemana } from "@/lib/periodization/mapa-temporada/descargas";
import { borradorDesdeTrainingPeaks } from "@/lib/periodization/mapa-temporada/desde-trainingpeaks";
import { shiftIso } from "@/lib/periodization/utils";

const L0 = "2030-09-30"; // lunes
const lunes = (k: number) => shiftIso(L0, 7 * k);
const CICLO = 3;

/** Dos bloques: 3 semanas de base y 4 con su descarga (como el plan de Adarraga). */
function plan(): BorradorDelMapa {
  const r = borradorEnBlanco(L0, shiftIso(L0, 7 * 7 - 1));
  if (!r.ok) throw new Error(r.error);
  const d = dividirBloque(r.borrador, 0, 3);
  if (!d.ok) throw new Error(d.error);
  return d.borrador;
}

/** Lo leído de las semanas `ks`: horas y una serie de carrera con 6′ de Z5 y 30″ de Z7 cada miércoles. */
function leido(ks: number[], horas: number[]): LoLeidoParaElMapa {
  const out: LoLeidoParaElMapa = { semanas: [], porZona: {}, calidad: [] };
  ks.forEach((k, i) => {
    const miercoles = shiftIso(lunes(k), 2);
    out.semanas.push({ lunes: lunes(k), atleta: "G", horas: horas[i]!, sesiones: [`s${k}a`, `s${k}b`] });
    out.porZona[miercoles] = { carrera: { Z1: { segundos: 2400, sesiones: 0.82 }, Z5: { segundos: 360, sesiones: 0.12 }, Z7: { segundos: 30, sesiones: 0.06 } } };
    out.porZona[shiftIso(lunes(k), 5)] = { ciclismo: { Z1: { segundos: 7200, sesiones: 1 } } };
    out.calidad.push({ sesion: `s${k}b`, dia: miercoles, disciplina: "carrera" });
  });
  return out;
}

describe("borradorDesdeTrainingPeaks", () => {
  it("pone las horas de las semanas leídas, con su procedencia, y deja las demás", () => {
    const r = borradorDesdeTrainingPeaks(plan(), leido([0, 1, 2, 3], [8.9, 11.5, 12.8, 13.7]), CICLO);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.borrador.horas_a_mano).toEqual({ [lunes(0)]: 8.9, [lunes(1)]: 11.5, [lunes(2)]: 12.8, [lunes(3)]: 13.7 });
    const horas = r.cambios.filter((c) => c.tipo === "horas");
    expect(horas).toHaveLength(4);
    expect(horas[0]).toMatchObject({ lunes: lunes(0), antes: null, despues: 8.9, atleta: "G", sesiones: ["s0a", "s0b"] });
  });

  it("la casilla en blanco toma la zona por TIEMPO: 6′ de Z5 mandan sobre 30″ de Z7; sin calidad, en blanco", () => {
    const r = borradorDesdeTrainingPeaks(plan(), leido([0, 1, 2], [9, 10, 11]), CICLO);
    if (!r.ok) throw new Error(r.error);
    expect(r.borrador.bloques[0]!.tipos.carrera).toMatchObject({ zona_foco: "Z5", fase: null });
    expect(r.borrador.bloques[0]!.tipos.ciclismo).toBeUndefined();
    expect(r.borrador.bloques[0]!.tipos.natacion).toBeUndefined();
    const c = r.cambios.find((x) => x.tipo === "casilla")!;
    expect(c).toMatchObject({ bloque: 0, deporte: "carrera", zonas: ["Z5"], sesiones: ["s0b", "s1b", "s2b"] });
  });

  it("un bloque con menos de la mitad de sus semanas leídas no recibe casillas", () => {
    const r = borradorDesdeTrainingPeaks(plan(), leido([0, 1, 2, 3], [9, 10, 11, 12]), CICLO);
    if (!r.ok) throw new Error(r.error);
    expect(r.borrador.bloques[1]!.tipos.carrera).toBeUndefined();
  });

  it("no pisa una casilla suya, y en una en blanco con nota la conserva", () => {
    let b = plan();
    const suya = ponerCasilla(b, 0, "carrera", { fase: "base", zona_foco: "Z4" });
    if (!suya.ok) throw new Error(suya.error);
    b = suya.borrador;
    const r = borradorDesdeTrainingPeaks(b, leido([0, 1, 2], [9, 10, 11]), CICLO);
    if (!r.ok) throw new Error(r.error);
    expect(r.borrador.bloques[0]!.tipos.carrera).toMatchObject({ fase: "base", zona_foco: "Z4" });

    const conNota = ponerCasilla(plan(), 0, "carrera", { nota: "ojo rodilla" });
    if (!conNota.ok) throw new Error(conNota.error);
    const r2 = borradorDesdeTrainingPeaks(conNota.borrador, leido([0, 1, 2], [9, 10, 11]), CICLO);
    if (!r2.ok) throw new Error(r2.error);
    expect(r2.borrador.bloques[0]!.tipos.carrera).toMatchObject({ zona_foco: "Z5", nota: "ojo rodilla" });
  });

  it("una semana leída que el mapa calcula descarga pasa a carga; una descarga SIN lectura no se toca", () => {
    const b = plan();
    const tipos = tiposDeSemanaDelBorrador(b, CICLO);
    const descargas = [...tipos].filter(([, t]) => claseDeSemana(t) === "descarga").map(([l]) => l);
    expect(descargas.length).toBeGreaterThan(0);
    const k = (Date.parse(descargas[0]!) - Date.parse(L0)) / (7 * 86_400_000);

    const leyendola = borradorDesdeTrainingPeaks(b, leido([k], [12]), CICLO);
    if (!leyendola.ok) throw new Error(leyendola.error);
    expect(leyendola.borrador.semanas_a_mano).toEqual({ [descargas[0]!]: "CARGA" });
    expect(leyendola.cambios.some((c) => c.tipo === "carga" && c.lunes === descargas[0])).toBe(true);

    const sinLeerla = borradorDesdeTrainingPeaks(b, leido([0, 1], [9, 10]), CICLO);
    if (!sinLeerla.ok) throw new Error(sinLeerla.error);
    expect(sinLeerla.borrador.semanas_a_mano ?? {}).toEqual({});
    expect(claseDeSemana(tiposDeSemanaDelBorrador(sinLeerla.borrador, CICLO).get(descargas[0]!))).toBe("descarga");
  });

  it("sin nada leído dentro del plan, el mismo borrador y ningún cambio", () => {
    const b = plan();
    const r = borradorDesdeTrainingPeaks(b, leido([20], [10]), CICLO);
    if (!r.ok) throw new Error(r.error);
    expect(r.cambios).toEqual([]);
    expect(r.borrador).toBe(b);
  });

  it("dos veces seguidas no cambia nada la segunda (idempotente)", () => {
    const l = leido([0, 1, 2, 3], [8.9, 11.5, 12.8, 13.7]);
    const r = borradorDesdeTrainingPeaks(plan(), l, CICLO);
    if (!r.ok) throw new Error(r.error);
    const otra = borradorDesdeTrainingPeaks(r.borrador, l, CICLO);
    if (!otra.ok) throw new Error(otra.error);
    expect(otra.cambios).toEqual([]);
  });
});
