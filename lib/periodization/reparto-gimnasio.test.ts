import { describe, it, expect } from "vitest";

import {
  acumularCesiones,
  cesionesGimnasioVacias,
  hayCesiones,
  repartirSemana,
  sesionesSuavesEstimadas,
  type CodigoCesion,
} from "@/lib/periodization/reparto-gimnasio";
import {
  MAX_DIAS_ENTRENO_SEMANA,
  RECORTE_HORAS_MAX,
  RECORTE_HORAS_MIN,
  minimoDeGymPorSemana,
  respetaDiasDeDescanso,
  sesionesDeGymPorSemana,
} from "@/lib/periodization/doctrina-gimnasio";
import {
  topeSesionesDurasPorAgenda,
  type Discipline,
  type PlanPhase,
} from "@/lib/periodization/discipline-volume";

type Sesiones = Record<Discipline, number>;

const total = (s: Sesiones) => s.natacion + s.ciclismo + s.carrera;
const codigos = (c: { codigo: CodigoCesion }[]) => c.map((x) => x.codigo);

/** Entrada por defecto: la del CASO MEDIDO, para variar un eje cada vez. */
function entrada(over: Partial<Parameters<typeof repartirSemana>[0]> = {}) {
  const sesionesResistencia: Sesiones = over.sesionesResistencia ?? {
    natacion: 4,
    ciclismo: 3,
    carrera: 3,
  };
  return {
    sesionesResistencia,
    gymPedido: 3,
    gymMinimo: 1,
    diasDisponibles: 5,
    maxPorDia: 2,
    sesionesCompartibles: sesionesSuavesEstimadas(
      total(sesionesResistencia),
      topeSesionesDurasPorAgenda(5, 2),
    ),
    ...over,
  };
}

// ---------------------------------------------------------------------------
// EL CASO MEDIDO POR EL ENTRENADOR
// ---------------------------------------------------------------------------

describe("EL CASO MEDIDO: 5 días · base · 10 resistencia + 3 gym = 13 sobre capacidad 10", () => {
  const reparto = repartirSemana(entrada());

  it("la capacidad de partida se desborda en 3 (el número que él midió)", () => {
    expect(total(entrada().sesionesResistencia)).toBe(10);
    expect(5 * 2).toBe(10); // capacidad
    expect(10 + 3 - 10).toBe(3); // desborde
  });

  it("se resuelve SIN bajar la frecuencia de resistencia — las 10 sesiones siguen ahí", () => {
    expect(total(reparto.sesionesResistencia)).toBe(10);
    expect(reparto.sesionesResistencia).toEqual(entrada().sesionesResistencia);
    expect(codigos(reparto.cesiones)).not.toContain("frecuencia_recortada");
  });

  it("tampoco se recortan las HORAS: el paso (c) solo acompaña a la bajada de frecuencia", () => {
    expect(reparto.factorHoras).toBe(1);
    expect(codigos(reparto.cesiones)).not.toContain("volumen_recortado");
  });

  it("tampoco se recorta el gimnasio: las 3 sesiones se mantienen", () => {
    expect(reparto.gym).toBe(3);
    expect(codigos(reparto.cesiones)).not.toContain("gym_recortado");
  });

  it("lo único que cede es el paso (a): las 3 sesiones de fuerza comparten día", () => {
    expect(codigos(reparto.cesiones)).toEqual(["gym_comparte_dia"]);
    expect(reparto.gymQueComparteDia).toBe(3);
    expect(reparto.gymQueOcupaHueco).toBe(0);
  });

  it("y cabe en los 5 días declarados: no se inventa un sexto", () => {
    expect(reparto.diasNecesarios).toBe(5);
    expect(reparto.diasNecesarios).toBeLessThanOrEqual(5);
    expect(respetaDiasDeDescanso(reparto.diasNecesarios)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// EL ORDEN DE CESIÓN, ESCALÓN A ESCALÓN
// ---------------------------------------------------------------------------

describe("orden de cesión — (a) compartir antes que nada", () => {
  it("con la agenda HOLGADA no se comparte nada: cada sesión de fuerza tiene su día", () => {
    const r = repartirSemana(
      entrada({ sesionesResistencia: { natacion: 2, ciclismo: 2, carrera: 2 }, diasDisponibles: 7 }),
    );
    expect(r.cesiones).toEqual([]);
    expect(r.gymQueComparteDia).toBe(0);
    expect(r.gymQueOcupaHueco).toBe(3);
    expect(r.gym).toBe(3);
    expect(r.factorHoras).toBe(1);
  });

  it("se comparte SOLO lo necesario, no todo el gimnasio", () => {
    // 5 días → capacidad 10; 8 resistencia + 3 gym = 11 → falta 1 hueco.
    const r = repartirSemana(
      entrada({ sesionesResistencia: { natacion: 3, ciclismo: 3, carrera: 2 }, gymPedido: 3 }),
    );
    expect(r.gymQueComparteDia).toBe(1);
    expect(r.gymQueOcupaHueco).toBe(2);
    expect(total(r.sesionesResistencia)).toBe(8);
  });

  it("no se comparte más veces que días hay (≤1 sesión de fuerza por día)", () => {
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 2, ciclismo: 1, carrera: 1 },
        diasDisponibles: 2,
        gymPedido: 3,
        sesionesCompartibles: 4,
      }),
    );
    expect(r.gymQueComparteDia).toBeLessThanOrEqual(2);
  });

  it("sin sesiones SUAVES con las que emparejar, no se comparte: se pasa al paso (b)", () => {
    const r = repartirSemana(entrada({ sesionesCompartibles: 0 }));
    expect(r.gymQueComparteDia).toBe(0);
    expect(codigos(r.cesiones)).not.toContain("gym_comparte_dia");
    expect(codigos(r.cesiones)).toContain("gym_recortado");
  });

  it("en TAPER (maxPorDia = 1) NO se comparte día: la semana de afilar no multiplica sesiones", () => {
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 2, ciclismo: 2, carrera: 2 },
        diasDisponibles: 5,
        maxPorDia: 1,
        gymPedido: 1,
        sesionesCompartibles: 6,
      }),
    );
    expect(r.gymQueComparteDia).toBe(0);
    expect(codigos(r.cesiones)).not.toContain("gym_comparte_dia");
  });
});

describe("orden de cesión — (b) recortar el gimnasio antes que la resistencia", () => {
  it("cuando compartir no basta, cede el GIMNASIO y la resistencia queda intacta", () => {
    // 5 días → capacidad 10; 10 resistencia + 3 gym, pero solo 1 suave.
    const r = repartirSemana(entrada({ sesionesCompartibles: 1 }));
    expect(codigos(r.cesiones)).toEqual(["gym_comparte_dia", "gym_recortado"]);
    expect(r.gymQueComparteDia).toBe(1);
    expect(r.gym).toBe(1); // 3 → 1 (el suelo de la fase)
    expect(total(r.sesionesResistencia)).toBe(10); // intacta
    expect(r.factorHoras).toBe(1);
  });

  it("NUNCA baja del suelo de la fase mientras quede resistencia que ceder", () => {
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 5, ciclismo: 5, carrera: 4 },
        sesionesCompartibles: 0,
        gymMinimo: 1,
      }),
    );
    expect(r.gym).toBe(1);
    expect(codigos(r.cesiones)).toContain("frecuencia_recortada");
  });

  it("recortar gimnasio que YA comparte día no libera nada, así que no se recorta", () => {
    // Todo el gimnasio comparte → el déficit ya está a 0 → nada más que ceder.
    const r = repartirSemana(entrada());
    expect(r.gym).toBe(3);
    expect(codigos(r.cesiones)).not.toContain("gym_recortado");
  });
});

describe("orden de cesión — (c) y (d): horas antes que frecuencia, y las dos con aviso", () => {
  const r = repartirSemana(
    entrada({
      sesionesResistencia: { natacion: 5, ciclismo: 5, carrera: 4 },
      diasDisponibles: 5,
      gymPedido: 3,
      sesionesCompartibles: 0,
    }),
  );

  it("el recorte de HORAS se anuncia ANTES que el de frecuencia (el orden del entrenador)", () => {
    const cs = codigos(r.cesiones);
    expect(cs).toContain("volumen_recortado");
    expect(cs).toContain("frecuencia_recortada");
    expect(cs.indexOf("volumen_recortado")).toBeLessThan(cs.indexOf("frecuencia_recortada"));
  });

  it("el gimnasio se recortó ANTES de tocar la resistencia", () => {
    const cs = codigos(r.cesiones);
    expect(cs.indexOf("gym_recortado")).toBeLessThan(cs.indexOf("frecuencia_recortada"));
  });

  it("el recorte de horas cae en la banda 10-20% que él fijó", () => {
    expect(r.factorHoras).toBeGreaterThanOrEqual(1 - RECORTE_HORAS_MAX);
    expect(r.factorHoras).toBeLessThanOrEqual(1 - RECORTE_HORAS_MIN);
  });

  it("y el resultado sigue cabiendo en los días declarados", () => {
    expect(r.diasNecesarios).toBeLessThanOrEqual(5);
  });
});

// ---------------------------------------------------------------------------
// LOS PROHIBIDOS — barrido sobre todo el espacio de entradas realistas
// ---------------------------------------------------------------------------

describe("los PROHIBIDOS no ocurren NUNCA (barrido exhaustivo)", () => {
  const FASES: PlanPhase[] = ["base", "build", "peak", "taper", "maintenance", "transition"];
  const HORAS = [null, 3, 5, 7, 10, 14, 20];
  const DIAS = [1, 2, 3, 4, 5, 6, 7];
  const TIPOS = [null, "CARGA", "IMPACTO", "REC"];
  const PERFILES: Sesiones[] = [
    { natacion: 0, ciclismo: 0, carrera: 3 },
    { natacion: 2, ciclismo: 2, carrera: 2 },
    { natacion: 3, ciclismo: 3, carrera: 3 },
    { natacion: 4, ciclismo: 3, carrera: 3 },
    { natacion: 4, ciclismo: 4, carrera: 4 },
    { natacion: 5, ciclismo: 5, carrera: 5 },
  ];

  /** Todas las combinaciones, repartidas como lo hace la siembra real. */
  function* casos() {
    for (const fase of FASES) {
      for (const horas of HORAS) {
        for (const dias of DIAS) {
          for (const tipo of TIPOS) {
            for (const perfil of PERFILES) {
              const gymInput = {
                horasSemanales: horas,
                fase,
                incluyeGym: true,
                tipoMicrociclo: tipo,
              };
              const maxPorDia = fase === "taper" ? 1 : 2;
              const nLargos = perfil.natacion > 0 ? 2 : 1;
              yield {
                fase,
                dias,
                perfil,
                input: {
                  sesionesResistencia: perfil,
                  gymPedido: sesionesDeGymPorSemana(gymInput),
                  gymMinimo: minimoDeGymPorSemana(gymInput),
                  diasDisponibles: dias,
                  maxPorDia,
                  sesionesCompartibles: sesionesSuavesEstimadas(
                    total(perfil),
                    topeSesionesDurasPorAgenda(dias, nLargos),
                  ),
                },
              };
            }
          }
        }
      }
    }
  }

  it("ningún reparto necesita MÁS días de los que el atleta declaró", () => {
    for (const c of casos()) {
      const r = repartirSemana(c.input);
      expect(
        r.diasNecesarios,
        `fase=${c.fase} dias=${c.dias} perfil=${JSON.stringify(c.perfil)}`,
      ).toBeLessThanOrEqual(c.dias);
    }
  });

  it("con ≤5 días declarados, ningún reparto produce 6 días ni <2 de descanso", () => {
    for (const c of casos()) {
      if (c.dias > MAX_DIAS_ENTRENO_SEMANA) continue; // el atleta declaró 6-7: es su vida, no del motor
      const r = repartirSemana(c.input);
      expect(r.diasNecesarios).toBeLessThanOrEqual(MAX_DIAS_ENTRENO_SEMANA);
      expect(respetaDiasDeDescanso(r.diasNecesarios)).toBe(true);
    }
  });

  it("la frecuencia NUNCA baja sin que las horas se recorten con ella (nada se alarga en silencio)", () => {
    for (const c of casos()) {
      const r = repartirSemana(c.input);
      const bajoFrecuencia = codigos(r.cesiones).includes("frecuencia_recortada");
      expect(bajoFrecuencia ? r.factorHoras < 1 : r.factorHoras === 1).toBe(true);
      expect(bajoFrecuencia).toBe(codigos(r.cesiones).includes("volumen_recortado"));
    }
  });

  it("el reparto nunca SUBE nada: ni sesiones, ni gimnasio, ni horas", () => {
    for (const c of casos()) {
      const r = repartirSemana(c.input);
      expect(total(r.sesionesResistencia)).toBeLessThanOrEqual(total(c.perfil));
      expect(r.gym).toBeLessThanOrEqual(c.input.gymPedido);
      expect(r.factorHoras).toBeLessThanOrEqual(1);
      for (const d of ["natacion", "ciclismo", "carrera"] as Discipline[]) {
        expect(r.sesionesResistencia[d]).toBeLessThanOrEqual(c.perfil[d]);
      }
    }
  });

  it("el gimnasio nunca se queda con TODOS los huecos si hay resistencia que colocar", () => {
    for (const c of casos()) {
      if (total(c.perfil) === 0) continue;
      const r = repartirSemana(c.input);
      const capacidad = c.dias * c.input.maxPorDia;
      expect(r.gymQueOcupaHueco).toBeLessThanOrEqual(Math.max(0, capacidad - 1));
    }
  });

  it("las cesiones siempre salen en el orden de la doctrina", () => {
    const ORDEN: CodigoCesion[] = [
      "gym_comparte_dia",
      "gym_recortado",
      "volumen_recortado",
      "frecuencia_recortada",
    ];
    for (const c of casos()) {
      const cs = codigos(repartirSemana(c.input).cesiones);
      const indices = cs.map((x) => ORDEN.indexOf(x));
      for (let i = 1; i < indices.length; i += 1) {
        expect(indices[i]!).toBeGreaterThan(indices[i - 1]!);
      }
    }
  });

  it("es determinista: la misma entrada da la misma salida", () => {
    for (const c of casos()) {
      expect(repartirSemana(c.input)).toEqual(repartirSemana(c.input));
    }
  });
});

// ---------------------------------------------------------------------------
// CADA AVISO PUEDE NO DISPARARSE
// ---------------------------------------------------------------------------

describe("cada cesión PUEDE no ocurrir (ningún aviso salta siempre)", () => {
  const holgado = repartirSemana(
    entrada({ sesionesResistencia: { natacion: 2, ciclismo: 2, carrera: 2 }, diasDisponibles: 7 }),
  );

  it("un plan holgado no cede NADA — los cuatro avisos quedan mudos", () => {
    expect(holgado.cesiones).toEqual([]);
    const acc = acumularCesiones(cesionesGimnasioVacias(), holgado.cesiones);
    expect(hayCesiones(acc)).toBe(false);
  });

  it("sin gimnasio (includes_gym = false) no hay ninguna cesión de gimnasio", () => {
    const r = repartirSemana(entrada({ gymPedido: 0, gymMinimo: 0 }));
    expect(codigos(r.cesiones)).not.toContain("gym_comparte_dia");
    expect(codigos(r.cesiones)).not.toContain("gym_recortado");
    expect(r.gym).toBe(0);
  });

  it("cada uno de los cuatro códigos existe en ALGÚN caso (no son código muerto)", () => {
    const vistos = new Set<CodigoCesion>();
    for (const input of [
      entrada(), // (a)
      entrada({ sesionesCompartibles: 1 }), // (a)+(b)
      entrada({
        sesionesResistencia: { natacion: 5, ciclismo: 5, carrera: 4 },
        sesionesCompartibles: 0,
      }), // (b)+(c)+(d)
    ]) {
      for (const c of repartirSemana(input).cesiones) vistos.add(c.codigo);
    }
    expect([...vistos].sort()).toEqual([
      "frecuencia_recortada",
      "gym_comparte_dia",
      "gym_recortado",
      "volumen_recortado",
    ]);
  });
});

// ---------------------------------------------------------------------------
// AGREGADO Y ESTIMACIÓN DE SUAVES
// ---------------------------------------------------------------------------

describe("sesionesSuavesEstimadas — cota inferior derivada del techo de duras", () => {
  it("total − tope de duras, nunca negativo", () => {
    expect(sesionesSuavesEstimadas(10, topeSesionesDurasPorAgenda(5, 2))).toBe(7);
    expect(sesionesSuavesEstimadas(3, topeSesionesDurasPorAgenda(7, 2))).toBe(0);
    expect(sesionesSuavesEstimadas(0, 5)).toBe(0);
    expect(sesionesSuavesEstimadas(-3, 5)).toBe(0);
  });

  it("comparte el MISMO techo de duras que el reparto de zonas de la foto", () => {
    expect(topeSesionesDurasPorAgenda(5, 2)).toBe(3);
    expect(topeSesionesDurasPorAgenda(3, 2)).toBe(1);
    expect(topeSesionesDurasPorAgenda(2, 2)).toBe(1); // mínimo 1
    expect(topeSesionesDurasPorAgenda(7, 0)).toBe(7);
  });
});

describe("acumularCesiones — el agregado de todo el plan", () => {
  it("suma semanas y sesiones, y se queda con los máximos de los porcentajes", () => {
    const acc = cesionesGimnasioVacias();
    acumularCesiones(acc, [{ codigo: "gym_comparte_dia", sesionesCompartidas: 3 }]);
    acumularCesiones(acc, [{ codigo: "gym_comparte_dia", sesionesCompartidas: 2 }]);
    acumularCesiones(acc, [{ codigo: "gym_recortado", de: 3, a: 1 }]);
    acumularCesiones(acc, [
      { codigo: "volumen_recortado", recortePct: 10, crecimientoSesionPct: 0 },
      { codigo: "frecuencia_recortada", de: 10, a: 9 },
    ]);
    acumularCesiones(acc, [
      { codigo: "volumen_recortado", recortePct: 20, crecimientoSesionPct: 14.3 },
      { codigo: "frecuencia_recortada", de: 10, a: 7 },
    ]);

    expect(acc.semanasComparteDia).toBe(2);
    expect(acc.sesionesCompartidas).toBe(5);
    expect(acc.semanasGymRecortado).toBe(1);
    expect(acc.sesionesGymRecortadas).toBe(2);
    expect(acc.semanasVolumenRecortado).toBe(2);
    expect(acc.recorteHorasPctMax).toBe(20);
    expect(acc.crecimientoSesionPctMax).toBe(14.3);
    expect(acc.semanasFrecuenciaRecortada).toBe(2);
    expect(acc.sesionesResistenciaPerdidas).toBe(4);
    expect(hayCesiones(acc)).toBe(true);
  });

  it("el acumulador vacío no tiene cesiones", () => {
    expect(hayCesiones(cesionesGimnasioVacias())).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// J3 · «EL PLAN NO RESPIRA» — el techo de doctrina por fin CABLEADO al reparto
// ---------------------------------------------------------------------------

describe("J3 · el plan respira: los días declarados son un TECHO ofrecido, no una cuota", () => {
  it("7 días declarados y semana cargada → el reparto planifica sobre 5 (capacidad 10), nunca sobre 7", () => {
    // Pre-fix esto salía diasNecesarios=7: capacidad 7×2=14 tragaba las 14
    // sesiones + compartía el gym, y el plan ocupaba la semana entera.
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 5, ciclismo: 5, carrera: 4 },
        diasDisponibles: 7,
        gymPedido: 3,
      }),
    );
    expect(r.diasNecesarios).toBeLessThanOrEqual(MAX_DIAS_ENTRENO_SEMANA);
    expect(respetaDiasDeDescanso(r.diasNecesarios)).toBe(true);
    // La capacidad real es 5×2=10: la resistencia que sobrevive + el gym que
    // ocupa hueco caben ahí, no en los 14 huecos de la semana entera.
    expect(total(r.sesionesResistencia) + r.gymQueOcupaHueco).toBeLessThanOrEqual(10);
  });

  it("6 días declarados → mismo techo de 5", () => {
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 4, ciclismo: 4, carrera: 4 },
        diasDisponibles: 6,
      }),
    );
    expect(r.diasNecesarios).toBeLessThanOrEqual(MAX_DIAS_ENTRENO_SEMANA);
    expect(respetaDiasDeDescanso(r.diasNecesarios)).toBe(true);
  });

  it("4 días declarados → SIN CAMBIO: ya respiraba y el techo no toca nada", () => {
    const r = repartirSemana(
      entrada({
        sesionesResistencia: { natacion: 2, ciclismo: 2, carrera: 2 },
        diasDisponibles: 4,
        gymPedido: 2,
      }),
    );
    // 6 resistencia + 2 gym = capacidad exacta 4×2=8: nada cede, nada avisa.
    expect(r.cesiones).toEqual([]);
    expect(total(r.sesionesResistencia)).toBe(6);
    expect(r.gym).toBe(2);
    expect(r.diasNecesarios).toBe(4);
  });

  it("BARRIDO sin excepciones: con 6 Y 7 declarados el invariante también se cumple (antes se saltaba)", () => {
    // El barrido histórico hacía `if (c.dias > MAX) continue` — «es su vida, no
    // del motor». J3 lo desmiente: disponible ≠ cuota. Ahora la propiedad vale
    // para TODOS los días declarados.
    const PERFILES: Sesiones[] = [
      { natacion: 0, ciclismo: 0, carrera: 3 },
      { natacion: 3, ciclismo: 3, carrera: 3 },
      { natacion: 4, ciclismo: 3, carrera: 3 },
      { natacion: 5, ciclismo: 5, carrera: 5 },
    ];
    for (const dias of [6, 7]) {
      for (const perfil of PERFILES) {
        for (const maxPorDia of [1, 2]) {
          const r = repartirSemana(
            entrada({ sesionesResistencia: perfil, diasDisponibles: dias, maxPorDia }),
          );
          expect(
            r.diasNecesarios,
            `dias=${dias} maxPorDia=${maxPorDia} perfil=${JSON.stringify(perfil)}`,
          ).toBeLessThanOrEqual(MAX_DIAS_ENTRENO_SEMANA);
          expect(respetaDiasDeDescanso(r.diasNecesarios)).toBe(true);
        }
      }
    }
  });
});
