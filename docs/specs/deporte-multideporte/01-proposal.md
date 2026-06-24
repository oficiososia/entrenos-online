# Deporte como Dimensión de Primera Clase / Multideporte — Propuesta

> Basado en la investigación de codebase en `research/current-model.md`, `research/sport-methodologies.md`, `research/multisport-modeling.md`.

---

## Problema

El sistema asume triatlón (natación + ciclismo + carrera) como constante estructural, no como un deporte configurable entre varios posibles. Esto produce tres clases de errores activos:

### Bug silencioso (activo hoy)
Un evento con `sport = 'bike'` o `sport = 'swim'` (valores válidos en `athlete_goal_events.sport`, según `20260603120000_phase_a_goal_events_and_tss_targets.sql:26`) cae en la rama triatlón del motor de volumen, porque `isRunningDistance()` devuelve `false` para cualquier distancia no-running y la única alternativa es `"triathlon"` (`discipline-volume.ts:17`). Resultado: un ciclista puro recibe sesiones de natación y carrera en su foto de volumen y plan semanal. Error silencioso — no hay excepción, solo datos incorrectos.

Lo mismo ocurre con `sport = 'duathlon'`: se le aplica TRI_TABLE con reparto tripartito incluyendo natación, que no forma parte del duatlón.

### Acoplamiento duro a 3 disciplinas
`DisciplineSessions` (`discipline-volume.ts:35-41`) tiene los campos `natacion | ciclismo | carrera` como atributos de objeto, no como filas de tabla. Añadir ciclismo de montaña, swimrun o triatlón invernal requiere cambiar el tipo TypeScript, las tres tablas de constantes (`TRI_TABLE`, `RUN_TABLE`, `TRI_TIME_SHARE`), y el bucle de seed (`seed-plan-volume-core.ts:191`).

### El RAG no tiene scope de deporte
La base de conocimiento tiene scope de metodología (`knowledge_documents.methodology_code`, migración `20260624140000_knowledge_methodology_scope.sql`) pero no de deporte. Un documento "Polarized training for running (pace zones)" se sirve indistintamente a un triatleta o a un ciclista, aplicando doctrina de carrera a planificación de bicicleta.

Igualmente, `training_methodologies` no declara a qué deportes aplica. El sistema podría ofrecer "Daniels VDOT" (exclusiva de running) a un ciclista puro sin ninguna advertencia.

---

## Objetivo

Hacer que el sistema gestione múltiples deportes (triatlón, running, ciclismo, duatlón, acuatlón...) de forma extensible (sin hardcoding a 3 disciplinas fijas), y que tanto el conocimiento RAG como las metodologías estén scopeados por deporte para no aplicar doctrina de un deporte a otro.

**Objetivo secundario explícito**: corregir el bug activo por el que `sport='bike'` y `sport='swim'` producen planes con disciplinas incorrectas.

---

## Alcance (lo que SÍ entra)

### Fase 1 — Scope RAG por deporte + fix bug + scope metodología (implementar pronto)

1. **`sport_code` en RAG**: añadir columna `sport_code` nullable a `knowledge_documents` y parámetro `filter_sport` al RPC `match_knowledge_chunks`, siguiendo el patrón idéntico de `methodology_code` / `filter_methodology`. Conocimiento transversal = `sport_code NULL`.

2. **`applicable_sports` en metodologías**: declarar en `training_methodologies` qué deportes puede usar cada metodología (array en columna JSONB o tabla de junction). El agente filtra metodologías disponibles según el deporte activo del atleta.

3. **Fix del bug de volumen**: definir el mapeo correcto de `athlete_goal_events.sport` → rama de volumen. Los valores `'bike'` y `'swim'` deben producir un plan mono-deporte correcto (solo ciclismo, solo natación) en lugar de caer en triatlón.

4. **Cómo se obtiene el deporte activo del atleta**: documentar el contrato de lectura — el campo `sport` del evento objetivo prioritario (`priority = 'A'`) de la periodización activa se usa como `sport_code` activo para búsquedas RAG y filtrado de metodologías.

### Fase 2 — Modelo de datos extensible (implementar después)

1. **Tabla `sports`**: catálogo de deportes con `code`, `name`, `is_multisport`.
2. **Tabla `sport_disciplines`**: composición deporte → disciplinas en orden de ejecución, con rangos de volumen `min_volume_pct` / `max_volume_pct`.
3. **Tabla `sport_distances`**: distancias canónicas por deporte (sprint/olímpico/70.3/ironman para triatlón; 5k/10k/medio/maratón para running; etc.).
4. **Tabla `sport_phase_distributions`**: reparto de volumen por disciplina × fase × deporte, reemplazando `TRI_TABLE`, `RUN_TABLE` y `TRI_TIME_SHARE` hardcodeadas.
5. **Variantes de metodología por deporte** (`methodology_sport_variants`): operacionalización de zonas por deporte (running → pace/VDOT; ciclismo → FTP; natación → CSS).
6. **Convivencia mono+multideporte**: un atleta puede tener planes activos en distintos deportes, reusando `athlete_discipline_levels` y las columnas de umbral existentes.

---

## No objetivos

| Feature | Por qué no entra |
|---------|-----------------|
| UI de selector de deporte en el formulario de periodización | Pertenece al roadmap de UX; la spec cubre el modelo de datos y las APIs |
| Importador FIT/TCX para actividades multideporte | Proyecto separado; requiere parser binario |
| Cálculo de TSS normalizado entre deportes (norma TSS como TrainingPeaks) | Fase 3 — requiere `athlete_thresholds` normalizado por disciplina |
| Migrar `athletes.ftp_cycling`, `athletes.css_swimming`, `athletes.vma_running` a tabla `athlete_thresholds` | Fase 2b — desbloqueado después de Fase 2 |
| Integración con Strava multi-deporte | Strava no es viable para multideporte nativo (`research/multisport-modeling.md §7`) |
| Duatlón, acuatlón, swimrun completos | Fase 2 soporta el modelo; el seed inicial solo cubre TRI/RUN/BIKE |

---

## Enfoque por fases

### Fase 1 — Bajo riesgo, mirror del patrón `methodology_code` (implementar ya)

Plazo estimado: 1–2 días. Sin cambios en lógica de periodización ni motores existentes.

```
Paso 1a: Migración — ALTER TABLE knowledge_documents ADD COLUMN sport_code text
Paso 1b: Migración — Actualizar RPC match_knowledge_chunks con filter_sport
Paso 1c: TS — Añadir sport a SearchOptions, searchKnowledge, KnowledgeChunk
Paso 1d: TS — Añadir sport a AI tool search_knowledge
Paso 1e: Seeder — Añadir sport_code a DocConfig y al upsert
Paso 1f: Migración — Añadir applicable_sports a training_methodologies
Paso 1g: Fix bug — Mapear sport='bike'/'swim'/'duathlon' a modalidad correcta
         en seed-plan-volume-core.ts y foto-fill.ts
```

### Fase 2 — Modelo extensible (implementar después de validar Fase 1)

Plazo estimado: 3–5 días.

```
Paso 2a: Migración — CREATE TABLE sports, sport_disciplines, sport_distances
Paso 2b: Migración — CREATE TABLE sport_phase_distributions
Paso 2c: Migración — CREATE TABLE methodology_sport_variants
Paso 2d: Seed — Poblar TRI/RUN/BIKE con datos de TRI_TABLE/RUN_TABLE existentes
Paso 2e: TS — Refactorizar discipline-volume.ts para leer sport_phase_distributions
Paso 2f: TS — Hacer ENDURANCE_DISCIPLINES y DisciplineSessions dinámicos por deporte
Paso 2g: TS — Actualizar system-prompt y disciplineEnum en tools.ts por deporte activo
```

---

## Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación |
|--------|-------------|---------|------------|
| La Fase 1 del fix del bug modifica `seed-plan-volume-core.ts` y rompe planes de triatlón existentes | Media | Alto | Tests unitarios sobre TRI_TABLE antes del fix; comparar output antes/después para atletas de triatlón |
| `applicable_sports` como array JSONB en `training_methodologies` dificulta queries relacionales | Baja | Medio | Para Fase 1 es suficiente; Fase 2 puede migrar a tabla junction `methodology_applicable_sports` si se necesitan queries complejas |
| El RPC `match_knowledge_chunks` con dos filtros (methodology + sport) produce intersección vacía para búsquedas estrictas | Baja | Medio | La semántica es siempre OR-con-NULL: `sport_code IS NULL OR sport_code = filter_sport` — el conocimiento transversal siempre está disponible |
| `disciplines` no tiene migración en el repo (pre-existente, `current-model.md §1.1`); el modelo de Fase 2 asume FKs a ella | Alta | Medio | Crear migración idempotente `CREATE TABLE IF NOT EXISTS disciplines` como primer paso de Fase 2 para tener la tabla bajo control |
| TRI_TABLE / RUN_TABLE son código TypeScript con lógica de negocio crítica; el refactor de Fase 2 puede introducir regresiones | Alta | Alto | Poblar `sport_phase_distributions` con exactamente los mismos valores que las tablas hardcodeadas; correr tests end-to-end de periodización antes de borrar las constantes |
| Sistema de prompts está hardcodeado para triatlón (`system-prompt.ts:4`: "Eres el asistente de un entrenador de triatlón") | Alta | Bajo (Fase 1) | Fix de identidad en Fase 2; en Fase 1 es una advertencia, no bloqueante |
