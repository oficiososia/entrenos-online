/**
 * LA FIRMA DEL AVISO «AL RECIBIR» (migración 52): Nexo, al guardar una
 * petición pública, avisa a la app del entrenador para que la genere y la
 * entregue sola (`POST /api/preparar-carrera/al-recibir`). Las dos apps ya
 * comparten el secreto de la base `preparar_carrera`
 * (`PREPARAR_CARRERA_DB_SECRET`): con él se FIRMA el aviso (HMAC-SHA256 con
 * una clave derivada, nunca el secreto tal cual, y nunca viaja). Sin variables
 * nuevas en Vercel.
 *
 * La firma ata el expediente y la hora (5 minutos de margen): copiar un aviso
 * no sirve para otro expediente ni más tarde. Aunque alguien la falsificara, la
 * base vuelve a mirarlo TODO (`informe_auto_abrir`: interruptor, adulto, aviso
 * visto, primera versión y tope), y una segunda llamada da `ya_empezado`.
 *
 * Puro (sin `server-only`) y espejo idéntico en entrenos-atleta
 * (`npm run espejo:check`). Lo llaman `app/api/preparar-carrera/al-recibir`
 * (aquí, verifica) y `lib/preparacion-carrera/entrega-automatica.ts` (Nexo, firma).
 *
 * (55) La firma del BARRIDO (`/api/preparar-carrera/vencidas`): la misma idea,
 * con otra clave derivada y sin expediente (`vencidas.<ms>`). La firma
 * pg_cron + pg_net desde la base con el secreto guardado en Vault
 * (docs/entregables/aplicar-en-supabase/55b-programador-aviso-listo.sql, la
 * MISMA cuenta con `extensions.hmac`; la prueba la compara en PGlite).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** La cabecera del aviso: `<ms>.<hex>`. */
export const CABECERA_DE_LA_FIRMA = "x-preparar-firma";

/** La ruta de la app del entrenador que recibe el aviso. */
export const RUTA_AL_RECIBIR = "/api/preparar-carrera/al-recibir";

/** Cuánto vale una firma (en los dos sentidos: relojes un poco distintos). */
export const MARGEN_DE_LA_FIRMA_MS = 5 * 60_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function hmac(secreto: string, informeId: string, ms: number): string {
  const clave = createHmac("sha256", secreto).update("preparar-carrera:al-recibir").digest();
  return createHmac("sha256", clave).update(`${informeId.toLowerCase()}.${ms}`).digest("hex");
}

/** La cabecera firmada para este expediente y esta hora. */
export function firmarAlRecibir(secreto: string, informeId: string, ahoraMs: number): string {
  return `${ahoraMs}.${hmac(secreto, informeId, ahoraMs)}`;
}

/** ¿Es buena la firma de este aviso? Expediente con forma de uuid, hora dentro del margen e igual en tiempo constante. */
export function firmaValida(secreto: string | null | undefined, informeId: unknown, cabecera: string | null | undefined, ahoraMs: number): boolean {
  if (!secreto || typeof informeId !== "string" || !UUID.test(informeId) || !cabecera) return false;
  const m = /^(\d{10,16})\.([0-9a-f]{64})$/.exec(cabecera.trim());
  if (!m) return false;
  const ms = Number(m[1]);
  if (!Number.isSafeInteger(ms) || Math.abs(ahoraMs - ms) > MARGEN_DE_LA_FIRMA_MS) return false;
  const esperada = Buffer.from(hmac(secreto, informeId, ms), "hex");
  const recibida = Buffer.from(m[2]!, "hex");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}

/* ── (55) El barrido «vencidas» ─────────────────────────────────────────── */

/** La ruta de la app del entrenador que entrega lo que ya está en hora y manda los avisos «ya está listo». */
export const RUTA_VENCIDAS = "/api/preparar-carrera/vencidas";

function hmacVencidas(secreto: string, ms: number): string {
  const clave = createHmac("sha256", secreto).update("preparar-carrera:vencidas").digest();
  return createHmac("sha256", clave).update(`vencidas.${ms}`).digest("hex");
}

/** La cabecera firmada del barrido a esta hora (`<ms>.<hex>`, la misma cabecera que el aviso). */
export function firmarVencidas(secreto: string, ahoraMs: number): string {
  return `${ahoraMs}.${hmacVencidas(secreto, ahoraMs)}`;
}

/** ¿Es buena la firma del barrido? Hora dentro del margen e igual en tiempo constante. */
export function firmaDeVencidasValida(secreto: string | null | undefined, cabecera: string | null | undefined, ahoraMs: number): boolean {
  if (!secreto || !cabecera) return false;
  const m = /^(\d{10,16})\.([0-9a-f]{64})$/.exec(cabecera.trim());
  if (!m) return false;
  const ms = Number(m[1]);
  if (!Number.isSafeInteger(ms) || Math.abs(ahoraMs - ms) > MARGEN_DE_LA_FIRMA_MS) return false;
  const esperada = Buffer.from(hmacVencidas(secreto, ms), "hex");
  const recibida = Buffer.from(m[2]!, "hex");
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
}
