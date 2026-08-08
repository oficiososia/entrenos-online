import "server-only";

/**
 * Rate limit en memoria del proceso (per-instance).
 *
 * Limitación conocida: en despliegues multi-instancia (Fluid Compute con
 * múltiples warm starts) cada instancia mantiene su propia ventana. Para v1
 * con un único usuario (Borja) y volumen bajo, esto es suficiente. Migrar
 * a Vercel KV / Upstash si se llega a multiusuario real.
 */

type Bucket = {
  /** Timestamps de las requests dentro de la ventana, ms epoch. */
  hits: number[];
};

const buckets = new Map<string, Bucket>();

// Limpieza periódica para evitar leak de memoria.
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // 5 min
let cleanupTimer: ReturnType<typeof setInterval> | null = null;

function ensureCleanupTimer(maxWindowMs: number): void {
  if (cleanupTimer) return;
  cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      bucket.hits = bucket.hits.filter((t) => now - t <= maxWindowMs);
      if (bucket.hits.length === 0) {
        buckets.delete(key);
      }
    }
  }, CLEANUP_INTERVAL_MS);
  // No bloquear el cierre del proceso por este timer.
  cleanupTimer.unref?.();
}

export interface RateLimitResult {
  ok: boolean;
  /** Si ok=false, ms hasta que el caller pueda reintentar. */
  retryAfterMs?: number;
  /** Cuántas requests quedan en la ventana actual. */
  remaining: number;
}

/**
 * Sliding window in-memory rate limit.
 *
 * @param key Identificador único (ej. `${userId}:voice`).
 * @param max Máximo de requests permitidas en `windowMs`.
 * @param windowMs Ventana en milisegundos.
 */
export function checkRateLimit(
  key: string,
  max: number,
  windowMs: number,
): RateLimitResult {
  ensureCleanupTimer(windowMs);

  const now = Date.now();
  const bucket = buckets.get(key) ?? { hits: [] };

  // Descartar hits fuera de la ventana.
  bucket.hits = bucket.hits.filter((t) => now - t < windowMs);

  if (bucket.hits.length >= max) {
    const oldest = bucket.hits[0]!;
    const retryAfterMs = windowMs - (now - oldest);
    buckets.set(key, bucket);
    return { ok: false, retryAfterMs, remaining: 0 };
  }

  bucket.hits.push(now);
  buckets.set(key, bucket);
  return { ok: true, remaining: max - bucket.hits.length };
}

/**
 * SOLO PARA TESTS: vacía el estado del rate-limit entre casos. El `buckets` es
 * un Map a nivel de módulo (compartido en el proceso), así que sin resetear, N
 * llamadas seguidas al mismo `key` en un mismo fichero de test acaban chocando
 * con la ventana. No usar en producción.
 */
export function __resetRateLimitForTests(): void {
  buckets.clear();
}
