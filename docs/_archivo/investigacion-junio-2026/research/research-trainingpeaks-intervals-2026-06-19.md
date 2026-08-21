# Investigación: Modelos de Entrenamientos Estructurados y Bibliotecas Reutilizables
## TrainingPeaks vs. Intervals.icu

**Fecha**: 19 de junio de 2026  
**Idioma del informe**: Español  
**Objetivo**: Analizar cómo ambas plataformas modelan entrenamientos estructurados y facilitan la reutilización de sesiones.

---

## 1. TRAININGPEAKS

### 1.1 Modelo de Datos del Workout Estructurado

#### Primitivas Fundamentales
TrainingPeaks usa un modelo **jerárquico de steps y repeticiones**:

- **Steps (Pasos)**: Segmentos individuales de un entrenamiento
- **Repetitions (Repeticiones)**: Bloques que contienen steps repetidos N veces
- **Block Types (Tipos de bloque)**: Categorías predefinidas de pasos

#### Estructura de Datos (según MCP Server)
```json
{
  "primaryIntensityMetric": "percentOfFtp",  // o "heartRateThreshold", etc.
  "steps": [
    {
      "name": "Warm up",
      "duration_seconds": 600,
      "intensity_min": 40,
      "intensity_max": 55,
      "intensityClass": "warmUp"
    },
    {
      "type": "repetition",
      "reps": 4,
      "steps": [
        {
          "name": "Sweet Spot",
          "duration_seconds": 480,
          "intensity_min": 88,
          "intensity_max": 93,
          "intensityClass": "active"
        },
        {
          "name": "Recovery",
          "duration_seconds": 120,
          "intensity_min": 50,
          "intensity_max": 60,
          "intensityClass": "rest"
        }
      ]
    },
    {
      "name": "Cool down",
      "duration_seconds": 300,
      "intensity_min": 40,
      "intensity_max": 50,
      "intensityClass": "coolDown"
    }
  ]
}
```

#### Block Types Disponibles
TrainingPeaks proporciona **8 bloques predefinidos** en el Workout Builder:

1. **Warm Up (WU)**: Bloque de intensidad moderada para calentar
2. **Active**: Similar a Warm Up pero con intensidad por defecto más alta
3. **Recovery**: Bloque corto de baja intensidad para descanso entre series
4. **Cool Down (CD)**: Bloque de baja intensidad al final
5. Otros 4 bloques adicionales (presets predeterminados)

#### Especificación de Intensidad

TrainingPeaks soporta **múltiples métricas de intensidad**:

- **Porcentaje de FTP** (Functional Threshold Power): `40%`, `88-93%`, `100%`
- **Porcentaje de HR Threshold**: `90% LTHR`, `% de HR máximo`
- **Porcentaje de Pace**: Para entrenamientos de carrera
- **RPE** (Rate of Perceived Exertion): Valoración subjetiva
- **Rango de intensidad**: Min-Max (ej: `88-93%`)

#### Restricciones de Duración
- **Mínimo**: 5 segundos, 0.01 km/mi, 10 metros/yardas
- **Máximo**: Sin límite explícito documentado

#### Parámetros Adicionales
- **Cadencia** (para ciclismo): Especificable por step
- **Open-ended steps**: Pasos sin duración definida (ej: "hasta que se presione botón de vuelta")
- **Cálculo automático**: Duración total, IF (Intensity Factor), TSS (Training Stress Score)

#### Workflow de Creación Típico
1. Abrir "Structured Workout Builder"
2. Arrastrar bloques predefinidos a la "Preview Pane"
3. Configurar:
   - Duración (segundos, minutos u horas)
   - Intensidad (rango min-max con métrica)
   - Nombre/descripción
   - Cadencia (opcional)
4. Ajustar repeticiones con botones +/- 
5. Guardar a biblioteca

---

### 1.2 Sintaxis / Representación Visual

TrainingPeaks **NO utiliza sintaxis de texto plano**. Es un **constructor visual basado en UI**:

#### Constructor de UI (Drag & Drop)
- Pantalla visual con bloques arrastrables
- Campos de entrada para duración, intensidad min/max
- Dropdowns para seleccionar métrica de intensidad
- Botones +/- para repeticiones

#### Ejemplo Conceptual (notación pseudo-TrainingPeaks)
```
Warm Up
  ├─ 10 min @ 40-55% FTP @ 90rpm
  └─ +1 TSS calc

Main Set [4x]
  ├─ 8 min @ 88-93% FTP @ 95rpm
  ├─ 2 min @ 50-60% FTP @ 80rpm (recovery)
  └─ Subtotal: 4 × (8 + 2) = 40 min

Cool Down
  ├─ 5 min @ 40-50% FTP @ 80rpm
  └─ Total workout: ~55 min, ~200 TSS
```

---

### 1.3 Formatos de Export/Import

TrainingPeaks soporta export en **múltiples formatos binarios y de texto**:

| Formato | Descripción | Metadatos | Uso |
|---------|-------------|-----------|-----|
| **.ZWO** | Zwift Workout format | Estructurado, compatible Zwift | Ciclismo (power, RPE, distancia-pace) |
| **.ERG** | Computrainer / Ergomo format | Watts absolutos | Ciclismo con potencia |
| **.MRC** | Tacx format | Watts absolutos | Ciclismo con potencia |
| **.FIT** | Garmin Fit format | Binario, metadatos extensos | Garmin/Wahoo devices |

**Nota**: No hay export a JSON o XML directo. El formato nativo interno usa un modelo jerárquico, pero no está documentado públicamente.

---

### 1.4 Biblioteca y Reutilización

#### Organización de Biblioteca

TrainingPeaks permite crear **múltiples bibliotecas** por coach/usuario:

- **Workout Library**: Repositorio centralizado de workouts guardados
- **Carpetas (Folders)**: Organización por:
  - Período de entrenamiento (Base, Build, Peak, Taper)
  - Deporte/Disciplina (Ciclismo, Carrera, Triatlón)
  - Objetivo (Sweet Spot, VO2 Max, Umbral, etc.)
  - Otro criterio personalizado

#### Workflow de Reutilización

1. **Crear**: Usa Structured Workout Builder
2. **Guardar**: En carpeta de biblioteca (ej: `/Base/Cycling/Sweet Spot`)
3. **Usar en Plan**: 
   - Drag-drop desde biblioteca al calendario
   - O buscar en biblioteca y "Add to Plan"
4. **Copiar/Modificar**:
   - Seleccionar workout de biblioteca
   - "Make a Copy" o "Duplicate"
   - Editar la copia
   - Guardar como nuevo workout

#### Bibliotecas Predeterminadas

- **Joe Friel Workout Library**: ~700 workouts precargados en cada nueva cuenta de coach
  - Multiporte (Cycling, Running, Triathlon, Swimming)
  - Multipropósito (Intervalos, steady state, pruebas, fuerza)
  - Completamente personalizable (copiar, editar, cambiar)

#### Características Avanzadas

- **Shared Plans**: Coaches pueden compartir planes enteros (con todos sus workouts)
- **Plan Templates**: Plantillas multiweek reutilizables
- **Favoritos**: Marcar workouts frecuentes para acceso rápido
- **Búsqueda**: Buscar en biblioteca por nombre, tipo, deporte, objetivo

---

### 1.5 Flujo Completo: Simple vs. Complejo

#### Flujo SIMPLE (Crear y usar un workout)
```
1. Clic en "New Structured Workout"
2. Nombre: "4x8min Sweet Spot"
3. Drag "Warm Up" (10 min @ 55%)
4. Drag "Active" block
   ├─ Set repeats: 4x
   ├─ Duration: 8 min
   ├─ Intensity: 88-93%
5. Drag "Recovery" block
   ├─ Duration: 2 min
   ├─ Intensity: 50-60%
6. Drag "Cool Down" (5 min @ 50%)
7. Clic "Save to Library" → carpeta "/Base/Cycling/Sweet Spot"
8. Luego: Drag workout al calendario (calendario ya muestra la sesión)

Tiempo total: ~3-5 min
Complejidad: Baja (UI intuitiva)
```

#### Flujo COMPLEJO (Crear workout avanzado con rampas, open-ended steps)
```
1. New Structured Workout
2. Drag/configure múltiples bloques anidados
3. Configurar open-ended steps (ej: "End when lap button pressed")
4. Definir rampas de intensidad dentro de un step
5. Ajustar cadencia por step
6. Validar duraciones mínimas (5 segundos)
7. Revisar cálculos de TSS e IF
8. Exportar a .ZWO para sincronizar con Zwift/TrainerRoad
9. Guardar a biblioteca

Tiempo total: ~10-20 min
Complejidad: Media (requiere comprensión de zonas, rampas, open-ended)
Fricción: UI limitada para rampas progresivas; requiere edición manual en algunos casos
```

---

## 2. INTERVALS.ICU

### 2.1 Modelo de Datos del Workout Estructurado

#### Primitivas Fundamentales
Intervals.icu usa un modelo **basado en sintaxis de texto plano**:

- **Steps (Pasos)**: Líneas que describen segmentos con duración e intensidad
- **Sections (Secciones)**: Agrupaciones lógicas (Warmup, Main Set, Cooldown)
- **Repeats**: Modificador que indica N repeticiones de una sección
- **Ramps**: Cambio gradual de intensidad dentro de un step
- **Freeride**: Modo sin control de ERG (libre)

#### Estructura Conceptual
```
[Section Name] [optional Nx repeats]
- [duration] [intensity] [optional cadence] [optional cue text]
- [duration] [intensity] [optional cadence]
```

---

### 2.2 Sintaxis / Representación de Texto Plano

Intervals.icu define una **sintaxis de texto completamente explícita y basada en MarkDown**:

#### Especificación de Duración
- **Horas**: `1h`, `2h`
- **Minutos**: `10m`, `5m`, `1m30` (también `1'30"`)
- **Segundos**: `30s`, `90s` (también `30"`)
- **Combinada**: `1m30s`, `5m30s`
- **Distancia**: `500mtr`, `2km`, `1mi`, `4.5mi`

**Regla clave**: `m` = minutos; `mtr` o `km` = distancia

#### Especificación de Intensidad

Múltiples sistemas simultáneamente (plataforma elige según modo):

| Sistema | Sintaxis | Ejemplo |
|---------|----------|---------|
| **Porcentaje FTP** | `NN%` o `NN-MM%` | `75%`, `88-93%`, `60-70%` |
| **Watts absolutos** | `NNNw` o `NNN-MMMw` | `220w`, `200-240w` |
| **Zonas de potencia** | `ZN` o `ZN-ZM` | `Z2`, `Z3-Z4`, `Z1` |
| **HR % máximo** | `NN% HR` | `70% HR`, `75-80% HR` |
| **HR % umbral (LTHR)** | `NN% LTHR` | `95% LTHR`, `90-95% LTHR` |
| **Pace % umbral** | `NN% Pace` | `80% Pace`, `60% Pace` |
| **Zonas de Pace** | `ZN Pace` | `Z2 Pace`, `Z3 Pace` |
| **Rampas** | `ramp NN%-MM%` (case-insensitive) | `ramp 50%-75%`, `ramp 100-200w` |
| **Freeride** | `freeride` | `20m freeride` |

#### Cadencia (opcional)
- Formato: `NN-NNrpm` (ej: `90-100rpm`, `85rpm`)
- Se añade al final de la línea

#### Ejemplos Literales de Sintaxis Completa

**Ejemplo 1: 4x400m a Z4 con 90s recuperación**
```
Warmup
- 10m ramp 50%-75% 90rpm

Main Set 4x
- 400m Z4 100rpm
- 90s Z1 85rpm

Cooldown
- 8m ramp 50%-40% 80rpm
```

**Ejemplo 2: 3x10min @ 95% FTP con descanso**
```
Warmup
- 12m ramp 50%-75% 85rpm

Main Set 3x
- 10m 95% 85rpm
- 5m Z1 85rpm

Cooldown
- 8m 50%-40% 80rpm
```

**Ejemplo 3: Rampa progresiva y repeats complejos**
```
Warmup
- 15m 50%-70% 85rpm

Main Set 3x
- 5m ramp 95%-105% 95rpm
- 2m 70% 85rpm
- 3m Z4 100rpm
- 3m Z1 85rpm

Cooldown
- 12m ramp 65%-40% 80rpm
```

**Ejemplo 4: Entrenamientos con distancia (running/cycling)**
```
Warmup
- 10m 60%

Main Set 5x
- 400m Z4
- 90s recovery Z1

Cooldown
- 1km Z1
```

**Ejemplo 5: Cues descriptivas (texto antes de duración)**
```
Warmup
- 10m 60%

Main Set 6x
- Hard effort 4m 100% 40-50rpm
- Recovery spinning 5m 40%

Cooldown
- 10m cool down 60%
```

#### Características Especiales

- **Líneas vacías**: Separadores entre secciones (obligatorio alrededor de repeats)
- **Markdown**: Soporta formatos MarkDown para legibilidad (ej: **Main Set 4x**)
- **Nested repeats**: NO se soportan (solo un nivel de repeats)
- **Cues temporales** (advanced): `time^prompt <!> duration target` (ej: `30^PUSH <!> 5m 95%`)
- **Lap button**: `End when lap button pressed` — para entrenamientos al aire libre en Garmin

#### Conversión a Otros Formatos

Intervals.icu soporta export/import en:
- **MRC format** (Tacx)
- **ERG format** (Computrainer/TrainerRoad)
- **ZWO format** (Zwift)
- **FIT format** (Garmin/Wahoo)

---

### 2.3 Biblioteca y Reutilización

#### Organización de Biblioteca

Intervals.icu proporciona:

- **Workout Library**: Repositorio centralizado en la plataforma
- **Folders (Carpetas)**: Organización jerárquica
  - Usuarios pueden crear carpetas personalizadas
  - Subcarpetas: Soportadas (estructura multinivel)
  - Categorización: Por deporte, objetivo, fase, etc.

#### Workflow de Reutilización

1. **Crear**: Usa "Workout Builder" (texto plano)
2. **Guardar**: En carpeta de biblioteca (ej: `/Cycling/Base/Sweet Spot`)
3. **Usar en Plan**:
   - Drag-drop desde biblioteca al calendar
   - O buscar en biblioteca y añadir a entrenamiento
4. **Copiar/Modificar**:
   - Click en workout → "Copy/Duplicate"
   - Editar el texto
   - Guardar como nuevo nombre
   - (Alternativa: Descargar + Re-upload para duplicar)

#### Compartir y Comunidad

- **Dentro de Grupo (Coach + Atletas)**:
  - Drag-drop de carpetas/planes/workouts al grupo
  - Todos en el grupo pueden copiar a su biblioteca

- **URL Compartible**:
  - Generar URL de plan/carpeta
  - Cualquiera puede abrir link, ver preview, clickear "Import"
  - Useful para: Comunidades (foros, Facebook), sitios web de coaches

- **Búsqueda Comunitaria**:
  - Buscar planes/workouts compartidos por otros usuarios
  - Library incluye planes estándar (Marathon, Half, 10K, Triatlón, Ciclismo)
  - Filtrar por distancia, nivel, deporte

#### Training Plans (Planes Multiweek)

- Intervals.icu permite agrupar múltiples workouts en un "Training Plan"
- Plans pueden aplicarse a múltiples atletas simultáneamente
- Drag-drop de workouts dentro del plan
- Reutilización: Copiar plan existente → aplicar a nuevo atleta

#### Características Avanzadas

- **Búsqueda**: Buscar workouts por nombre, tipo, intensidad
- **Favoritos**: Marcar workouts frecuentes
- **Etiquetas**: Taggeado personalizado (no documentado explícitamente, pero inferido)

---

### 2.4 Flujo Completo: Simple vs. Complejo

#### Flujo SIMPLE (Crear y usar un workout básico)
```
1. Clic en "New Workout" → "Workout Builder"
2. Escribe:
   Warmup
   - 10m 60%
   
   Main Set 4x
   - 8m 90%
   - 2m 50%
   
   Cooldown
   - 5m 50%

3. Nombre: "4x8min Sweet Spot"
4. Clic "Save"
5. Auto-guarda en biblioteca
6. Luego: Drag al calendario

Tiempo total: ~2-3 min
Complejidad: Muy baja (solo texto, sin UI)
Fricción: Ninguna (flujo natural de escritura)
```

#### Flujo COMPLEJO (Crear workout avanzado con rampas, cues, distancia)
```
1. Clic "New Workout" → "Workout Builder"
2. Escribe:
   Warmup
   - 15m ramp 50%-75% 85rpm
   
   Build Phase 2x
   - 8m ramp 80%-95% 95rpm
   - 1m 50% easy spin
   
   Main Set 3x
   - 3min hard effort ramp 100%-110% 100rpm
   - 2m recovery Z1 85rpm
   
   Cooldown
   - Spin down 10m ramp 65%-40%

3. Nombre: "Progressive Threshold"
4. Clic "Save"
5. (Opcional) Exportar a .ZWO para Zwift/TrainerRoad
6. (Opcional) Compartir URL con grupo

Tiempo total: ~3-5 min
Complejidad: Media (requiere recordar sintaxis, pero flexible)
Fricción: Mínima (edición de texto es rápida)
Ventaja: Fácil de version-control, copiar, compartir vía texto
```

#### Comparativa: Simple vs. Complex Workflows

| Aspecto | SIMPLE | COMPLEJO |
|--------|--------|----------|
| **Tiempo de creación** | 2-3 min (TP) vs 2-3 min (Int) | 10-20 min (TP) vs 3-5 min (Int) |
| **Herramienta requerida** | UI visual | Texto plano (editor) |
| **Rampas** | Limitado en TP | Nativo en Int (`ramp`) |
| **Reutilización** | Drag-drop de TP | Drag-drop + URL Int |
| **Versionado** | No (TP) | Sí, con git (Int - si se exporta) |
| **Fricción** | Media (TP: drag-drop) | Baja (Int: texto) |

---

## 3. COMPARATIVA TÉCNICA

### 3.1 Primitivas y Expresividad

| Primitiva | TrainingPeaks | Intervals.icu | Notas |
|-----------|---------------|---------------|-------|
| **Step simple** | ✅ Block + UI | ✅ Línea de texto | TP: drag-drop; Int: `duration intensity` |
| **Repeticiones** | ✅ Repetition block (N×) | ✅ `Nx` en header | TP: UI; Int: syntax |
| **Intensidad: % FTP** | ✅ Campo min-max | ✅ `75%`, `88-93%` | Ambas nativas |
| **Intensidad: Watts** | ✅ (no explícito en docs) | ✅ `220w`, `200-240w` | Int más directo |
| **Intensidad: HR** | ✅ % LTHR | ✅ `% HR`, `% LTHR` | Ambas nativas |
| **Intensidad: Pace** | ✅ (para running) | ✅ `% Pace`, `Z Pace` | Ambas nativas |
| **Rampas** | ⚠️ Limitado (UI) | ✅ `ramp 50%-75%` | Int: nativo y simple |
| **Cadencia** | ✅ Campo por step | ✅ `90rpm`, `85-90rpm` | Ambas nativas |
| **Zonas (Z1-Z6)** | ⚠️ (calculadas) | ✅ `Z2`, `Z3-Z4` | Int: directo en sintaxis |
| **Open-ended steps** | ✅ (TP-specific) | ❌ (no soportado) | TP: "end on lap button" |
| **Freeride** | ❌ | ✅ `freeride` | Int: para modo sin ERG |
| **Cues descriptivas** | ✅ (nombres de step) | ✅ (texto antes de dur) | Ambas soportan |
| **Duración mínima** | 5 segundos | No documentado | TP: más restrictivo |
| **Distancia-based** | ⚠️ (limitado) | ✅ Nativo (`500mtr`, `2km`) | Int: más flexible |

---

### 3.2 Formatos y Compatibilidad

| Formato | TrainingPeaks | Intervals.icu | Dispositivos |
|---------|---------------|---------------|--------------|
| **.ZWO** | ✅ Export | ✅ Export/Import | Zwift, TrainerRoad |
| **.ERG** | ✅ Export | ✅ Export/Import | Computrainer, TrainerRoad |
| **.MRC** | ✅ Export | ✅ Export/Import | Tacx |
| **.FIT** | ✅ Export | ✅ Export/Import | Garmin, Wahoo |
| **Texto plano** | ❌ | ✅ Nativo | Cualquiera |
| **JSON** | ❌ Documentado | ❌ | Posible vía API |

---

### 3.3 Fricción en Flujos Comunes

#### Crear un workout nuevo
- **TrainingPeaks**: Media (drag-drop requiere múltiples clics)
- **Intervals.icu**: Baja (escritura directa)
- **Ganador**: Intervals.icu

#### Agregar rampas progresivas
- **TrainingPeaks**: Alta (UI limitada, edición manual)
- **Intervals.icu**: Baja (sintaxis nativa `ramp`)
- **Ganador**: Intervals.icu

#### Copiar y modificar
- **TrainingPeaks**: Media (copiar + editar en UI)
- **Intervals.icu**: Baja (copiar + editar texto)
- **Ganador**: Intervals.icu

#### Compartir con grupo
- **TrainingPeaks**: Media (exportar plan, enviar)
- **Intervals.icu**: Baja (generar URL, copiar link)
- **Ganador**: Intervals.icu

#### Importar externamente
- **TrainingPeaks**: Baja (múltiples formatos soportados)
- **Intervals.icu**: Baja (múltiples formatos soportados)
- **Ganador**: Empate

---

## 4. CONVENCIONES Y PATRONES OBSERVADOS

### 4.1 TrainingPeaks

| Patrón | Descripción |
|--------|-------------|
| **Block-based thinking** | Todos los workouts son composiciones de bloques predefinidos |
| **TSS-centric** | El cálculo de TSS es central (se muestra prominentemente) |
| **Power-first** | Diseñado primariamente para ciclismo con potencia |
| **Drag-and-drop UI** | Toda interacción pasa por visual builder |
| **Biblioteca compartida (Joe Friel)** | 700 workouts precargados como punto de partida |
| **Export first** | Énfasis en compatibilidad con otros sistemas (Zwift, Garmin) |

### 4.2 Intervals.icu

| Patrón | Descripción |
|--------|-------------|
| **Texto-first thinking** | Sintaxis de texto plano como representación nativa |
| **Sport-agnostic** | Soporta ciclismo, carrera, natación, triatlón simultáneamente |
| **Comunidad-driven** | Énfasis en compartir planes/workouts vía URL |
| **Reutilización fácil** | Copy-paste de sintaxis de texto es trivial |
| **Flexibilidad sintáctica** | Múltiples formas de expresar lo mismo (Z2, 75%, etc.) |
| **Drag-and-drop calendar** | Interface web moderno, pero builder es texto |

---

## 5. GOTCHAS Y LIMITACIONES DOCUMENTADAS

### 5.1 TrainingPeaks

- **Rampas limitadas**: UI del builder no maneja bien rampas progresivas (requiere edición manual)
- **Open-ended steps** no funcionan en todos los dispositivos (compatibilidad variable)
- **Mínimo 5 segundos**: No se puede definir steps < 5s
- **Nested repeats**: Aparentemente limitado a un nivel
- **No export a JSON/XML**: Formato interno no documentado
- **UI drag-and-drop lento** en workouts muy complejos (muchos steps)

### 5.2 Intervals.icu

- **Nested repeats**: NO soportado (solo un nivel de repeticiones)
- **Sintaxis frágil**: Errores tipográficos rompen el parsing (ej: `m` vs `mtr`)
- **Líneas en blanco requeridas**: Deben rodear bloques de repeats
- **Límite de complejidad**: No documentado explícitamente, pero se infiere del parser
- **Freeride limitado**: Solo desactiva ERG, no define intensidad alternativa

---

## 6. RECOMENDACIONES PARA DISEÑO DE ENTRENAMIENTOS EN ENTRENOS-ONLINE

### 6.1 Hybrid Approach (Recomendado)

Para un modelo propio que combine lo mejor de ambos:

1. **Modelo de datos interno**: Jerárquico como TrainingPeaks (steps + repeats)
2. **Sintaxis de entrada**: Texto plano como Intervals.icu (fácil de escribir/parsear)
3. **UI**: Hybrid (visualización + editor de texto simultáneamente)
4. **Reutilización**: Biblioteca con carpetas (ambas) + URL compartible (Intervals.icu style)
5. **Primitivas soportadas**: Combinar todas (rampas, freeride, open-ended, distancia)

### 6.2 Primitivas Clave a Implementar

```typescript
interface Workout {
  id: string;
  name: string;
  sections: Section[];
}

interface Section {
  name: string;        // "Warmup", "Main Set", "Cooldown"
  repeats?: number;    // N veces (opcional)
  steps: Step[];
}

interface Step {
  duration?: Duration; // Tiempo o distancia
  intensity: Intensity; // Rango + métrica
  cadence?: Cadence;
  ramp?: Ramp;
  freeride?: boolean;
  cue?: string;        // Texto descriptivo
  openEnded?: boolean; // Hasta "lap button"
}

type Duration = { value: number; unit: 's' | 'm' | 'h' | 'km' | 'mi' | 'mtr' };
type Intensity = { min: number; max: number; metric: 'ftp%' | 'watts' | 'hr%' | 'lthr%' | 'pace%' | 'zone' };
type Cadence = { min: number; max: number; unit: 'rpm' };
type Ramp = { from: number; to: number; metric: Intensity['metric'] };
```

### 6.3 Sintaxis de Entrada Propuesta

```plaintext
Warmup
- 10m ramp 50%-75% 90rpm

Main Set 4x
- 8m 88-93% FTP 95rpm
- 2m 50% FTP 80rpm

Cooldown
- 5m 50% FTP
```

Ventajas:
- Legible y compacta (Intervals.icu style)
- Fácil de parsear
- Soporta todas las primitivas claves
- Compatible con ambas plataformas

---

## 7. FUENTES Y REFERENCIAS

### TrainingPeaks
- [Structured Workout Builder – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder)
- [Structured Workout Builder FAQ](https://help.trainingpeaks.com/hc/en-us/articles/115003760832-Structured-Workout-Builder-FAQ)
- [Workout Libraries – Help Center](https://help.trainingpeaks.com/hc/en-us/articles/204072434-Workout-Libraries)
- [Structured Workout sync and Manual Export](https://help.trainingpeaks.com/hc/en-us/articles/115000325647-Structured-Workout-sync-and-Manual-Export)
- [Structured Workout Export FAQs](https://help.trainingpeaks.com/hc/en-us/articles/115001844087-Structured-Workout-Export-FAQs)
- [Compatible Device Files](https://help.trainingpeaks.com/hc/en-us/articles/204070354-Compatible-Device-Files)
- [Heart Rate Based Structured Workouts](https://help.trainingpeaks.com/hc/en-us/articles/34754827060493-Heart-Rate-Based-Structured-Workouts)
- [TrainingPeaks MCP Server – GitHub](https://github.com/JamsusMaximus/trainingpeaks-mcp)
- [The Benefits of Structured Workout Exports](https://www.trainingpeaks.com/blog/export-workouts-import-fitness-the-benefits-of-structured-workout-exports/)
- [Master Your TrainingPeaks Structured Workout Plan – 80/20 Endurance](https://www.8020endurance.com/understanding-trainingpeaks-workout-plan/)

### Intervals.icu
- [Workout Builder – Official Feature Page](https://www.intervals.icu/features/workout-builder/)
- [Workout Builder Syntax Quick Guide – Forum](https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701)
- [Workout builder – Guide Discussion](https://forum.intervals.icu/t/workout-builder/1163)
- [Intervals.icu Workout Format – ZonePace Reference](https://zonepace.cc/intervals-workout-format)
- [Intervals.icu Workout Syntax (Gist) – Brian Sima](https://gist.github.com/bsima/e02048ce45cecb603fceb90ef6e50f73)
- [Share training plans and workouts with groups – Forum](https://forum.intervals.icu/t/share-training-plans-and-workouts-with-groups/3308)
- [Training Plan Editor – Official Feature Page](https://www.intervals.icu/features/training-plan-editor/)
- [Training Plans in Intervals.icu — Create, Share & Export – STAS Guide](https://stas.run/en/guides/intervals-icu-training-plans)
- [Workout library is live – Announcement](https://forum.intervals.icu/t/workout-library-is-live/426)
- [Workout Library & Folder Organization – Feature Requests](https://forum.intervals.icu/t/workout-library-folder-organization/129271)

---

**Última actualización**: 19 de junio de 2026  
**Investigador**: Claude Code (Haiku 4.5)
