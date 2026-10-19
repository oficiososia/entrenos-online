/**
 * gym-exercisedb.tsx — El GIF de referencia y los músculos de un ejercicio de
 * gimnasio, sacados de su ficha de ExerciseDB (`lib/strength/exercisedb.ts`).
 *
 * Lo pinta la ficha del ejercicio (`gym-exercise-sheet.tsx`, Biblioteca >
 * Gimnasio). Solo existe para los ejercicios enlazados: si el `code` no tiene
 * `externalRef`, no pinta nada.
 *
 * Táctil (iPad): el GIF entero es un enlace de al menos 44 px que abre el GIF a tamaño
 * completo en otra pestaña (exercisedb.dev no tiene página por ejercicio: la
 * URL de la ficha es la API en JSON); no hay nada que dependa de hover. `<img loading="lazy">` y no
 * `next/image`: un GIF animado no se optimiza y el dominio remoto no está
 * configurado en `next.config.ts`.
 *
 * La mención «ExerciseDB · AscendAPI» (atribución de la licencia) sale aquí,
 * una vez, junto al GIF.
 */

import { enlaceExerciseDb, MENCION_EXERCISEDB } from "@/lib/strength/exercisedb";

export function GymExerciseDb({ code, name }: { code: string; name: string }) {
  const e = enlaceExerciseDb(code);
  if (!e) return null;

  return (
    <section className="flex flex-col gap-2" data-testid="gym-exercisedb">
      <a
        href={e.gif}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Ver ${name} en grande`}
        className="flex min-h-11 w-full items-center justify-center overflow-hidden rounded-md border border-border bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- GIF animado de un dominio externo: next/image no lo optimiza y no está configurado. */}
        <img src={e.gif} alt="" loading="lazy" decoding="async" className="h-48 w-auto max-w-full object-contain" />
      </a>

      <p className="text-sm">
        <span className="font-medium">{e.principales.join(" · ")}</span>
        {e.secundarios.length > 0 ? (
          <span className="text-muted-foreground"> · {e.secundarios.join(" · ")}</span>
        ) : null}
      </p>

      <p className="text-[11px] text-muted-foreground">{MENCION_EXERCISEDB}</p>
    </section>
  );
}
