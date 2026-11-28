import { describe, expect, it } from "vitest";

import MUESTRAS from "./carreras-de-muestra.json";
import { buscarFrasesProhibidas } from "./frases-prohibidas";
import { cifrasDelInforme, type DatosDelInforme } from "./informe";
import {
  estadoDelNeopreno,
  normativaDeLaCarrera,
  reglamentoDeNeopreno,
  TEXTO_DE_MATERIAL,
  TEXTO_DEL_NEOPRENO,
  tituloDelGrupo,
  umbralesDelNeopreno,
} from "./material";
import { entradaDelCatalogoDeFila, fotoDeLaCarrera, type ClimaDelInforme, type EntradaDelCatalogo } from "./modelo";

function carrera(clave: "maraton-sevilla" | "im-barcelona", extra: Record<string, unknown> = {}): EntradaDelCatalogo {
  const fila = (MUESTRAS as Array<Record<string, unknown>>).find((f) => f.clave === clave)!;
  return entradaDelCatalogoDeFila({ id: `muestra-${clave}`, lat: null, lon: null, ...fila, ...extra });
}

const datos = (c: EntradaDelCatalogo, prevision: ClimaDelInforme | null = null): DatosDelInforme => ({
  carrera: c,
  respuestas: c.deporte === "triathlon" ? { objetivo: "terminar", tiempo_objetivo_min: 750, hidratos_entreno_g_h: "mas_de_60" } : { objetivo: "mejorar", marca_distancia: "media", marca_s: 6300 },
  prevision,
  adulto: true,
  hoy: "2027-01-10",
});

const PREVISION = (agua: number): ClimaDelInforme => ({ origen: "prevision", aire_max_c: 26, aire_min_c: 18, agua_c: agua, humedad_pct: 60, viento_kmh: 10, wbgt_c: null, consultado_at: "2027-09-26T05:15:00Z", fuente: "Open-Meteo" });

describe("el neopreno según el reglamento", () => {
  it("World Triathlon (art. 4.2 a, grupos de edad): por distancia y edad", () => {
    expect(estadoDelNeopreno("world_triathlon", 15.9, 1500)).toBe("obligatorio");
    expect(estadoDelNeopreno("world_triathlon", 21.9, 1500)).toBe("permitido");
    expect(estadoDelNeopreno("world_triathlon", 22, 1500)).toBe("prohibido_menores_de_60");
    expect(estadoDelNeopreno("world_triathlon", 24.6, 750)).toBe("prohibido");
    expect(estadoDelNeopreno("world_triathlon", 24.5, 1900)).toBe("permitido");
    expect(estadoDelNeopreno("world_triathlon", 24.6, 1900)).toBe("prohibido");
    // Sin distancia, el umbral alto: no se prohíbe de más.
    expect(estadoDelNeopreno("world_triathlon", 23, null)).toBe("permitido");
    expect(estadoDelNeopreno("world_triathlon", null, 1500)).toBe("sin_dato");
  });

  it("IRONMAN (guía oficial del atleta): obligatorio por debajo de 16; permitido hasta 24,6; prohibido por encima", () => {
    expect(estadoDelNeopreno("ironman", 15.9, 3800)).toBe("obligatorio");
    expect(estadoDelNeopreno("ironman", 16, 3800)).toBe("permitido");
    expect(estadoDelNeopreno("ironman", 24.6, 3800)).toBe("permitido");
    expect(estadoDelNeopreno("ironman", 24.7, 3800)).toBe("prohibido");
    expect(estadoDelNeopreno("ironman", 29, 3800)).toBe("prohibido");
  });

  it("IRONMAN por la marca; lo demás, World Triathlon", () => {
    expect(reglamentoDeNeopreno(carrera("im-barcelona"))).toBe("ironman");
    expect(reglamentoDeNeopreno({ organizador: "Challenge", nombre: "Challenge Salou", normativa_general_url: null, normativa_url: null })).toBe("world_triathlon");
    expect(umbralesDelNeopreno("world_triathlon", 750)).toContain("22 °C");
    expect(umbralesDelNeopreno("ironman", 3800)).toBe("obligatorio por debajo de 16 °C · permitido hasta 24,6 °C · prohibido por encima");
    expect(umbralesDelNeopreno("ironman", 3800)).not.toContain("28,8");
  });
});

describe("materialDelInforme", () => {
  it("maratón: sin neopreno, con dorsal, zapatillas y ropa para después", () => {
    const m = cifrasDelInforme(datos(carrera("maraton-sevilla"))).cifras.material!;
    expect(m.triatlon).toBe(false);
    expect(m.neopreno).toBeNull();
    const todo = m.grupos.flatMap((g) => g.items);
    expect(todo).toEqual(expect.arrayContaining(["dorsal", "zapatillas", "ropa_seca"]));
    expect(todo).not.toContain("neopreno");
  });

  it("IRONMAN: bolsas de transición y el neopreno con el agua típica del catálogo", () => {
    const m = cifrasDelInforme(datos(carrera("im-barcelona"))).cifras.material!;
    expect(m.bolsas).toBe(true);
    expect(m.grupos.map((g) => tituloDelGrupo(g.grupo, m.bolsas))).toContain("Bolsa de bici (T1)");
    expect(m.neopreno).toMatchObject({ reglamento: "ironman", agua_c: 22, origen_agua: "tipico", estado: "permitido" });
    expect(m.grupos.find((g) => g.grupo === "natacion")!.items).toContain("neopreno");
  });

  it("con la previsión del agua manda la previsión; prohibido, el neopreno sale de la lista", () => {
    const m = cifrasDelInforme(datos(carrera("im-barcelona"), PREVISION(29.5))).cifras.material!;
    expect(m.neopreno).toMatchObject({ agua_c: 29.5, origen_agua: "prevision", estado: "prohibido" });
    expect(m.grupos.find((g) => g.grupo === "natacion")!.items).not.toContain("neopreno");
  });

  it("ningún texto de la lista dice nada prohibido (marcas, medicación, suplementos)", () => {
    for (const t of [...Object.values(TEXTO_DE_MATERIAL), ...Object.values(TEXTO_DEL_NEOPRENO)]) {
      expect(buscarFrasesProhibidas(t, { hayCarga: false, hayPrevision: false }), t).toEqual([]);
    }
  });
});

describe("normativaDeLaCarrera — lo que puede descalificar", () => {
  it("drafting, neopreno y el reglamento completo al final; solo con lo que dice el catálogo", () => {
    const c = carrera("im-barcelona");
    const m = cifrasDelInforme(datos(c)).cifras.material!;
    const filas = normativaDeLaCarrera(fotoDeLaCarrera(c), m.neopreno);
    expect(filas.map((f) => f.clave)).toEqual(["drafting", "neopreno", "reglamento"]);
    expect(filas.at(-1)!.url).toBe(c.normativa_url);
  });

  it("del resumen del reglamento, las frases de sanciones; los cortes con su resumen", () => {
    const c = carrera("maraton-sevilla", {
      normativa_resumen: "Recorrido homologado. Prohibido correr con auriculares. Es obligatorio llevar el dorsal visible; tirar basura fuera de las zonas se penaliza.",
      cortes: { resumen: "6 h en meta", textos_oficiales: [], url: "https://ejemplo.org/cortes", nota: null },
    });
    const filas = normativaDeLaCarrera(fotoDeLaCarrera(c), null);
    expect(filas.map((f) => f.que)).toEqual([
      "Pasar un corte fuera de tiempo",
      "Prohibido correr con auriculares",
      "Es obligatorio llevar el dorsal visible",
      "tirar basura fuera de las zonas se penaliza",
      "Todo lo demás: el reglamento completo",
    ]);
    expect(filas[0]!.detalle).toBe("6 h en meta");
  });
});
