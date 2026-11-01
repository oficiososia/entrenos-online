// ESPEJO en entrenos-atleta/lib/grupo-social/rankings.ts — idéntico (ORIGINAL aquí, 1-nov-2026). Un arreglo aquí debe llevarse allí (y al revés).
/**
 * LOS RANKINGS de la semana, del lado de la pantalla. El cálculo vive en la
 * base (`private.grupo_rankings_calculo`, migración
 * `20261101160000_grupo_social.sql`): ahí están los datos de todos y ahí se
 * decide quién entra (en_rankings, mayor de edad). Aquí: el catálogo (nombre,
 * unidad, orden del carrusel: «Horas», el único absoluto, va el último), cómo
 * se escribe cada valor y cómo se agrupan las filas de la RPC en tarjetas de
 * podio (3) + tu puesto, nunca la cola. PURO; lo prueba `rankings.test.ts`.
 */

import type { ClaveRanking, FilaRanking } from "@/lib/grupo-social/contrato";

export interface FichaDeRanking {
  clave: ClaveRanking;
  nombre: string;
  /** Lo que se lee bajo el nombre. */
  descripcion: string;
}

/** En el orden del carrusel (spec: Constancia, Racha, Mejora, El que más anima, Horas). */
export const RANKINGS: readonly FichaDeRanking[] = [
  { clave: "constancia", nombre: "Constancia", descripcion: "Lo hecho de tu plan esta semana" },
  { clave: "racha", nombre: "Racha", descripcion: "Semanas seguidas cumpliendo tu plan" },
  { clave: "mejora", nombre: "Mejora", descripcion: "Horas frente a tu media de las 4 semanas anteriores" },
  { clave: "anima", nombre: "El que más anima", descripcion: "Aplausos y comentarios dados" },
  { clave: "horas", nombre: "Horas", descripcion: "Volumen de la semana" },
];

export function esClaveRanking(x: unknown): x is ClaveRanking {
  return RANKINGS.some((r) => r.clave === x);
}

const numero = (v: number | string): number => (typeof v === "number" ? v : Number(v));

/** El valor como se lee: «92 %», «6 sem.», «+15 %», «12», «7,5 h». */
export function formatearValor(clave: ClaveRanking, valor: number | string): string {
  const n = numero(valor);
  if (!Number.isFinite(n)) return "—";
  switch (clave) {
    case "constancia":
      return `${Math.round(n)} %`;
    case "racha":
      return `${Math.round(n)} sem.`;
    case "mejora":
      return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))} %`;
    case "anima":
      return String(Math.round(n));
    case "horas":
      return `${n.toLocaleString("es-ES", { minimumFractionDigits: 0, maximumFractionDigits: 1 })} h`;
  }
}

export interface PuestoEnTarjeta {
  puesto: number;
  athleteId: string;
  nombre: string;
  valor: number;
  texto: string;
  esMio: boolean;
}

export interface TarjetaDeRanking extends FichaDeRanking {
  /** Puestos 1-3 (con empates puede haber más de tres filas). */
  podio: PuestoEnTarjeta[];
  /** Tu puesto si NO estás en el podio; `null` si estás en él o no tienes puesto. */
  tuPuesto: PuestoEnTarjeta | null;
  /** ¿Estás en el podio? */
  enElPodio: boolean;
}

/**
 * Las filas de `grupo_rankings_semana` → una tarjeta por ranking, en el orden
 * del carrusel (también las vacías: «Aún nadie esta semana»). El entrenador
 * recibe la tabla entera: las tarjetas la recortan igual al podio, y la tabla
 * completa se pinta con las filas tal cual.
 */
export function tarjetasDeRanking(filas: readonly FilaRanking[]): TarjetaDeRanking[] {
  return RANKINGS.map((ficha) => {
    const delRanking = filas
      .filter((f) => f.ranking === ficha.clave)
      .map(
        (f): PuestoEnTarjeta => ({
          puesto: f.puesto,
          athleteId: f.athlete_id,
          nombre: f.nombre,
          valor: numero(f.valor),
          texto: formatearValor(ficha.clave, f.valor),
          esMio: f.es_mio,
        }),
      )
      .sort((a, b) => a.puesto - b.puesto || a.nombre.localeCompare(b.nombre, "es"));
    const podio = delRanking.filter((p) => p.puesto <= 3);
    const mio = delRanking.find((p) => p.esMio) ?? null;
    const enElPodio = podio.some((p) => p.esMio);
    return { ...ficha, podio, tuPuesto: enElPodio ? null : mio, enElPodio };
  });
}
