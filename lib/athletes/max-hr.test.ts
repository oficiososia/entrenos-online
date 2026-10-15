// ESPEJO de entrenos-atleta/lib/athlete/max-hr.test.ts — idéntico. Los tests del original, para que la copia no derive en silencio.
import { describe, it, expect } from "vitest";

import {
  estimarMaxHr,
  estimacionPrincipal,
  PARAMETROS_MAX_HR_POR_DEFECTO,
  type ActividadConPulso,
} from "./max-hr";

const HOY = new Date("2026-08-15T12:00:00");

/** Fecha a N días antes de HOY, en ISO local (sin Z: `start_date_local`). */
function haceDias(dias: number): string {
  const d = new Date(HOY.getTime() - dias * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 19);
}

function actividad(
  sportType: string,
  maxHeartrate: number | null,
  dias: number,
  movingTimeS = 3600,
): ActividadConPulso {
  return {
    sportType,
    maxHeartrate,
    startDateLocal: haceDias(dias),
    movingTimeS,
  };
}

/** N carreras con el mismo pulso, repartidas en días distintos. */
function carreras(lpm: number, cuantas: number, desdeDia = 10): ActividadConPulso[] {
  return Array.from({ length: cuantas }, (_, i) =>
    actividad("Run", lpm, desdeDia + i),
  );
}

describe("estimarMaxHr", () => {
  it("no se pronuncia sin histórico suficiente, y dice cuántas lleva", () => {
    const r = estimarMaxHr(carreras(180, 3), HOY);

    expect(r.estimaciones).toHaveLength(0);
    const motivo = r.sinEstimacion.find((s) => s.disciplina === "carrera");
    expect(motivo?.motivo).toBe("pocas_actividades");
    // La cuenta se devuelve para poder decir «3 de las 8 que hacen falta».
    expect(motivo?.actividadesConsideradas).toBe(3);
  });

  it("con histórico suficiente estima y enseña de dónde sale", () => {
    const r = estimarMaxHr(carreras(180, 10), HOY);

    const carrera = r.estimaciones.find((e) => e.disciplina === "carrera");
    expect(carrera?.lpm).toBe(180);
    expect(carrera?.actividadesConsideradas).toBe(10);
    // El respaldo son las 3 más altas — la última es la cifra elegida.
    expect(carrera?.respaldo).toHaveLength(
      PARAMETROS_MAX_HR_POR_DEFECTO.ordinalRobusto,
    );
    expect(carrera?.respaldo.at(-1)?.lpm).toBe(180);
  });

  /**
   * EL TEST QUE JUSTIFICA EL MÓDULO. Una correa fría que engancha la cadencia
   * mete un 214 plausible entre pulsos de 175. Tomar el pico daría un techo 39
   * lpm alto y TODAS las zonas por %HRmax saldrían pasadas de vueltas.
   */
  it("una lectura mala aislada NO se convierte en el techo", () => {
    const r = estimarMaxHr(
      [...carreras(175, 10), actividad("Run", 214, 5)],
      HOY,
    );

    const carrera = r.estimaciones.find((e) => e.disciplina === "carrera");
    expect(carrera?.lpm).toBe(175);
    // Y se dice que se ha descartado un salto: no se esconde la decisión.
    expect(carrera?.saltoDescartado).toBe(39);
  });

  it("dos lecturas malas seguidas tampoco lo mueven", () => {
    const r = estimarMaxHr(
      [...carreras(175, 10), actividad("Run", 214, 5), actividad("Run", 209, 4)],
      HOY,
    );

    expect(
      r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm,
    ).toBe(175);
  });

  it("pero una subida REAL y sostenida sí sube el techo", () => {
    // Tres sesiones a 188 no son un artefacto: son un techo nuevo.
    const r = estimarMaxHr([...carreras(175, 10), ...carreras(188, 3, 2)], HOY);

    expect(
      r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm,
    ).toBe(188);
  });

  it("descarta lo imposible y lo CUENTA (un sensor roto es información)", () => {
    const r = estimarMaxHr(
      [
        ...carreras(175, 10),
        actividad("Run", 240, 3),
        actividad("Run", 255, 2),
      ],
      HOY,
    );

    const carrera = r.estimaciones.find((e) => e.disciplina === "carrera");
    expect(carrera?.lpm).toBe(175);
    expect(carrera?.descartadasPorArtefacto).toBe(2);
    // Y no contaminan el recuento de sesiones válidas.
    expect(carrera?.actividadesConsideradas).toBe(10);
  });

  it("separa carrera de ciclismo: el techo en bici va por debajo", () => {
    const r = estimarMaxHr(
      [
        ...carreras(185, 10),
        ...Array.from({ length: 10 }, (_, i) =>
          actividad("Ride", 172, 10 + i),
        ),
      ],
      HOY,
    );

    expect(r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm).toBe(185);
    expect(r.estimaciones.find((e) => e.disciplina === "ciclismo")?.lpm).toBe(172);
  });

  it("los tipos de Strava de la misma familia cuentan juntos", () => {
    // TrailRun y VirtualRun son carrera; GravelRide y MTB son ciclismo.
    const r = estimarMaxHr(
      [
        ...carreras(180, 5),
        actividad("TrailRun", 180, 20),
        actividad("TrailRun", 180, 21),
        actividad("VirtualRun", 180, 22),
        actividad("VirtualRun", 180, 23),
        actividad("VirtualRun", 180, 24),
      ],
      HOY,
    );

    expect(
      r.estimaciones.find((e) => e.disciplina === "carrera")
        ?.actividadesConsideradas,
    ).toBe(10);
  });

  it("ignora lo que cae fuera de la ventana", () => {
    // 10 válidas dentro + un pico de hace 2 años que ya no representa nada.
    const r = estimarMaxHr(
      [...carreras(175, 10), ...carreras(200, 3, 700)],
      HOY,
    );

    expect(
      r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm,
    ).toBe(175);
  });

  it("ignora sesiones demasiado cortas", () => {
    const r = estimarMaxHr(
      [
        ...carreras(175, 10),
        actividad("Run", 199, 3, 120),
        actividad("Run", 198, 2, 60),
        actividad("Run", 197, 1, 300),
      ],
      HOY,
    );

    expect(
      r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm,
    ).toBe(175);
  });

  it("natación se excluye por el SENSOR, y se dice", () => {
    const r = estimarMaxHr(
      Array.from({ length: 20 }, (_, i) => actividad("Swim", 170, 10 + i)),
      HOY,
    );

    expect(r.estimaciones).toHaveLength(0);
    expect(
      r.sinEstimacion.find((s) => s.disciplina === "natacion")?.motivo,
    ).toBe("sensor_no_fiable");
  });

  it("no da explicaciones de una disciplina que el atleta no practica", () => {
    const r = estimarMaxHr(carreras(180, 10), HOY);

    // Nunca nada, nunca monta: no hay por qué mencionárselo.
    expect(r.sinEstimacion.find((s) => s.disciplina === "natacion")).toBeUndefined();
    expect(r.sinEstimacion.find((s) => s.disciplina === "ciclismo")).toBeUndefined();
  });

  it("una actividad sin pulso no cuenta como actividad con pulso", () => {
    const r = estimarMaxHr(
      [...carreras(175, 5), ...Array.from({ length: 10 }, (_, i) =>
        actividad("Run", null, 30 + i),
      )],
      HOY,
    );

    const motivo = r.sinEstimacion.find((s) => s.disciplina === "carrera");
    expect(motivo?.motivo).toBe("pocas_actividades");
    expect(motivo?.actividadesConsideradas).toBe(5);
  });

  it("los parámetros son de doctrina: se pueden recalibrar", () => {
    // El entrenador decide que con 3 sesiones y el pico absoluto le vale.
    const r = estimarMaxHr(carreras(180, 3), HOY, {
      ...PARAMETROS_MAX_HR_POR_DEFECTO,
      minimoActividades: 3,
      ordinalRobusto: 1,
    });

    expect(r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm).toBe(180);
  });

  it("aguanta fechas basura sin reventar", () => {
    const r = estimarMaxHr(
      [
        ...carreras(175, 10),
        { sportType: "Run", maxHeartrate: 250, startDateLocal: "no-es-fecha", movingTimeS: 3600 },
      ],
      HOY,
    );

    expect(r.estimaciones.find((e) => e.disciplina === "carrera")?.lpm).toBe(175);
  });
});

describe("estimacionPrincipal", () => {
  it("prefiere carrera: es donde aparece el techo real", () => {
    const r = estimarMaxHr(
      [
        ...carreras(185, 10),
        ...Array.from({ length: 10 }, (_, i) => actividad("Ride", 172, 10 + i)),
      ],
      HOY,
    );

    expect(estimacionPrincipal(r)?.disciplina).toBe("carrera");
    expect(estimacionPrincipal(r)?.lpm).toBe(185);
  });

  it("cae a ciclismo si el atleta solo monta", () => {
    const r = estimarMaxHr(
      Array.from({ length: 10 }, (_, i) => actividad("Ride", 172, 10 + i)),
      HOY,
    );

    expect(estimacionPrincipal(r)?.disciplina).toBe("ciclismo");
  });

  it("devuelve null antes que un número de relleno", () => {
    expect(estimacionPrincipal(estimarMaxHr([], HOY))).toBeNull();
  });
});
