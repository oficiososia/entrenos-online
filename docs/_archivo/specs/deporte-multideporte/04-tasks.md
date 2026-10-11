# Deporte como Dimensión de Primera Clase — Task Breakdown

> Las tareas están ordenadas por fase y por dependencias. Cada tarea es atómica: un solo PR o una sola sesión de agente.

---

## FASE 1 — Scope RAG + Fix Bug + Scope Metodología

### T-1.1 — Migración: `sport_code` en RAG

**Dependencias**: ninguna  
**Paralelizable con**: T-1.3, T-1.4, T-1.5, T-1.6

**Archivos a crear**:
- `supabase/migrations/20260625100000_knowledge_sport_scope.sql`

**Qué hace**:
1. `ALTER TABLE knowledge_documents ADD COLUMN IF NOT EXISTS sport_code text`.
2. Reemplaza `match_knowledge_chunks` con versión que acepta `filter_sport text default null` y añade `sport_code` al `RETURNS TABLE`.
3. La lógica de filtrado es `AND (kd.sport_code IS NULL OR kd.sport_code = filter_sport)` — idéntica a `filter_methodology`.

**Verificación**:
```sql
-- Insertar doc de prueba con sport_code='cycling'
-- Verificar que match_knowledge_chunks(embedding, filter_sport='running') NO lo devuelve
-- Verificar que match_knowledge_chunks(embedding, filter_sport=NULL) NO lo devuelve
-- Verificar que match_knowledge_chunks(embedding, filter_sport='cycling') SÍ lo devuelve
-- Verificar que match_knowledge_chunks(embedding, filter_sport='cycling', filter_methodology='polarized_80_20')
--   devuelve solo chunks que satisfacen AMBOS filtros
```

---

### T-1.2 — Migración: `applicable_sports` en metodologías

**Dependencias**: ninguna  
**Paralelizable con**: T-1.1, T-1.3, T-1.4, T-1.5, T-1.6

**Archivos a crear**:
- `supabase/migrations/20260625110000_methodology_applicable_sports.sql`

**Qué hace**:
1. `ALTER TABLE training_methodologies ADD COLUMN IF NOT EXISTS applicable_sports text[] NOT NULL DEFAULT '{}'`.
2. UPDATE con valores por metodología (ver `03-design.md §1E`).

**Verificación**:
```sql
-- SELECT code, applicable_sports FROM training_methodologies ORDER BY code
-- polarized_80_20 → '{running,cycling,swimming,triathlon}'
-- daniels_vdot    → '{running}' (si existe)
-- coggan_ftp      → '{cycling}' (si existe)

-- Query de filtrado funcional:
-- SELECT code FROM training_methodologies
--   WHERE applicable_sports = '{}' OR applicable_sports @> ARRAY['running']
-- Debe devolver polarized_80_20, pyramidal, friel, pero NO coggan_ftp
```

---

### T-1.3 — TypeScript: `lib/knowledge/search.ts`

**Dependencias**: T-1.1 aplicada en BD  
**Paralelizable con**: T-1.4, T-1.5

**Archivos a modificar**:
- `lib/knowledge/search.ts`

**Qué cambia**:
1. `KnowledgeChunk` → añadir `sportCode: string | null`.
2. `SearchOptions` → añadir `sport?: string | null`.
3. `searchKnowledge` → desestructurar `sport` de options; pasar `filter_sport: sport ?? null` al RPC.
4. Mapper de fila → añadir `sportCode: (row.sport_code as string | null) ?? null`.

**Verificación**:
- `tsc --noEmit` sin errores.
- Test manual en dev: `searchKnowledge('zonas ciclismo', { sport: 'cycling' })` tras seedear un doc con `sport_code='cycling'` devuelve ese doc.
- `searchKnowledge('zonas ciclismo', { sport: 'running' })` NO devuelve el doc `sport_code='cycling'`.

---

### T-1.4 — TypeScript: `lib/ai/knowledge-tools.ts`

**Dependencias**: T-1.3  
**Paralelizable con**: T-1.5

**Archivos a modificar**:
- `lib/ai/knowledge-tools.ts`

**Qué cambia**:
1. Añadir parámetro `sport: z.string().optional().describe(...)` al `inputSchema`.
2. Añadir `sport` al destructuring del `execute`.
3. Pasar `sport` a `searchKnowledge({ ..., sport })`.
4. Actualizar `description` de la tool para mencionar el parámetro sport y los valores esperados.

**Verificación**:
- `tsc --noEmit` sin errores.
- El parámetro `sport` aparece en el schema JSON de la tool cuando se imprime el objeto `knowledgeTools`.
- Una llamada de prueba al endpoint de IA con `{ query: "zonas running", sport: "running" }` no produce errores de validación Zod.

---

### T-1.5 — TypeScript: `scripts/seed-knowledge-base.ts`

**Dependencias**: T-1.1 aplicada en BD  
**Paralelizable con**: T-1.3, T-1.4

**Archivos a modificar**:
- `scripts/seed-knowledge-base.ts`

**Qué cambia**:
1. `DocConfig` → añadir `sport_code?: string | null`.
2. Upsert → añadir `sport_code: doc.sport_code ?? null` al objeto de inserción.

**Verificación**:
- Ejecutar `npx tsx scripts/seed-knowledge-base.ts` sin errores.
- `SELECT title, sport_code FROM knowledge_documents` — los docs existentes tienen `sport_code IS NULL`.
- Añadir un doc de prueba con `sport_code: 'running'` y re-ejecutar → la fila tiene `sport_code = 'running'`.

---

### T-1.6 — Fix bug: `lib/periodization/discipline-volume.ts`

**Dependencias**: ninguna  
**Paralelizable con**: T-1.1, T-1.2, T-1.3, T-1.7

**Archivos a modificar**:
- `lib/periodization/discipline-volume.ts`

**Qué cambia**:
1. `Modality` → ampliar type a `"triathlon" | "running" | "cycling" | "swimming" | "duathlon"`.
2. Añadir constantes `CYCLING_SESSIONS`, `SWIMMING_SESSIONS`, `DUATHLON_SESSIONS` (ver `03-design.md §1F`).
3. Añadir nuevas ramas en `resolveWeeklySessionsByDiscipline` para `"cycling"`, `"swimming"`, `"duathlon"`.
4. Añadir nuevas ramas en `resolveDisciplineHours` para las nuevas modalidades.
5. Ampliar `FALLBACK_WEEKLY_HOURS` con las nuevas modalidades.

**Verificación**:
- `tsc --noEmit` sin errores (especialmente: `Record<Modality, ...>` debe cubrir todos los casos).
- Test unitario: `resolveWeeklySessionsByDiscipline({ modality: "cycling", phase: "build", ... })` → `{ natacion: 0, ciclismo: 5, carrera: 0 }`.
- Test unitario: `resolveWeeklySessionsByDiscipline({ modality: "swimming", phase: "base", ... })` → `{ natacion: 4, ciclismo: 0, carrera: 0 }`.
- Test unitario: `resolveWeeklySessionsByDiscipline({ modality: "duathlon", phase: "peak", ... })` → `{ natacion: 0, ciclismo: M, carrera: K }` con `M > 0` y `K > 0`.
- Test de no-regresión: todos los valores de triatlón e ironman siguen siendo idénticos a los actuales.
- Test de no-regresión: running marathon sigue dando `{ natacion: 0, ciclismo: 0, carrera: N }`.

---

### T-1.7 — Fix bug: `lib/periodization/seed-plan-volume-core.ts` + `foto-fill.ts`

**Dependencias**: T-1.6  
**Paralelizable con**: ninguna (depende de T-1.6)

**Archivos a modificar**:
- `lib/periodization/seed-plan-volume-core.ts`
- `lib/periodization/foto-fill.ts`
- `lib/periodization/foto-fill-core.ts`

**Qué cambia en `seed-plan-volume-core.ts`**:
1. Extraer nueva función pura `resolveModality(sport: string | null | undefined, distance: EventDistance): Modality` (ver `03-design.md §1F`).
2. Reemplazar línea 118 con: `const modality = resolveModality(linked?.sport, distance)`.
3. Si `linked` ya está disponible en ese contexto (líneas 113-119), `linked?.sport` es el campo `sport` de `athlete_goal_events`.

**Qué cambia en `foto-fill.ts`**:
1. Añadir función `getEnduranceDisciplines(sport?: string | null): readonly string[]` que devuelve el subconjunto correcto de disciplinas para el deporte.
2. Mantener `ENDURANCE_DISCIPLINES` como constante del caso por defecto (triatlón).

**Qué cambia en `foto-fill-core.ts`**:
1. Pasar `sport` (del contexto de la periodización) a `getEnduranceDisciplines()`.

**Verificación**:
- Test unitario `resolveModality('bike', 'custom')` → `"cycling"`.
- Test unitario `resolveModality('swim', 'custom')` → `"swimming"`.
- Test unitario `resolveModality('duathlon', 'custom')` → `"duathlon"`.
- Test unitario `resolveModality('triathlon', 'ironman')` → `"triathlon"`.
- Test unitario `resolveModality(null, 'marathon')` → `"running"` (isRunningDistance fallback).
- Test unitario `resolveModality('run', 'custom')` → `"running"` (sport='run' tiene prioridad sobre distance).
- Test e2e (manual o integración): crear periodización con evento `sport='bike'` → foto de volumen tiene `{ natacion: 0, ciclismo: N, carrera: 0 }`.
- Test e2e: crear periodización con evento `sport='triathlon', distance='ironman'` → mismos valores que antes del fix.

---

### T-1.8 — Integración y test de aceptación Fase 1

**Dependencias**: T-1.1 a T-1.7 completas

**Qué hacer**:
1. Ejecutar el seeder completo `npx tsx scripts/seed-knowledge-base.ts`.
2. Verificar en Supabase: `SELECT sport_code, methodology_code, title FROM knowledge_documents` — todos los docs existentes tienen `sport_code IS NULL`.
3. Verificar metodologías: `SELECT code, applicable_sports FROM training_methodologies`.
4. Abrir el copiloto con un atleta cuyo evento tenga `sport='bike'` y preguntar sobre "distribución de volumen". El RAG con `sport='cycling'` no debe devolver docs de running.
5. Verificar: una metodología con `applicable_sports='{running}'` no aparece en el dropdown de metodologías para un atleta de ciclismo (esto puede ser solo una verificación de query, la UI puede estar fuera de scope).

**Criterio de aceptación final Fase 1**:
- [ ] `match_knowledge_chunks(embedding, filter_sport='running')` no devuelve ninguna fila con `sport_code='cycling'`
- [ ] `match_knowledge_chunks(embedding, filter_sport=null)` no devuelve ninguna fila con `sport_code IS NOT NULL`
- [ ] Una metodología con `applicable_sports='{running}'` no se devuelve para sport='cycling' en la query de filtrado
- [ ] `resolveModality('bike', 'custom')` → `"cycling"` (test unitario pasa)
- [ ] `resolveModality('swim', 'custom')` → `"swimming"` (test unitario pasa)
- [ ] `resolveModality('triathlon', 'ironman')` → `"triathlon"` (no hay regresión)
- [ ] Un ciclista puro (sport='bike') recibe `DisciplineSessions = { natacion: 0, ciclismo: N, carrera: 0 }`
- [ ] El seeder corre sin errores y docs existentes mantienen `sport_code IS NULL`

---

## FASE 2 — Modelo de datos extensible

### T-2.1 — Migración: tabla `sports` + `sport_disciplines`

**Dependencias**: Fase 1 completa  
**Paralelizable con**: ninguna (es la base de las tablas siguientes)

**Archivos a crear**:
- `supabase/migrations/20260630100000_sports_multisport_model.sql`

**Qué hace**:
1. `CREATE TABLE IF NOT EXISTS disciplines` (idempotente — ya existe, sin migración).
2. `CREATE TABLE sports (id, code, name, is_multisport, created_at)`.
3. `CREATE TABLE sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)`.
4. `CREATE TABLE sport_distances (id, sport_id, code, name, typical_duration_minutes, disciplines_breakdown)`.
5. `CREATE TABLE sport_phase_distributions (sport_id, phase_code, discipline_id, sessions_per_week, volume_pct)`.
6. `CREATE TABLE methodology_sport_variants (methodology_id, sport_code, zone_definitions, measurement_unit)`.

**Verificación**:
- `\dt` en psql muestra todas las tablas nuevas.
- `\d sport_disciplines` muestra las FKs correctas a `sports` y `disciplines`.
- La migración es re-ejecutable sin errores (todos los `CREATE TABLE IF NOT EXISTS`).

---

### T-2.2 — Seed deportes iniciales y composición

**Dependencias**: T-2.1

**Archivos a crear**:
- `supabase/migrations/20260630100100_seed_sports.sql`

**Qué hace**:
1. Insert de deportes: `triathlon`, `running`, `cycling`, `swimming`, `duathlon`.
2. Insert de composición en `sport_disciplines`:
   - Triatlón: swim(1), bike(2), run(3) con rangos de volumen de `research/multisport-modeling.md §1`
   - Running: solo run
   - Cycling: solo bike
   - Swimming: solo swim
   - Duatlón: bike(1), run(2)
3. Insert de distancias en `sport_distances`:
   - Triatlón: sprint, olympic, 70.3, ironman
   - Running: 5k, 10k, half_marathon, marathon, ultra

**Verificación**:
```sql
-- Verificar composición triatlón
SELECT d.code, sd.sequence_order, sd.min_volume_pct, sd.max_volume_pct
FROM sport_disciplines sd
JOIN disciplines d ON d.id = sd.discipline_id
JOIN sports s ON s.id = sd.sport_id
WHERE s.code = 'triathlon'
ORDER BY sd.sequence_order;
-- Debe devolver: natacion(1), ciclismo(2), carrera(3)

-- Verificar que running solo tiene carrera
SELECT COUNT(*) FROM sport_disciplines sd
JOIN sports s ON s.id = sd.sport_id WHERE s.code = 'running';
-- Debe ser 1
```

---

### T-2.3 — Seed `sport_phase_distributions` desde TRI_TABLE/RUN_TABLE

**Dependencias**: T-2.2

**Archivos a crear**:
- `supabase/migrations/20260630100200_seed_sport_phase_distributions.sql`

**Qué hace**: Convertir literalmente las constantes de `discipline-volume.ts:58-149` a filas SQL. Cada celda de `TRI_TABLE` se convierte en una fila `(sport_id='triathlon', phase_code, discipline_id, sessions_per_week)`. Cada celda de `TRI_TIME_SHARE` alimenta `volume_pct` para las mismas filas. Cada fila de `RUN_TABLE` se convierte en `(sport_id='running', phase_code, discipline_id='carrera', sessions_per_week, volume_pct=100)`.

**Verificación**:
```sql
-- Verificar que TRI_TABLE.ironman.build se preserva
SELECT d.code, spd.sessions_per_week, spd.volume_pct
FROM sport_phase_distributions spd
JOIN sports s ON s.id = spd.sport_id
JOIN disciplines d ON d.id = spd.discipline_id
WHERE s.code = 'triathlon' AND spd.phase_code = 'build'
ORDER BY d.code;
-- Debe devolver natacion=4/0.11, ciclismo=4/0.61, carrera=4/0.28
-- (coincide con discipline-volume.ts:74 y :137)

-- Verificar que volume_pct suma 100 por (sport, phase)
SELECT sport_id, phase_code, SUM(volume_pct) as total
FROM sport_phase_distributions
GROUP BY sport_id, phase_code;
-- Todas las filas deben tener total = 100.00
```

---

### T-2.4 — Refactor: `discipline-volume.ts` lee desde `sport_phase_distributions`

**Dependencias**: T-2.3

**Archivos a modificar**:
- `lib/periodization/discipline-volume.ts`

**Qué hace**: Reemplazar las constantes `TRI_TABLE`, `RUN_TABLE`, `TRI_TIME_SHARE` y los `Record<Modality, ...>` hardcodeados por queries a `sport_phase_distributions`. Las funciones `resolveWeeklySessionsByDiscipline` y `resolveDisciplineHours` deberán ser async y recibir un `supabaseClient`.

**Precaución**: este es el cambio de mayor riesgo. Ejecutar las pruebas de no-regresión de T-1.6 tras aplicar este cambio.

**Verificación**:
- Los tests unitarios de T-1.6 siguen pasando con los mismos valores.
- Test de integración: generar un plan de triatlón ironman produce los mismos mesociclos que antes del refactor.
- Las constantes `TRI_TABLE`, `RUN_TABLE`, `TRI_TIME_SHARE` pueden eliminarse del archivo (son letra muerta una vez que las queries funcionan).

---

### T-2.5 — Refactor: `foto-fill.ts` con disciplinas dinámicas

**Dependencias**: T-2.2

**Archivos a modificar**:
- `lib/periodization/foto-fill.ts`
- `lib/periodization/foto-fill-core.ts`

**Qué hace**: La función `getEnduranceDisciplines(sport?)` de Fase 1 se amplía para leer desde `sport_disciplines` en lugar de tener arrays hardcodeados por deporte. Permite cualquier deporte futuro sin cambios de código.

**Verificación**:
- Un deporte nuevo insertado en `sports`/`sport_disciplines` hace que `getEnduranceDisciplines` devuelva sus disciplinas correctas sin cambios de código TypeScript.

---

### T-2.6 — Actualizar `lib/ai/tools.ts` y `system-prompt.ts`

**Dependencias**: T-2.2

**Archivos a modificar**:
- `lib/ai/tools.ts`
- `lib/ai/system-prompt.ts`

**Qué hace**:
1. `tools.ts:59` — `disciplineEnum` actualmente hardcodeado a `["natacion", "ciclismo", "carrera"]`. En Fase 2, el enum debe ser dinámico basado en las disciplinas del deporte activo, o ampliado a todas las disciplinas posibles. Decisión de implementación: el enum se pasa como contexto al cargar el prompt en lugar de ser una constante estática.
2. `system-prompt.ts` — La identidad "Eres el asistente de un entrenador de triatlón" se convierte en "Eres el asistente de un entrenador de {sport_name}". El `sport_name` se inyecta en el prompt según el deporte activo de la periodización.

**Verificación**:
- Un atleta de ciclismo ve en la UI de copiloto que el asistente se presenta como "asistente de un entrenador de ciclismo".
- El LLM puede proponer workouts de `ciclismo` para un ciclista (la disciplina aparece en el enum del tool).

---

### T-2.7 — Integración y test de aceptación Fase 2

**Dependencias**: T-2.1 a T-2.6 completas

**Criterio de aceptación final Fase 2**:
- [ ] `SELECT * FROM sports` devuelve triatlón, running, ciclismo, natación, duatlón
- [ ] `SELECT sessions_per_week, volume_pct FROM sport_phase_distributions WHERE sport='triathlon' AND phase='build' AND discipline='natacion'` devuelve `4, 11.00` (coincide con `TRI_TABLE.olympic.build.natacion`)
- [ ] La suma de `volume_pct` por `(sport_id, phase_code)` es siempre 100
- [ ] Un plan de triatlón ironman generado post-refactor produce los mismos mesociclos que uno pre-refactor (comparar con snapshot guardado)
- [ ] Un deporte nuevo insertado en `sports`/`sport_disciplines` sin cambios de código TypeScript se puede usar como deporte activo en `resolveModality` y `getEnduranceDisciplines`
- [ ] El copiloto para un atleta de ciclismo se presenta como "entrenador de ciclismo" y puede proponer workouts de ciclismo
- [ ] La metodología `daniels_vdot` (si existe) NO aparece disponible para un atleta de ciclismo

---

## Resumen de dependencias

```
T-1.1 ─────────────────────┐
T-1.2 (independiente)      │
T-1.3 (depende T-1.1) ─────┤
T-1.4 (depende T-1.3)      │
T-1.5 (depende T-1.1) ─────┤
T-1.6 (independiente) ─────┼─── T-1.7 ─── T-1.8
T-1.2 se verifica en T-1.8 ┘

T-1.8 ─── T-2.1 ─── T-2.2 ─── T-2.3 ─── T-2.4
                      └──────── T-2.5
                      └──────── T-2.6
T-2.4 + T-2.5 + T-2.6 ─── T-2.7
```

Las tareas T-1.1 a T-1.6 son paralelizables entre sí (excepto T-1.7 que depende de T-1.6). T-1.3, T-1.4, T-1.5 son paralelizables entre sí (tres archivos TypeScript independientes).
