import { describe, expect, it, vi } from "vitest";

import { guardarEnOrden, sesionesDelTrabajo, type Guardar, type Progreso, type TrabajoDeAtleta } from "./guardar-en-orden";
import { CUENTA_VACIA, type ResultadoGuardarAccion, type SesionAGuardar } from "./sesiones";

const s = (n: number): SesionAGuardar => ({ orden: n, crudo: {} });
const trabajo = (atletaId: string, nombre: string, llamadas: number[], nuevo = false): TrabajoDeAtleta => ({
  atletaId,
  nombre,
  nuevo,
  llamadas: llamadas.map((n) => Array.from({ length: n }, (_, i) => s(i + 1))),
});

const ok = (filas: number, extra: Partial<Extract<ResultadoGuardarAccion, { ok: true }>> = {}): ResultadoGuardarAccion => ({
  ok: true,
  ...CUENTA_VACIA,
  guardadas: filas,
  carga: null,
  errorDeCarga: null,
  ...extra,
});
const CARGA = { guardadas: 5, fundidas: 1, solas: 4, conTss: 3, sinTss: [{ motivo: "falta FC umbral", n: 1 }], bloqueadas: 0 };

describe("guardarEnOrden", () => {
  it("recorre atleta a atleta y trozo a trozo, y SOLO el último trozo de cada atleta pide la carga", async () => {
    const llamadas: Array<[string, string, number, boolean]> = [];
    const guardar: Guardar = async (imp, atleta, filas, ultimo) => {
      llamadas.push([imp, atleta, filas.length, ultimo]);
      return ok(filas.length, ultimo ? { carga: CARGA } : {});
    };
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])], guardar);
    expect(llamadas).toEqual([
      ["imp", "a1", 3, false],
      ["imp", "a1", 2, true],
      ["imp", "a2", 4, true],
    ]);
    expect(r.parada).toBeNull();
    expect(r.porAtleta).toMatchObject([
      { nombre: "Ana", guardadas: 5, completo: true, carga: CARGA },
      { nombre: "Bea", guardadas: 4, completo: true, carga: CARGA },
    ]);
  });

  it("suma lo que cuenta el servidor: guardadas, ya estaban y descartadas", async () => {
    const guardar: Guardar = vi.fn(async () => ok(3, { guardadas: 2, yaEstaban: 1, descartadas: 0 }));
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [3, 3])], guardar);
    expect(r.porAtleta[0]).toMatchObject({ guardadas: 4, yaEstaban: 2 });
  });

  it("suma los días planificados y UNE las temporadas del corpus entre trozos (la misma temporada en dos trozos es una)", async () => {
    let n = 0;
    const guardar: Guardar = async (_i, _a, f) =>
      ++n === 1
        ? ok(f.length, { planificadas: 3, planificadasYaEstaban: 1, temporadas: ["2024-07-01", "2025-07-01"] })
        : ok(f.length, { planificadas: 2, temporadas: ["2025-07-01"] });
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [3, 3])], guardar);
    expect(r.porAtleta[0]).toMatchObject({ planificadas: 5, planificadasYaEstaban: 1, temporadas: ["2024-07-01", "2025-07-01"] });
  });

  it("avisa del progreso ANTES de cada llamada, con las sesiones ya hechas", async () => {
    const vistos: Progreso[] = [];
    await guardarEnOrden("imp", [trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])], async (_i, _a, f) => ok(f.length), {
      alProgresar: (p) => vistos.push(p),
    });
    expect(vistos.map((p) => [p.atleta, p.llamada, p.sesionesHechas, p.sesionesTotal])).toEqual([
      [1, 1, 0, 9],
      [1, 2, 3, 9],
      [2, 1, 5, 9],
    ]);
    expect(vistos[2]).toMatchObject({ nombre: "Bea", atletas: 2, llamadas: 1 });
  });

  it("si una llamada falla PARA y dice cuál: no sigue con los demás atletas", async () => {
    const guardar = vi.fn<Guardar>(async (_i, atleta, f, ultimo) =>
      atleta === "a1" && !ultimo ? ok(f.length) : { ok: false, error: "La RLS no me deja.", ...CUENTA_VACIA, guardadas: 1 },
    );
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])], guardar);
    expect(guardar).toHaveBeenCalledTimes(2);
    expect(r.parada).toMatchObject({
      nombre: "Ana",
      atleta: 0,
      llamada: 1,
      error: "La RLS no me deja.",
      mensaje: "Se paró con Ana (trozo 2 de 2): La RLS no me deja.",
    });
    // Lo del trozo que falló NO se suma (se contará al reintentar); lo anterior sí.
    expect(r.porAtleta[0]).toMatchObject({ guardadas: 3, completo: false });
    expect(r.porAtleta[1]).toMatchObject({ guardadas: 0, completo: false });
  });

  it("una excepción (la red se cae) también para, y dice que no sabe si llegó a guardarse", async () => {
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [3])], async () => {
      throw new Error("fetch failed");
    });
    expect(r.parada?.error).toMatch(/fetch failed.*No sé si este trozo llegó a guardarse/);
  });

  it("REANUDAR sigue desde el trozo que falló, acumula lo anterior y reintentar no cuenta dos veces", async () => {
    const trabajos = [trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])];
    let falla = true;
    const guardar: Guardar = async (_i, atleta, f, ultimo) => {
      if (atleta === "a1" && ultimo && falla) return { ok: false, error: "timeout", ...CUENTA_VACIA };
      return ok(f.length, ultimo ? { carga: CARGA } : {});
    };
    const primera = await guardarEnOrden("imp", trabajos, guardar);
    expect(primera.parada).toMatchObject({ atleta: 0, llamada: 1 });

    falla = false;
    const llamadas: number[] = [];
    const segunda = await guardarEnOrden("imp", trabajos, async (i, a, f, u) => (llamadas.push(f.length), guardar(i, a, f, u)), {
      reanudar: { porAtleta: primera.porAtleta, atleta: primera.parada!.atleta, llamada: primera.parada!.llamada },
    });
    // Solo se manda lo que faltaba: el trozo 2 de Ana y todo Bea.
    expect(llamadas).toEqual([2, 4]);
    expect(segunda.parada).toBeNull();
    expect(segunda.porAtleta.map((r) => [r.nombre, r.guardadas, r.completo])).toEqual([
      ["Ana", 5, true],
      ["Bea", 4, true],
    ]);
  });

  it("al reanudar, el progreso arranca contando lo que ya estaba hecho", async () => {
    const trabajos = [trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])];
    const vistos: Progreso[] = [];
    await guardarEnOrden("imp", trabajos, async (_i, _a, f) => ok(f.length), {
      reanudar: { porAtleta: [], atleta: 1, llamada: 0 },
      alProgresar: (p) => vistos.push(p),
    }).catch(() => {});
    expect(vistos[0]).toMatchObject({ atleta: 2, sesionesHechas: 5, sesionesTotal: 9 });
  });

  it("sin trabajos no llama a nada; el total de sesiones", async () => {
    const guardar = vi.fn<Guardar>();
    expect(await guardarEnOrden("imp", [], guardar)).toEqual({ porAtleta: [], parada: null });
    expect(guardar).not.toHaveBeenCalled();
    expect(sesionesDelTrabajo([trabajo("a1", "Ana", [3, 2]), trabajo("a2", "Bea", [4])])).toBe(9);
  });

  it("un error de carga del servidor se conserva en el atleta (las sesiones sí se guardaron)", async () => {
    const r = await guardarEnOrden("imp", [trabajo("a1", "Ana", [2])], async (_i, _a, f) => ok(f.length, { errorDeCarga: "No pude calcular la carga." }));
    expect(r.porAtleta[0]).toMatchObject({ guardadas: 2, completo: true, carga: null, errorDeCarga: "No pude calcular la carga." });
  });
});
