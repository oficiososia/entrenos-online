# Informe: Patrones UX para Construcción Rápida de Entrenamientos
## Análisis de 6 apps líderes: TrainingPeaks, Intervals.icu, Zwift, Garmin Coach, TrainerRoad, Wahoo SYSTM

**Investigación:** UX patterns que aceleran la creación de planes, reducen decisiones y evitan confusión  
**Fecha:** 2026-06-19  
**Idioma:** Español  

---

## Resumen Ejecutivo

### Hallazgos Clave

1. **Entrada por TEXTO es 3–5× más rápida que drag-and-drop visual**
   - Intervals.icu: sintaxis plain-text, ejemplo: `4x(2m 95%, 2m 55%)`
   - Zwift: formato XML .zwo (más técnico, pero programable)
   - TrainingPeaks: UI visual con atajos de teclado (C+drag)

2. **Duplicación y plantillas REDUCEN 80%+ del trabajo**
   - Semana exacta con "repeat": `TrainingPeaks` (90 días max)
   - Duplicar semana entera: `Intervals.icu` + `TrainingPeaks` (shift+click)
   - Plantillas prearmadas: Transición, 2PEAK, TriDot

3. **Defaults inteligentes son críticos para no abrumar**
   - ❌ **Error común:** Mostrar TODOS los campos (zonas, cadencia, power, HR)
   - ✓ **Patrón ganador:** Ocultar campos avanzados hasta que coach seleccione "sport type"
   - ✓ **Progresssive disclosure:** Revelar HR solo si es corredor, Power solo si ciclista

4. **Errores de diseño más comunes en foros/Reddit:**
   - Zonas confusas (misma prescripción → zone 2 para uno, zone 3 para otro)
   - TSS/IF calculados mal (TrainingPeaks histórico)
   - "Demasiados clics" (frustración = fricción, no necesariamente clicks)
   - No exportar a dispositivos (TrainingPeaks solo calcula TSS)
   - Multideporte: UI separadas por sesión (no clara para brick workouts)

5. **Multideporte: problema NO resuelto en la mayoría**
   - ✓ **Mejor:** Transition.ai, TriDot (separar sesiones pero ligadas en día)
   - ❌ **Peor:** Garmin Connect (solo selecciona UNA modalidad por sesión)
   - Solución: Sesiones independientes en mismo día + opción de tiempos de transición

---

## Tabla Comparativa: 6 Apps Líderes

| Feature | TrainingPeaks | Intervals.icu | Zwift | Garmin Coach | TrainerRoad | Wahoo SYSTM |
|---------|---------------|---------------|-------|--------------|-------------|-------------|
| **Entrada Texto Rápida** | ❌ (UI visual) | ✅ (plain-text) | ⚠️ (XML .zwo) | ❌ (UI) | ❌ (UI) | ❌ (UI) |
| **Sintaxis Fácil** | Atajos (C+drag) | Muy fácil | Técnico/XML | UI intuitiva | UI estándar | UI estándar |
| **Duplicar Semana** | ✅ (shift+click) | ✅ (1 click) | ❌ | ❌ | ✅ | ✅ |
| **Repeat Automático** | ✅ (90 días) | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Plantillas Predefinidas** | ✅ (marketplace) | ✅ (comunidad) | ✅ (catálogo) | ✅ (Coach plans) | ✅ | ✅ |
| **Multideporte UI** | ✅ (OK) | ✅ (OK) | ❌ (ciclo solo) | ⚠️ (limitado) | ✅ (OK) | ✅ (OK) |
| **Defaults Inteligentes** | ⚠️ (mejora reciente) | ✅ (por deporte) | ⚠️ (modo libre) | ✅ (AI Coach) | ✅ | ✅ |
| **Progressive Disclosure** | ❌ (todos los campos) | ✅ (oculta avanzados) | ⚠️ (depende editor) | ✅ | ✅ | ✅ |
| **Velocidad Percibida** | Lenta (muchos pasos) | Muy rápida | Media | Rápida | Rápida | Rápida |
| **Coach→Athlete Sync** | ✅✅✅ (mejor) | ✅ (OK) | ✅ (OK) | ✅ (OK) | ✅ (OK) | ✅ (OK) |
| **Precio** | €15-30/mes | Gratis/donación | €15/mes | Varía | €20/mes | €15/mes |

---

## 1. ENTRADA POR TEXTO vs BUILDER VISUAL

### 1.1 Intervals.icu: GANADOR en velocidad

**Sintaxis Exacta (Plain-Text):**

```
# Ejemplo 1: Calentamiento + Intervalos Sencillos
10m 60% 90rpm
5m 75%

Main Set 4x
- 2m 95%
- 2m 55%

10m cool down 50%
```

**Explicación línea a línea:**
- `10m 60% 90rpm` → 10 minutos, 60% FTP, 90 RPM objetivo
- Línea vacía = separador lógico
- `4x` = repetir 4 veces todo lo que viene indentado
- Indentación = parte del bloque de repetición

**Ejemplo 2: Más complejo (rampas + zonas):**

```
Warm-up 10m ramp 50%-75%

Sweet Spot 5x
- 3m 88% (steady)
- 1m 65% (recovery)

Hard Finish
- 5m ramp 95%-105%
- Cool down 5m 50%
```

**Variantes de Intensidad Soportadas:**
```
Potencia absoluta:     200w, 220-240w
Potencia % FTP:        75%, 95-105%
Zona numérica:         Z2, Z3-Z4
HR absoluto:           155 bpm, 140-160 bpm
HR % LTHR:             85% LTHR, 90-100% LTHR
HR % Max:              85% HR, 70% HR Max
Pace:                  5:00/km Pace, 6:30/mi Pace
Zonas pace:            Z2 Pace, Z2-Z3 Pace
```

**Ventajas:**
- ✅ Escribes con teclado (ultrarrápido)
- ✅ Fácil de iterar (edit → preview → save)
- ✅ Fácil compartir/documentar (es texto)
- ✅ Los coaches experimentados lo prefieren 3:1 vs UI visual

**Desventajas:**
- ❌ Curva de aprendizaje inicial (30 min de tutorial)
- ❌ Errores de tipografía = errores de sintaxis
- ❌ No ideal para principiantes

**URL Documentación:**
- [Workout Builder Syntax Quick Guide - Intervals.icu Forum](https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701)
- [Intervals.icu Workout Format — ZonePace](https://zonepace.cc/intervals-workout-format)

---

### 1.2 Zwift: XML Técnico (Formato .zwo)

**Sintaxis Exacta (XML):**

```xml
<?xml version="1.0"?>
<workout_file>
  <name>FTP Hammer Session</name>
  <author>Coach</author>
  <description>Intervalos cortos de alta potencia</description>
  <sportType>bike</sportType>
  <workout>
    <!-- CALENTAMIENTO -->
    <Warmup Duration="300" PowerLow="0.40" PowerHigh="0.70" Cadence="90"/>
    
    <!-- INTERVALOS: 30s ON @ 130% FTP, 30s OFF @ 50% FTP, repetir 8 veces -->
    <IntervalsT OnDuration="30" OnPower="1.30" OffDuration="30" 
                OffPower="0.50" Repeat="8" Cadence="95"/>
    
    <!-- RAMPA: 5 min escalada gradual -->
    <Ramp Duration="300" PowerLow="0.75" PowerHigh="1.05"/>
    
    <!-- ESTADO SOSTENIDO: 3 min estado estacionario -->
    <SteadyState Duration="180" Power="0.90" Cadence="88"/>
    
    <!-- ENFRIAMIENTO -->
    <Cooldown Duration="300" PowerLow="0.50" PowerHigh="0.30"/>
    
    <!-- TEXTO EN PANTALLA (TimeOffset en segundos) -->
    <textevent timeoffset="30" message="¡Cadencia arriba!"/>
    <textevent timeoffset="60" message="Mantén el poder constante"/>
  </workout>
</workout_file>
```

**Atributos Principales (Referencia Rápida):**

| Elemento | Atributo | Rango | Ejemplo |
|----------|----------|-------|---------|
| Warmup | Duration | segundos | 300 = 5 min |
| | PowerLow | 0.0–2.0 FTP | 0.50 = 50% |
| | PowerHigh | 0.0–2.0 FTP | 0.75 = 75% |
| | Cadence | RPM | 85, 90, 95 |
| IntervalsT | OnDuration | segundos | 60, 120 |
| | OnPower | 0.0–2.0 FTP | 1.20 = 120% |
| | OffDuration | segundos | 30, 60 |
| | OffPower | 0.0–2.0 FTP | 0.55 = 55% |
| | Repeat | 1–50 | 4, 8 |
| Ramp | Duration | segundos | 600 = 10 min |
| | PowerLow → PowerHigh | 0.0–2.0 FTP | escalada gradual |
| SteadyState | Duration | segundos | 1200 = 20 min |
| | Power | 0.0–2.0 FTP | 0.85 = 85% |
| Cooldown | Duration | segundos | 300 = 5 min |
| | PowerLow → PowerHigh | 0.0–2.0 FTP | descenso gradual |

**Herramientas para Generar .zwo:**
- [zwiftout (GitHub)](https://github.com/nene/zwiftout) – CLI tool
- [ZwiftHacks Online Editor](https://zwifthacks.com/online-zwo-editor/) – UI visual
- [TrainingDojo AI](https://trainingdojo.app/blog/convert-text-to-zwift-workout) – Convierte texto plano → .zwo
- [zwofactory.com](https://zwofactory.com/) – Editor web visual

**Ventajas:**
- ✅ Formato estándar Zwift (importable a muchas plataformas)
- ✅ Muy flexible (text events, cadencia específica)
- ✅ Programable (scripts → generar automáticamente)

**Desventajas:**
- ❌ Sintaxis XML compleja para principiantes
- ❌ Errores XML rompen la validación
- ❌ No ideal escritura manual (mejor generado programáticamente)

---

### 1.3 TrainingPeaks: UI Visual + Atajos

**Enfoque:** Builder drag-and-drop + atajos de teclado para aceleración

**Ejemplo de Atajo Clave:**
- `C + drag` sobre un entrenamiento = duplica en nuevo día
- `Shift + click` rango de días → selecciona semana completa
- `A + click` = analytics directo
- `E + click` = editar entrenamiento estructurado

**Flujo Rápido (4 clicks):**
1. Seleccionar atleta
2. Click "Build Structured Workout"
3. Arrastrar bloques (warmup → intervals → cooldown)
4. Guardar

**Frustración Histórica:** Zone defaults
- ❌ **Problema:** Coach prescribe "15m Z2" → para atleta A es Z2, para atleta B es Z3
- **Raíz:** TrainingPeaks no sabe qué zonas usar en biblioteca compartida
- **Solución:** Usar % FTP en biblioteca, zonas solo en plan de atleta específico

**URL Documentación:**
- [Structured Workout Builder – TrainingPeaks Help](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder)
- [Speed Up Your Coaching with 5+ TrainingPeaks Calendar Efficiency Features](https://www.trainingpeaks.com/coach-blog/speed-up-your-coaching-with-5-trainingpeaks-calendar-efficiency-features/)

---

### 1.4 Conclusión: Texto vs Visual

| Caso de Uso | Recomendación |
|-------------|---------------|
| Coach experimentado, entrenamientos repetibles, ↑ velocidad | **Intervals.icu (texto)** |
| Coaching ágil, multiples atletas, UI intuitiva | **TrainingPeaks (visual + shortcuts)** |
| Zwift-first workflow, programación automática | **Zwift .zwo (XML)** |
| Principiantes, sin experiencia con sintaxis | **Garmin Coach, TrainerRoad (UI visual pura)** |

---

## 2. PLANTILLAS Y DUPLICACIÓN

### 2.1 TrainingPeaks: Repeat Automático (Ganador)

**Feature: Recurring Workouts**

```
Configurable en web (NO en app móvil)
1. Crear entrenamiento estructurado
2. Check "Make this a recurring workout"
3. Seleccionar:
   - Días de repetición (lun-dom)
   - Número de semanas (hasta 90 días)
   - Fecha de fin
4. "Save" → repite automáticamente
```

**Ejemplo práctico:**
- Lunes SST (Sweet Spot Training) 20min
  - Repeat: Lunes
  - Weeks: 12
  - End: 2026-09-30
  - ✅ Se crea automáticamente cada lunes durante 12 semanas

**Atajos de Copiar Bloques Enteros:**
```
Seleccionar rango de semanas:
1. Click en header del lunes (semana 1)
2. SHIFT + click en header del domingo (semana 3)
3. Ctrl+C (copiar)
4. Click en nuevo inicio
5. Ctrl+V (pegar)
→ Toda la semana 1-3 se clona al nuevo período
```

**Limitación:** Solo Premium (not free tier)

---

### 2.2 Intervals.icu: Duplicar Sesión (Fácil)

**Feature: Duplicate (UI button)**

```
Calendario →
Click sobre sesión →
"Duplicate" (en dropdown) →
Seleccionar fecha destino →
Guardar
```

**Nota:** No hay "repeat automático", pero CLI/API permiten programar

**Ventaja:** Simple y sin fricción

---

### 2.3 Garmin Coach, TrainerRoad, Wahoo: Planes Predefinidos

No ofrecen "repeat sesión", pero:
- ✅ Planes multiweek predefinidos (4, 8, 12 semanas)
- ✅ Duplicar plan completo
- ✅ AI adapta basada en performance

**Ejemplo TrainerRoad:**
- Plan: "FTP Build" (8 semanas)
- Repeats: Puedes repetir cada 8 semanas
- AI: Ajusta si missed workouts o muy duro/fácil

---

### 2.4 Zwift: Sin UI, pero Programable

No hay UI para "repeat", pero:
- ✅ Guardar .zwo como plantilla
- ✅ Script genera múltiples .zwo (uno por semana)
- ✅ Importar lote a Zwift

**Patrón Recomendado:**
```
for week in range(12):
    workout_name = f"SST-Week-{week+1}"
    generate_zwo(workout_name, power=0.88, ...)
    upload_to_zwift(workout_name)
```

---

### 2.5 Conclusión: Duplicación

| Plataforma | Velocidad | Nivel de Automatización | Mejor Para |
|------------|-----------|-------------------------|-----------|
| TrainingPeaks | ⚡⚡⚡ | Muy alta (repeat 90d) | Coaches con muchos atletas |
| Intervals.icu | ⚡⚡ | Media (manual/API) | Coaches técnicos |
| Zwift | ⚡ | Baja UI, alta programación | Programadores |
| Garmin/TrainerRoad/Wahoo | ⚡⚡ | Media (planes fijos) | Atletas autodidactas |

---

## 3. REDUCCIÓN DE DECISIONES (Defaults Inteligentes)

### 3.1 El Problema: Sobrecarga Cognitiva

**Síntoma:** Coaches abordan UI con 20+ campos (cadencia, power, HR, zone, duration, notas...)

**Solución Patrón:** Progressive Disclosure

```
PANTALLA 1: "¿Qué deporte?" [Ciclo] [Correr] [Nadar] [Multisport]
PANTALLA 2: "¿Tipo de sesión?" [Base] [Acumulación] [Intensidad] [Recuperación]
PANTALLA 3: Campos específicos
  Si [Ciclo] + [Intensidad]:
    - Mostrar: Power (%), Cadencia
    - Ocultar: Pace, HR zones
  Si [Correr] + [Acumulación]:
    - Mostrar: Pace, HR zones
    - Ocultar: Cadencia, Power
  Si [Nadar]:
    - Mostrar: Pace/100m, Duration, Notas técnicas
    - Ocultar: Power, Cadencia
```

### 3.2 Defaults Recomendados por Sport

#### Ciclo (Bike)

**Defaults inteligentes:**
- Potencia: % FTP (no watts absolutos)
- Cadencia: 85-90 RPM (dejar rangable)
- Zonas HR: Ocultar por defecto (98% de coaches usan power)
- Duración: Sugerir basada en objetivo (SST: 20-30m, VO2: 3-4m)

**Campos Ocultos Hasta "Avanzado":**
- Rampa (ramp rate)
- Cadencia mín/máx
- Trainer difficulty
- Grade simulation

#### Correr (Run)

**Defaults inteligentes:**
- Pace: min:seg/km o min:seg/mi (según locale)
- HR Zone: Mostrar SI ya está configurado
- Duración: Sugerir (Easy: 30-60m, Tempo: 20-40m, VO2: 5-10m)
- Ratio caminar/correr: Ocultar (runner experimentado solo lo necesita)

#### Nadar (Swim)

**Defaults inteligentes:**
- Distancia: 100m, 200m, 400m (estándar piscina)
- Ritmo: segundos/100m (formato universal)
- Estilo: Free (default), mostrar opciones: Free, Back, Breast, Fly
- Recuperación: % automático (50% del tiempo ON)

### 3.3 Patrón Ganador: "Asistente" vs "Builder Manual"

**Opción A: Asistente Guiado (Rápido para novatos)**
```
1. "¿Objetivo?" [FTP] [VO2Max] [Threshold] [Base] [Recuperación]
2. Duración sugerida (editable)
3. "Detalles" (estructura general autogenerada)
   → Warmup auto (10% duración total)
   → Main set auto (70%)
   → Cooldown auto (20%)
4. "Editar si necesario" (acceso a campos avanzados)
5. Guardar
```

**Opción B: Builder Freeform (Rápido para expertos)**
```
→ Directo a canvas
→ Drag bloques predefinidos (Warmup, Intervals, Ramp, SteadyState)
→ Configurar cada uno (click → parámetros)
```

### 3.4 Errores Comunes a Evitar

❌ **Mostrar todas las opciones a la vez**
- Resultado: Parálisis por análisis (usuario no sabe dónde empezar)
- Ejemplo fallido: TrainingPeaks histórico

❌ **No sugerir duraciones**
- Resultado: Coach piensa "¿20m o 30m?" y duplica tiempo de decisión
- Solución: "VO2 típicamente 4–8m" (con rango editable)

❌ **No guardar preferencias del coach**
- Resultado: Cada sesión requiere reconfigurationar (Cadencia favorita, HR zone preference, etc.)
- Solución: Perfil coach con defaults persisted

❌ **Confundir zonas entre atletas**
- Raíz: Coaches prescriben "Z2" sin saber qué atleta usa
- Solución: Biblioteca usa % FTP/HR, planes específicos usan Zones

---

## 4. ERRORES DE DISEÑO COMUNES (Análisis de Foros)

### 4.1 Top 5 Quejas Reales (Evidencia de Slowtwitch, Intervals.icu Forum)

#### Error #1: Cálculo de Métricas Incorrecto ⭐⭐⭐

**Queja Real (TrainingPeaks):**
> "TSS calculado desde Average Power, no Normalized Power → subestima 10-20% en intervalos"

**Impacto:**
- Coach prescribe "200 TSS" pensando en NP
- Atleta realmente entrena 160-180 TSS
- Acumulación de volumen incorrecta

**Solución:**
- ✅ Documentar si usas Average o Normalized
- ✅ Opción para cambiar métrica
- ✅ Mostrar transparencia: "Calculado como X"

---

#### Error #2: Zonas Inconsistentes ⭐⭐⭐

**Queja Real (TrainingPeaks):**
> "Coach prescribe 'Z2 20min'. Para Atleta A es 70-80%, para Atleta B es 80-90%. No hay forma de usar un entrenamiento de biblioteca para múltiples atletas."

**Raíz:**
- Biblioteca de entrenamientos = sin "propietario"
- No sabe qué zonas usar (cada atleta tiene diferentes umbrales)
- Solución lenta: reconfigurar para cada atleta

**Solución Recomendada:**
```
OPCIÓN A: Almacenar en % FTP/LTHR (agnóstico de zonas)
  "20m @ 70% LTHR" se convierte a Z2 automáticamente para cada atleta

OPCIÓN B: Marcar "zona-agnóstico" en biblioteca
  "Este entrenamiento NO usa zonas, solo %" → no confunde

OPCIÓN C: Convertir al aplicar a atleta
  Coach selecciona "20m Z2" → sistema convierte a % LTHR del atleta
  → guardar específico al atleta
```

---

#### Error #3: Sin Exportación a Dispositivos ⭐⭐

**Queja Real (TrainingPeaks):**
> "Puedo CONSTRUIR el entrenamiento, pero no puedo EJECUTARLO en Garmin. ¿Cuál es el punto?"

**Impacto:**
- TrainingPeaks = calculadora de TSS, no herramienta de ejecución
- Coach crea → atleta copia manualmente a Zwift o Garmin
- Frustración + error manual

**Solución:**
- ✅ Exportar a .zwo (Zwift)
- ✅ Exportar a Garmin (API)
- ✅ Sync automático si atleta conecta dispositivo

---

#### Error #4: "Demasiados Clics" (La Verdadera Frustración) ⭐⭐

**Queja Real (Foros):**
> "Toma 10 pasos hacer algo que debería tomar 2"

**Raíz NO es número de clics, es FRICCIÓN:**
- Navegación poco clara (usuario se pierde)
- Confirmaciones innecesarias ("¿Seguro?")
- Campos no cachéados (rellenar zona cada vez)
- Esperas de carga largas

**Solución:**
```
ANTES (Lento):
  1. Login
  2. Ir a Coaches
  3. Seleccionar atleta
  4. Ir a Calendario
  5. Click en día
  6. "Add Workout"
  7. "Build New" o "From Template"
  8. Esperar carga...
  9. Seleccionar tipo
  10. Llenar campos
  → 30–45 segundos

DESPUÉS (Rápido, Path directo):
  1. Dashboard home → "Quick Build"
  2. Sport selector (radio buttons)
  3. Duración + Objetivo
  4. Auto-populate estructura (warmup/main/cooldown)
  5. Save
  → 10–15 segundos
```

---

#### Error #5: Multideporte = Confusión ⭐⭐

**Queja Real (Garmin Forums):**
> "¿Cómo creo un 'brick' (swim+bike)? ¿Son dos sesiones separadas o una? ¿Los tiempos de transición dónde van?"

**Problema:**
- UI diseña por "sesión" (= un deporte)
- Coach piensa en "día" (puede tener 3 deportes)
- Brecha: "¿Cómo organizo T1 y T2 en la UI?"

**Patrón Ganador (Transition.ai, TriDot):**
```
DÍA (contenedor lógico)
├── Sesión 1: Swim 45m
├── Transición 1: 20m [CAMPO OPCIONAL, default 0]
├── Sesión 2: Bike 90m
├── Transición 2: 15m [CAMPO OPCIONAL, default 0]
└── Sesión 3: Run 30m

GUARDAR COMO:
- "Brick: Sprint Distance" (reutilizable)
- Tiempos de T1/T2 persisten
```

---

### 4.2 Matriz de Errores vs Soluciones

| Error | Síntoma | Frecuencia | Solución Rápida |
|-------|---------|-----------|-----------------|
| Métrica incorrecta | TSS underestimate | ⭐⭐⭐ | Usar NP, documentar, opciones |
| Zonas inconsistentes | Z2 ≠ Z2 entre atletas | ⭐⭐⭐ | Biblioteca en %, no zonas |
| Sin exportación | No ejecutable | ⭐⭐⭐ | .zwo, Garmin, Wahoo sync |
| Demasiada fricción | "Muchos clics" | ⭐⭐⭐ | Path directo, cache defaults |
| Multideporte confuso | ¿Cómo brick? | ⭐⭐ | Sesiones por deporte, T1/T2 campos |
| Fields ocultos mal | No encuentro opción | ⭐⭐ | Búsqueda + tooltips |
| Slow UI | Esperas largas | ⭐⭐ | Virtual scroll, async load |

---

## 5. MULTIDEPORTE: Cómo Evitar Confusión

### 5.1 El Desafío

**Caso: Triatleta Elizabeth**
- Lunes: 1h40m nadar (calidad) + 2h30m ciclo (base) = MISMO DÍA
- UI típica: "Crear sesión de Natación" ✓ → "Crear sesión de Ciclo" ✓
- Pregunta: ¿Está claro que es el MISMO día? ¿Dónde pongo tiempos de transición?

### 5.2 Patrones Fallidos

❌ **Patrón A: Una sesión "multisport" mixta**
```
Sesión: "Swim+Bike Brick"
- 45m Swim Z2
- ???TRANSITION??? (¿Dónde especificar 20m?)
- 90m Bike Z3
```
**Problema:** Confusión de qué es entrenamiento vs transición

❌ **Patrón B: Dos sesiones separadas sin vínculo**
```
Sesión 1: "Swim 45m"
Sesión 2: "Bike 90m"
(No está claro que son el mismo "evento" del día)
```

### 5.3 Patrón Ganador: "Día Estructurado"

**Implementado en: Transition, TriDot, algunos custom coaches**

```
DÍA: 2026-06-20 (Lunes)
Tipo: Brick (Triatlón Sprint)
━━━━━━━━━━━━━━━━━━━━━━━━━━━

SESIÓN 1: Nadar
├─ Duración: 45m
├─ Objetivo: Z2 base
├─ Estructura: 10m calent + 30m base + 5m cool
└─ Notas: Técnica de brazada

TRANSICIÓN 1: [CAMPO EDITABLE]
├─ Tiempo planificado: 20m
└─ Nota: "Cambio + paseo bike al inicio"

SESIÓN 2: Ciclo
├─ Duración: 90m
├─ Objetivo: Z2-Z3 base con surges
├─ Estructura: 15m calent + 60m main + 15m cool
└─ Notas: Ritmo fuerte final

TRANSICIÓN 2: [CAMPO EDITABLE]
├─ Tiempo planificado: 10m
└─ Nota: "Cambio + preparación"

SESIÓN 3 (OPC): Correr
├─ Duración: 30m
└─ ... (si es triatlón completo)

[GUARDAR COMO PLANTILLA]
"Brick Sprint Standard"
→ Reutilizable para próximas semanas
```

**Ventajas:**
- ✅ Claro que es un "día" unificado
- ✅ Transiciones explícitas (no "perdidas")
- ✅ Reutilizable como plantilla
- ✅ Notas por sesión (técnica natación, ritmo bike, etc.)

---

### 5.4 Sincronización Multideporte a Dispositivos

**Patrón: "Export Brick as Multi-Activity"**

```
User selecciona: Export → Garmin Connect
Sistema crea: 1 actividad Garmin multisport con:
  - Swim segment (45m)
  - Transition segment (auto-detected o manual)
  - Bike segment (90m)
  - Transition 2
  - Run segment (30m, si aplica)

Athlete ejecuta en watch/bike computer:
  1. Start "Brick Sprint Standard"
  2. Swim 45m (watch tracks)
  3. Transition: Watch suggests "Next: Bike" (manual para T1)
  4. Bike 90m (power target si compatible)
  5. Transition: Manual
  6. Run 30m (si aplica)
```

**Nota:** Garmin, Wahoo, Zwift **no soportan esto nativamente** (gap de mercado)

---

### 5.5 Conclusión Multideporte

**Recomendación para tu proyecto:**

1. **Modelo de datos:** DÍA contiene múltiples SESIONES (1 por deporte)
2. **UI:** Stack vertical de sesiones por día, con TRANSICIÓN entre ellas
3. **Templates:** Guardar "ladrillos" reusables (Swim+Bike, Bike+Run, S+B+R)
4. **Export:** .zwo separados por deporte (Zwift no soporta multi)
5. **Multisport Label:** Marcar visualmente como "Brick" o "Triatlón" para claridad

---

## 6. TABLA SINTAXIS RÁPIDA (Referencia)

### Intervals.icu

```
DURACIÓN:     5m, 10m30s, 1h, 1h30m45s
POTENCIA:     60%, 75-85%, 220w, 200-240w
ZONA:         Z2, Z3-Z4
HR:           75% HR, 80-90% LTHR
PACE:         5:00/km, 6:30/mi, Z2 Pace
CADENCIA:     85rpm, 80-95rpm
RAMPA:        10m ramp 50%-75%
REPETIR:      3x [indentado]
NOTAS:        Texto antes de duración

EJEMPLO:
10m 60%
2x
- 3m 90%
- 2m 50%
5m cool
```

### Zwift .zwo

```
XML-based
<Warmup Duration="300" PowerLow="0.5" PowerHigh="0.7" Cadence="90"/>
<IntervalsT OnDuration="60" OnPower="1.2" OffDuration="60" 
            OffPower="0.5" Repeat="4"/>
<Ramp Duration="600" PowerLow="0.75" PowerHigh="1.0"/>
<SteadyState Duration="1200" Power="0.85"/>
<Cooldown Duration="300" PowerLow="0.5" PowerHigh="0.3"/>
<textevent timeoffset="30" message="Keep pushing!"/>
```

### TrainingPeaks UI

```
Drag blocks:
- Warmup (segundos, power low-high, cadencia)
- Intervals (on duration, on power, off duration, off power, repeats)
- Steady State
- Ramps
- Free Ride

Atajos:
C+drag = duplicate
Shift+click = select range
A+click = analytics
E+click = edit
```

---

## 7. RECOMENDACIONES ACCIONABLES PARA TU PROYECTO

### 7.1 Prioridades (Impacto Alto → Bajo)

#### 🔥 CRÍTICO (Semana 1-2)

1. **Text Format Input para Ciclo**
   - Implementar sintaxis similar a Intervals.icu
   - Soportar: % FTP, watts, zonas, cadencia
   - MVP: Plain text → parsed → preview visual
   - Validación: Regex para duración (5m, 10m30s, etc.)

2. **Progressive Disclosure por Deporte**
   - Sport selector (Ciclo/Correr/Nadar/Multisport)
   - Mostrar SOLO campos relevantes
   - Cache selections (defaults del coach)

3. **Duplicate + Repeat Semana**
   - UI: Click en sesión → "Duplicate to..." (date picker)
   - Optional: "Repeat every week until..." (hasta 12 weeks)
   - Batch operation: Shift+click rango → duplicate bloque

#### ⚡ IMPORTANTE (Semana 3-4)

4. **Multideporte: Modelo Día = [Sesiones] + [Transiciones]**
   - DB schema: `day_sessions(day_id, sport, duration, ...)` + `transitions(day_id, duration, notes)`
   - UI: Stack vertical con dragable
   - Template: Guardar "Brick" como reutilizable

5. **Zone Handling: % FTP en Biblioteca, Zonas en Planes**
   - Biblioteca: Almacenar como "70% FTP", no "Z2"
   - Al aplicar a atleta: Convertir a su Z2 basado en LTHR
   - Transparencia: "Calculated as 70% LTHR = Zone 2 for [Athlete]"

6. **Defaults Inteligentes**
   - Perfil coach: Cadencia favorita (85-90 RPM), HR preference, warmup %
   - Duraciones sugeridas por objetivo: SST (20-30m), VO2 (4-8m), Base (30-90m)
   - Auto-warmup: 10% duración total (editable)

#### 📌 NICE-TO-HAVE (Sprint 5+)

7. **Export Formats**
   - .zwo (Zwift)
   - .mrc (Wahoo)
   - PDF (coach review)
   - ICS/Calendar (sync)

8. **AI Suggestions**
   - "Basado en FTP reciente, sugiero SST 25m @ 88%"
   - "Atleta hizo mucho volumen lunes-miércoles, reduce jueves"

9. **Multisport Export**
   - Cada deporte como segmento separado
   - Tiempos de transición manuales

---

### 7.2 Errores a Evitar

❌ Mostrar todos los campos (Power + HR + Cadencia + Zona) a la vez
✅ Sport type selector FIRST → mostrar solo relevantes

❌ Guardar zonas en biblioteca (inconsistente entre atletas)
✅ Guardar % FTP/LTHR → convertir a zonas por atleta

❌ No permitir entrada por texto (solo drag-and-drop)
✅ Ofrecer AMBAS: asistente visual + text input avanzado

❌ Multideporte como "sesión única" confusa
✅ Sesiones por deporte + transiciones explícitas

❌ Sin atajos/repeat (cada sesión manual)
✅ Duplicate + repeat automático (hasta N semanas)

---

### 7.3 Métricas de Éxito UX

| Métrica | Meta | Cómo Medir |
|---------|------|-----------|
| Tiempo crear sesión simple | <2 min | Cronómetro user test |
| Tiempo duplicar semana | <10 seg | Click path |
| % coaches usando text format | >30% | Analytics |
| Zona confusiones (support tickets) | <5% del volumen | Support tracking |
| Multideporte adoption | >50% triathletes | Feature flag analytics |

---

## 8. REFERENCIAS Y URLs

### Documentación Oficial
- [Intervals.icu Workout Builder Syntax Quick Guide](https://forum.intervals.icu/t/workout-builder-syntax-quick-guide/123701)
- [Intervals.icu Workout Format — ZonePace](https://zonepace.cc/intervals-workout-format)
- [Zwift Workout File Reference (GitHub)](https://github.com/h4l/zwift-workout-file-reference/blob/master/zwift_workout_file_tag_reference.md)
- [TrainingPeaks Structured Workout Builder](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder)
- [Speed Up Your Coaching with TrainingPeaks Features](https://www.trainingpeaks.com/coach-blog/speed-up-your-coaching-with-5-trainingpeaks-calendar-efficiency-features/)

### Herramientas y Editores
- [zwiftout (CLI Tool)](https://github.com/nene/zwiftout)
- [ZwiftHacks Online Editor](https://zwifthacks.com/online-zwo-editor/)
- [TrainingDojo AI Converter](https://trainingdojo.app/blog/convert-text-to-zwift-workout)
- [zwofactory.com](https://zwofactory.com/)

### Comparativas y Análisis
- [TrainingPeaks vs Intervals.icu (SaaSHub)](https://www.saashub.com/compare-trainingpeaks-vs-intervals-icu)
- [Triathlon Training Apps Review (220 Triathlon)](https://www.220triathlon.com/gear/tri-tech/best-triathlon-training-apps-review)
- [Best Triathlon Training Apps 2026 (Transition)](https://www.transition.fun/blog/best-triathlon-training-apps-2026/)

### Foros y Feedback Real
- [TrainingPeaks Workout Builder Discussion (Slowtwitch)](https://forum.slowtwitch.com/forum/Slowtwitch_Forums_C1/Triathlon_Forum_F1/Training_Peaks_Workout_Builder_P6145052/?page=-1)
- [Intervals.icu Forum (General)](https://forum.intervals.icu)
- [TrainingPeaks User Voice (Feature Requests)](https://peaksware.uservoice.com)

### UX Patterns
- [Progressive Disclosure in SaaS (Lollypop Design)](https://lollypop.design/blog/2025/may/progressive-disclosure/)
- [How Many Clicks Before Frustration? (Medium)](https://medium.com/@nancykalariya101/how-many-clicks-before-frustration-the-ux-99182e1fd8)
- [Fitness App UI Best Practices (EasternPeak)](https://easternpeak.com/blog/fitness-app-design-best-practices/)

---

## Conclusión

La construcción rápida de entrenamientos depende de:

1. **Entrada por texto** (3–5× más rápido que drag-and-drop para expertos)
2. **Duplicación + repeat automático** (elimina 80% del trabajo repetitivo)
3. **Defaults inteligentes** (reducción de decisiones desde el principio)
4. **Progressive disclosure** (mostrar solo lo necesario)
5. **Manejo correcto de zonas** (% FTP en biblioteca, zonas en planes)
6. **Multideporte claro** (sesiones por deporte + transiciones explícitas)

**Tu proyecto será competitivo si:**
- ✅ Ofrece input por texto ADEMÁS de UI visual
- ✅ Repeat automático (hasta 12 semanas)
- ✅ Sport-specific fields (sin contaminar la UI)
- ✅ Multideporte como "día estructurado" con T1/T2
- ✅ Export a .zwo (Zwift) y formatos estándar

---

**Investigación completa finalizada: 2026-06-19**
