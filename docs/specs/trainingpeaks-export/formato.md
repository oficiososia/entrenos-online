# Formato de export a TrainingPeaks — investigación base del MVP

**Fecha**: Julio 2026
**Objetivo**: Traspaso directo de un entreno nuestro a TrainingPeaks (TP), separando (1) el ENTRENAMIENTO estructurado (intervalos + objetivos — lo que dibuja la gráfica y va al dispositivo) de (2) la DESCRIPCIÓN (texto que lee el atleta).
**Método**: Solo hechos verificados con fuente citada (WebSearch/WebFetch a la fuente original). Todo lo no verificado se marca explícitamente como incierto.

> ESTADO: Investigación completa. Fuentes primarias: TrainingPeaks Help Center (oficial), GitHub `TrainingPeaks/PartnersAPI` wiki (oficial, del propio TrainingPeaks), TrainerRoad Support (formato ERG/MRC heredado de RacerMate/CompuTrainer), h4l/zwift-workout-file-reference (referencia de la comunidad, generada analizando ficheros reales de Zwift), Garmin FIT SDK.

---

## 0. Resumen ejecutivo (recomendación MVP)

**Recomendación**: para el MVP, generar un fichero **`.zwo`** por sesión (bike y run) que el entrenador importa a mano a su Workout Library de TrainingPeaks y arrastra al día del atleta — es la única vía de auto-servicio sin acuerdo comercial que entrega ESTRUCTURA real (intervalos + targets), confirmada oficialmente por TP. La DESCRIPCIÓN va en el tag `<description>` del mismo fichero (mapeo a `Title`/`Description` de TP razonable pero no confirmado — verificar con cuenta de prueba). **Natación queda fuera de la estructura automatizable**: solo se traslada como texto, o el entrenador la reconstruye a mano en el Workout Builder de TP; decirlo así de claro al entrenador, sin adornos.

**Grado de certeza**: alto para la vía elegida y el modelo de datos (fuentes primarias oficiales de TrainingPeaks: Help Center + wiki de su propia Partner API) y para la limitación de natación (se infiere de la ausencia total de evidencia de soporte, no de una negación explícita). Medio para el comportamiento exacto de carrera en el import de `.zwo` (bien documentado en la sincronización con Zwift, menos en el import mismo) y para el mapeo `<name>`/`<description>` → `Title`/`Description`. Ambos puntos están marcados como no verificados en el cuerpo del documento (§3.2, §3.3) y deberían probarse empíricamente con una cuenta de TrainingPeaks antes de comprometerse con el entrenador. La vía completa y correcta a medio plazo — Partner API, con `Structure`/`Description` separados de verdad y natación incluida — existe y está bien documentada (§2, §4.3), pero TrainingPeaks no acepta solicitudes de acceso para uso personal; requeriría presentarnos como aplicación/partner y pasar su revisión, sin garantía de plazo ni de aceptación.

---

## 1. Vías de traspaso: qué existe y con qué límites

| # | Vía | Sentido | ¿Requiere partnership? | Qué cubre | Veredicto |
|---|-----|---------|------------------------|-----------|-----------|
| 1 | **Import de fichero `.zwo`** a la Workout Library | Nuestro sistema → fichero → TP (manual, lo sube el entrenador) | **No** | Bike (confirmado oficialmente), Run (con matices — ver §3.3). Swim NO fiable. | **VIABLE hoy, sin acuerdo comercial.** Es la única vía de auto-servicio para estructura real. |
| 2 | **Workout Builder** (UI web de TP) | 100% manual, tecleado por el entrenador dentro de TP | No | Los 3 deportes, con targets %FTP/%FC/%pace-CSS/RPE | Viable pero no es "traspaso": es recrear el entreno a mano dentro de TP. Sirve de fallback universal (incluye natación). |
| 3 | **Partner API** (`POST/PUT /v2/workouts/plan`) | Push automático y directo a la fecha/atleta exacto, con Structure + Description + Title separados | **Sí.** Acceso solo mediante solicitud evaluada caso a caso; TrainingPeaks declara explícitamente: *"At this time, we are not accepting any API requests for personal use"* ([FAQ oficial](https://github.com/TrainingPeaks/PartnersAPI/wiki/Frequently-Asked-Questions)) | Los 3 deportes — el `Structure` JSON es agnóstico de deporte (metros o segundos + target por % de FTP/FC/pace/RPE) | La única vía **completa y automatizable**, pero cerrada para nosotros sin convertirnos en partner aprobado (app comercial, revisión de TP, entorno sandbox previo a producción). |
| 4 | **Export manual desde TP** hacia dispositivo (`.erg`/`.mrc`/`.fit`/`.zwo`) | Dirección contraria: solo existe una vez el entreno YA está construido dentro de TP y agendado en el calendario ([Structured Workout sync and Manual Export](https://help.trainingpeaks.com/hc/en-us/articles/115000325647-Structured-Workout-sync-and-Manual-Export)) | N/A | N/A | **No sirve** para nuestro caso de uso (nosotros → TP). Se documenta en §4 solo como contexto de formato. |
| 5 | **CSV / bulk plan import** | — | No confirmado como canal de estructura | — | **Descartado.** El único `.csv` que TP documenta oficialmente es para ficheros de potenciómetro (ej. CycleOps) en [Compatible Device Files](https://help.trainingpeaks.com/hc/en-us/articles/204070354-Compatible-Device-Files), no para crear entrenos planificados. No hay "Upload CSV" ni asistente de importación de planes para cuentas normales — los blogs de terceros que mencionan "bulk upload" en realidad automatizan el import de `.zwo` o dependen de la Partner API. |
| 6 | **Copiar/pegar estructurado** | Solo interno a TP (un coach duplica un workout/semana/plan ya existente dentro de su propia cuenta a otra fecha o atleta) | No aplica | No aplica | **Descartado como vía de entrada externa.** No existe "pegar texto/estructura" desde fuera de TP — confirmado por ausencia total de esa función en la documentación oficial y en foros de soporte de terceros. |
| 7 | **`.pwx`** (formato XML propio de TP/Peaksware) | — | No aplica | — | **Descartado.** Es el formato de *datos de actividad/rendimiento* (ecosistema WKO / Golden Cheetah), no de entrenos planificados: no aparece entre los `WorkoutFileFormats` de la API (`fit`, `erg`, `mrc`, `zwo`, `json`) ni en la vía de import (solo `.zwo`). Ver §4.5. |

**Conclusión de esta sección**: sin acuerdo de partner, la única vía de auto-servicio que entrega estructura real (no solo texto) a TrainingPeaks es generar un fichero **`.zwo`** que el propio entrenador importa a mano a su Workout Library y luego arrastra al día/atleta correspondiente. Cubre bien ciclismo, razonablemente carrera, y **no cubre natación** (ver §3.1). La vía completa (push directo a fecha+atleta, separando Description/Structure de verdad, con natación incluida) exige convertirnos en partner aprobado de TrainingPeaks — proceso de solicitud + revisión + sandbox, sin garantía de plazo ni de aceptación (ver [FAQ](https://github.com/TrainingPeaks/PartnersAPI/wiki/Frequently-Asked-Questions): *"we will personally evaluate each request"*, *"allow 7-10 days"* para una respuesta inicial).

---

## 2. Modelo de datos de un workout en TrainingPeaks

Fuente primaria: [`Workouts Object`](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workouts-Object) y [`Workout Structure Object`](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workout-Structure-Object), wiki oficial del propio TrainingPeaks para su Partner API. Esto es lo más autorizado que existe: es el modelo real que usa TP internamente, no una inferencia de terceros.

### 2.1 Separación Description vs Structure (la pregunta central del encargo)

TrainingPeaks separa explícitamente el objeto `Workout` en dos partes que responden exactamente a la distinción que nos interesa:

- **`Description`** (`string`) — el texto libre que lee el atleta. Solo se devuelve en las llamadas GET si se añade `includeDescription=true` en la query string.
- **`Structure`** (`json string` — el objeto `Workout Structure Object`) — los intervalos con sus objetivos, lo que dibuja la gráfica y se envía al dispositivo. Solo tiene contenido en POST/PUT; en GET viene vacío (hay que pedir el fichero de estructura aparte, ver más abajo).

Cuando se hace POST/PUT con `Structure`, TrainingPeaks **recalcula automáticamente** `distance`, `duration` y `TSS` planificados a partir de la suma de los pasos de la estructura, y ese valor **sobreescribe** lo que se haya puesto a mano en esos campos ("*Workout structure overrides planned distance, duration, and TSS*", [FAQ](https://github.com/TrainingPeaks/PartnersAPI/wiki/Frequently-Asked-Questions)). Esto también es así al construir a mano en el Workout Builder: duración/distancia, TSS e IF se calculan solos ([Structured Workout Builder FAQ](https://help.trainingpeaks.com/hc/en-us/articles/115003760832-Structured-Workout-Builder-FAQ)).

Adicionalmente, TP genera **su propio texto legible a partir de la estructura** ("Workout Details") de forma automática cuando se construye con el Workout Builder — es decir, TP ya produce una narración propia de los pasos independiente de nuestro campo `Description`. Nuestro texto de coach (la "voz" que queremos preservar) debe ir en `Description`, no confundirse con esa narración auto-generada.

### 2.2 Campos del objeto `Workout` (resumen — API v2)

| Campo | Tipo | Unidad | Nota |
|---|---|---|---|
| `Id` | long | — | Identificador único del workout |
| `AthleteId` | int | — | Atleta al que pertenece |
| `Title` | string | — | Máximo 500 caracteres |
| `Description` | string | — | Solo si `includeDescription=true` |
| `WorkoutType` | string | — | `swim`, `bike`, `run`, `walk`, `mtb`, `xc-ski`, `rowing`, `brick`, `x-train`, `race`, `day off`, `strength`, `custom`, `other` — natación es un tipo de primera clase en el modelo |
| `WorkoutDay` | datetime | fecha, hora local | El día del calendario |
| `StartTimePlanned` | datetime | fecha/hora local | Hora de inicio planificada |
| `TotalTimePlanned` | float | horas decimales | Duración planificada |
| `DistancePlanned` | float | metros | Distancia planificada |
| `TssPlanned` | float | — | TSS planificado |
| `IFPlanned` | float | — | Intensity Factor planificado |
| `CaloriesPlanned` | int | kcal | |
| `ElevationGainPlanned` | float | metros | |
| `VelocityPlanned` | float | m/s | |
| `Structure` | json string | — | El `Workout Structure Object` — solo en POST/PUT |
| `WorkoutFileFormats` | string[] | — | Formatos exportables para ESTE workout en concreto, generados dinámicamente. Valores observados: `fit`, `erg`, `mrc`, `zwo`, `json` — **`pwx` no aparece nunca en esta lista** |
| `Url` | string | — | URL directa al workout (solo lectura) |

Campos adicionales solo para atletas Premium: `TssCalculationMethod` (`Undefined`, `Power`, `Running`, `Swimming`, `HeartRate`, `Trimps`), `NormalizedPower`, `Rpe` (escala 1-10 según esta tabla, pero 0-10 según el artículo del Workout Builder — inconsistencia menor entre dos fuentes oficiales, sin resolver), `Tags`, etc. Solo para coach: `Hidden`, `Locked`.

### 2.3 El `Workout Structure Object` — los intervalos y sus objetivos

Es un array de dos tipos de nodo:

- **`Step`** — un bloque atómico: `IntensityClass` (`WarmUp`/`CoolDown`/`Active`/`Rest`), `Name` (opcional), `Length` (`{Unit: "Meter"|"Second", Value: <int>}`), `IntensityTarget` (`{Unit, Value, MinValue?, MaxValue?}`), `CadenceTarget` opcional (`{Unit: "rpm", MinValue, MaxValue}`), `OpenDuration` opcional (`true` = "termina con botón de vuelta", ver [Open-ended steps](https://help.trainingpeaks.com/hc/en-us/articles/115003385172-Open-ended-steps-for-Structured-Workouts)).
- **`Repetition`** — un contenedor que repite N veces una lista de `Steps` anidados: `Length` (`{Unit: "Repetition", Value: N}`), `Steps: [Step, Step, ...]`.

**`IntensityTarget.Unit`** (los "targets por deporte" que pedía el encargo) acepta exactamente estos valores — es el mismo vocabulario para los 3 deportes, no hay un enum separado por disciplina:

| Unit | Significa | Deporte típico |
|---|---|---|
| `PercentOfFtp` | % de la Potencia Umbral Funcional | Ciclismo (potencia, watts) |
| `PercentOfThresholdSpeed` | % de la velocidad umbral (CSS en nado, ritmo umbral en carrera expresado como velocidad, no como min/km) | Carrera y natación |
| `PercentOfThresholdHr` | % de la FC umbral (LTHR) | Cualquiera |
| `PercentOfMaxHr` | % de la FC máxima | Cualquiera |
| `Rpe` | Esfuerzo percibido, entero, sin relación a ningún umbral | Cualquiera |

Notas literales de la documentación oficial que son gotchas reales para un implementador:
- Los valores de `Length` son enteros y **obligatorios**, incluso en pasos `OpenDuration`.
- Los porcentajes son decimales (p. ej. 0.75, no 75).
- Si se da `MinValue`/`MaxValue` (rango), `Value` **debe ser el punto medio** — TP y los dispositivos de terceros que no soportan rangos usan ese punto medio para calcular TSS.
- Duración mínima de cualquier intervalo: **5 segundos**, o 0.01 millas/km, o **10 metros/yardas** ([Structured Workout Builder FAQ](https://help.trainingpeaks.com/hc/en-us/articles/115003760832-Structured-Workout-Builder-FAQ)).
- Solo debe haber **un bloque de calentamiento (primero) y uno de enfriamiento (último)**; ponerlos en medio del entreno "puede ser manejado incorrectamente por distintos dispositivos" — explica por qué el import de `.zwo` convierte calentamientos/enfriamientos intermedios en rampas (ver §3.2).

### 2.4 Cómo se obtiene la estructura vía API (2 pasos, no 1)

Documentado explícitamente en la FAQ oficial: (1) `GET` del workout (vía WOD u otro endpoint) trae todo excepto la estructura, incluyendo el array `WorkoutFileFormats` dinámico para ese workout; (2) con ese `WorkoutFileFormats` + el `id`, se llama al endpoint de fichero (`GET v2/workouts/wod/file/{workout id}/?format={file format}`) que devuelve **solo** la estructura en el formato elegido (`fit`/`erg`/`mrc`/`zwo`/`json`). Es decir, incluso usando la Partner API, "metadatos" y "estructura" viajan por llamadas separadas — la separación Description/Structure está en el diseño de la API, no es un detalle nuestro.

---

## 3. Qué se puede estructurar por deporte

### 3.1 Natación

Fuente: [Structured Swim Workouts FAQ](https://help.trainingpeaks.com/hc/en-us/articles/9121983425421-Structured-Swim-Workouts-FAQ) (oficial, TP).

Lo verificado — **la natación estructurada existe en el modelo de datos de TP** (no es solo texto): el `Workout Structure Object` es agnóstico de deporte, y con `Length.Unit = "Meter"` + `IntensityTarget.Unit = "PercentOfThresholdSpeed"` (% de CSS) se modela una serie de nado igual que una serie de carrera. Pero con reglas propias documentadas oficialmente:

- Solo funciona en modo **"Pool Swim"** o **"Lap Swim"** — aguas abiertas o piscina infinita no soportan estructura.
- Hay que fijar la **piscina correcta** (longitud) en Equipment para que distancia/métricas cuadren; si se cambia la piscina de un entreno planificado, hay que re-sincronizar el dispositivo.
- **Los drills NO están soportados** — solo se puede renombrar el título de cada paso para llevar la cuenta manualmente (p. ej. llamar a un paso "Catch-up drill" no cambia su comportamiento, es solo una etiqueta).
- El descanso se modela como bloque de duración con **pace objetivo en cero** y tipo de bloque `"Recover"`.
- Sincroniza a dispositivos con integración de API que acepten estructura (Garmin, Suunto, Wahoo mencionados explícitamente).

**Lo que esto implica para nuestra vía de auto-servicio (sin partnership)**: la vía #1 de la tabla del §1 (importar un fichero a la Workout Library) está documentada oficialmente como **`.zwo` únicamente**, y `.zwo` es un formato nacido para Zwift (ciclismo/carrera indoor). En el corpus de ficheros `.zwo` reales analizado por [h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference/blob/master/zwift_workout_file_tag_reference.md), la etiqueta `<sportType>` toma el valor `swim` en solo un **1.07% de 1501 casos observados** frente a 61.29% `bike` y 37.24% `run` — y Zwift, la plataforma para la que existe ese formato, no tiene un modo de nado real que consuma esa etiqueta. Esto es una **inferencia razonada, no una frase oficial que diga "swim no soportado en `.zwo`"**: no hemos encontrado ni una confirmación ni una negación explícita de TrainingPeaks sobre qué pasa si se importa un `.zwo` con `sportType=swim` a la Workout Library.

**Conclusión honesta**: hoy, sin acceso a la Partner API, no tenemos una vía de auto-servicio verificada para entregar la ESTRUCTURA real de una sesión de natación a TrainingPeaks. Las únicas opciones son (a) que el entrenador la teclee a mano en el Workout Builder de TP usando nuestro entreno como referencia, o (b) enviar solo la DESCRIPCIÓN en texto (la serie escrita tal cual, sin que se dibuje en gráfica ni vaya al reloj). Marcarlo así de claro en el MVP.

### 3.2 Ciclismo

Es la disciplina mejor cubierta, con margen. Confirmado oficialmente por [Import Planned Workouts into TrainingPeaks](https://help.trainingpeaks.com/hc/en-us/articles/32432105650573-Import-Planned-Workouts-into-TrainingPeaks): *"Coaches and athletes can import planned .zwo files into their TrainingPeaks Workout Library"*, con soporte de import masivo (varios ficheros a la vez).

Bloques disponibles en el Workout Builder de TP (independiente del `.zwo`, vía [Structured Workout Builder](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder)): Warm up, Active, Recovery, Cool down, Two/Three Step Repeats, Ramp Up, Ramp Down. En `.zwo` (verificado en [h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference/blob/master/zwift_workout_file_tag_reference.md)): `Warmup`, `SteadyState`, `IntervalsT` (repeticiones on/off), `Ramp`, `Cooldown`, `FreeRide`, `MaxEffort`, `SolidState`.

Targets: potencia como fracción de FTP (`Power="0.75"` = 75% FTP) o vatios absolutos combinando `ftpOverride` + atributo `units`; cadencia (`Cadence`, `CadenceLow/High`) se transfiere a dispositivos de terceros compatibles. El propio import de `.zwo` acepta código custom adicional (documentado oficialmente en el mismo artículo):
- `!TextEvents:{(offset):(mensaje);}` — texto en pantalla en un instante concreto del intervalo.
- `!FlatRoad:{False}` — modo de resistencia en llano sí/no.
- `!MaxEffort` — marca el intervalo como esfuerzo máximo autoseleccionado (sin ERG).

**Nuances de conversión al importar** (verificado, mismo artículo oficial): un bloque de calentamiento/enfriamiento **en medio** del entreno se convierte en una rampa lineal escalonada (1 escalón por minuto; si el intervalo dura menos de 1 minuto, se parte en 2); un intervalo al 0% de FTP se convierte en un tramo libre ("free-ride"). Esto casa con la regla del Workout Builder (§2.3): TP espera un único warm-up al principio y un único cool-down al final.

**No verificado**: no hemos encontrado confirmación oficial explícita de que los tags `<name>`/`<description>` del `.zwo` se mapeen 1:1 al `Title`/`Description` del workout ya importado en TP. Es la inferencia más razonable (son los únicos campos de texto libres del formato), pero queda marcada como supuesto, no como hecho verificado — recomendamos comprobarlo empíricamente con una cuenta de prueba antes de prometerlo al entrenador.

### 3.3 Carrera

Bien cubierta, con un pelín menos de certeza documental que ciclismo porque los artículos oficiales sobre el *import* de `.zwo` centran sus ejemplos en potencia/bici. Lo que sí está confirmado oficialmente es el lado de *sincronización* con Zwift ([Structured Workout sync and Manual Export](https://help.trainingpeaks.com/hc/en-us/articles/115000325647-Structured-Workout-sync-and-Manual-Export)): Zwift soporta entrenos de carrera por *"Distance and % of FTP (pace)"* y *"Duration and % of FTP (pace)"*. En el modelo `.zwo` esto corresponde a `<sportType>run</sportType>` con los mismos bloques (`Warmup`/`SteadyState`/`IntervalsT`/`Cooldown`/`Ramp`) usando el atributo `pace` en vez de (o junto a) `Power`, y `Length` en distancia o duración. El análisis del corpus real de Zwift confirma que `run` es el segundo `sportType` más común (37.24% de 1501 ficheros), muy por delante de `swim` (1.07%) — es decir, carrera es un ciudadano de primera clase en `.zwo`, no una rareza.

En el `Workout Structure Object` nativo de TP (§2.3), correr usa exactamente el mismo target `PercentOfThresholdSpeed` que natación (ritmo umbral expresado como velocidad, no como min/km) — con `Length.Unit = "Meter"` para series por distancia o `"Second"` para series por tiempo.

**Gotcha de unidades a tener en cuenta en el generador**: `PercentOfThresholdSpeed` es un porcentaje de **velocidad**, no de **ritmo** (pace). Como ritmo y velocidad son inversos, un target de "90% del ritmo umbral" (más lento que el umbral) NO es 90% de `PercentOfThresholdSpeed` sino su inverso (≈111%). Este es exactamente el tipo de conversión que hay que blindar con tests si se automatiza — un error de signo aquí genera un entreno con el ritmo equivocado sin que salte ningún error.

---

## 4. Ejemplos reales de sintaxis

### 4.1 `.zwo` (Zwift Workout — la vía recomendada para el MVP)

Ejemplo mínimo **citado literalmente** de la referencia oficial de la comunidad ([h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference/blob/master/zwift_workout_file_tag_reference.md), sección `<ftpOverride>`):

```xml
<workout_file>
  <!-- [...] -->
  <workout>
    <!-- 50W - 150W -->
    <Warmup Duration="30" PowerLow="0.5" PowerHigh="1.5"/>
    <!-- 200W -->
    <SteadyState Duration="30" Power="200"/>
    <!-- 100W - 25W -->
    <Cooldown Duration="30" PowerLow="1" PowerHigh="0.25"/>
  </workout>
</workout_file>
```

(Nota sobre este snippet concreto: viene de la sección del elemento `<ftpOverride>`, que fija un FTP propio para el fichero — por eso el comentario original anota vatios absolutos junto a `Power="200"`. La regla general, fuera de ese contexto, es la de abajo: fracción decimal de FTP.)

Ejemplo canónico más completo, **construido combinando atributos confirmados individualmente en esa misma referencia** (no es una cita literal de un único fichero, sino un ensamblado fiel al esquema documentado — los atributos `Repeat`/`OnDuration`/`OffDuration`/`OnPower`/`OffPower` de `IntervalsT` y `PowerLow`/`PowerHigh` de `Warmup`/`Cooldown` están verificados en esa fuente):

```xml
<workout_file>
    <author>Entrenos Online</author>
    <name>Series 4x30s Z5</name>
    <description>Calentamiento + 4x(30s fuerte / 15s suave) + enfriamiento.</description>
    <sportType>bike</sportType>
    <tags/>
    <workout>
        <Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/>
        <SteadyState Duration="300" Power="0.65"/>
        <IntervalsT Repeat="4" OnDuration="30" OffDuration="15" OnPower="1.2" OffPower="0.5"/>
        <Cooldown Duration="300" PowerLow="0.65" PowerHigh="0.4"/>
    </workout>
</workout_file>
```

Notación: `Duration` en segundos; `Power`/`PowerLow`/`PowerHigh`/`OnPower`/`OffPower` como fracción decimal de FTP (0.75 = 75%); `sportType` acepta `bike`/`run`/`swim` como valores de texto libre (ver §3.1 sobre por qué `swim` no es fiable en la práctica). Código custom soportado en el import oficial (citado literalmente de [Import Planned Workouts into TrainingPeaks](https://help.trainingpeaks.com/hc/en-us/articles/32432105650573-Import-Planned-Workouts-into-TrainingPeaks)):

```
!TextEvents:{
0:FAST FEET!;
15:Excellent work! Bring the cadence back down again and let's take a few breaths.;
60:Spin the gear! No bouncing in the saddle here.;
}
```

### 4.2 `.mrc` / `.erg` (potencia — heredado de RacerMate/CompuTrainer)

TrainingPeaks no publica el spec en un único documento propio; el formato es un estándar de facto heredado de RacerMate/CompuTrainer que TP consume y genera igual que TrainerRoad, PerfPRO, Rouvy, etc. Ejemplo **citado literalmente y completo** de la documentación oficial de soporte de TrainerRoad ([Creating a Workout from an ERG or MRC File](https://support.trainerroad.com/hc/en-us/articles/201944204-Creating-a-Workout-from-an-ERG-or-MRC-File)):

```
[COURSE HEADER]
VERSION = 2
UNITS = ENGLISH
DESCRIPTION = A description
FILE NAME = blah.mrc
MINUTES PERCENT
[END COURSE HEADER]
[COURSE DATA]
0.00 50
6.60 50
6.60 140
7.98 140
7.98 50
9.07 50
9.07 150
10.10 150
10.10 50
[END COURSE DATA]
```

Reglas (citadas de la misma fuente): la columna de minutos va en decimal (10.50 = 10min 30s); los puntos van por pares — el primero cierra el intervalo anterior, el segundo abre el siguiente al mismo instante; si el %FTP cambia entre dos puntos consecutivos con el mismo tiempo, es un escalón, si cambia con tiempos distintos, es una rampa lineal.

`.erg` es idéntico salvo que sustituye `PERCENT` por `WATTS` (vatios absolutos, no % de FTP) y puede fijar un `FTP=` en la cabecera:

```
[COURSE HEADER]
VERSION=2
UNITS=ENGLISH
DESCRIPTION=test
FILE NAME=ergtest
FTP=220
MINUTES	WATTS
[END COURSE HEADER]
```

Ambos formatos soportan una sección opcional de avisos de texto (citada literalmente, misma fuente):

```
[COURSE TEXT]
600	This is a new message	10
615	This message will show up at 10:15 into the workout	10
[END COURSE TEXT]
```
(columnas separadas por tabulador: segundo desde el inicio, mensaje, duración en pantalla).

**Limitación dura**: `.erg`/`.mrc` son **solo ciclismo y solo potencia** — no hay target de FC, ritmo, RPE ni natación en este formato, y TP los ofrece como formato de *export* (ver tabla §1, fila 4), no de import a la Workout Library.

### 4.3 JSON nativo de TrainingPeaks (`Workout` + `WorkoutStructure`) — el formato "de verdad", solo vía Partner API

Este es el ejemplo más importante: es el propio esquema de TrainingPeaks, citado literalmente de su wiki oficial ([Workout Structure Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workout-Structure-Object)):

```json
{
  "Structure": [
      {
         "IntensityClass": "WarmUp",
         "Name": "Warm up",
         "Length": { "Unit": "Second", "Value": 600 },
         "Type": "Step",
         "IntensityTarget": {
             "Unit": "PercentOfThresholdHr",
             "Value": 75,
             "MinValue": 70,
             "MaxValue": 80
         }
       },
       {
          "Type": "Repetition",
          "Length": { "Unit": "Repetition", "Value": 3 },
          "Steps": [
            {
              "IntensityClass": "Active",
              "Name": "Hard",
              "Length": { "Unit": "Second", "Value": 60 },
              "Type": "Step",
              "IntensityTarget": { "Unit": "PercentOfThresholdHr", "Value": 115 },
              "CadenceTarget": { "Unit": "rpm", "MinValue": 70, "MaxValue": 80 }
            },
            {
              "IntensityClass": "Rest",
              "Name": "Easy",
              "Length": { "Unit": "Second", "Value": 60 },
              "Type": "Step",
              "IntensityTarget": { "Unit": "PercentOfThresholdHr", "Value": 70 }
            }
          ]
       },
       {
          "IntensityClass": "CoolDown",
          "Name": "Cool Down",
          "Length": { "Unit": "Second", "Value": 600 },
          "Type": "Step",
          "IntensityTarget": { "Unit": "PercentOfThresholdHr", "Value": 75 },
          "OpenDuration": true
        }
    ]
}
```

Este `Structure` viaja como valor de un campo `string` (JSON serializado dentro de JSON) dentro del objeto `Workout` al hacer `POST/PUT https://api.trainingpeaks.com/v2/workouts/plan`, junto a `Title`, `Description`, `WorkoutType`, `WorkoutDay`, etc. (campos completos en §2.2). **Esta vía requiere ser partner aprobado** (§1, fila 3) — no es utilizable hoy sin ese acuerdo, pero es la referencia de qué payload generar internamente para el día en que sí lo seamos, o para cualquier integrador intermedio que ya tenga ese acceso.

### 4.4 `.fit` (Garmin) — formato binario, no autorable a mano

`.fit` es el formato de export que TP usa para entrenos basados en FC/ritmo/RPE (potencia y cadencia no soportadas en esa combinación — ver §1 fila 4). Es un formato **binario** TLV (Type-Length-Value), no texto: no tiene "sintaxis" citable como XML o JSON. Se codifica con el Garmin FIT SDK oficial contra el mensaje `workout_step` (campos `duration_type`/`duration_value`, `target_type`/`target_value`, `intensity`), documentado en el [FIT SDK Cookbook — Encoding Workout Files](https://developer.garmin.com/fit/cookbook/encoding-workout-files/). No lo incluimos como candidato del MVP: exige la librería del SDK (no un generador de texto/XML simple) y, de nuevo, no es una vía de *import* a la Workout Library de TP (solo de *export* de TP hacia el reloj).

### 4.5 `.pwx` — descartado, incluido solo por completitud

Namespace `http://www.peaksware.com/PWX/1/0`, esquema en `http://www.peaksware.com/PWX/1/0/pwx.xsd` (réplica de terceros indexada en [samv/XML-PWX](https://github.com/samv/XML-PWX/blob/master/pwx.xsd), sin verificar contra el original de Peaksware, que no respondió al fetch directo). Root `<pwx>` con `<workout>` hijos y campos como `athlete`, `goal`, `sportType`, `title`. Es el formato de intercambio de **datos de actividad/rendimiento** del ecosistema WKO/Golden Cheetah/PowerAgent — no aparece en `WorkoutFileFormats` de la API (§2.2) ni en la vía de import de planificados (solo `.zwo`, §1). No lo desarrollamos más: no es un canal real para nuestro caso de uso.

---

## 5. Limitaciones honestas — qué NO se traslada

- **Natación no tiene vía de auto-servicio para la estructura** (§3.1). Sin Partner API, solo se traslada como texto (descripción), o el entrenador la reconstruye a mano en el Workout Builder de TP.
- **Push automático a fecha+atleta concretos no es posible sin partnership.** Con `.zwo` el flujo real es: nosotros generamos el fichero → el entrenador lo importa a su Workout Library (con TP autenticado en su navegador) → el entrenador lo arrastra manualmente al día del atleta en el calendario. No hay un botón "enviar a las 09:00 del martes de Juan" sin la API.
- **El mapeo `<name>`/`<description>` del `.zwo` → `Title`/`Description` de TP no está confirmado oficialmente** (§3.2) — hay que verificarlo empíricamente antes de prometerlo.
- **Un solo warm-up y un solo cool-down, y deben ir primero/último.** Calentamientos o enfriamientos adicionales o colocados en medio del entreno se convierten en rampas escalonadas (1 escalón/min) al importar — se pierde la granularidad exacta que hubiéramos diseñado (§2.3, §3.2).
- **Duración mínima de intervalo: 5 segundos** (o 0.01 mi/km, o 10 m/yd) — un generador que produzca micro-intervalos por debajo de ese umbral producirá datos que TP no representará bien.
- **Los targets en rango se colapsan al punto medio** para calcular TSS y en cualquier dispositivo/software de terceros que no soporte rangos (Zwift, TrainerRoad, etc. incluidos) — si diseñamos un rango asimétrico esperando que se respete tal cual en todas partes, no es así.
- **`.erg`/`.mrc` son solo ciclismo y solo potencia** — nada de FC, ritmo, RPE o natación (§4.2).
- **`.fit` no soporta cadencia** cuando se usa para FC/ritmo/RPE, y **Secondary Targets** (ej. FC+potencia combinados) y **RPE** no están soportados en la sincronización a Apple Watch (citado de [Structured Workout sync and Manual Export](https://help.trainingpeaks.com/hc/en-us/articles/115000325647-Structured-Workout-sync-and-Manual-Export)); tampoco los "planned workouts sin estructura" (solo texto) se sincronizan al Apple Watch.
- **Drills de natación no existen como concepto** en el modelo de TP — solo re-etiquetado manual de pasos (§3.1).
- **Solo aguas de piscina (Pool/Lap Swim)** soportan estructura; aguas abiertas no.
- **`PercentOfThresholdSpeed` es inverso al ritmo** — riesgo real de generar el target equivocado si no se convierte explícitamente (§3.3).
- **El acceso a la API pública está cerrado a uso personal** y sujeto a evaluación caso por caso de TrainingPeaks, sin plazo garantizado (§1, fila 3).
- **La inconsistencia RPE 0-10 vs 1-10** entre dos artículos oficiales de TP no está resuelta (§2.2) — no fiarse del extremo de la escala sin probarlo.
- **Todo lo marcado explícitamente como "no verificado" en este documento** (mapeo name/description en `.zwo`, comportamiento real de `sportType=swim` en el import) debe confirmarse con una cuenta de prueba antes de construir sobre ello sin red de seguridad.

---

## 6. Fuentes citadas

**TrainingPeaks — oficial (Help Center)**
- [Import Planned Workouts into TrainingPeaks](https://help.trainingpeaks.com/hc/en-us/articles/32432105650573-Import-Planned-Workouts-into-TrainingPeaks) — `.zwo` es el único formato de import a la Workout Library; nuances de conversión; código custom.
- [Structured Workout sync and Manual Export](https://help.trainingpeaks.com/hc/en-us/articles/115000325647-Structured-Workout-sync-and-Manual-Export) — formatos de export (.ERG/.MRC/.FIT/.ZWO), soporte por dispositivo (Garmin/Apple/TP Virtual/Wahoo/Zwift), qué deportes/targets soporta cada uno.
- [Structured Workout Export FAQs](https://help.trainingpeaks.com/hc/en-us/articles/115001844087-Structured-Workout-Export-FAQs) — por qué solo aparece `.FIT`, export solo tras agendar en calendario.
- [Structured Workout Builder](https://help.trainingpeaks.com/hc/en-us/articles/235164967-Structured-Workout-Builder) — el editor propio de TP: tipos de intensidad, bloques, targets, cadencia.
- [Structured Workout Builder FAQ](https://help.trainingpeaks.com/hc/en-us/articles/115003760832-Structured-Workout-Builder-FAQ) — cálculo automático de TSS/IF/duración, regla de un único warm-up/cool-down, duración mínima de intervalo, punto medio en rangos, texto auto-generado.
- [Structured Swim Workouts FAQ](https://help.trainingpeaks.com/hc/en-us/articles/9121983425421-Structured-Swim-Workouts-FAQ) — reglas específicas de natación estructurada.
- [Open-ended steps for Structured Workouts](https://help.trainingpeaks.com/hc/en-us/articles/115003385172-Open-ended-steps-for-Structured-Workouts) — semántica de `OpenDuration`/"end on lap button".
- [Compatible Device Files](https://help.trainingpeaks.com/hc/en-us/articles/204070354-Compatible-Device-Files) — lista de formatos que maneja TP (incluye `.pwx`) y el único uso oficial de `.csv`.
- [TrainingPeaks API](https://help.trainingpeaks.com/hc/en-us/articles/234441128-TrainingPeaks-API) — puntero a la Partner API (acceso restringido a desarrolladores aprobados).

**TrainingPeaks — Partner API (oficial, GitHub `TrainingPeaks/PartnersAPI`)**
- [Home](https://github.com/TrainingPeaks/PartnersAPI/wiki/Home) — visión general, sandbox/producción, autenticación OAuth.
- [API Endpoints](https://github.com/TrainingPeaks/PartnersAPI/wiki/API-Endpoints) — lista completa de endpoints y scopes; `POST/PUT v2/workouts/plan`.
- [Workouts Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workouts-Object) — el modelo de campos completo (§2.2).
- [Workout Structure Object](https://github.com/TrainingPeaks/PartnersAPI/wiki/Workout-Structure-Object) — el JSON de intervalos/targets (§2.3, §4.3).
- [Frequently Asked Questions](https://github.com/TrainingPeaks/PartnersAPI/wiki/Frequently-Asked-Questions) — proceso de acceso ("not accepting any API requests for personal use"), obtención de estructura en 2 pasos, `includeDescription`.

**Formato ERG/MRC (heredado RacerMate/CompuTrainer, no TrainingPeaks-propio)**
- [Creating a Workout from an ERG or MRC File — TrainerRoad Support](https://support.trainerroad.com/hc/en-us/articles/201944204-Creating-a-Workout-from-an-ERG-or-MRC-File) — sintaxis completa citada en §4.2.

**Zwift `.zwo` (formato de terceros, no TrainingPeaks-propio)**
- [h4l/zwift-workout-file-reference](https://github.com/h4l/zwift-workout-file-reference/blob/master/zwift_workout_file_tag_reference.md) — referencia de tags/atributos generada analizando ficheros reales de Zwift; fuente de los porcentajes de `sportType` (§3.1, §3.3) y de los ejemplos de §4.1.

**Garmin FIT SDK**
- [FIT SDK Cookbook — Encoding Workout Files](https://developer.garmin.com/fit/cookbook/encoding-workout-files/) — mensaje `workout_step`, naturaleza binaria del formato.

**PWX (contexto, descartado)**
- [samv/XML-PWX — pwx.xsd](https://github.com/samv/XML-PWX/blob/master/pwx.xsd) — réplica de terceros del esquema; el original `peaksware.com/PWX/1/0/pwx.xsd` no respondió al fetch directo (posible caída del dominio legacy Peaksware).
