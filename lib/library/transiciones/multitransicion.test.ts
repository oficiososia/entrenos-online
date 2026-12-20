import { describe, expect, it } from "vitest";

import {
  filasDeLaTransicion,
  queFaltaParaGuardar,
  tramosParaExportar,
  volumenDeLaTransicion,
  type Transicion,
} from "./multitransicion";

const TR: Transicion = {
  calentamiento: { disciplina: "ciclismo", texto: "20' Z1" },
  bricks: [
    {
      vueltas: 3,
      descansoS: 180,
      tramos: [
        { disciplina: "ciclismo", texto: "10' Z3" },
        { disciplina: "carrera", texto: "2000 Z3" },
      ],
    },
  ],
  vuelta: { disciplina: "carrera", texto: "10' Z1" },
};

describe("una transición con un brick repetido", () => {
  it("el volumen se cuenta UNA vez, con las vueltas desplegadas", () => {
    const v = volumenDeLaTransicion(TR);
    const bici = v.porDisciplina.find((d) => d.disciplina === "ciclismo")!;
    const carrera = v.porDisciplina.find((d) => d.disciplina === "carrera")!;
    expect(bici.segundos).toBe(20 * 60 + 3 * 10 * 60);
    expect(carrera.metros).toBe(3 * 2000);
    expect(carrera.segundos).toBe(10 * 60);
    expect(v.descansoS).toBe(2 * 180);
    expect(v.sinMedir).toEqual([]);
  });

  it("se guarda cada brick una vez, con sus vueltas y su descanso", () => {
    const f = filasDeLaTransicion(TR);
    expect(f.map((x) => x.segment_kind)).toEqual(["warmup", "transition", "transition", "cooldown"]);
    expect(f[1]).toMatchObject({ brick_grupo: 1, brick_vueltas: 3, brick_descanso_s: 180, duration_seconds: 600 });
    expect(f[2]).toMatchObject({ disciplina: "carrera", volume_meters: 2000 });
    expect(f[0]).toMatchObject({ brick_grupo: null, brick_vueltas: null });
  });

  it("exportar por tramos: uno por tramo seguido de la misma disciplina, con el descanso delante", () => {
    const e = tramosParaExportar(TR);
    expect(e.map((x) => x.disciplina)).toEqual(["ciclismo", "carrera", "ciclismo", "carrera", "ciclismo", "carrera"]);
    expect(e[0]!.texto).toBe("20' Z1 + 10' Z3");
    expect(e[2]!.texto).toMatch(/^3.*descanso \+ 10' Z3$/);
    expect(e[5]!.texto).toBe("2000 Z3 + 10' Z1");
    expect(e[1]!.nombre).toBe("Tramo 2 · Carrera");
  });

  it("dice lo que falta: un brick con una sola disciplina, o sin bricks", () => {
    expect(queFaltaParaGuardar(TR)).toEqual([]);
    expect(queFaltaParaGuardar({ ...TR, bricks: [] })).toEqual(["Escribe al menos un brick."]);
    const uno = { ...TR, bricks: [{ vueltas: 2, descansoS: 0, tramos: [{ disciplina: "ciclismo" as const, texto: "10' Z3" }] }] };
    expect(queFaltaParaGuardar(uno)).toEqual(["El brick 1 necesita dos disciplinas."]);
  });
});
