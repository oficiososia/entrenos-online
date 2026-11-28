/**
 * NACE AQUÍ y se copia idéntico a Nexo (`entrenos-atleta/lib/preparacion-carrera/material.ts`,
 * `npm run espejo:check` del atleta). Un cambio en un lado se lleva al otro en el mismo paso.
 *
 * MATERIAL Y NORMATIVA (bloques F y G del informe, DISENO-chatbot-y-entorno.md §3):
 *   · `materialDelInforme` — la lista PARA MARCAR, por grupos (carrera a pie, o
 *     natación · bici · carrera a pie en triatlón; en IRONMAN, por BOLSAS de
 *     transición) y el NEOPRENO según la temperatura del agua (la previsión de
 *     D-7 o lo típico del mes) y el reglamento que rige, con sus umbrales
 *     citados. Se guarda en `cifras.material` como CLAVES (los textos los pone
 *     `TEXTO_DE_MATERIAL` al pintar: poco peso en la fila, un solo sitio);
 *   · `normativaDeLaCarrera` — la tabla de lo que puede descalificar, SOLO con
 *     lo que dice el catálogo (drafting, cortes, `normativa_resumen`) y los
 *     umbrales del neopreno; la última fila manda al reglamento completo.
 *
 * LOS UMBRALES DEL NEOPRENO (`REGLAS_DE_NEOPRENO`):
 *   · World Triathlon, Competition Rules (edición del 13-dic-2025 con los
 *     cambios del 29-abr-2026), art. 4.2 a), grupos de edad — COMPROBADO en el
 *     texto el 28-nov-2026: hasta 1500 m prohibido desde 22 °C (desde 24,6 °C
 *     en 60-64 y mayores); más de 1500 m prohibido desde 24,6 °C; obligatorio
 *     a 15,9 °C o menos; la decisión final, una hora antes de la salida (4.4 c).
 *   · IRONMAN — la guía oficial del atleta (IRONMAN Calella-Barcelona 2026,
 *     «Natación: normas», `REGLAS_DE_NEOPRENO.ironman.url`), COMPROBADO por el
 *     coordinador el 28-nov-2026: permitido con el agua hasta 24,6 °C,
 *     prohibido por encima, obligatorio por debajo de 16 °C. La franja
 *     «opcional sin premios hasta 28,8 °C» que dan algunas fuentes secundarias
 *     NO está en la guía oficial y no se usa.
 *   · El resto de triatlones (Challenge, FETRI, otros): World Triathlon, que
 *     es la base del reglamento de la federación española. Manda siempre el de
 *     la carrera (`normativa_url`).
 *
 * Nada de marcas, medicación ni suplementos (frases-prohibidas.ts): un test
 * pasa cada texto por el validador. Puro. Lo llaman `informe.ts` y la página.
 */

import type { ClimaDelInforme, EntradaDelCatalogo, FotoDeLaCarrera } from "./modelo";
import type { PlanDelInforme } from "./plan";

/* ── El neopreno ─────────────────────────────────────────────────────────── */

export const REGLAMENTOS_DE_NEOPRENO = ["world_triathlon", "ironman"] as const;
export type ReglamentoDeNeopreno = (typeof REGLAMENTOS_DE_NEOPRENO)[number];

export const REGLAS_DE_NEOPRENO = {
  world_triathlon: {
    nombre: "World Triathlon",
    articulo: "Competition Rules, art. 4.2 a) (grupos de edad)",
    url: "https://triathlon.org/documents",
    verificado: true,
    obligatorio_hasta_c: 15.9,
    prohibido_desde_c_hasta_1500m: 22,
    prohibido_desde_c_hasta_1500m_60_o_mas: 24.6,
    prohibido_desde_c_mas_de_1500m: 24.6,
  },
  ironman: {
    nombre: "IRONMAN",
    articulo: "Guía del atleta, «Natación: normas»",
    url: "https://www.ironman.com/sites/default/files/2026-09/AG%20ESP.pdf",
    verificado: true,
    obligatorio_por_debajo_c: 16,
    /** Permitido con el agua hasta este valor (incluido); por encima, prohibido. */
    permitido_hasta_c: 24.6,
  },
} as const;

export type EstadoDelNeopreno = "obligatorio" | "permitido" | "prohibido_menores_de_60" | "prohibido" | "sin_dato";

export interface NeoprenoDelInforme {
  reglamento: ReglamentoDeNeopreno;
  distancia_m: number | null;
  agua_c: number | null;
  /** De dónde sale el agua: la previsión de D-7 o lo típico (del mes o del catálogo). */
  origen_agua: "prevision" | "tipico" | null;
  estado: EstadoDelNeopreno;
}

/** IRONMAN si la marca lo dice (organizador, nombre o reglamento general); si no, World Triathlon. */
export function reglamentoDeNeopreno(c: Pick<EntradaDelCatalogo, "organizador" | "nombre" | "normativa_general_url" | "normativa_url">): ReglamentoDeNeopreno {
  const t = [c.organizador, c.nombre, c.normativa_general_url, c.normativa_url].filter(Boolean).join(" ");
  return /ironman/i.test(t) ? "ironman" : "world_triathlon";
}

export function estadoDelNeopreno(reglamento: ReglamentoDeNeopreno, agua: number | null, distancia_m: number | null): EstadoDelNeopreno {
  if (agua === null || !Number.isFinite(agua)) return "sin_dato";
  if (reglamento === "ironman") {
    const R = REGLAS_DE_NEOPRENO.ironman;
    if (agua < R.obligatorio_por_debajo_c) return "obligatorio";
    return agua <= R.permitido_hasta_c ? "permitido" : "prohibido";
  }
  const R = REGLAS_DE_NEOPRENO.world_triathlon;
  if (agua <= R.obligatorio_hasta_c) return "obligatorio";
  const larga = distancia_m !== null && distancia_m > 1500;
  if (larga || distancia_m === null) {
    // Sin distancia, el umbral más alto (el de más de 1500 m): no se prohíbe de más.
    return agua >= R.prohibido_desde_c_mas_de_1500m ? "prohibido" : "permitido";
  }
  if (agua >= R.prohibido_desde_c_hasta_1500m_60_o_mas) return "prohibido";
  if (agua >= R.prohibido_desde_c_hasta_1500m) return "prohibido_menores_de_60";
  return "permitido";
}

export const TEXTO_DEL_NEOPRENO: Record<EstadoDelNeopreno, string> = {
  obligatorio: "Obligatorio",
  permitido: "Permitido",
  prohibido_menores_de_60: "Prohibido hasta 55-59 años; permitido desde 60-64",
  prohibido: "Prohibido",
  sin_dato: "Sin temperatura del agua",
};

const coma = (x: number) => x.toLocaleString("es-ES", { maximumFractionDigits: 1 });

/** Los umbrales del reglamento en una línea («obligatorio a 15,9 °C o menos · prohibido desde 24,6 °C»). */
export function umbralesDelNeopreno(reglamento: ReglamentoDeNeopreno, distancia_m: number | null): string {
  if (reglamento === "ironman") {
    const R = REGLAS_DE_NEOPRENO.ironman;
    return `obligatorio por debajo de ${coma(R.obligatorio_por_debajo_c)} °C · permitido hasta ${coma(R.permitido_hasta_c)} °C · prohibido por encima`;
  }
  const R = REGLAS_DE_NEOPRENO.world_triathlon;
  const corta = distancia_m !== null && distancia_m <= 1500;
  return corta
    ? `obligatorio a ${coma(R.obligatorio_hasta_c)} °C o menos · prohibido desde ${coma(R.prohibido_desde_c_hasta_1500m)} °C (desde ${coma(R.prohibido_desde_c_hasta_1500m_60_o_mas)} °C con 60 o más)`
    : `obligatorio a ${coma(R.obligatorio_hasta_c)} °C o menos · prohibido desde ${coma(R.prohibido_desde_c_mas_de_1500m)} °C`;
}

/* ── La lista ────────────────────────────────────────────────────────────── */

export const GRUPOS_DE_MATERIAL = ["antes", "carrera", "natacion", "bici", "carrera_tri", "despues"] as const;
export type GrupoDeMaterial = (typeof GRUPOS_DE_MATERIAL)[number];

export const TEXTO_DE_MATERIAL = {
  dorsal: "Dorsal e imperdibles",
  documento: "Documento de identidad (y licencia, si tienes)",
  desayuno: "Tu desayuno de la carrera, ya probado",
  abrigo_espera: "Ropa de abrigo para la espera, para dejar en la consigna",
  ropa_probada: "Ropa de carrera ya probada en entrenos",
  zapatillas: "Zapatillas ya rodadas",
  reloj: "Reloj cargado",
  hidratos_propios: "Tus hidratos de carrera, los que ya probaste",
  antirrozaduras: "Antirrozaduras",
  gorra: "Gorra o visera",
  proteccion_solar: "Protección solar",
  neopreno: "Neopreno",
  mono: "Mono de triatlón o bañador",
  gafas_natacion: "Gafas de natación y unas de repuesto",
  gorro: "Gorro de natación (el que dé la organización)",
  bici_revisada: "Bici revisada, con neumáticos ya usados",
  casco: "Casco",
  zapatillas_bici: "Zapatillas de bici",
  gafas_sol: "Gafas de sol",
  bidones: "Bidones",
  hidratos_bici: "Hidratos de la bici",
  pinchazos: "Cámara o kit de pinchazos e inflador",
  portadorsal: "Cinturón portadorsal",
  ropa_seca: "Ropa seca y de abrigo para después",
} as const;
export type ClaveDeMaterial = keyof typeof TEXTO_DE_MATERIAL;

export interface GrupoDeLaLista {
  grupo: GrupoDeMaterial;
  items: ClaveDeMaterial[];
}

export interface MaterialDelInforme {
  triatlon: boolean;
  /** IRONMAN reparte el material en bolsas de transición; los demás, en la caja de transición. */
  bolsas: boolean;
  grupos: GrupoDeLaLista[];
  neopreno: NeoprenoDelInforme | null;
}

/** El título de cada grupo; en IRONMAN, el de su bolsa. */
export function tituloDelGrupo(g: GrupoDeMaterial, bolsas: boolean): string {
  switch (g) {
    case "antes":
      return "Antes de la salida";
    case "carrera":
      return "En carrera";
    case "natacion":
      return "Natación";
    case "bici":
      return bolsas ? "Bolsa de bici (T1)" : "Transición 1 · bici";
    case "carrera_tri":
      return bolsas ? "Bolsa de carrera (T2)" : "Transición 2 · carrera a pie";
    case "despues":
      return bolsas ? "Bolsa de ropa de calle" : "Después";
  }
}

export type CarreraDelMaterial = Pick<EntradaDelCatalogo, "organizador" | "nombre" | "normativa_general_url" | "normativa_url" | "recorrido" | "deporte">;

export function materialDelInforme(c: CarreraDelMaterial, plan: PlanDelInforme, clima: ClimaDelInforme | null): MaterialDelInforme {
  const tri = plan.triatlon;
  const calor = clima?.aire_max_c !== null && clima?.aire_max_c !== undefined && clima.aire_max_c >= 20;
  const frio = clima?.aire_min_c !== null && clima?.aire_min_c !== undefined && clima.aire_min_c <= 12;
  const hidratos = plan.hidratos.tipo === "gramos" || plan.avituallamientos.llevar_propio;

  const antes: ClaveDeMaterial[] = ["dorsal", "documento"];
  if (plan.comida_previa.desde) antes.push("desayuno");
  if (frio) antes.push("abrigo_espera");

  if (!tri) {
    const enCarrera: ClaveDeMaterial[] = ["ropa_probada", "zapatillas", "reloj"];
    if (hidratos) enCarrera.push("hidratos_propios");
    enCarrera.push("antirrozaduras");
    if (calor) enCarrera.push("gorra", "proteccion_solar");
    return {
      triatlon: false,
      bolsas: false,
      grupos: [
        { grupo: "antes", items: antes },
        { grupo: "carrera", items: enCarrera },
        { grupo: "despues", items: ["ropa_seca"] },
      ],
      neopreno: null,
    };
  }

  const reglamento = reglamentoDeNeopreno(c);
  const natacion = c.recorrido.natacion ?? null;
  const distancia = natacion?.distancia_m ?? null;
  const agua = clima?.agua_c ?? natacion?.temperatura_agua_c ?? null;
  const origen = clima?.agua_c !== null && clima?.agua_c !== undefined ? clima.origen : agua !== null ? "tipico" : null;
  const estado = estadoDelNeopreno(reglamento, agua, distancia);
  const neopreno: NeoprenoDelInforme = { reglamento, distancia_m: distancia, agua_c: agua, origen_agua: origen, estado };

  const nado: ClaveDeMaterial[] = [];
  if (estado !== "prohibido") nado.push("neopreno");
  nado.push("mono", "gafas_natacion", "gorro", "antirrozaduras");
  const bici: ClaveDeMaterial[] = ["bici_revisada", "casco", "zapatillas_bici", "gafas_sol", "bidones"];
  if (hidratos) bici.push("hidratos_bici");
  bici.push("pinchazos");
  const pie: ClaveDeMaterial[] = ["zapatillas", "portadorsal"];
  if (calor) pie.push("gorra", "proteccion_solar");
  return {
    triatlon: true,
    bolsas: reglamento === "ironman",
    grupos: [
      { grupo: "antes", items: [...antes, "reloj"] },
      { grupo: "natacion", items: nado },
      { grupo: "bici", items: bici },
      { grupo: "carrera_tri", items: pie },
      { grupo: "despues", items: ["ropa_seca"] },
    ],
    neopreno,
  };
}

/* ── Lo que puede descalificar ───────────────────────────────────────────── */

export interface FilaDeLaNormativa {
  clave: "drafting" | "neopreno" | "cortes" | "reglamento_resumen" | "reglamento";
  que: string;
  /** El detalle, si lo hay (el corte publicado, el umbral). */
  detalle: string | null;
  url: string | null;
}

/** Frases del resumen que hablan de sanciones o de lo obligatorio/prohibido. */
const DE_SANCION = /descalific|penaliz|sanci|prohib|obligator|no (?:se )?(?:permite|esta permitid)|tarjeta|expuls/;
const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

type CarreraDeLaNormativa = Pick<FotoDeLaCarrera, "recorrido" | "cortes" | "normativa_resumen" | "normativa_url" | "fuentes" | "web_oficial">;

export function normativaDeLaCarrera(c: CarreraDeLaNormativa, neopreno: NeoprenoDelInforme | null): FilaDeLaNormativa[] {
  const filas: FilaDeLaNormativa[] = [];
  const f = c.fuentes ?? {};
  if (c.recorrido?.bici?.drafting_permitido === false) {
    filas.push({ clave: "drafting", que: "Ir a rueda en la bici", detalle: null, url: f["recorrido.bici.drafting_permitido"] ?? c.normativa_url });
  }
  if (neopreno) {
    const R = REGLAS_DE_NEOPRENO[neopreno.reglamento];
    const umbral =
      neopreno.reglamento === "ironman"
        ? `por encima de ${coma(REGLAS_DE_NEOPRENO.ironman.permitido_hasta_c)} °C de agua`
        : neopreno.distancia_m !== null && neopreno.distancia_m <= 1500
          ? `desde ${coma(REGLAS_DE_NEOPRENO.world_triathlon.prohibido_desde_c_hasta_1500m)} °C de agua (desde ${coma(REGLAS_DE_NEOPRENO.world_triathlon.prohibido_desde_c_hasta_1500m_60_o_mas)} °C con 60 o más)`
          : `desde ${coma(REGLAS_DE_NEOPRENO.world_triathlon.prohibido_desde_c_mas_de_1500m)} °C de agua`;
    filas.push({ clave: "neopreno", que: "Nadar con neopreno con el agua caliente", detalle: `${umbral} (${R.nombre})`, url: R.url });
  }
  const cortes = c.cortes;
  if (cortes?.resumen) filas.push({ clave: "cortes", que: "Pasar un corte fuera de tiempo", detalle: cortes.resumen, url: cortes.url ?? f["cortes"] ?? c.normativa_url });
  const resumen = (c.normativa_resumen ?? "")
    .split(/(?<=[.;])\s+/)
    .map((x) => x.trim().replace(/[.;]$/, ""))
    .filter((x) => x.length > 3);
  const deSancion = resumen.filter((x) => DE_SANCION.test(sinTildes(x)));
  for (const x of deSancion.length > 0 ? deSancion : resumen) {
    filas.push({ clave: "reglamento_resumen", que: x, detalle: null, url: f["normativa_resumen"] ?? c.normativa_url });
  }
  filas.push({ clave: "reglamento", que: "Todo lo demás: el reglamento completo", detalle: null, url: c.normativa_url ?? c.web_oficial ?? null });
  return filas;
}
