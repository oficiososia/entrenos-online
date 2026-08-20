import { describe, it, expect } from "vitest";

import {
  ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION,
  ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO,
  bandaDelPeldano,
  comprobarCalentamiento,
  esSerieDeActivacion,
  metrosDelTexto,
  papelDeSegmentoNatacion,
  seriesDesdeSegmentosNatacion,
  zonaMaximaDelTexto,
  type EntradaComprobaciones,
  type SerieCalentamiento,
} from "@/lib/library/warmup-checks";
import {
  BIKE_RUN_WARMUP_SCALING,
  SWIM_WARMUP_SCALING,
  WARMUP_VOLUME_FLOOR_M,
} from "@/lib/library/warmup-doctrine";
import { tocaZonaDeActivacion } from "@/lib/library/warmup-picker";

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

/**
 * LA BANDA COMO VALOR POR DEFECTO, NO COMO VERJA.
 *
 * Su petición del 2026-08-17: *«podemos generar varios calentamientos: más
 * largos, más cortos, incluso más de 2.100»*. Sin esto, la variante larga de
 * cualquier peldaño salía marcada «fuera de banda» — un reproche a una decisión.
 *
 * Los números son los REALES: su banda de natación es 1.300-2.100 y su tamaño
 * largo medido, 2.400 m.
 */
describe("la banda se puede cruzar A PROPÓSITO, y entonces informa en vez de reprochar", () => {
  const bandaSuya = { min: 1300, max: 2100 };

  it("sin declaración, pasarse de 2.100 sigue siendo un aviso (nada cambia por defecto)", () => {
    const r = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: 2400 })], banda: bandaSuya }),
    );
    expect(veredicto(r, "tamano_en_banda").estado).toBe("aviso");
  });

  it("declarado por encima, los 2.400 m dejan de ser un error y DICEN por qué", () => {
    const r = comprobarCalentamiento(
      entrada({
        series: [serie({ cantidad: 2400 })],
        banda: bandaSuya,
        bandaSuperada: { direccion: "por_encima", hasta: 2400, motivo: "variante larga: fase de volumen." },
      }),
    );
    const c = veredicto(r, "tamano_en_banda");
    expect(c.estado).toBe("ok");
    // El número se sigue enseñando: él quiere ENTERARSE de que se ha salido.
    expect(c.detalle).toContain("2400");
    expect(c.detalle).toContain("se sale por encima");
    expect(c.detalle).toContain("A PROPÓSITO");
    expect(c.detalle).toContain("fase de volumen");
  });

  it("la declaración es DIRECCIONAL: un permiso para pasarse no tapa quedarse corto", () => {
    // Es lo que deja abierta la pregunta suya sin contestarla: se puede permitir
    // solo el techo, solo el suelo, o los dos.
    const r = comprobarCalentamiento(
      entrada({
        series: [serie({ cantidad: 1200 })],
        banda: bandaSuya,
        bandaSuperada: { direccion: "por_encima", hasta: null, motivo: "fase de volumen." },
      }),
    );
    expect(veredicto(r, "tamano_en_banda").estado).toBe("aviso");
  });

  it("«ambas» cubre las dos direcciones — el techo deja de existir si él lo decide", () => {
    for (const cantidad of [900, 3000]) {
      const r = comprobarCalentamiento(
        entrada({
          series: [serie({ cantidad })],
          banda: bandaSuya,
          bandaSuperada: { direccion: "ambas", hasta: null, motivo: "la banda es solo el valor por defecto." },
        }),
      );
      expect(veredicto(r, "tamano_en_banda").estado).toBe("ok");
    }
  });

  it("el permiso tiene TOPE: pasarse de lo declarado vuelve a ser aviso", () => {
    const declarada = {
      direccion: "por_encima" as const,
      hasta: 2400,
      motivo: "variante larga.",
    };
    const dentro = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: 2400 })], banda: bandaSuya, bandaSuperada: declarada }),
    );
    const fuera = comprobarCalentamiento(
      entrada({ series: [serie({ cantidad: 2600 })], banda: bandaSuya, bandaSuperada: declarada }),
    );
    expect(veredicto(dentro, "tamano_en_banda").estado).toBe("ok");
    expect(veredicto(fuera, "tamano_en_banda").estado).toBe("aviso");
  });

  it("y una declaración NO indulta lo que sí es doctrina dura", () => {
    // El piso de 400 m de su metodología no es la banda y no se puede declarar.
    const r = comprobarCalentamiento(
      entrada({
        series: [serie({ cantidad: 300 })],
        banda: { min: 200, max: 5000 },
        bandaSuperada: { direccion: "ambas", hasta: null, motivo: "lo que sea." },
      }),
    );
    expect(veredicto(r, "piso_natacion").estado).toBe("aviso");
    expect(r.incumpleAlgoDuro).toBe(true);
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

/* ========================================================================== */
/* LA BANDA: UNA SOLA REGLA, UN SOLO CAMINO                                   */
/* ========================================================================== */

/**
 * `bandaDelPeldano` es la única puerta por la que se sabe qué tamaño pide un
 * peldaño. Antes esta decisión estaba escrita SEIS veces y no todas decían lo
 * mismo; medido sobre las filas reales el 2026-08-17, 35 de 502 bloques recibían
 * dos veredictos distintos según qué pantalla los mirase.
 */
describe("bandaDelPeldano — la regla de tamaño, escrita una vez", () => {
  it("EL CASO DE LA AUDITORÍA: principal Z4 de 20' da [600, 1200], y el ratio COLAPSA en un punto", () => {
    const r = bandaDelPeldano({ disciplineCode: "ciclismo", mainZone: "Z4" }, 1200)!;
    // Recalibración suya del 2026-08-20: Z3+ pasa de 10-15' a 10-20'.
    expect(r.banda).toEqual({ min: 600, max: 1200, objetivo: 1100 });
    expect(r.fuente).toBe("banda_por_zona");

    // Y la que había: 10% y 40% de 1.200 s caen los dos bajo el suelo, así que
    // la banda por ratio sigue COLAPSANDO en un punto — antes en 480 s, ahora en
    // el suelo nuevo. Un rango de un solo valor no es una banda: es la avería.
    const acotar = (x: number) =>
      Math.round(
        Math.min(
          Math.max(x, BIKE_RUN_WARMUP_SCALING.minAbsolute),
          BIKE_RUN_WARMUP_SCALING.maxAbsolute,
        ),
      );
    const min = acotar(1200 * BIKE_RUN_WARMUP_SCALING.minRatio);
    const max = acotar(1200 * BIKE_RUN_WARMUP_SCALING.maxRatio);
    expect([min, max]).toEqual([600, 600]);
    expect(min === max).toBe(true);
    // Y la banda por zona sigue siendo OTRA cosa: la del ratio es un punto y
    // ésta tiene 10 minutos de ancho.
    expect(r.banda.max - r.banda.min).toBe(600);
  });

  it("carrera Z1-Z2: la pieza es OPCIONAL, mínimo 0 (su decisión 2026-08-16)", () => {
    const r = bandaDelPeldano({ disciplineCode: "carrera", mainZone: "Z2" }, 3600)!;
    expect(r.banda).toEqual({ min: 0, max: 600, objetivo: 450 });
    expect(r.porZona?.opcional).toBe(true);
  });

  it("natación: SU banda absoluta, la misma mida lo que mida el principal", () => {
    const b = SWIM_WARMUP_SCALING.bandaAbsoluta!;
    for (const main of [75, 1000, 3000, 6000]) {
      const r = bandaDelPeldano({ disciplineCode: "natacion", mainZone: "Z4" }, main)!;
      expect(r.banda).toEqual({ min: b.min, max: b.max, objetivo: b.objetivo });
      expect(r.fuente).toBe("banda_absoluta");
    }
  });

  it("sin zona en bici/carrera queda el RATIO, y se DICE que fue el respaldo", () => {
    const r = bandaDelPeldano({ disciplineCode: "ciclismo", mainZone: null }, 3600)!;
    expect(r.fuente).toBe("ratio_de_respaldo");
    expect(r.porZona).toBeNull();
    // El suelo del RESPALDO también sube a 10' con su recalibración del
    // 2026-08-20: 3.600 × 0,10 = 360 s queda por debajo y lo levanta el suelo.
    expect(r.banda).toEqual({ min: 600, max: 1440, objetivo: 720 });
  });

  it("la vuelta a la calma no tiene tamaño calibrado: el eje se APAGA, no se inventa", () => {
    const r = bandaDelPeldano(
      { disciplineCode: "natacion", mainZone: "Z4", kind: "cooldown" },
      3000,
    )!;
    expect(r.fuente).toBe("sin_banda_calibrada");
    expect(r.banda.min).toBe(0);
    expect(r.banda.max).toBe(Number.MAX_SAFE_INTEGER);
  });

  /**
   * ASIMETRÍA VIVA, fijada aquí para que se vea — NO se resuelve sin él.
   * `bandaDeCalentamiento` exige `mainAmount > 0` antes de mirar nada, incluso
   * cuando la banda no se calcula a partir del principal.
   */
  it("sin tamaño de principal: la banda POR ZONA se sirve y la ABSOLUTA de natación no", () => {
    // 7 bloques de carrera reales están en este caso (medido 2026-08-17).
    const fuera = bandaDelPeldano({ disciplineCode: "carrera", mainZone: "Z4" }, null);
    expect(fuera?.banda).toEqual({ min: 600, max: 1200, objetivo: 1100 });

    // 26 bloques de natación reales están en este otro, y hoy ven «faltan metros».
    const dentro = bandaDelPeldano({ disciplineCode: "natacion", mainZone: "Z4" }, null);
    expect(dentro).toBeNull();
  });
});

/* ========================================================================== */
/* LOS DOS UMBRALES DE ACTIVACIÓN — juntos y SIN tocar                        */
/* ========================================================================== */

/**
 * El mismo concepto («esta serie activa») está escrito con DOS números. Este
 * test NO elige entre ellos: fija que ninguno de los dos llamantes cambió de
 * conducta al mudarlos a un solo fichero. Cuál cede es decisión del entrenador.
 */
describe("los dos umbrales de activación siguen valiendo lo mismo (solo se mudaron)", () => {
  it("los números no se han tocado: 3 para el juez, 2 para el catálogo", () => {
    expect(ZONA_MINIMA_DE_UNA_SERIE_DE_ACTIVACION).toBe(3);
    expect(ZONA_MINIMA_PARA_CONTAR_ACTIVACION_EN_EL_CATALOGO).toBe(2);
  });

  it("el JUEZ sigue leyendo Z2 como rodaje y Z3 como activación", () => {
    expect(esSerieDeActivacion(serie({ papel: "entrada", zona: "Z2" }))).toBe(false);
    expect(esSerieDeActivacion(serie({ papel: "entrada", zona: "Z3" }))).toBe(true);
  });

  it("y el detector del CATÁLOGO sigue contando Z2 como activación", () => {
    expect(tocaZonaDeActivacion(["Z1"])).toBe(false);
    expect(tocaZonaDeActivacion(["Z2"])).toBe(true);
    expect(tocaZonaDeActivacion(["Z3"])).toBe(true);
  });

  it("y por eso una serie en Z2 recibe DOS lecturas opuestas — la contradicción, medida", () => {
    const enZ2 = serie({ papel: "entrada", zona: "Z2", texto: "10'Z2" });
    expect(esSerieDeActivacion(enZ2)).toBe(false); // el juez: rodaje
    expect(tocaZonaDeActivacion(["Z2"])).toBe(true); // el catálogo: activación
  });
});
