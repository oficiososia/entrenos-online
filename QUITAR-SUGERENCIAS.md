# Quitar «Mejoras de los atletas» (TEMPORAL)

La lista del entrenador de lo que mandan los atletas desde Nexo («Mandar una
mejora»). Todo aislado. Para quitarla, en UN commit:

## Borrar
- `app/(app)/sugerencias/` (page.tsx)
- `lib/sugerencias/` (sugerencias.ts, sugerencias.test.ts, sugerencias-queries.ts, migracion-sugerencias.test.ts)
- este fichero (`QUITAR-SUGERENCIAS.md`)

## Quitar líneas (marcadas «TEMPORAL»)
- `components/layout/nav-items.ts`: la entrada `{ href: "/sugerencias", label: "Mejoras", … }` (y su comentario) y `Lightbulb` del import de lucide.
- `docs/entregables/aplicar-en-supabase/LEEME.md`: el punto 10.

## Base de datos
- La migración `supabase/migrations/20261109100000_nexo_sugerencias.sql` y su copia
  `docs/entregables/aplicar-en-supabase/10-sugerencias.sql` se pueden borrar del repo
  (o dejar como historia) SOLO si se aplica también el `down`:
- Después de desplegar las dos apps sin la sección, pegar
  `docs/entregables/aplicar-en-supabase/10-sugerencias-QUITAR.sql` en el SQL Editor
  (borra la tabla `nexo_sugerencias` con sus filas y su función de trigger; exportarlas
  antes si se quieren guardar). Si se borra, borrar también ese fichero.

Comprobar: `git grep -n -i "sugerencias\|nexo_sugerencias"` sin resultados (salvo la migración, si se deja).

Nexo (`entrenos-atleta`) tiene su propio `QUITAR-SUGERENCIAS.md`.
