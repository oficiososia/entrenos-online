import { describe, it, expect } from "vitest";

import {
  comprobarCalentamiento,
  esSerieDeActivacion,
  metrosDelTexto,
  papelDeSegmentoNatacion,
  seriesDesdeSegmentosNatacion,
  zonaMaximaDelTexto,
  type EntradaComprobaciones,
  type SerieCalentamiento,
} from "@/lib/library/warmup-checks";
import { WARMUP_VOLUME_FLOOR_M } from "@/lib/library/warmup-doctrine";

/* -------------------------------------------------------------------------- */

function serie(over: Partial<SerieCalentamiento> = {}): SerieCalentamiento {
  return { texto: "400Z1", papel: "entrada", zona: "Z1", cantidad: 400, ...over };
}

function entrada(over: Partial<EntradaComprobaciones> = {}): EntradaComprobaciones {
  return {
    disciplineCode: "natacion",
    measure: "meters",
    mainZone: "Z4",
    series: [serie()],
    ...over,
  };
}

const veredicto = (r: ReturnType<typeof comprobarCalentamiento>, id: string) =>
  r.comprobaciones.find((c) => c.id === id)!;

/* ========================================================================== */

describe("la regla de zona se EJECUTA sobre la salida, no solo se escribe en el prompt", () => {
  it("principal Z1 + activación en la pieza → AVISA (Z1 no lleva)", () => {
    const r = comprobarCalentamiento(
      entrada({
        mainZone: "Z1",
        series: [
          serie({ cantidad: 600 }),
          serie({ texto: "4x50Z5 r=30\"", papel: "activacion", zona: "Z5", cantidad: 200 }),
        ],
      }),
    );
    const c = veredicto(r, "activacion_segun_zona");
    expect(c.estado).toBe("aviso");
    expect(c.dura).toBe(true);
    expect(c.detalle).toContain("Z1");
    expect(r.incumpleAlgoDuro).toBe(true);
  });

  it("principal Z1 sin activación → OK", () => {
    const r = comprobarCalentamiento(
      entrada({ mainZone: "Z1", series: [serie({ cantidad: 800 })] }),
    );
    expect(veredicto(r, "activacion_segun_zona").estado).toBe("ok");
    expect(r.incumpleAlgoDuro).toBe(false);
  });

  it("principal Z4 SIN activación → AVISA (se entraría en frío)", () => {
    const r = comprobarCalentamiento(
      entrada({ mainZone: "Z4", series: [serie({ cantidad: 800 })] }),
    );
    const c = veredicto(r, "activacion_segun_zona");
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toContain("frío");
  });

  it("principal Z4 CON activación → OK", () => {
    const r = comprobarCalentamiento(
      entrada({
        series: [
          serie({ cantidad: 600 }),
          serie({ texto: "4x25Z4", papel: "activacion", zona: "Z4", cantidad: 100 }),
        ],
      }),
    );
    expect(veredicto(r, "activacion_segun_zona").estado).toBe("ok");
  });

  it("principal SIN zona → no_aplica (no se le quita nada a lo que él escribió)", () => {
    const r = comprobarCalentamiento(entrada({ mainZone: null }));
    expect(veredicto(r, "activacion_segun_zona").estado).toBe("no_aplica");
    expect(r.incumpleAlgoDuro).toBe(false);
  });

  it("una activación SIN etiquetar pero que sube a Z5 cuenta igual", () => {
    // Si solo se mirase el rol, esta pieza pasaría por «sin activación».
    const r = comprobarCalentamiento(
      entrada({
        mainZone: "Z1",
        series: [serie(), serie({ texto: "4x50Z5", papel: "entrada", zona: "Z5", cantidad: 200 })],
      }),
    );
    expect(veredicto(r, "activacion_segun_zona").estado).toBe("aviso");
  });
});

describe("nunca tres activaciones", () => {
  it("tres → avisa", () => {
    const act = serie({ texto: "4x25Z5", papel: "activacion", zona: "Z5", cantidad: 100 });
    const r = comprobarCalentamiento(entrada({ series: [serie(), act, act, act] }));
    expect(veredicto(r, "tope_activaciones").estado).toBe("aviso");
  });

  it("dos → ok (es el máximo que él escribe)", () => {
    const act = serie({ texto: "4x25Z5", papel: "activacion", zona: "Z5", cantidad: 100 });
    const r = comprobarCalentamiento(entrada({ series: [serie(), act, act] }));
    expect(veredicto(r, "tope_activaciones").estado).toBe("ok");
  });
});

describe("el piso de natación sale de su documento, no de un literal de aquí", () => {
  it(`por debajo de ${WARMUP_VOLUME_FLOOR_M} m avisa`, () => {
    const r = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: WARMUP_VOLUME_FLOOR_M - 100 })] }),
    );
    expect(veredicto(r, "piso_natacion").estado).toBe("aviso");
  });

  it("justo en el piso pasa", () => {
    const r = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: WARMUP_VOLUME_FLOOR_M })] }),
    );
    expect(veredicto(r, "piso_natacion").estado).toBe("ok");
  });

  it("en bici/carrera el piso de metros ni se plantea", () => {
    const r = comprobarCalentamiento(
      entrada({ disciplineCode: "ciclismo", measure: "seconds", mainZone: "Z5" }),
    );
    expect(r.comprobaciones.some((c) => c.id === "piso_natacion")).toBe(false);
  });
});

describe("bici y carrera: dos papeles y CERO técnica", () => {
  it("una serie de técnica en bici avisa (0 de 147 sesiones suyas)", () => {
    const r = comprobarCalentamiento({
      disciplineCode: "ciclismo",
      measure: "seconds",
      mainZone: "Z5",
      series: [
        serie({ texto: "40' Z1", cantidad: 2400 }),
        serie({ texto: "6x1' técnica", papel: "tecnica", zona: "Z2", cantidad: 360 }),
        serie({ texto: "4x1' Z5", papel: "activacion", zona: "Z5", cantidad: 240 }),
      ],
    });
    expect(veredicto(r, "sin_tecnica").estado).toBe("aviso");
    expect(r.incumpleAlgoDuro).toBe(true);
  });

  it("su secuencia dominante (50' Z1 + 4x1' Z5) pasa entera", () => {
    const r = comprobarCalentamiento({
      disciplineCode: "ciclismo",
      measure: "seconds",
      mainZone: "Z5",
      series: [
        serie({ texto: "50' Z1", cantidad: 3000 }),
        serie({ texto: "4x1' Z5", papel: "activacion", zona: "Z5", cantidad: 240 }),
      ],
      banda: { min: 1000, max: 4000 },
    });
    expect(r.avisos).toEqual([]);
    expect(r.incumpleAlgoDuro).toBe(false);
  });

  it("en bici/carrera la activación se llama APROXIMACIÓN (su vocabulario)", () => {
    const r = comprobarCalentamiento({
      disciplineCode: "carrera",
      measure: "seconds",
      mainZone: "Z1",
      series: [serie({ texto: "40' Z1", cantidad: 2400 })],
    });
    expect(veredicto(r, "activacion_segun_zona").titulo).toContain("Aproximación");
  });
});

describe("la forma AVISA pero no veta (su corrección explícita)", () => {
  it("la activación en medio avisa, y el aviso cita su escalera de los sábados", () => {
    const r = comprobarCalentamiento(
      entrada({
        series: [
          serie(),
          serie({ texto: "4x50Z5", papel: "activacion", zona: "Z5", cantidad: 200 }),
          serie({ texto: "200Z1", cantidad: 200 }),
        ],
      }),
    );
    const c = veredicto(r, "activacion_ultima");
    expect(c.estado).toBe("aviso");
    expect(c.dura).toBe(false);
    expect(c.detalle).toMatch(/sábados|legítima/);
    // Romper la forma NO cuenta como incumplir doctrina dura.
    expect(r.incumpleAlgoDuro).toBe(false);
  });

  it("el aviso de tamaño declara que el ratio no está calibrado", () => {
    const r = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: 500 })], banda: { min: 1000, max: 2000 } }),
    );
    const c = veredicto(r, "tamano_en_banda");
    expect(c.estado).toBe("aviso");
    expect(c.detalle).toMatch(/sin calibrar/);
    expect(c.dura).toBe(false);
  });

  it("la salvedad la pone el LLAMANTE, que es quien sabe los números de su disciplina", () => {
    // Este aviso llegó a mentir: iba cableado con los números de natación y
    // salía igual en bici/carrera, donde el ratio es otro.
    const r = comprobarCalentamiento(
      entrada({
        disciplineCode: "ciclismo",
        measure: "seconds",
        mainZone: "Z5",
        series: [serie({ texto: "3'Z1", cantidad: 180 })],
        banda: { min: 480, max: 1440 },
        notaDeBanda: "El ratio de bici/carrera (0,2) no está medido sobre su histórico.",
      }),
    );
    const c = veredicto(r, "tamano_en_banda");
    expect(c.detalle).toContain("bici/carrera (0,2)");
    expect(c.detalle).not.toMatch(/0,86/);
  });
});

describe("lectura de la notación", () => {
  it("zona máxima del texto", () => {
    expect(zonaMaximaDelTexto('8x50Z2 r=15"')).toBe("Z2");
    expect(zonaMaximaDelTexto("200Z1 + 4x25Z5")).toBe("Z5");
    expect(zonaMaximaDelTexto("400 suave")).toBeNull();
  });

  it("metros de la notación, sin confundir el descanso con distancia", () => {
    expect(metrosDelTexto('8x50Z2 r=15"')).toBe(400);
    expect(metrosDelTexto("4x(25+25)Z2")).toBe(200); // 4 × (25+25)
    expect(metrosDelTexto("600Z1")).toBe(600);
  });

  it("el papel sale del rol, del modo y de la zona", () => {
    expect(papelDeSegmentoNatacion("preset", null, "Z5")).toBe("activacion");
    expect(papelDeSegmentoNatacion("drill", null, "Z1")).toBe("tecnica");
    expect(papelDeSegmentoNatacion("warmup", "tecnica", "Z1")).toBe("tecnica");
    expect(papelDeSegmentoNatacion("warmup", null, "Z1")).toBe("entrada");
    expect(papelDeSegmentoNatacion("warmup", null, "Z2")).toBe("aproximacion");
    expect(papelDeSegmentoNatacion("warmup", null, "Z4")).toBe("activacion");
  });

  it("los segmentos del generador se convierten en series juzgables", () => {
    const series = seriesDesdeSegmentosNatacion([
      { role: "warmup", text: '400Z1' },
      { role: "drill", text: '6x50Z1', mode: "tecnica" },
      { role: "preset", text: '4x25Z4 r=20"' },
    ]);
    expect(series.map((s) => s.papel)).toEqual(["entrada", "tecnica", "activacion"]);
    expect(series[2].zona).toBe("Z4");
    expect(esSerieDeActivacion(series[2])).toBe(true);
    expect(esSerieDeActivacion(series[0])).toBe(false);
  });
});
