/**
 * Los rótulos y formatos de la tarjeta «Previsión actualizada»
 * (`prevision-actualizada.tsx`) y de su lista en la bandeja
 * (`previsiones-pendientes.tsx`): las claves de `lib/preparacion-carrera/prevision`
 * → lo que lee el entrenador. Puro (sin React), probado aparte.
 */
import type { ClaveDeConsejo, ClaveDelTiempo, ConsejoQueCambia, FilaDelTiempo, TipoDePrevision } from "@/lib/preparacion-carrera/prevision/modelo";

import { AVISO } from "./etiquetas";

export const TIEMPO: Record<ClaveDelTiempo, { rotulo: string; unidad: string }> = {
  aire: { rotulo: "Aire", unidad: "°C" },
  sensacion: { rotulo: "Sensación máx.", unidad: "°C" },
  wbgt: { rotulo: "WBGT máx.", unidad: "°C" },
  viento: { rotulo: "Viento máx.", unidad: "km/h" },
  racha: { rotulo: "Rachas", unidad: "km/h" },
  lluvia: { rotulo: "Lluvia", unidad: "mm" },
  lluvia_prob: { rotulo: "Prob. lluvia", unidad: "%" },
  humedad: { rotulo: "Humedad máx.", unidad: "%" },
};

export const CONSEJO: Record<Exclude<ClaveDeConsejo, "aviso_nuevo" | "aviso_fuera">, string> = {
  hidratos_g_h: "Hidratos",
  hidratacion: "Bebida",
  sodio: "Sodio",
  ritmo_s: "Tiempo previsto",
  neopreno: "Neopreno",
  tomas: "Tomas",
};

export const TIPO_DE_PREVISION: Record<TipoDePrevision, string> = {
  solo_tiempo: "solo el tiempo",
  cambia_consejo: "cambia algún consejo",
  revisar: "revisar entera",
};

const num = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1).replace(".", ","));

/** «12–17» (el aire), «18», o «—». */
export function valorDelTiempo(f: FilaDelTiempo, cual: "antes" | "ahora"): string {
  const v = cual === "antes" ? f.antes : f.ahora;
  if (v === null) return "—";
  if (f.clave === "aire") {
    const m = cual === "antes" ? f.antes_min : f.ahora_min;
    return typeof m === "number" && Math.round(m) !== Math.round(v) ? `${num(Math.round(m))}–${num(Math.round(v))}` : num(Math.round(v));
  }
  return num(f.clave === "lluvia" ? Math.round(v * 10) / 10 : Math.round(v));
}

/** «+3», «−2», o «» si no se puede restar (falta uno de los dos) o no se mueve. En el aire, el extremo que más se mueve. */
export function deltaDelTiempo(f: FilaDelTiempo): string {
  if (f.antes === null || f.ahora === null) return "";
  let d = f.clave === "lluvia" ? Math.round((f.ahora - f.antes) * 10) / 10 : Math.round(f.ahora) - Math.round(f.antes);
  // El aire: lo que más se mueve, la máxima o la mínima (una mañana más templada sube la mínima).
  if (f.clave === "aire" && typeof f.antes_min === "number" && typeof f.ahora_min === "number") {
    const dMin = Math.round(f.ahora_min) - Math.round(f.antes_min);
    if (Math.abs(dMin) > Math.abs(d)) d = dMin;
  }
  if (d === 0) return "";
  return `${d > 0 ? "+" : "−"}${num(Math.abs(d))}`;
}

const hm = (s: number) => {
  const min = Math.round(s / 60);
  return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
};

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Un valor de un consejo, como lo lee el entrenador. */
export function valorDelConsejo(c: ConsejoQueCambia, cual: "antes" | "ahora"): string {
  if (c.clave === "aviso_nuevo") return cual === "antes" ? "—" : "sí";
  if (c.clave === "aviso_fuera") return cual === "antes" ? "sí" : "—";
  const v = cual === "antes" ? c.antes : c.ahora;
  if (v === null || v === undefined) return "—";
  const o = objeto(v);
  switch (c.clave) {
    case "hidratos_g_h":
      return o && typeof o.min === "number" && typeof o.max === "number" ? (o.min === o.max ? `${o.min} g/h` : `${o.min}–${o.max} g/h`) : "—";
    case "ritmo_s":
      return o && typeof o.rapido === "number" && typeof o.lento === "number" ? `${hm(o.rapido)}–${hm(o.lento)}` : "—";
    case "tomas":
      return cual === "antes" ? "las entregadas" : "otras";
    default:
      return typeof v === "string" ? v.replace(/_/g, " ") : "—";
  }
}

/** El rótulo de un consejo (el aviso, con su texto de `AVISO`). */
export function rotuloDelConsejo(c: ConsejoQueCambia): string {
  if (c.clave === "aviso_nuevo" || c.clave === "aviso_fuera") {
    const t = (c.aviso && (AVISO as Record<string, string>)[c.aviso]) || "aviso";
    return `Aviso: ${t}`;
  }
  return CONSEJO[c.clave];
}

/** «D-2», «D-1», «Hoy». */
export const fmtDias = (dias: number): string => (dias <= 0 ? "Hoy" : `D-${dias}`);
