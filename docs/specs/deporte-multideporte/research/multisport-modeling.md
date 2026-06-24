# Modelado Extensible de Deportes Multideporte

**Fecha**: Junio 2026  
**Contexto**: Análisis de cómo evolucionar el modelo de datos de *Entrenos Online* desde triatlón hardcodeado hacia un sistema extensible que soporte triatlón, running, ciclismo, duatlón, acuatlón, swimrun, etc.

---

## 1. ESTRUCTURA DEPORTE → DISCIPLINAS

### Estado Actual
Hoy el sistema asume **triatlón = natación + ciclismo + carrera** como constante hardcodeada:
- Tablas `workouts_triathlon` con fases de tri específicas
- Volumen repartido en `TRI_TABLE` (proporciones fijas)
- Umbrales en columnas `ftp_cycling`, `css_swimming`, `vma_running`

### Modelo Propuesto: Tabla Composable

```sql
-- Tabla base de deportes (extensible)
sports {
  id: uuid PRIMARY KEY,
  code: 'TRI' | 'RUN' | 'BIKE' | 'DUATHLON' | 'AQUATHLON' | 'SWIMRUN' | ...
  name: varchar,
  description: text,
  is_multisport: boolean,  -- true para TRI/DUATHLON/AQUATHLON/SWIMRUN
  created_at: timestamp
};

-- Tabla de composición: qué disciplinas integran cada deporte
sport_disciplines {
  sport_id: fk(sports.id),
  discipline_id: fk(disciplines.id),
  sequence_order: int,  -- orden de ejecución (Tri: 1=swim, 2=bike, 3=run)
  min_volume_pct: decimal,  -- % mínimo de volumen (ej. swim siempre ≥10%)
  max_volume_pct: decimal,  -- % máximo (ej. swim típicamente ≤25%)
  PRIMARY KEY (sport_id, discipline_id)
};

-- Tabla de disciplinas (base reutilizable)
disciplines {
  id: uuid PRIMARY KEY,
  code: 'SWIM' | 'BIKE' | 'RUN'
  name: varchar,
  metric_type: 'pace' | 'power' | 'css',  -- unidad de medida fisiológica
  created_at: timestamp
};
```

### Ejemplos de Composición

| Sport | Disciplines | Orden | Min% | Max% |
|-------|-----------|-------|------|------|
| Triatlón Sprint | SWIM, BIKE, RUN | 1,2,3 | 10%, 35%, 25% | 25%, 50%, 45% |
| Triatlón Olímpico | SWIM, BIKE, RUN | 1,2,3 | 10%, 35%, 25% | 25%, 50%, 45% |
| Triatlón 70.3 | SWIM, BIKE, RUN | 1,2,3 | 10%, 35%, 25% | 25%, 50%, 45% |
| Ironman | SWIM, BIKE, RUN | 1,2,3 | 10%, 35%, 25% | 25%, 50%, 45% |
| Duatlón | RUN, BIKE, RUN | 1,2,3 | 20%, 35%, 20% | 30%, 50%, 30% |
| Acuatlón | SWIM, RUN | 1,2 | 25%, 35% | 40%, 50% |
| Swimrun | SWIM, RUN | 1,2 | 30%, 30% | 50%, 50% |
| Running Puro | RUN | 1 | 100% | 100% |
| Ciclismo Puro | BIKE | 1 | 100% | 100% |

**Ventaja**: Nuevas combinaciones (ej. SWIMRUN, DUATLÓN) sin alterar código.

---

## 2. NIVELES Y UMBRALES POR DISCIPLINA

### Estado Actual
Existen columnas hardcodeadas en `athletes`:
```sql
ftp_cycling INT,      -- watts
css_swimming DECIMAL, -- m/s
vma_running INT       -- km/h
```

Tabla `athlete_discipline_levels` ya existe y es reutilizable.

### Modelo Propuesto: Refactor a Tabla Normalizada

```sql
-- Refactor athlete_thresholds (normalizado por disciplina)
athlete_thresholds {
  id: uuid PRIMARY KEY,
  athlete_id: fk(athletes.id),
  discipline_id: fk(disciplines.id),
  threshold_value: decimal,  -- FTP, CSS, VMA
  metric_unit: 'W' | 'm/s' | 'km/h',
  tested_date: date,
  source: 'test' | 'estimated' | 'imported',
  UNIQUE (athlete_id, discipline_id)
};

-- Reutilizar: athlete_discipline_levels (ya existe)
-- { athlete_id, discipline_id, level: 1-10, updated_at }
```

### Compatibilidad Multideporte

Un atleta entrena triatlón + running puro:
- Niveles en SWIM, BIKE, RUN (3 disciplinas)
- Planes pueden estar en `sports.id='TRI'` o `sports.id='RUN'`
- Los umbrales se heredan de `athlete_thresholds`

```sql
-- Ejemplo: Atleta con nivel 7 en BIKE, nivel 5 en SWIM, nivel 6 en RUN
athlete_discipline_levels:
  (athlete_id=1, discipline_id='BIKE', level=7)
  (athlete_id=1, discipline_id='SWIM', level=5)
  (athlete_id=1, discipline_id='RUN', level=6)

-- Ejemplo: Umbrales testeados
athlete_thresholds:
  (athlete_id=1, discipline_id='BIKE', threshold_value=280, metric='W')
  (athlete_id=1, discipline_id='SWIM', threshold_value=1.25, metric='m/s')
  (athlete_id=1, discipline_id='RUN', threshold_value=16.5, metric='km/h')
```

**Ajustes mínimos**:
- Migrar `athletes.{ftp, css, vma}` → `athlete_thresholds` (backfill una sola vez)
- Vistas que lean desde `athlete_thresholds` en lugar de columnas de athletes
- No tocar `athlete_discipline_levels` (ya es extensible)

---

## 3. DISTANCIAS/EVENTOS POR DEPORTE

### Estado Actual
Hoy no existe tabla de distancias, se hardcodean en constantes (ej. TRIATHLON_DISTANCES).

### Modelo Propuesto

```sql
-- Distancias/Formatos por deporte
sport_distances {
  id: uuid PRIMARY KEY,
  sport_id: fk(sports.id),
  code: 'SPRINT' | 'OLYMPIC' | '70.3' | 'IRONMAN' | '5K' | '10K' | 'HALF' | 'MARATHON' | 'ULTRA',
  name: varchar,
  typical_duration_minutes: int,
  disciplines_breakdown: jsonb,  -- { SWIM: 1500m, BIKE: 40km, RUN: 10km }
  description: text,
  created_at: timestamp
};

-- Ejemplo: Triatlón Sprint
INSERT INTO sport_distances VALUES (
  ...,
  sport_id = (SELECT id FROM sports WHERE code='TRI'),
  code = 'SPRINT',
  name = 'Triatlón Sprint',
  typical_duration_minutes = 90,
  disciplines_breakdown = '{
    "SWIM": { "distance": 750, "unit": "m" },
    "BIKE": { "distance": 20, "unit": "km" },
    "RUN": { "distance": 5, "unit": "km" }
  }'
);
```

**Ventajas**:
- Nueva distancia (ej. ultra-triatlón) = INSERT, no recompilación
- Visualización clara: "Prep para Ironman" vs "Prep para 5K"
- Compatible con roadmap: micro-training puede consultar `sport_distances` para calibrar volumen

---

## 4. REPARTO DE VOLUMEN POR DISCIPLINA

### Estado Actual
Tabla `TRI_TABLE` y `RUN_TABLE` hardcodeadas en código. Ejemplo TRI_TABLE:

```javascript
const TRI_TABLE = {
  Prep: { S: 8, B: 20, R: 8 },       // 8% swim, 20% bike, 8% run
  Base1: { S: 12, B: 45, R: 15 },
  Base2: { S: 12, B: 45, R: 15 },
  Build1: { S: 15, B: 40, R: 25 },
  Peak: { S: 10, B: 30, R: 20 }
};
```

### Modelo Propuesto: Tabla Generalizada

```sql
-- Distribución de volumen por fase y deporte
sport_phase_distributions {
  id: uuid PRIMARY KEY,
  sport_id: fk(sports.id),
  phase_id: fk(phases.id),  -- Prep, Base, Build, Peak, Race, Transition
  discipline_id: fk(disciplines.id),
  volume_pct: decimal,  -- % del volumen semanal
  PRIMARY KEY (sport_id, phase_id, discipline_id)
};

-- Zonas de intensidad generalizadas (reutilizable)
discipline_zones {
  id: uuid PRIMARY KEY,
  discipline_id: fk(disciplines.id),
  zone_num: int (1-7),
  label: 'Z1 Recovery' | 'Z2 Endurance' | ...,
  low_pct_threshold: decimal,  -- % del umbral
  high_pct_threshold: decimal,
  intensity_tss_factor: decimal,  -- cómo impacta a TSS
  PRIMARY KEY (discipline_id, zone_num)
};
```

### Ejemplo: Distribución Triatlón vs Running

```sql
-- Triatlón: Fase Base
INSERT INTO sport_phase_distributions VALUES
  (sport='TRI', phase='Base', discipline='SWIM', volume_pct=12),
  (sport='TRI', phase='Base', discipline='BIKE', volume_pct=45),
  (sport='TRI', phase='Base', discipline='RUN', volume_pct=15);

-- Running Puro: Fase Base (distinto)
INSERT INTO sport_phase_distributions VALUES
  (sport='RUN', phase='Base', discipline='RUN', volume_pct=100);

-- Ciclismo Puro: Fase Base
INSERT INTO sport_phase_distributions VALUES
  (sport='BIKE', phase='Base', discipline='BIKE', volume_pct=100);
```

**Migración**:
- Extraer `TRI_TABLE` e `RUN_TABLE` a inserts SQL
- Refactorizar `periodization-engine.ts` para leer desde `sport_phase_distributions` en lugar de constantes hardcodeadas
- Reutilizar tabla `phases` existente

---

## 5. COMPATIBILIDAD MONOSPORT + MULTISPORT

### Pregunta Arquitectónica
¿Cómo un atleta entrena triatlón **y** running puro simultáneamente?

### Solución: Plans Independientes

```sql
-- Un atleta puede tener múltiples planes activos
training_plans {
  id: uuid PRIMARY KEY,
  athlete_id: fk(athletes.id),
  sport_id: fk(sports.id),  -- IMPORTANTE: vinculado a UN deporte
  name: varchar,
  start_date: date,
  end_date: date,
  status: 'draft' | 'active' | 'completed',
  PRIMARY KEY (athlete_id, sport_id)  -- 1 plan activo por deporte
};

-- Workouts siempre vinculados al plan + deporte
workouts {
  id: uuid,
  plan_id: fk(training_plans.id),
  discipline_id: fk(disciplines.id),  -- UNA sola disciplina
  tss: decimal,
  date: date,
  ...
};
```

### Ejemplo: Atleta Multideporte

```
Atleta: Miguel
├─ Plan: Triatlón Ironman (2026-06-01 a 2026-12-31)
│  ├─ Semana 1
│  │  ├─ Lun: SWIM 1h Z2 (TSS 60)
│  │  ├─ Mar: BIKE 2.5h Z2 (TSS 150)
│  │  ├─ Mié: RUN 45m Z2+Z3 (TSS 70)
│  │  └─ ...
│
└─ Plan: Running - Maratón Madrid (2026-10-01 a 2026-11-30)
   ├─ Semana 1
   │  ├─ Lun: RUN 8km Z2 (TSS 50)
   │  ├─ Mié: RUN 10km Z3 (TSS 70)
   │  └─ ...
```

**Ventajas**:
- Workouts de cada deporte son independientes (no se mezclan)
- `athlete_thresholds` se reutilizan (umbrales compartidos)
- `athlete_discipline_levels` se reutilizan (niveles compartidos)
- Panel: atleta ve "Triatlón: CTL 95" y "Running: CTL 75" separados

---

## 6. RECOMENDACIÓN: MODELO MÍNIMO EXTENSIBLE

### Tablas Nuevas

```sql
CREATE TABLE sports (
  id uuid PRIMARY KEY,
  code varchar UNIQUE,  -- 'TRI', 'RUN', 'BIKE', 'DUATHLON', etc.
  name varchar,
  is_multisport boolean DEFAULT false,
  created_at timestamp DEFAULT now()
);

CREATE TABLE disciplines (
  id uuid PRIMARY KEY,
  code varchar UNIQUE,  -- 'SWIM', 'BIKE', 'RUN'
  name varchar,
  metric_type varchar,  -- 'pace', 'power', 'css'
  created_at timestamp DEFAULT now()
);

CREATE TABLE sport_disciplines (
  sport_id uuid,
  discipline_id uuid,
  sequence_order int,
  min_volume_pct decimal,
  max_volume_pct decimal,
  PRIMARY KEY (sport_id, discipline_id),
  FOREIGN KEY (sport_id) REFERENCES sports(id),
  FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
);

CREATE TABLE sport_distances (
  id uuid PRIMARY KEY,
  sport_id uuid,
  code varchar,
  name varchar,
  typical_duration_minutes int,
  disciplines_breakdown jsonb,
  created_at timestamp DEFAULT now(),
  FOREIGN KEY (sport_id) REFERENCES sports(id)
);

CREATE TABLE sport_phase_distributions (
  sport_id uuid,
  phase_id uuid,
  discipline_id uuid,
  volume_pct decimal,
  PRIMARY KEY (sport_id, phase_id, discipline_id),
  FOREIGN KEY (sport_id) REFERENCES sports(id),
  FOREIGN KEY (phase_id) REFERENCES phases(id),
  FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
);
```

### Tablas Refactorizadas

```sql
-- REFACTOR: Migrar athlete.{ftp, css, vma} → athlete_thresholds
CREATE TABLE athlete_thresholds (
  id uuid PRIMARY KEY,
  athlete_id uuid,
  discipline_id uuid,
  threshold_value decimal,
  metric_unit varchar,  -- 'W', 'm/s', 'km/h'
  tested_date date,
  source varchar DEFAULT 'estimated',
  UNIQUE (athlete_id, discipline_id),
  FOREIGN KEY (athlete_id) REFERENCES athletes(id),
  FOREIGN KEY (discipline_id) REFERENCES disciplines(id)
);

-- REFACTOR: Vincular plans a sports
ALTER TABLE training_plans ADD COLUMN sport_id uuid;
ALTER TABLE training_plans ADD UNIQUE (athlete_id, sport_id);
ALTER TABLE training_plans ADD FOREIGN KEY (sport_id) REFERENCES sports(id);

-- REUTILIZAR: athlete_discipline_levels (ya existe, extensible)
-- REUTILIZAR: phases (ya existe)
```

### Seed Data Inicial

```sql
-- Disciplinas base
INSERT INTO disciplines (code, name, metric_type) VALUES
  ('SWIM', 'Swimming', 'css'),
  ('BIKE', 'Cycling', 'power'),
  ('RUN', 'Running', 'pace');

-- Deportes
INSERT INTO sports (code, name, is_multisport) VALUES
  ('TRI', 'Triathlon', true),
  ('DUATHLON', 'Duathlon', true),
  ('AQUATHLON', 'Aquathlon', true),
  ('SWIMRUN', 'Swimrun', true),
  ('RUN', 'Running', false),
  ('BIKE', 'Cycling', false);

-- Composición: Triatlón
INSERT INTO sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
SELECT s.id, d.id, 1, 10, 25 FROM sports s, disciplines d WHERE s.code='TRI' AND d.code='SWIM'
UNION ALL
SELECT s.id, d.id, 2, 35, 50 FROM sports s, disciplines d WHERE s.code='TRI' AND d.code='BIKE'
UNION ALL
SELECT s.id, d.id, 3, 25, 45 FROM sports s, disciplines d WHERE s.code='TRI' AND d.code='RUN';

-- Composición: Running Puro
INSERT INTO sport_disciplines (sport_id, discipline_id, sequence_order, min_volume_pct, max_volume_pct)
SELECT s.id, d.id, 1, 100, 100 FROM sports s, disciplines d WHERE s.code='RUN' AND d.code='RUN';
```

### Código Afectado (Refactorización)

1. **`periodization-engine.ts`**: Leer `sport_phase_distributions` en lugar de `TRI_TABLE` / `RUN_TABLE`
2. **`athlete-thresholds.ts`**: Consultar `athlete_thresholds` normalizado en lugar de columnas de athletes
3. **`library-workspace.tsx`**: Mostrar bloques/sesiones por deporte (tabs: Triatlón | Running)
4. **`catalog-generators.ts`**: Generar sesiones respetando `sport_phase_distributions`
5. **`integration.ts`**: Importar FIT y crear workouts con `discipline_id` correcto

---

## 7. GOTCHAS CRÍTICOS

| Gotcha | Implicación | Mitigation |
|--------|-----------|-----------|
| **Strava NO soporta multideporte nativo** | Importar desde Strava genera 3 activities, no 1 | Usar Garmin Connect o TrainingPeaks como fuente primaria |
| **FIT es obligatorio para multideporte** | TCX/GPX no preservan multiparte | Parser FIT + conversor a internal JSON |
| **Umbrales NO intercambiables** | FTP (cycling) ≠ VMA (running) ≠ CSS (swimming) | Tabla `athlete_thresholds` normalizada + validación |
| **Triatlón ≠ monosport en distribución Z2+Z3** | Atletismo puro: 30% Z2+Z3. Triatlón: 50-75% Z2 + 15% Z3 | `sport_phase_distributions` encapsula esto |
| **Periodización es determinista, no genérica** | Saltar "Peak" en triatlón es catastrófico | 6 fases obligatorias por deporte (Prep→Base→Build→Peak→Race→Transition) |
| **Duatlón != Triatlón sin natación** | Duatlón: 2 transiciones, otra distribución Z%. Triatlón: 3 transiciones | `sport_disciplines` + `sport_phase_distributions` distintos |

---

## 8. RESUMEN EJECUTIVO: 6 BULLETS

1. **Modelo de Datos**: Tablas `sports` + `disciplines` + `sport_disciplines` permiten componer cualquier deporte (TRI/DUATHLON/SWIMRUN/monosport) sin reescribir.

2. **Convivencia Mono+Multi**: Un atleta tiene 1 plan activo por deporte (training_plans.sport_id), workouts UNA disciplina c/u. Umbrales y niveles reutilizados.

3. **Reuso del Esquema Actual**: 
   - Migrar `athletes.{ftp, css, vma}` → `athlete_thresholds` (normalizar una sola vez)
   - Refactor `training_plans.sport_id` (agregar columna + UNIQUE)
   - Reutilizar `athlete_discipline_levels`, `phases`, `workouts` (con discipline_id)
   - Tabla nueva `sport_phase_distributions` (reemplaza hardcoding TRI_TABLE/RUN_TABLE)

4. **Distancias Extensibles**: Tabla `sport_distances` codifica Sprint/Olympic/70.3/Ironman por deporte (evita constantes).

5. **Periodización Determinista**: 6 fases (Prep→Base→Build→Peak→Race→Transition) + `sport_phase_distributions` encapsula % volumen por disciplina.

6. **Crítico**: Strava NO viable multideporte → Garmin FIT obligatorio. Umbrales por disciplina (FTP≠VMA≠CSS). Triatlón ≠ monosport en zonas.

---

## 9. TIMELINE DE IMPLEMENTACIÓN (FUTURE)

- **Fase 1 (Spike)**: Crear tablas base + seed data para TRI+RUN+BIKE monosport
- **Fase 2**: Migrar `athlete_thresholds`, refactor `periodization-engine.ts`
- **Fase 3**: Importador FIT + parser de multiparte
- **Fase 4**: UI multi-plan en biblioteca (tabs por deporte)
- **Fase 5**: Duatlón/Acuatlón/Swimrun (reutilizar modelo)

---

**Documento Preparado**: Junio 2026  
**Estado**: Research + Architecture Proposal  
**Siguiente paso**: Evaluar contra planes de roadmap (micro-training, live-gating, FIT import)
