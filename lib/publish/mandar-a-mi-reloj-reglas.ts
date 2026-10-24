/**
 * mandar-a-mi-reloj-reglas.ts — las reglas PURAS de «Mandar a mi reloj» (el
 * botón del atleta en `entrenos-atleta`): qué rango se acepta, cuántas veces
 * por minuto, y cómo se traduce cada respuesta de intervals.icu a lo que el
 * atleta ve. Sin red ni BD; lo prueba `mandar-a-mi-reloj-reglas.test.ts`.
 *
 * Lo usan `lib/publish/mandar-a-mi-reloj.ts` (la orquestación) y la ruta
 * `app/api/atleta/publicar/route.ts`.
 */

import type { RelojDelAtleta } from "@/lib/intervals/platforms";

/** Lo que el atleta puede ver como resultado. Es el contrato con su app. */
export type ResultadoMandar =
  /** Se mandaron (o actualizaron) sesiones. */
  | "enviado"
  /** Todo lo pedido ya estaba en su intervals.icu, igual: no se mandó nada. */
  | "ya-estaba"
  /** No hay entrenos en esas fechas. */
  | "nada"
  /** Sin intervals.icu enlazado (o su permiso caducó): al asistente /integraciones. */
  | "sin-icu"
  /** Se intentó con la clave del entrenador y el atleta no le ha aceptado allí. */
  | "no-aceptado"
  /** Demasiadas peticiones (nuestras o de intervals.icu). */
  | "limitado"
  | "error";

export interface RespuestaMandar {
  resultado: ResultadoMandar;
  /** Sesiones mandadas o actualizadas ahora. */
  enviadas?: number;
  /** Sesiones que ya estaban igual. */
  yaEstaban?: number;
  /** Sesiones que no se pudieron componer o mandar. */
  fallidas?: number;
  /** Cuándo reintentar, si `limitado`. */
  reintentarEnS?: number;
  /**
   * Tras mandar: si le llega a SU reloj, leído en ese momento de intervals.icu
   * (`lib/intervals/refrescar-plataformas.ts`). Ausente si no se pudo leer.
   * Con `"garmin-sin-entrenos"` el atleta ve que active «Upload planned workouts».
   */
  reloj?: RelojDelAtleta;
}

/** El máximo de días de una petición (incluidos los dos extremos). */
export const MAX_DIAS = 14;

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function diaUtc(iso: string): number | null {
  if (!ISO.test(iso)) return null;
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d);
  const f = new Date(t);
  // 2026-02-31 no es una fecha: Date lo «arregla» y aquí se rechaza.
  if (f.getUTCFullYear() !== y || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return t;
}

/** Valida `{desde, hasta}` (YYYY-MM-DD, ambos incluidos, como mucho `MAX_DIAS`). */
export function validarRango(
  cuerpo: unknown,
): { ok: true; desde: string; hasta: string } | { ok: false; error: string } {
  if (!cuerpo || typeof cuerpo !== "object") return { ok: false, error: "Falta el rango de fechas." };
  const { desde, hasta } = cuerpo as Record<string, unknown>;
  if (typeof desde !== "string" || typeof hasta !== "string") return { ok: false, error: "Falta el rango de fechas." };
  const a = diaUtc(desde);
  const b = diaUtc(hasta);
  if (a == null || b == null) return { ok: false, error: "Fechas no válidas." };
  if (b < a) return { ok: false, error: "El rango está al revés." };
  const dias = Math.round((b - a) / 86_400_000) + 1;
  if (dias > MAX_DIAS) return { ok: false, error: `Como mucho ${MAX_DIAS} días de una vez.` };
  return { ok: true, desde, hasta };
}

/**
 * Límite de frecuencia por atleta: ventana deslizante en memoria.
 *
 * Es por instancia (no hay almacén compartido en esta app y no se quiere una
 * tabla para esto): con Fluid Compute las instancias se reutilizan y basta para
 * cortar un dedo que no para de pulsar. El tope duro lo pone intervals.icu con
 * su 429, que se respeta igual.
 */
export class LimitadorPorAtleta {
  private readonly marcas = new Map<string, number[]>();

  constructor(
    private readonly maximo: number,
    private readonly ventanaMs: number,
  ) {}

  /** `null` si puede; si no, los segundos que le quedan. Apunta la petición si pasa. */
  intentar(clave: string, ahora: number): number | null {
    const desde = ahora - this.ventanaMs;
    const vivas = (this.marcas.get(clave) ?? []).filter((t) => t > desde);
    if (vivas.length >= this.maximo) {
      this.marcas.set(clave, vivas);
      return Math.max(1, Math.ceil((vivas[0] + this.ventanaMs - ahora) / 1000));
    }
    vivas.push(ahora);
    this.marcas.set(clave, vivas);
    // Que el mapa no crezca sin fin con atletas que ya no piden nada.
    if (this.marcas.size > 5000) {
      for (const [k, v] of this.marcas) if (!v.some((t) => t > desde)) this.marcas.delete(k);
    }
    return null;
  }
}

/** De dónde salió la credencial con la que se habló con intervals.icu. */
export type FuenteCredencial = "athlete-token" | "coach-key";

/** Un fallo de intervals.icu, como lo devuelve `icu-client.ts`. */
export interface FalloIcu {
  reason: "no-api-key" | "rate-limited" | "http-error";
  status?: number;
  retryAfterSeconds?: number;
}

/**
 * Un fallo de intervals.icu → lo que ve el atleta.
 *
 *  · 429 → `limitado`.
 *  · Con SU token: 401/403 es que el permiso caducó o lo revocó → `sin-icu`
 *    (volver a conectar en /integraciones).
 *  · Con la clave del entrenador: 403/404 es que el atleta no le ha aceptado
 *    como entrenador en intervals.icu → `no-aceptado`. Un 401 ahí es la clave
 *    del entrenador mal puesta: no es cosa del atleta → `error`.
 *  · Lo demás (red, 5xx) → `error`.
 */
export function resultadoDeFalloIcu(fallo: FalloIcu, fuente: FuenteCredencial): RespuestaMandar {
  if (fallo.reason === "rate-limited" || fallo.status === 429) {
    return { resultado: "limitado", reintentarEnS: fallo.retryAfterSeconds };
  }
  if (fallo.reason === "no-api-key") return { resultado: "sin-icu" };
  const s = fallo.status;
  if (fuente === "athlete-token" && (s === 401 || s === 403)) return { resultado: "sin-icu" };
  if (fuente === "coach-key" && (s === 403 || s === 404)) return { resultado: "no-aceptado" };
  return { resultado: "error" };
}

/** ¿El origen de una petición de navegador es la app del atleta? Sin `Origin` (servidor a servidor), sí. */
export function origenPermitido(origen: string | null, permitidos: readonly string[]): boolean {
  if (!origen) return true;
  return permitidos.includes(origen);
}

/** Los orígenes de la app del atleta, de su URL pública (y localhost fuera de producción). */
export function origenesDeLaAppDelAtleta(urlAtleta: string | undefined, produccion: boolean): string[] {
  const out: string[] = [];
  try {
    if (urlAtleta) out.push(new URL(urlAtleta).origin);
  } catch {
    // URL mal escrita: sin origen de navegador permitido; servidor a servidor sigue.
  }
  if (!produccion) out.push("http://localhost:3001", "http://localhost:3000");
  return out;
}
