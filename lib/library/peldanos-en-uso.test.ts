/**
 * `usosDeLaPieza` y `peldanosEnUso` (`peldanos-en-uso.ts`): qué columnas miran
 * y cómo cuentan. El doble apunta los filtros y contesta lo que se le diga.
 */
import { describe, expect, it } from "vitest";

import { noSeDeshaceEnUso, peldanosEnUso, usosDeLaPieza } from "./peldanos-en-uso";

const PIEZA = "50000000-0000-4000-8000-000000000001";

function doble(respuestas: Record<string, unknown[]>) {
  const vistas: Array<{ tabla: string; filtros: string[] }> = [];
  return {
    vistas,
    client: {
      from(tabla: string) {
        const filtros: string[] = [];
        vistas.push({ tabla, filtros });
        const api: Record<string, unknown> = {
          select: () => api,
          or: (x: string) => (filtros.push(`or(${x})`), api),
          neq: (c: string, v: unknown) => (filtros.push(`${c}<>${String(v)}`), api),
          in: (c: string, v: unknown[]) => (filtros.push(`${c} in ${v.join(",")}`), api),
          is: (c: string, v: unknown) => (filtros.push(`${c} is ${String(v)}`), api),
          eq: (c: string, v: unknown) => (filtros.push(`${c}=${String(v)}`), api),
          limit: () => api,
          then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: respuestas[tabla] ?? [], error: null }).then(ok),
        };
        return api;
      },
    } as never,
  };
}

describe("usosDeLaPieza", () => {
  it("mira las tres columnas de las sesiones y las dos de los niveles, sin contar el bloque que se deshace", async () => {
    const { client, vistas } = doble({
      workout_assignments: [{ id: "a" }, { id: "b" }],
      workout_blocks: [{ id: 9 }],
      peldano_suaves: [{ workout_id: 70 }],
    });
    expect(await usosDeLaPieza(client, PIEZA, { exceptoBloque: 7 })).toEqual({
      ok: true,
      asignaciones: 2,
      bloques: 1,
      peldanos: 1,
      total: 4,
    });
    const de = (t: string) => vistas.find((v) => v.tabla === t)!.filtros;
    expect(de("workout_assignments")).toEqual([
      `or(session_id.eq.${PIEZA},override_warmup_session_id.eq.${PIEZA},override_cooldown_session_id.eq.${PIEZA})`,
    ]);
    expect(de("workout_blocks")).toEqual([`or(default_warmup_session_id.eq.${PIEZA},default_cooldown_session_id.eq.${PIEZA})`, "id<>7"]);
    // M16: un suave entre bloques que lleva otro peldaño también es un uso.
    expect(de("peldano_suaves")).toEqual([`session_id=${PIEZA}`]);
  });

  it("un id que no es uuid no llega al filtro", async () => {
    const { client, vistas } = doble({});
    expect((await usosDeLaPieza(client, "x,owner_user_id.is.null")).ok).toBe(false);
    expect(vistas).toHaveLength(0);
  });
});

describe("peldanosEnUso", () => {
  it("cuenta cada referencia: sesiones de atleta y huecos vivos de grupo", async () => {
    const { client } = doble({ workout_assignments: [{ workout_id: 70 }, { workout_id: 70 }], group_plan_slots: [{ workout_id: 70 }] });
    const r = await peldanosEnUso(client, [70, 71]);
    expect(r.ok && [...r.data]).toEqual([70]);
    expect(r.ok && r.veces.get(70)).toBe(3);
    expect(noSeDeshaceEnUso(3)).toBe("Está en el plan de tus atletas (3 sesiones): no lo deshago.");
    expect(noSeDeshaceEnUso(1)).toBe("Está en el plan de tus atletas (1 sesión): no lo deshago.");
  });
});
