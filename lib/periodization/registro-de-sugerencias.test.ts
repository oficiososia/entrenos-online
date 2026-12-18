import { describe, expect, it } from "vitest";

import { agregarHistorial, cargarHistorial, registrarMostradas, type FilaDelHistorial, type SupabaseLike } from "./registro-de-sugerencias";
import { claveDeHistorial } from "./sugeridor-de-huecos";

const fila = (fase: string, familia: string | null, desenlace: string, quitada?: boolean): FilaDelHistorial => ({
  disciplina: "natacion",
  desenlace,
  entrada: { fase },
  propuesto: { familia },
  diferencia: quitada ? { quitada: true } : null,
});

describe("agregarHistorial", () => {
  it("aceptada y editada suman como puestas; descartada y quitada después como descartes; mostrada y el «Deshacer» no cuentan", () => {
    const h = agregarHistorial([
      fila("base", "fam:a", "aceptada"),
      fila("base", "fam:a", "editada"),
      fila("base", "fam:a", "descartada"),
      fila("base", "fam:a", "mostrada"),
      fila("base", "fam:a", "deshecha"),
      fila("base", "fam:b", "deshecha", true),
      fila("especifico", "fam:a", "descartada"),
      fila("base", null, "aceptada"),
    ]);
    expect(h.get(claveDeHistorial("base", "natacion", "fam:a"))).toEqual({ puestas: 2, descartadas: 1 });
    expect(h.get(claveDeHistorial("base", "natacion", "fam:b"))).toEqual({ puestas: 0, descartadas: 1 });
    // La fase separa: lo que descarta en Específico no hunde lo de Base.
    expect(h.get(claveDeHistorial("especifico", "natacion", "fam:a"))).toEqual({ puestas: 0, descartadas: 1 });
    expect(h.size).toBe(3);
  });
});

/** Un cliente cuya tabla no existe (migración sin aplicar). */
function sinTabla(): SupabaseLike {
  const error = { code: "42P01", message: 'relation "decisiones_del_entrenador" does not exist' };
  const cadena: Record<string, unknown> = {};
  for (const m of ["insert", "select", "neq", "order", "update", "eq"]) cadena[m] = () => cadena;
  cadena.range = async () => ({ data: null, error });
  (cadena as { then: unknown }).then = (ok: (v: unknown) => unknown) => ok({ data: null, error });
  return { from: () => cadena };
}

describe("sin la tabla, el registro no estorba", () => {
  it("no registra (null) y el historial sale vacío, sin lanzar", async () => {
    await expect(
      registrarMostradas(sinTabla(), [
        {
          periodization_id: "p",
          athlete_id: "a",
          microcycle_id: "m",
          fecha: "2026-10-13",
          dia_semana: 2,
          disciplina: "carrera",
          fase: "base",
          regla: "nivel",
          workout_id: 1,
          familia: "fam:x",
          copiar_de: null,
          porque: "x",
        },
      ]),
    ).resolves.toBeNull();
    await expect(cargarHistorial(sinTabla())).resolves.toEqual(new Map());
  });
});
