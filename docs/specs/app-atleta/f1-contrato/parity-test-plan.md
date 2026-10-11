# Test de paridad — `athlete_prescription` ↔ `effective-segments.ts`

> Revisado 2026-10-11: sigue sin construirse porque la RPC que vigila tampoco existe (ver
> [`README.md`](README.md)); los dos ficheros TS de referencia
> (`lib/workouts/effective-segments.ts`, `lib/workouts/assignment-segments.ts`) existen.

> BORRADOR F1. Diseña el guardarraíl que impide que la vista/RPC del atleta
> derive del hogar canónico TS. Vive en el **repo coach** (`entrenos-online`),
> donde ya están tanto el TS canónico como los tests de vitest.

## Por qué existe este test

El contrato firmado (plan-convergencia.md:49-53) dice: la precedencia de
warmup/cooldown tiene **un solo hogar** — `lib/workouts/effective-segments.ts`.
La RPC `athlete_prescription` **espeja** esa lógica en SQL. Sin un test que ate
las dos, la SQL y el TS derivan con el tiempo (alguien toca el orden de
substitución en un lado y no en el otro) y el atleta vuelve a ver una fotocopia
distinta de lo que el coach pinta. El test es el **anti-recurrencia**.

La clave: el test **no** debe reimplementar la precedencia para comparar contra
ella (eso sería un tercer encoding). Compara la salida de la RPC con la salida
de **`effectiveSegments(...)` ejecutado sobre los mismos fixtures** — la RPC no
puede "aprobar" copiando al TS porque la fuente de verdad del assert ES el TS.

## Qué ata exactamente

`athlete_effective_segments(session_id, override_warmup_id, override_cooldown_id)`
(SQL, en el borrador) debe producir, para cada fixture, **la misma secuencia**
(mismo `segment_kind` y mismo orden, `position` 0..n-1) que:

```ts
effectiveSegments({
  base:             session.segments,                    // session_segments de session_id
  overrideWarmup:   overrideWarmupSession?.segments ?? null,
  overrideCooldown: overrideCooldownSession?.segments ?? null,
})
```

es decir, el mismo input que arma `assignmentEffectiveSegments`
(`lib/workouts/assignment-segments.ts:50-60`). El campo comparado es la lista
ordenada de `{ segment_kind, position }` (el contrato mínimo de
`EffectiveSegmentLike`, `effective-segments.ts:22-27`) más las claves de
identidad de cada segmento (`workout_id`, `custom_description`) para detectar
substituciones mal ordenadas.

## Cómo corre (dos variantes, elegir en vivo)

### Variante 1 — contra una BD Postgres efímera (preferida)
1. `vitest` levanta un Postgres de test (testcontainers o el `supabase db` local)
   y aplica **todas** las migraciones + el borrador `athlete_prescription.draft.sql`.
2. Para cada fixture: `INSERT` de las `workout_sessions` + `session_segments`
   necesarias, luego `SELECT * FROM athlete_effective_segments($1,$2,$3)`.
3. En el mismo test, construir el `base`/`overrideWarmup`/`overrideCooldown` en
   memoria a partir de **las mismas filas** insertadas y llamar a
   `effectiveSegments(...)`.
4. `expect(sqlRows.map(pick)).toEqual(tsRows.map(pick))`.

> Esto es lo único que prueba que la SQL y el TS coinciden **de verdad**. Sin BD,
> solo se prueba el TS contra sí mismo.

### Variante 2 — golden/tabla (fallback si no hay Postgres en CI)
Si levantar Postgres en CI es caro: transcribir cada fixture a un `.sql` de
`SELECT` fijo y a su golden esperado, y en paralelo correr `effectiveSegments`
sobre el mismo fixture en TS; el test compara **TS vs golden** y un job separado
(manual o nightly) valida **SQL vs golden** contra la BD viva. Más frágil —
documentar que el golden se regenera SOLO desde la BD, nunca a mano.

## Batería de fixtures (mínima, cubre las trampas conocidas)

| # | Fixture | Qué prueba | Espera |
|---|---------|-----------|--------|
| F1 | **Nado en metros, sesión simple** | `volume_meters` viaja intacto, `segment_kind='main'`, sin warmup/cooldown | 1 segmento main, position 0 |
| F2 | **Sesión compuesta** (warmup + 2×main + cooldown en `session_segments`, sin override) | orden global warmup→middle→cooldown; se conservan los del base | 4 segmentos, positions 0..3, kinds `[warmup, main, main, cooldown]` |
| F3 | **Override de calentamiento** (base con warmup propio + `override_warmup_session_id` a otra pieza) | el override SUSTITUYE (no añade) → exactamente UN warmup, el del override; el warmup del base desaparece | warmup = segmentos de la pieza override, re-etiquetados; positions renumeradas |
| F4 | **Fuerza sin workout** (`workout_id` NULL, `session_id` NULL, solo `custom_description`) | `athlete_effective_segments` devuelve `[]`; la RPC entrega `custom_description` y `effective_segments = []` | `effective_segments` vacío, `custom_description` presente |
| F5 | **Override de vuelta a la calma** (cooldown) | simétrico a F3 en el otro extremo | cooldown = pieza override; base cooldown fuera |
| F6 | **Override warmup + cooldown a la vez** | los dos son independientes (effective-segments.ts:60-64) | warmup y cooldown ambos del override, middle del base |
| F7 | **Override "vaciado"** (pieza override existe pero con 0 segmentos) | array vacío TAMBIÉN cuenta como override → elimina el warmup del base (effective-segments.ts:41-45) | 0 warmup en la salida | 

> F7 es sutil y es la trampa que más fácil se rompe al portar a SQL: en el
> borrador, `p_override_warmup_id` NO nulo pero la pieza sin segmentos hace que
> `ov_warmup` sea vacío **y** `not exists (select 1 from ov_warmup)` sea TRUE →
> caería al warmup del base, DIVERGIENDO del TS (que trata "override presente,
> vacío" como "vaciar"). **Este fixture debe fallar con el borrador actual** y
> obliga a arreglar el helper (distinguir "id nulo" de "id no nulo con 0
> segmentos", p.ej. pasando un flag `p_has_warmup_override boolean` o comprobando
> existencia de la pieza, no de sus segmentos). Documentado como hallazgo.

## Fixtures que NO cubre (y por qué)
- **block-default como warmup**: hoy `effective-segments.ts`/`assignment-segments.ts`
  NO inyectan el block-default; la RPC tampoco (por paridad). No hay fixture que
  lo exija hasta que el humano decida cambiar el TS. Si se decide, añadir F8
  (workout con `default_warmup_session_id`, sin override → warmup = block-default)
  y cambiar TS **primero**, test **después**, vista al final.
- **planned_duration_s / planned_tss**: no son parte de `effectiveSegments`; se
  prueban aparte con un assert directo "la RPC devuelve el valor persistido, no
  uno recalculado" (fixture: nado con `planned_duration_s` no nulo → la RPC lo
  refleja; y `computePlannedTotals` NO se llama en el path del atleta).

## Criterio de hecho
- Los 7 fixtures pasan **con la BD real** (variante 1), salvo F7 que debe pasar
  **tras** arreglar el helper.
- El assert compara contra `effectiveSegments(...)` en vivo, no contra literales
  transcritos del TS.
- Tocar el orden de substitución en `effective-segments.ts` **sin** tocar la RPC
  rompe el test (verificado invirtiendo a propósito warmup/cooldown en un spike).
