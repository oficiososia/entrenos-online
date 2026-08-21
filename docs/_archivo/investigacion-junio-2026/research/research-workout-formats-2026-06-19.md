# Investigación Comparativa: Formatos de Workout Estructurado
## Zwift, Garmin Connect, Xert

**Fecha**: 2026-06-19  
**Objetivo**: Extraer primitivas mínimas comunes para diseñar un modelo limpio de estructura de workout.

---

## 1. ZWIFT (.zwo - XML)

### Especificación de Formato

Zwift usa un formato XML puro, documentado en [h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference).

#### Estructura Base

```xml
<?xml version="1.0" encoding="utf-8"?>
<workout_file>
  <name>Basic Training Session</name>
  <author>Coach Name</author>
  <description>Simple structured workout</description>
  <sportType>bike</sportType>
  <workout>
    <!-- Contenido de workout -->
  </workout>
</workout_file>
```

#### Primitivas Principales

| Elemento | Atributos | Descripción |
|----------|-----------|-------------|
| **Warmup** | `Duration` (seg), `PowerLow` (% FTP), `PowerHigh` (% FTP), `Cadence` (rpm) | Fase inicial con ramp-up progresivo |
| **SteadyState** | `Duration` (seg), `Power` (% FTP), `Cadence`, `FailThresholdDuration` (seg) | Esfuerzo constante sostenido |
| **IntervalsT** | `OnDuration` (seg), `OffDuration` (seg), `OnPower` (% FTP), `OffPower` (% FTP), `Repeat` (count), `Cadence` | On/off repetidos; más compacto que repetir manualmente |
| **Ramp** | `Duration` (seg), `PowerLow`, `PowerHigh`, `Cadence` | Progresión lineal entre dos potencias |
| **Cooldown** | `Duration`, `PowerLow`, `PowerHigh`, `Cadence` | Recuperación con ramp-down |
| **FreeRide** | `Duration` (seg), `FlatRoad` (bool), `ftptest` (bool) | Pilotaje no estructurado |

#### Ejemplo XML Completo

```xml
<?xml version="1.0" encoding="utf-8"?>
<workout_file>
  <name>SST (short)</name>
  <author></author>
  <description>Sweet Spot Training will give great bang for buck.</description>
  <sportType>bike</sportType>
  <workout>
    <Warmup Duration="300" PowerLow="0.30000001" PowerHigh="0.69999999" Cadence="90">
      <textevent timeoffset="20" message="Welcome to SST workout"/>
      <textevent timeoffset="120" message="get your cadence up to 90-100rpm" y="270"/>
    </Warmup>
    <IntervalsT Repeat="4" OnDuration="300" OnPower="0.96" OffDuration="300" OffPower="0.88" Cadence="95">
    </IntervalsT>
    <Cooldown Duration="300" PowerLow="0.5" PowerHigh="0.30000001" Cadence="85"/>
  </workout>
</workout_file>
```

#### Características Clave

- **Duración primaria**: TODO en segundos (tiempo como dimensión única)
- **Potencia**: % FTP (0.0–2.0 típico)
- **Cadencia**: Opcional, RPM
- **Eventos de texto**: `<textevent>` para coaching inline
- **Sin distancia**: No hay soporte nativo para distancia (solo bike/treadmill)
- **Repeat compacto**: `IntervalsT` evita anidar—solo `Repeat` count

---

## 2. GARMIN CONNECT (JSON API + FIT Binary)

### Especificación de Formato

Garmin NO publica oficialmente su schema JSON. Se infiere de reverse engineering (exportar workout y analizar JSON). La [documentación oficial FIT](https://developer.garmin.com/fit/) es binaria y requiere acceso profesional.

#### Modelo de Datos (DSL YAML → JSON)

Garmin workouts se pueden definir como YAML y convertirse a JSON. Ejemplo:

```yaml
name: "Easy 10K with some strides"
description: |
  Easy 10K run at a conversational pace. 
  In the last 2K, do 4x20sec strides at 80% effort.
settings:
  type: "running"
  zones: 
    easy: "5:10-5:35"         # min/km
    intervall: "3:20-3:40"
    rest: "5:30-10:00"
steps:
  - { zone: "easy", distance: "8km" }
  - &STRIDES
    - &FAST { zone: "intervall", duration: "0:20" }
    - &SLOW { zone: "rest", duration: "1:30" }
  - *STRIDES
  - *STRIDES
  - *STRIDES
  - !include inc/cooldown.yaml
```

#### Tipos de Steps

| Step Type | Attributes | Uso |
|-----------|-----------|-----|
| **Warmup** | `condition` (time/distance), `target` (zone/pace/HR) | Inicialización |
| **Main** | `duration` o `distance`, `target` (zona/potencia/pace) | Esfuerzo principal |
| **Rest** | `duration` o `distance`, `target` (zona baja) | Recuperación |
| **Cooldown** | `duration` o `distance`, `target` | Enfriamiento |
| **Repeat** | `count`, anidación de steps internos | Grupo repetido |

#### Targets Soportados (varían por deporte)

**Cycling:**
- Potencia (watts o zona FTP)
- HR (zona cardíaca o rango bpm)
- Cadencia
- Velocidad

**Running:**
- Pace (min/km o min/milla)
- HR (zona o rango)
- Cadencia

**Swimming:**
- Distancia
- Tipo de trazo
- Equipamiento (aletas, pull-buoy, etc.)

#### Duración vs Distancia

- **Cycling**: típicamente tiempo (minutos/segundos)
- **Running**: distancia (km, millas) O tiempo
- **Swimming**: distancia (metros) o tiempo

#### Ejemplo JSON Teórico (reverse engineered)

```json
{
  "workoutId": 12345,
  "workoutName": "VO2max Intervals",
  "description": "5x3min @ 120% FTP",
  "sportType": "cycling",
  "steps": [
    {
      "stepId": 1,
      "type": "warmup",
      "duration": 600,
      "volumeTarget": {
        "targetType": { "workoutTargetTypeId": 1, "workoutTargetTypeKey": "power.zone" },
        "zoneNumber": 2
      }
    },
    {
      "stepId": 2,
      "type": "repeat",
      "repeatCount": 5,
      "steps": [
        {
          "stepId": 2.1,
          "type": "main",
          "duration": 180,
          "volumeTarget": {
            "targetType": { "workoutTargetTypeId": 1, "workoutTargetTypeKey": "power.zone" },
            "zoneNumber": 6
          }
        },
        {
          "stepId": 2.2,
          "type": "rest",
          "duration": 120,
          "volumeTarget": {
            "targetType": { "workoutTargetTypeId": 1, "workoutTargetTypeKey": "power.zone" },
            "zoneNumber": 1
          }
        }
      ]
    },
    {
      "stepId": 3,
      "type": "cooldown",
      "duration": 300,
      "volumeTarget": {
        "targetType": { "workoutTargetTypeId": 1, "workoutTargetTypeKey": "power.zone" },
        "zoneNumber": 1
      }
    }
  ]
}
```

#### Características Clave

- **Duración Y distancia**: Ambas soportadas (ej: `"distance": "8km"` o `"duration": 600`)
- **Repeat groups**: Anidación explícita de `steps` dentro de repeat
- **Targets parametrizados**: Zona, rango, ramp, valor específico (per deporte)
- **Multi-deporte**: Cycling, running, swimming con targets diferentes
- **Limitación**: Máximo 50 pasos totales por workout
- **FIT binary**: `skipLastRestStep` en repeat groups para optimizar exportación binaria
- **NO documentación oficial**: Reverse-engineered; valores `workoutTargetTypeId` varían

#### Recursos

- [mkuthan/garmin-workouts](https://github.com/mkuthan/garmin-workouts) — Tool Python con ejemplos YAML
- [alfranz/garmin-workouts](https://github.com/alfranz/garmin-workouts) — JSON storage + YAML DSL
- [Structured Workout Format](https://structuredworkoutformat.dev/) — Formato JSON abierto, exporta a Garmin

---

## 3. XERT (SMART Workouts)

### Especificación de Formato

Xert soporta importación de **ERG**, **MRC**, **ZWO**, y propios **SMART workouts**. API requiere autenticación.

#### Formatos Importables

**ERG (watts absolutos):**

```
[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = FTP Test
FILE NAME = ftp_test.erg
FTP = 220
MINUTES WATTS
[END COURSE HEADER]
[COURSE DATA]
0.00 100
5.00 150
10.00 200
15.00 150
20.00 50
[END COURSE DATA]
```

- Dos columnas: **Minutos (decimal)** y **Potencia (watts absolutos)**
- Primera fila = inicio a valor base
- Transiciones → puntos intermedios
- Soporta cualquier valor de potencia

**MRC (% FTP):**

```
[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = Umbrales
FILE NAME = threshold.mrc
MINUTES PERCENT
[END COURSE HEADER]
[COURSE DATA]
0.00 50
6.60 50
6.60 140
7.98 140
7.98 50
14.00 50
[END COURSE DATA]
```

- Dos columnas: **Minutos (decimal)** y **% FTP**
- Puntos en pares (fin intervalo anterior → inicio nuevo)
- Evita ambigüedad en rampas

#### SMART Workouts (Xert Nativo)

**Componentes:**

| Tipo | Parámetro | Descripción |
|------|-----------|-------------|
| **Warmup** | Duration, Target MPA, Power range | Calentamiento adaptativo |
| **SteadyState** | Duration, Power (watts o % FTP) | Esfuerzo constante |
| **Interval** | Work duration, Work power, Rest duration, Rest power, Repeat | Intervalos tradicionales |
| **Ramp** | Duration, PowerStart, PowerEnd | Rampa lineal |
| **Cooldown** | Duration, Power range | Recuperación |
| **SMART Interval** | Target MPA (% TP, % PP, % Reserve), Duration mode, Power mode | Adaptativo per atleta |

**Target MPA Opciones:**

- `%TP` — Porcentaje del Threshold Power
- `%PP` — Porcentaje del Peak Power
- `%Reserve` — TP + %(PP-TP)
- Watts específicos

**SMART Adaptation:**

- **Duration dinámica**: Intervalo continúa hasta alcanzar MPA target
- **Power dinámica**: Potencia se ajusta en vivo para converger a MPA target
- Basado en **Fitness Signature** del atleta (TP, PP, AEO)
- Cada segundo recalcula MPA disponible vs target

#### Ejemplo JSON (teórico, inferido)

```json
{
  "success": true,
  "workout": {
    "name": "VO2max SMART",
    "description": "Adaptive VO2 intervals based on MPA",
    "intervals": [
      {
        "name": "Warmup",
        "index": 0,
        "duration": 300,
        "type": "warmup",
        "power": { "low": 0.3, "high": 0.6 }
      },
      {
        "name": "VO2 Set 1",
        "index": 1,
        "type": "smart_interval",
        "repeat": 3,
        "work": {
          "duration": 240,
          "targetMPA": "%Reserve",
          "targetValue": 50
        },
        "rest": {
          "duration": 120,
          "power": 0.5
        }
      },
      {
        "name": "Cooldown",
        "index": 2,
        "duration": 300,
        "type": "cooldown",
        "power": { "low": 0.5, "high": 0.3 }
      }
    ]
  }
}
```

#### Características Clave

- **Importación flexible**: Convierte ERG/MRC/ZWO → SMART automáticamente
- **Personalizacion per atleta**: Misma estructura, potencias diferentes según Fitness Signature
- **API no pública**: Docs en [xertonline.com/API.html](https://www.xertonline.com/API.html) pero JSON exacto no documentado
- **MPA-driven**: Todas las intensidades se calculan relativas a Maximum Power Available
- **Conversión ERG → SMART**: Puede mapear watts absolutos a MPA %Reserve
- **Conversión MRC → SMART**: Puede mapear % FTP a MPA targets
- **XSSR (Xert Smart Smart Resistance)**: Ajuste automático de potencia para mantener esfuerzo consistente

#### Recursos

- [Xert SMART Intervals](https://www.baronbiosys.com/advanced-workout-design-using-smart-intervals/)
- [Workout Import Tool](https://www.baronbiosys.com/workout-import-and-smart-conversion-tool/)
- [dhague/ErgXert](https://github.com/dhague/ErgXert) — Python converter ERG/MRC → Xert

---

## 4. STRUCTURED WORKOUT FORMAT (SWF)

Formato JSON abierto diseñado para exportar a múltiples plataformas (Garmin, SweatStack, Intervals.icu, etc.).

### Estructura Base

```json
{
  "sport": "cycling",
  "title": "Norwegian 6x6",
  "description": "6x6min @ 90-100% Threshold",
  "content": [
    {
      "type": "step",
      "name": "Warmup",
      "duration": 600,
      "intensity": {
        "format": "range",
        "quantity": "power",
        "min": 0.4,
        "max": 0.6
      }
    },
    {
      "type": "repeat",
      "count": 6,
      "content": [
        {
          "type": "step",
          "duration": 360,
          "intensity": {
            "format": "range",
            "quantity": "power",
            "min": 0.9,
            "max": 1.0
          }
        },
        {
          "type": "step",
          "duration": 60,
          "intensity": {
            "format": "constant",
            "quantity": "power",
            "value": 0.5
          }
        }
      ]
    },
    {
      "type": "step",
      "name": "Cooldown",
      "duration": 300,
      "intensity": {
        "format": "range",
        "quantity": "power",
        "min": 0.3,
        "max": 0.5
      }
    }
  ]
}
```

### Formatos de Intensidad

- `constant` — Valor fijo
- `range` — Min/max (rampa o rango)
- `ramp` — Progresión lineal
- `zones` — Zonas HR, potencia, etc.

### Cantidades Soportadas

- `power` (watts o % threshold)
- `heartRate` (bpm o zona)
- `pace` (min/km o min/milla)
- `speed` (km/h o mph)
- `RPE` (Borg scale o CR-10)
- `cadence` (rpm)

#### Recursos

- [structuredworkoutformat.dev](https://structuredworkoutformat.dev/)
- [GitHub: SweatStack/structured-workout-format](https://github.com/SweatStack/structured-workout-format)

---

## 5. PRIMITIVAS COMUNES (Mínimo Set)

Análisis cross-platform revela **5 primitivas clave**:

### 1. **Warmup**
- Propósito: Calentamiento inicial, ramp-up de 0 → potencia objetivo
- Atributos: `duration`, `powerLow`, `powerHigh`
- Todos: ✓ Zwift, ✓ Garmin, ✓ Xert

### 2. **SteadyState**
- Propósito: Esfuerzo constante sostenido
- Atributos: `duration`, `power`, `target` (zona/HR/pace)
- Todos: ✓ Zwift, ✓ Garmin, ✓ Xert

### 3. **Interval** (On/Off repetido)
- Propósito: Alternar trabajo ↔ recuperación
- Atributos: `onDuration`, `offDuration`, `onPower`, `offPower`, `repeat`
- Todos: ✓ Zwift (IntervalsT), ✓ Garmin (repeat + steps), ✓ Xert

### 4. **Ramp**
- Propósito: Progresión lineal entre dos potencias
- Atributos: `duration`, `powerLow`, `powerHigh`
- Todos: ✓ Zwift, ✓ Garmin, ✓ Xert

### 5. **Cooldown**
- Propósito: Recuperación final, ramp-down de potencia
- Atributos: `duration`, `powerLow`, `powerHigh`
- Todos: ✓ Zwift, ✓ Garmin, ✓ Xert

---

## 6. DECISIONES DE DISEÑO LIMPIO

### ¿Qué hace que estos formatos sean compactos y no confusos?

#### 1. **Tiempo como Dimensión Primaria**
- Todos usan **segundos/minutos** como el eje principal
- Zwift: SOLO tiempo
- Garmin: Tiempo U distancia (pero tiempo por defecto)
- Xert: Tiempo (duración de intervalo)
- **Lección**: Usar tiempo como la medida única; distancia como sobrecarga opcional

#### 2. **Potencia Normalizada a % FTP**
- Zwift: 0.0–2.0 (múltiplo de FTP)
- Garmin: Zona (1–7) o rango (watts)
- Xert: Convierte todo a MPA %, luego calcula watts per atleta
- **Lección**: Normalizar a % o multiplicador permite reutilizar templates sin recalcular

#### 3. **Repeat Groups Explícitos**
- Zwift: `<IntervalsT Repeat="N">` — no anidar manual
- Garmin: Anidación de `steps` dentro de `<repeat count="N">`
- Xert: `repeat: N` en intervalo
- **Lección**: Repeat es una PRIMITIVA, no repetición manual. Comprime estructura.

#### 4. **Separación Clara: Meta-Estructura vs Lógica de Intervalo**
- Meta: Warmup → Main → Cooldown (SIEMPRE)
- Main: Puede ser SteadyState, Interval, Ramp, o Repeat
- **Lección**: No confundir "estructura de sesión" con "patrón de intervalo"

#### 5. **Target Abstracción (no Hard-coding)**
- Zwift: Solo potencia → simple pero limitado
- Garmin: Potencia OR pace OR HR OR zona (per deporte)
- Xert: MPA % → calcula potencia per atleta
- **Lección**: Abstracción de target permite reutilización multi-sport y multi-atleta

#### 6. **Punto de Datos Mínimo**
- ERG/MRC: Dos columnas (tiempo, valor) → sin ambigüedad
- Zwift: Atributos XML → no necesita parsing
- **Lección**: Cada dato debe ser atómico; no inferir del contexto

---

## 7. COMPARATIVA DIRECTA

| Aspecto | Zwift | Garmin | Xert | SWF |
|---------|-------|--------|------|-----|
| **Formato** | XML | JSON (+ FIT binary) | JSON (API) + ERG/MRC | JSON |
| **Duración** | Segundos | Segundos O metros | Segundos | Segundos O metros |
| **Potencia** | % FTP (0.0–2.0) | Watts, zona, %FTP | % MPA (calcula watts) | % threshold, watts, zona |
| **Warmup** | ✓ Ramp | ✓ Ramp | ✓ Ramp | ✓ Ramp |
| **SteadyState** | ✓ | ✓ | ✓ | ✓ |
| **Interval** | ✓ IntervalsT (compacto) | ✓ Repeat anidado | ✓ Repeat | ✓ Repeat anidado |
| **Ramp** | ✓ | ✓ | ✓ | ✓ |
| **Cooldown** | ✓ | ✓ | ✓ | ✓ |
| **Distancia** | ✗ | ✓ | ✗ | ✓ |
| **Cadencia** | ✓ | ✓ | ✗ | ✓ |
| **HR Targets** | ✗ | ✓ | ✓ | ✓ |
| **Pace Targets** | ✗ | ✓ | ✗ | ✓ |
| **Repeat Nativo** | ✓ (IntervalsT) | ✓ (anidación) | ✓ | ✓ (anidación) |
| **Personalización** | No | Parcial (zonas) | Sí (MPA por atleta) | No |

---

## 8. GOTCHAS Y CONSIDERACIONES ESPECIALES

### Zwift
- **Max precision**: Duración en 1 segundo
- **Sin distancia**: Imposible definir "3x2km"—solo "3x120seg"
- **Cadencia**: Opcional pero NO es target (info coach)
- **Eventos de texto**: `<textevent>` permite coaching inline

### Garmin
- **Max 50 pasos totales**: Límite hardware en Edge/Fenix devices
- **skipLastRestStep**: En último repeat, omite el paso final de descanso (optimización FIT)
- **Multi-deporte**: Targets radicalmente diferentes (pace vs potencia)
- **NO documentado**: Reverse-engineered; valores internos pueden cambiar
- **Duración U distancia**: Pero NO ambos simultáneamente en un step

### Xert
- **Fitness Signature requerida**: Sin FTP/PP/AEO del atleta, no puede calcular SMART
- **Import settings críticos**: Options en herramienta "Workout Import" cambian cómo se convierten ERG/MRC
- **MPA por segundo**: SMART intervals requieren recálculo en vivo—no es pre-computado
- **Conversión ERG**: watts absolutos → % FTP necesita conocer FTP. Sin FTP en ERG header, asume valor default

### SWF
- **Open standard**: Menos adopción que Zwift/Garmin/Xert
- **Reutilizable**: Diseñado para NO estar locked-in a plataforma

---

## 9. RECOMENDACIONES PARA DISEÑO

### Modelo Mínimo de Estructura (entrenos-online)

```typescript
type WorkoutStep = 
  | Warmup
  | SteadyState
  | Interval
  | Ramp
  | Cooldown
  | Repeat

interface Warmup {
  type: "warmup"
  duration: number      // segundos
  powerLow: number      // 0.0–1.0 (% FTP)
  powerHigh: number
  cadence?: number      // rpm (opcional)
  target?: Target       // zone/HR/pace
}

interface SteadyState {
  type: "steady"
  duration: number
  power: number         // 0.0–2.0
  cadence?: number
  target?: Target
}

interface Interval {
  type: "interval"
  onDuration: number
  offDuration: number
  onPower: number
  offPower: number
  repeat: number        // count
  cadence?: number
}

interface Ramp {
  type: "ramp"
  duration: number
  powerLow: number
  powerHigh: number
  cadence?: number
}

interface Cooldown {
  type: "cooldown"
  duration: number
  powerLow: number
  powerHigh: number
  cadence?: number
}

interface Repeat {
  type: "repeat"
  count: number
  steps: WorkoutStep[]
}

type Target = 
  | { type: "zone"; value: 1 | 2 | 3 | 4 | 5 | 6 | 7 }
  | { type: "heartRate"; min: number; max: number }
  | { type: "pace"; min: number; max: number }  // min/km
```

### Decisiones Clave
1. **Tiempo único** (segundos) — no soportar distancia v1
2. **% FTP normalizado** — 0.0–2.0 para compatibilidad Zwift
3. **Target opcional** — overlays zone/HR/pace si deportes futuros lo requieren
4. **Repeat explícito** — no repetición manual
5. **Cadencia opcional** — info coach, no control hard

---

## 10. REFERENCIAS OFICIALES

### Zwift
- [h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference) — Documentación reverse-engineered oficial de facto
- [Zwift Forums: .zwo edit file documentation](https://forums.zwift.com/t/zwo-edit-file-documentation/639641)

### Garmin
- [Garmin FIT SDK](https://developer.garmin.com/fit/) — Oficial (requiere acceso)
- [mkuthan/garmin-workouts](https://github.com/mkuthan/garmin-workouts) — Tool + ejemplos YAML
- [alfranz/garmin-workouts](https://github.com/alfranz/garmin-workouts) — JSON storage + YAML DSL
- [Edge 1040 Owner's Manual: Repeating Workout Steps](https://www8.garmin.com/manuals/webhelp/GUID-0083D0A0-EA6E-41F0-8207-3F1498875E61/EN-US/)

### Xert
- [Advanced Workout Design using SMART Intervals](https://www.baronbiosys.com/advanced-workout-design-using-smart-intervals/)
- [Workout Import and SMART Conversion Tool](https://www.baronbiosys.com/workout-import-and-smart-conversion-tool/)
- [Xert Online API Version 1.4](https://www.xertonline.com/API.html)
- [dhague/ErgXert](https://github.com/dhague/ErgXert) — Python converter

### SWF
- [structuredworkoutformat.dev](https://structuredworkoutformat.dev/)
- [SweatStack/structured-workout-format](https://github.com/SweatStack/structured-workout-format)

### Formatos Simples
- ERG/MRC: [Creating a Workout from an ERG or MRC File](https://support.trainerroad.com/hc/en-us/articles/201944204-Creating-a-Workout-from-an-ERG-or-MRC-File)
- [helderlopes/MRC_creator](https://github.com/helderlopes/MRC_creator) — Generator ERG/MRC/ZWO/FIT

---

## Conclusión

**Primitivas mínimas viables**:
1. Warmup (ramp-up)
2. SteadyState (constante)
3. Interval (on/off repetido)
4. Ramp (progresión)
5. Cooldown (ramp-down)
6. Repeat (grupo anidado)

**Decisiones que mantienen el modelo limpio**:
- Tiempo único (segundos), no distancia
- % FTP normalizado (0–2.0)
- Targets opcionales (abstractas por deporte)
- Repeat explícito (no manual)
- Cadencia como info, no control

**Para exportación multi-plataforma**:
- Zwift: Directo a XML .zwo
- Garmin: JSON + conversión YAML
- Xert: ERG (watts) o MRC (% FTP)
- SWF: JSON abierto (futuro)
