# La Z1: los rodajes fáciles, y cómo tienen que entenderla los dos motores

> Revisado 2026-10-11: el «cero código de producción» de abajo ya no es cierto — lo que se
> cableó de las decisiones de la encuesta del 2026-08-29 vive en
> `lib/periodization/doctrina-z1.ts`, que cita este documento. Los scripts de medición que
> nombra (`scripts/eval/_z1-*.ts`) nunca se versionaron: sus cifras se quedan aquí, pero no
> se pueden re-ejecutar desde el repo.

> **Qué es esto.** Un **diseño**, no una implementación. Cero código de producción
> escrito. Todo lo que se afirma aquí lleva detrás su población (`n`) y su fuente.
> Lo que no se ha podido medir está en [§10](#10-lo-que-no-se-ha-podido-medir).
>
> **Encargo del entrenador:** *«La zona uno tenemos que ver cómo diseñarla, porque
> son los rodajes fáciles tanto en natación como en el resto, y tenemos que ver la
> forma de que el motor —tanto el de periodización como el de generación de
> entrenos— entienda esto. Hay que cablearlo bien.»*
>
> Fecha: 2026-08-29 · Vocabulario: [`docs/biblioteca/VOCABULARIO.md`](../biblioteca/VOCABULARIO.md)
> (su «celda» = «casilla» del código; su «bloque» = «celda»/familia del código).

---

## 1. Resumen ejecutivo

**La Z1 es la zona que él más prescribe y la que la app menos conoce.** De sus
prescripciones, **230 sesiones son Z1 pura** (nado 64, bici 87, carrera 79) y
**449 llevan Z1 en algún papel**. En el catálogo de la app la Z1 son **50
peldaños de 3.416** (1,5 %), y **40 de esos 50 no los escribió él**: los generó
una migración de siembra.

Seis hallazgos, en orden de peso:

1. **Su «Z1» y la Z1 del catálogo no son el mismo objeto.** Él tiene **230
   sesiones de Z1 pura contra 16 de Z2 pura** (14,4 : 1). Su etiqueta «Z1» cubre
   toda la banda fácil — la macro-Z1 de Cejuela (≤VT1) —, no la banda estrecha de
   recuperación que el catálogo llama Z1. Todo lo demás sale de aquí.

2. **La avería no está en el generador: está en el catálogo.** El
   «4800m continuo Z1» del N10 no lo escribe ningún LLM. Lo escribió
   `supabase/migrations/20260625180000_families_z1_z2_aerobic_base.sql` con una
   interpolación lineal sobre un tope inventado. **El generador nunca toca la Z1**
   (`DEFAULT_GENERATE_MIN_ZONE = 4`, `lib/periodization/resolve-catalog-workout.ts:227`).

3. **El problema del nado no es el volumen: es la forma.** Los 10 escalones
   (2.400→4.800 m) caben **todos** dentro de su rango observado (1.800–5.400 m).
   Lo que no cabe es la **continuidad**: su tirón más largo sin partir es
   **1.200 m**. El N10 de la app es **4× su máximo**.

4. **En bici y carrera la Z1 no tiene estructura, y ahí la app se queda corta.**
   87/87 de sus Z1 de bici y 74/79 de carrera se prescriben **sin escribir nada**:
   el entreno es un número de minutos. Su bici va de 30' a 210' con mediana 90';
   la escalera entera de la app (N1=43' … **N10=85'**) **termina por debajo de su
   sesión mediana**.

5. **El nivel es el eje equivocado para la duración de la Z1.** El abanico
   30'–210' de bici aparece **dentro de un mismo mes** (×2,33) casi tanto como
   entre meses (×3,00) — y el corpus es de **un solo atleta**. Ese abanico no es
   una escalera de nivel: es la **función** de cada sesión.

6. **Una premisa cableada del motor está refutada.** `foto-fill.ts:717-745`
   asume que una sesión de Z2 dura **6,2×** lo que una de Z1. Medido:
   nado **1,08×**, carrera **0,91×**, bici **0,67×** (la Z1 de bici es *más larga*
   que la Z2).

**Recomendación de una línea:** la Z1 deja de ser una columna de la matriz
`objetivo × nivel` y pasa a ser un **encargo con duración**: el periodizador pide
`(disciplina, Z1, función, minutos/metros)` y el catálogo sirve la forma. Se
funden las dos coordenadas de nado en una, y el techo pasa a expresarse como
**dos números separados — volumen y continuidad —** porque es la continuidad, no
el volumen, lo que hoy está mal.

**No tumbo el encargo.** La Z1 está mal modelada, y lo está de tres formas
distintas (una por disciplina). Lo que sí corrijo es **dónde** está la avería: el
brief apuntaba al generador y el generador está limpio.

---

## 2. Qué se ha medido, sobre qué, y qué se ha excluido

**Corpus (dos temporadas, `C:\Users\migue\Desktop\historico-tp\{y2425,y2526}\workouts.csv`):**
1.099 filas deduplicadas — Run 356, Bike 333, Swim 310, Strength 82, Brick 12,
Custom 5, Day Off 1.

**Exclusiones, y por qué:**

| Qué se quita | Cuánto | Por qué |
|---|---|---|
| Título `GRUPO` | 63 filas de nado | Sesión del club, no prescripción suya. Sus distancias son 5.000–5.700 m planificados, otra escala. |
| Autotítulos del reloj (`Road Cycling`, `Running`, `Lap Swimming`…) **cuando no llevan descripción** | ~300 filas | Es la actividad subida desde el reloj, no un entreno escrito. Si llevan descripción **sí** se leen: son prescripciones suyas a las que el reloj pisó el título. |

> [!WARNING]
> **El único «4800 z1» del corpus es una fila `GRUPO`** (2025-02-06, 5.000 m
> planificados). Si se cuenta, parece que él sí escribe continuos de 4.800 m.
> **No los escribe.** Es la sesión del club.

**Catálogo:** tablas `workout_blocks` (502) y `workouts` (3.416), leídas con
service role y **paginadas con `.range()`**
(PostgREST corta en 1.000 filas y `.limit()` no lo levanta). Procedencia global:
`coach_imported` 2.989 (87,5 %) · `machine_generated` 405 (11,9 %) · `unknown` 22.

**Scripts (todos solo lectura, en `scripts/eval/`, prefijo `_`):**

| Script | Qué mide |
|---|---|
| `_z1-censo-transversal.ts` | Censo: cuánta Z1 hay y dónde escribe la zona |
| `_z1-volcado-crudo.ts` | Volcado sin interpretar de sus Z1 de bici y carrera |
| `_z1-eje-transversal.ts` | El eje de la fila y los papeles de la Z1 |
| `_z1-techo-y-peldanos.ts` | Techos y repertorio de peldaños |
| `_z1-catalogo-hoy.ts` | Qué hay en el catálogo, con procedencia |
| `_z1-sesion-o-ingrediente.ts` | Reparto sesión ↔ ingrediente y techo de continuidad |
| `_z1-app-vs-corpus.ts` | La escalera de la app contra su repertorio real |
| `_z1-colocacion-semanal.ts` | Día de la semana y relación con los días duros |
| `_z1-vs-z2-duracion.ts` | La premisa «Z1 corta / Z2 larga» bajo prueba |
| `_z1-nivel-o-temporada.ts` | ¿El abanico es nivel, temporada o función? |

Lo de natación se apoya además en la medición previa
(`scripts/eval/_nado-suave-eje.ts`) y **no se repite**.

---

## 3. Qué es la Z1 para él — la evidencia

### 3.1 Su «Z1» no es la Z1 del catálogo (**doctrina**)

| Disciplina | Z1 pura | Z2 pura | Ratio |
|---|---:|---:|---:|
| Natación | 64 | 12 | 5,3 : 1 |
| Bici | 87 | 2 | 43,5 : 1 |
| Carrera | 79 | 2 | 39,5 : 1 |
| **Total** | **230** | **16** | **14,4 : 1** |

La Z2 existe en su vocabulario, pero **casi nunca como sesión**: vive dentro de
otras («`4x 8'Z1 8' Z2 2' andando`», «`10x100/10" 1 Z1 1 Z2`»). Cuando etiqueta
una sesión entera de rodaje fácil, escribe **Z1**.

Y sus Z1 no son cortas: **la mediana de bici es 90 min y el máximo 210 min**. Eso
no es «recuperación». Además, cuando se mira cuál es la sesión **más larga** de
cada semana y esa sesión lleva zona en el título, **la Z1 es la más frecuente en
bici (15 de 35 = 43 %)** y la segunda en carrera (9 de 40 = 23 %).

> **Esto ya estaba avisado y se implementó al revés.**
> [`docs/metodologias/z1-base-clasificacion.md` §3](../metodologias/z1-base-clasificacion.md)
> dice literalmente que *la «Z1» del catálogo (1 de 8) no es la «Z1» de Cejuela*.
> El código leyó la advertencia y cableó la lectura estrecha igualmente.

### 3.2 Las funciones: **siete papeles, pero sólo cuatro son sesiones**

Medido sobre las sesiones que llevan Z1 en cualquier papel (nado 148, bici 136,
carrera 165). Una sesión puede caer en varios papeles a la vez.

**Papeles de SESIÓN — lo que el periodizador puede pedir:**

| Función | Nado | Bici | Carrera | Evidencia textual |
|---|---:|---:|---:|---|
| **F1 · Rodaje fácil** (la sesión entera es Z1) | 64 | 87 | 79 | Título `Z1`, descripción vacía o «muy suave» / «paseo» |
| **F2 · Salida larga fácil** | — | 16 de ≥150' | 5 | `«Z1 LARGO»` 60-75' «Rodando en terreno roto» |
| **F3 · Regeneración** | — | — | 5 | `«regenerativo»` 30-50' «muuuuy suave» |
| **F4 · Activación con progresivos** | — | — | 13 | «`30' z1 + 6x40" prog a z5 + 5' z1`» |

> [!IMPORTANT]
> **La F4 es el mismo texto en dos papeles distintos, y eso es la prueba de que
> el modelo tiene que separarlos.** «`N' Z1 + 6x40" progresivos + 5' Z1`» aparece
> **13 veces como sesión entera** y **10 veces más como cabeza de una sesión
> dura** (`«15'Z1 4x40" progresivos ---- 7x600/1' Z5 ---- 5'Z1»`, 2025-03-06).
> Mismo material, dos funciones: **sesión** e **ingrediente**. Si el modelo sólo
> tiene una casilla para él, una de las dos se rompe.

**Papeles de INGREDIENTE — dentro de otra sesión, nunca se piden aparte:**

| Función | Nado | Bici | Carrera |
|---|---:|---:|---:|
| **F5 · Calentamiento / vuelta a la calma** | 73 (cola) | 18 cab / 26 col | 67 cab / 70 col |
| **F6 · Recuperación entre repeticiones** | 45 | 16 | 43 |
| **F7 · Relleno pegado a otra cosa** (fuerza, rodillo) | — | — | 6 |

Reparto de **minutos**, que es lo que decide si la Z1 es una sesión o un adorno:

```
BICI     Z1 como SESIÓN 9.250 min (90 %)  ·  como INGREDIENTE 997 min en 72 piezas (10 %)
CARRERA  Z1 como SESIÓN 3.507 min (65 %)  ·  como INGREDIENTE 1.886 min en 150 piezas (35 %)
```

La pieza media de Z1 dentro de otra sesión es de **13,8 min (bici) / 12,6 min
(carrera)** — el calentamiento y la vuelta a la calma. Eso **ya tiene dueño**
(el motor de calentamientos) y **no debe modelarse como sesión de Z1**.

### 3.3 ¿Distingue las funciones en lo que escribe? **Casi nunca** (**medición**)

De las 240 sesiones cuyo título lleva marca de Z1, **221 usan la etiqueta pelada
«Z1» (92 %)**. Las etiquetas propias son pocas y nombran un **modificador**, no
una función:

| Etiqueta | n | Disciplina | Duración |
|---|---:|---|---|
| `Z1` | 221 | las tres | 27–210 min |
| `RPE 2-3` | 8 | bici 5, carrera 3 | 30–120 min |
| `regenerativo` | 5 | carrera | 30–50 min |
| `Z1 LARGO` | 5 | carrera | 60–75 min |
| `Z1/Z2 acumulando desnivel` | 4 | bici | 150–180 min |
| `Z1/Z2 CacOS` | 4 | carrera | 64–88 min |
| `Z1/2 NEOPRENO` | 3 | nado | 58–60 min |
| `RIO Z1` | 2 | nado | 45 min |
| `Z1 + Progresivos` | 2 | carrera | 47–50 min |

**Las dos únicas etiquetas que nombran una función son `Z1 LARGO` y
`regenerativo`, y son 5 casos cada una** — y ocupan, respectivamente, el techo
(60-75') y el suelo (30-50') del rango de su carrera (30-75', mediana 45').

> **Conclusión, con su `n` a la vista:** él **no** separa las funciones por
> etiqueta. Escribe «Z1» y deja que **la duración** y **el día** lleven el
> significado. Con n=5 por etiqueta **no se puede demostrar** que `Z1 LARGO` y
> `regenerativo` sean coordenadas distintas y no el mismo entreno con otra
> duración. → **[Pregunta 3 para él](#9-preguntas-de-doctrina-para-él).**

### 3.4 El eje de la fila, disciplina a disciplina (**medición**)

| | Nado | Bici | Carrera |
|---|---|---|---|
| Sesiones de Z1 pura | 64 | 87 | 79 |
| **Sin estructura escrita** | 9 (14 %) | **87 (100 %)** | **74 (94 %)** |
| Unidad de la prescripción | metros | **minutos** | **minutos** |
| Con distancia planificada | 64/64 | **0/87** | **1/79** |
| Eje que se mueve | **el TROZO** (`corr(trozo,reps) = −0,68`, medición previa) | **la DURACIÓN** | **la DURACIÓN** |
| Repertorio | trozo 200…1.200 m | 12 valores: 30·40·50·60·75·90·105·120·150·160·180·210 | 14 valores, 70/79 múltiplos de 5 |

**En bici y carrera la Z1 no tiene dos ejes: tiene uno.** Forzarla por la matriz
`volumen × densidad` es inventarse una dimensión que en 2 de 3 disciplinas no
existe en su práctica.

Y la Z1 de bici/carrera **repite el mismo valor durante semanas**: 41 de 86 pasos
consecutivos en bici son «igual», con **11 mesetas de 3+ repeticiones** (`75'×10`,
`90'×5`, `120'×5`…); en carrera 37 de 78 y 8 mesetas (`30'×11`, `40'×5`). Es la
**ley de mesetas** que ya está documentada en la memoria del proyecto — no una
escalera continua.

### 3.5 El techo: **volumen y continuidad son dos cosas distintas** (**medición**)

| Disciplina | Volumen máximo de sesión | **Tirón continuo máximo** |
|---|---|---|
| Natación | **5.400 m** (n=1; p90 = 4.000, mediana 3.300) | **1.200 m** («`3x1200`», 2024-08-21) · en tiempo, **25 min** («`2x25' continuos en Z1`», 2024-08-28) |
| Bici | 210 min (mediana 90, p90 150) | la sesión entera: **210 min** |
| Carrera | 75 min (mediana 45, p90 60) | la sesión entera: **75 min** |

Piezas de ≥1.000 m en todo su nado con Z1: **6 casos** — `2x 1000`, `3x1200`, y
cuatro `1000` sueltos dentro de sesiones mixtas. Nada más.

> **En bici y carrera un continuo largo es normal; en natación no lo es.** Esa
> asimetría es suya y está medida, no supuesta.

### 3.6 Dónde cae en la semana (**medición**)

**Sí tiene día preferido**, en las tres disciplinas (χ² frente a reparto
uniforme, gl=6; umbral 12,6 para p<0,05):

```
NATACIÓN (n=64)  lun=16 mar=14 mié=14 jue= 6 vie= 9 sáb= 5 dom= 0   χ²=22,4
BICI     (n=87)  lun=10 mar=26 mié= 5 jue= 6 vie=24 sáb= 7 dom= 9   χ²=37,1
CARRERA  (n=79)  lun=34 mar= 6 mié= 8 jue= 2 vie= 9 sáb=12 dom= 8   χ²=58,3
```

La carrera fácil del lunes es **43 % de toda su Z1 de carrera**.

**Pero NO va sistemáticamente después de un día duro.** Base: el 41 % de los días
con entreno llevan algo de Z4+. Las Z1 que van tras un día duro son el **48 %
(nado) / 49 % (bici) / 44 % (carrera)** — una subida de 3 a 8 puntos, con
n≈62-83 (z≈1,5): **no distinguible del azar**. Y entre 26 y 29 Z1 de cada
disciplina **comparten día con una sesión dura**.

Tampoco la modula la dureza de la semana: bici, semanas **con** dura mediana
**120 min** vs semanas **sin** dura **120 min**; carrera 45 vs 47 min.

> **Lo que gobierna la colocación es su patrón semanal fijo, no una regla
> duro→fácil.** Esto **valida** el mecanismo que ya existe
> (`periodization_day_preferences`, `lib/periodization/coach-week-pattern.ts`) y
> **desaconseja** inventar una heurística de recuperación.

### 3.7 El abanico no es el nivel (**medición** — la que decide el diseño)

El corpus es de **un solo atleta**. Si el abanico 30'–210' de bici fuese una
escalera de nivel, tendría que verse como una tendencia lenta. No lo es:

```
BICI      abanico DENTRO de un mismo mes ×2,33   ·   entre meses ×3,00
CARRERA   dentro ×1,50                           ·   entre ×2,00
NATACIÓN  dentro ×1,40                           ·   entre ×1,67
```

En **25 semanas de bici con 2 o más Z1**, la más corta tiene mediana 90' y la más
larga 120' (×1,33) — **en la misma semana**.

> **Consecuencia dura para el diseño:** el eje `N1..N10` no explica la duración de
> la Z1. La duración sale del **presupuesto de la semana** y del **papel de esa
> sesión concreta**. El nivel, como mucho, mueve el techo. → **[Pregunta 5](#9-preguntas-de-doctrina-para-él).**

---

## 4. Qué entiende hoy el motor de PERIODIZACIÓN

Cadena real, de macrociclo aceptado a sesión en el calendario:

```
createPeriodization              app/(app)/periodization/actions.ts:746
  └─ seedMicrocycleZoneTargets   lib/methodologies/seed-zone-targets.ts:196
        lee methodology_zone_templates (fase × zona × target_pct)
        modula applyZoneEmphasis     lib/periodization/zone-emphasis.ts:401
        escribe microcycle_zone_targets            ← % de TIEMPO por zona

fillFotoGridCore                 lib/periodization/foto-fill-core.ts:326
  ├─ seedPlanVolumeCore  → microcycle_plan_volume (horas POR DISCIPLINA, sin zona)
  ├─ computeZoneDistribution     lib/periodization/foto-fill.ts:1119
  │    └─ allocateSessionsByZone lib/periodization/foto-fill.ts:846
  ├─ escribe microcycle_zone_distribution          ← nº de SESIONES por zona
  └─ assignCatalogWorkouts
       └─ buildWeekSchedule  →  deriveSessionObjective  →  scheduleWeek
```

**Hay dos sistemas de volumen paralelos que nunca se encuentran.** Uno reparte
**horas por disciplina**; otro reparte **sesiones por zona**. **No existe ninguna
tabla, columna ni función que cruce zona × minutos.**

Lo que se contesta, con evidencia:

| Pregunta | Respuesta | Dónde |
|---|---|---|
| ¿Hay reparto por zona? | **Sí**, y está cableado — pero se consume en **sesiones**, no en minutos | `methodology_zone_templates` → `foto-fill.ts:1154` |
| ¿La Z1 se prescribe o sobra? | **Sobra.** La calidad se decide primero y lo aeróbico es el resto: `let aLeft = totalSessions - nQuality` | `foto-fill.ts:1076` |
| ¿Y sus minutos? | **Huérfanos.** La duración la fija `workout_blocks.target_duration_seconds`; sólo **la sesión larga** recibe override del presupuesto | `assign-catalog-workouts.ts:761, 2240-2246` |
| ¿Las horas se cuadran contra la suma de sesiones? | **No. No existe bucle de cuadre** (verificado por grep) | — |
| ¿Distingue Z1 de Z2? | **A medias.** Distingue en la conversión tiempo→sesiones y en el sesgo por disciplina; **no** en fase, diales ni tipo de microciclo (todo va por banda `low`) | `foto-fill.ts:717`, `zone-emphasis.ts:161` |
| ¿Existen las funciones? | **Sí, en el tipo — y se pierden al bajar al catálogo** | ver abajo |

**Las funciones ya existen en el código y se tiran a la basura.**
`lib/periodization/session-objective.ts:23`:

```ts
/** Funciones de la base (Z1/Z2). */
export type BaseFunction = "recuperacion" | "base_aerobica" | "salida_larga" | "tecnica";
```

`deriveSessionObjective` las produce bien (Z1 → `recuperacion`, larga →
`salida_larga`). Pero **esos códigos no existen en la tabla `objectives`**, así
que el resolutor de catálogo cae al *tier 2* — «cualquier objetivo de
(disciplina, zona, nivel)» — y **la función se pierde en silencio**
(`lib/periodization/resolve-catalog-workout.ts:14-20, 409-419`). `"tecnica"`
además **nunca se devuelve**: rama muerta.

**Tres premisas cableadas, contrastadas contra su corpus:**

| Premisa del código | Dónde | Medido en su corpus | Veredicto |
|---|---|---|---|
| Una sesión de Z2 dura **6,2×** una de Z1 | `foto-fill.ts:717-745` (`AEROBIC_SESSION_WEIGHT` Z1 1,6 / Z2 1,0 → duración 11,25 / 70) | nado **1,08×** · carrera **0,91×** · bici **0,67×** | **REFUTADA** |
| La sesión larga **prefiere Z2**, y sólo cae a Z1 si no hay | `build-week-schedule.ts:99-106` | La larga de la semana es **Z1 en el 43 % de las semanas de bici** con zona etiquetada | **INVERTIDA** |
| El día fácil se coloca en **el día más vacío** | `session-scheduler.ts:636-663` (no consulta `hardDay`) | Él tiene día fijo (χ²=22–58) y **no** coloca por «tras el duro» (48 % vs base 41 %) | **El resultado casual acierta a medias; el criterio es el equivocado** |

**Contrato actual — no lleva duración.** `lib/periodization/session-scheduler.ts:31`:

```ts
export interface PrescribedSession {
  discipline: string;      // natacion | ciclismo | carrera | gimnasio
  zone: string;            // "Z1".."Z8"
  isLong?: boolean;
  label?: string;
  objectiveCode?: string;  // se pierde para Z1/Z2 (no existe en `objectives`)
  levelN?: number;
  allowedDays?: number[];
}
```

Ni `PrescribedSession` ni `GenerateOnMissCoord` llevan **duración, volumen, fase
ni día**.

---

## 5. Qué entiende hoy el motor de GENERACIÓN

**Nada. La Z1 nunca se genera.** Dos candados independientes:

```ts
// lib/periodization/resolve-catalog-workout.ts:227
export const DEFAULT_GENERATE_MIN_ZONE = 4;
```

Z1 = 1 < 4 ⇒ la rama de generación ni se evalúa. Y por encima, PATH B está
apagado por variable de entorno (`lib/periodization/path-b-config.ts:41`). Una Z1
de planificación es **100 % lectura de catálogo, determinista, cero LLM**.

**De dónde sale de verdad el «4800m continuo»** —
`supabase/migrations/20260625180000_families_z1_z2_aerobic_base.sql`:

```sql
-- :121  los diez factores
with factors(n, f) as (
  values (1,0.50),(2,0.56),(3,0.62),(4,0.67),(5,0.72),(6,0.77),(7,0.83),(8,0.89),(9,0.94),(10,1.00)
),
-- :128  el tope inventado
    (1,1,'Z1',4,'distance_m',4800,'Natación largo continuo'),
-- :143  la línea que escribe la palabra
       case when r.dim = 'distance_m' then r.val || 'm continuo ' || r.zone_code
```

`4800 × [0,50 … 1,00]` redondeado a 25 da **exactamente** los diez peldaños que
hay en producción. Verificado contra la BD viva:

```
natacion · Z1 · desarrollo_progresion · machine_generated
   2400m | 2700m | 2975m | 3225m | 3450m | 3700m | 3975m | 4275m | 4500m | 4800m  continuo Z1
natacion · Z1 · desarrollo_activar · machine_generated
   1500m | 1675m | 1850m | 2000m | 2150m | 2300m | 2500m | 2675m | 2825m | 3000m  continuo Z1
ciclismo · Z1 · desarrollo_activar · machine_generated
   43' | 48' | 53' | 57' | 61' | 65' | 71' | 76' | 80' | 85'  continuo Z1
carrera  · Z1 · desarrollo_activar · machine_generated
   30' | 34' | 37' | 40' | 43' | 46' | 50' | 53' | 56' | 60'  continuo Z1
carrera  · Z1 · mantenimiento · coach_imported          ← LO ÚNICO SUYO
   10' suaves + 4x40" progresivos + 5' suaves  …  50' suaves + 8x40" progresivos + 10' suaves
```

Y la estructura sembrada **es** un continuo, literalmente un `steps` de un solo
elemento sin `repeat` ni `rest` (`:145-147`). No es una decisión de nadie: es la
forma que tenía la migración.

**Si el generador SÍ corriera sobre Z1, no escribiría un continuo.**
`MainPatternKind` (`lib/ai/swim/main-patterns.ts:70`) ni siquiera tiene ese valor:
`"recto" | "roto" | "compuesto" | "piramide" | "progresivo"`.

**Tres huecos más, verificados:**

- **`CONTINUOUS_CAP` (la ley dura de continuidad) empieza en Z4**
  (`lib/ai/rung-generator.ts:268-292`). `continuousCapFor("natacion","Z1","m")`
  devuelve `null`: **ningún continuo de Z1 puede violar la ley, mida 2.400 o
  48.000 m.**
- **`desarrollo_activar` no tiene rama propia** en el generador: es el `else` en
  los dos únicos sitios que ramifican por objetivo
  (`main-patterns.ts:500-503`, `swim-generator.ts:452-463`). Sale idéntico a un
  objetivo desconocido.
- **No existe generador de sesión para bici ni carrera** (solo de *peldaño*, y
  exige que la celda ya exista). Declarado en
  `lib/periodization/generate-on-miss-production.ts:22-33`.

**¿Puede expresar «cede repeticiones para alargar el trozo»?** En el **modelo de
datos, sí**: `Step` (`lib/workouts/structure.ts:191`) separa `reps` (en el padre
`repeat`), `distance_m`/`duration_s` (el trozo) y el descanso (`rest` /
`send_off_s`). **En lo que se puede PEDIR, no**: el eje de la fila de la rejilla
es la **densidad**, que funde trozo y descanso en una sola coordenada
(`densidadDeFila = continuidad / (1 + descansoRelativo)`, `lib/workouts/cell-matrix.ts`).
Bajar por una columna se satisface **igual de bien** alargando el trozo que
recortando el descanso. Falta poder pedir el **trozo como objetivo absoluto**,
independiente del descanso.

> [!NOTE]
> `lib/workouts/cell-matrix.ts` está siendo editado por otros tres agentes
> ahora mismo. Aquí se cita **por símbolo**, no por línea, y **no se propone
> ningún parche sobre él** — sólo se describe qué haría falta.

---

## 6. El diagnóstico: cinco averías, y no son la misma

| # | Avería | Evidencia | Dónde vive |
|---|---|---|---|
| **A1** | **Hambruna de catálogo.** La Z1 tiene 50 peldaños (1 por nivel); la Z6 tiene 1.088 (10 por nivel). El 80 % de la Z1 es inventado, y en nado y bici es el **100 %** | censo de procedencia | `workouts` / migración de siembra |
| **A2** | **Forma inventada en nado.** Continuo de 4.800 m = **4×** su tirón máximo de 1.200 m | corpus n=64 | migración `20260625180000` |
| **A3** | **Escala corta en bici.** N10 = 85' cuando su **mediana** es 90' y su máximo 210' (ratio techo 0,40) | corpus n=87 | misma migración |
| **A4** | **La función se pierde.** `BaseFunction` se calcula y se tira porque no existe en `objectives` | `resolve-catalog-workout.ts:409-419` | contrato |
| **A5** | **Los minutos no se piden.** El contrato no lleva duración; sólo la sesión larga recibe override de horas | `session-scheduler.ts:31`, `assign-catalog-workouts.ts:761` | contrato |

**Lo que NO está averiado (y conviene decirlo):**

- **La carrera está bien.** Escalera 30'→60' vs su rango 30'-75' (mediana 45'):
  **10/10 escalones dentro**. Y es la única disciplina con material suyo.
- **El volumen del nado está bien.** Los 10 escalones caben en su rango
  (1.800-5.400 m). Sólo falla la forma.
- **El generador está limpio.** No escribió ni uno de esos continuos.

---

## 7. La propuesta

### 7.1 Qué define la Z1

> **DOCTRINA (medida, de él):** en su notación, **«Z1» es toda la banda fácil**,
> no la banda estrecha de recuperación. 230 sesiones contra 16 de Z2.

> **ELECCIÓN DE DISEÑO (mía):** la Z1 se modela por **FUNCIÓN × DURACIÓN**, con
> **una sola coordenada de catálogo por disciplina** y la función como
> **parámetro del encargo**, no como columna de la matriz.

Por qué la función no puede ser una columna: hoy la columna es el **objetivo**, y
los cinco objetivos (`Activar y recuperar`, `Habilidad de mantener`, `Progresión
a máximo volumen`, `Desarrollo`, `Mantenimiento`) son **cabeceras literales de su
Excel** (`docs/specs/autoria-directa-entrenador/diff-excel-vs-bd.md:65`).
Meter `recuperacion` / `salida_larga` ahí sería mezclar su vocabulario con el
nuestro — el error que ya se ha cometido tres veces. La función va **al lado**,
en el encargo.

Las cuatro funciones de sesión, con lo que las distingue:

| Función | Qué la distingue | Evidencia |
|---|---|---|
| `rodaje_facil` | la duración mediana de la disciplina | 230 sesiones |
| `salida_larga` | el techo de duración | bici ≥150' n=16; carrera `Z1 LARGO` n=5 |
| `regeneracion` | el suelo de duración | carrera `regenerativo` n=5 |
| `activacion` | **estructura propia** (continuo + progresivos) | carrera n=13 como sesión (+10 como cabeza de una dura) y 10 peldaños suyos en el catálogo |

> **Las tres primeras se distinguen SÓLO por duración** — con n=5 no puedo
> demostrar que sean coordenadas distintas. **`activacion` sí es otra cosa**:
> tiene forma propia y es lo único suyo que hay en el catálogo de Z1.

### 7.2 Cuál es el eje de la fila, por disciplina (**medido**)

| Disciplina | Ejes reales | Qué implica |
|---|---|---|
| **Natación** | **2** — volumen (columna) × **trozo** (fila) | Mantener la matriz. Añadir el **trozo como objetivo pedible**, separado del descanso. |
| **Bici** | **1** — duración | **Sin matriz.** Una lista de peldaños de duración. |
| **Carrera** | **1** — duración | **Sin matriz**, salvo `activacion`, que sí tiene forma. |

### 7.3 El contrato entre los dos motores

Lo mínimo que hay que añadir para que el periodizador pueda pedir y el generador
pueda servir:

```ts
// Lo que el periodizador PIDE (extensión de PrescribedSession)
interface EncargoZ1 {
  discipline: "natacion" | "ciclismo" | "carrera";
  zone: "Z1";
  funcion: "rodaje_facil" | "salida_larga" | "regeneracion" | "activacion";
  /** LA CLAVE: el encargo lleva la magnitud. Hoy NO viaja. */
  objetivo: { unidad: "min" } | { unidad: "m" };
  cantidad: number;
  /** Sólo natación: techo de tirón sin partir. Doctrina, no cálculo. */
  trozoMaximo?: number;
  levelN: number;          // techo, no escalera
  diaDeLaSemana?: number;  // hoy se decide DESPUÉS; para la Z1 debería viajar
}

// Lo que el generador DEVUELVE: la estructura de siempre (`WorkoutStructure`),
// que ya sabe expresar reps / trozo / descanso por separado.
```

**Las tres reglas del contrato:**

1. **La cantidad la manda el periodizador**, no el catálogo. Hoy es al revés:
   `target_duration_seconds` del bloque manda y sólo la larga se sobreescribe.
2. **La forma la manda el catálogo/generador.** El periodizador no dice si son
   series o continuo.
3. **La continuidad tiene ley dura y es por disciplina.** En nado, tope de trozo;
   en bici/carrera, sin tope (el continuo largo es lo normal, 87/87).

### 7.4 Qué hacer con las dos coordenadas de nado

Hoy existen `natacion · Z1 · desarrollo_activar` (1.500→3.000 m) y
`natacion · Z1 · desarrollo_progresion` (2.400→4.800 m). Tres opciones:

| Opción | Qué hace | A favor | En contra |
|---|---|---|---|
| **A · Fundirlas en una** *(recomendada)* | Queda `natacion · Z1 · desarrollo_activar`; se retira la columna de progresión en Z1 | Su Excel **no tiene** ninguna de las dos (0 peldaños suyos en nado Z1); `z1-base-clasificacion.md §2` ya argumenta que «Progresión a máximo volumen» no aplica a la zona baja; el nivel ya lleva la progresión de volumen, la columna es redundante | Se pierden 10 filas (inventadas) |
| **B · Redefinirlas por función** | `activar` → `regeneracion`, `progresion` → `salida_larga` | Cada columna significaría algo | Reetiqueta su vocabulario con el nuestro; y son 2 funciones de 4 |
| **C · Dejarlas y arreglar sólo el contenido** | Sustituir los 20 continuos por formas suyas | Mínimo cambio | Deja en pie una columna que él no tiene y que la doctrina desaconseja |

**Recomiendo A**, y que la distinción `regeneracion` / `rodaje_facil` /
`salida_larga` viva en el **encargo**, no en la columna.

### 7.5 El techo: **dos números, no uno**

Aquí está la corrección más importante al planteamiento del encargo. El techo de
la Z1 no es un número: son dos, y **hoy sólo está mal el segundo**.

| Disciplina | Techo de VOLUMEN — recomendación | Techo de CONTINUIDAD — recomendación |
|---|---|---|
| **Natación** | **4.000 m** en N10 (su p90; el 5.400 es n=1 y lleva mucha técnica) | **1.200 m**, o **25 min** en tiempo. Hoy es 4.800 → **4× de más** |
| **Bici** | **150 min** en N10 (su p90; el 210 es n=2) | = el volumen (el continuo es la forma normal: 87/87) |
| **Carrera** | **75 min** en N10 (su máximo; p90 = 60) | = el volumen (74/79 sin estructura) |

> **DOCTRINA, no medición: los techos son suyos.** Lo medido es el máximo
> *observado*; que el N10 deba quedarse ahí es **decisión de él**.
> → **[Preguntas 1 y 2](#9-preguntas-de-doctrina-para-él).**

Mi recomendación con la evidencia en la mano: **el N10 se queda en el p90 de lo
observado, no en el máximo** — porque el máximo de cada disciplina es n=1 o n=2 y
un techo puesto sobre un caso único no es doctrina, es ruido. Y **el techo de
continuidad del nado es innegociable**: 4.800 m de un tirón no aparece ni una vez
en dos temporadas.

---

## 8. Qué hay que tocar, por fichero y en qué orden

> **Nada de esto se ha escrito.** Y `lib/workouts/cell-matrix.ts` **no se toca**:
> hay tres agentes editándolo.

### Fase 1 — El contrato lleva la magnitud *(desbloquea todo lo demás)*

| Fichero | Qué |
|---|---|
| `lib/periodization/session-scheduler.ts:31` | `PrescribedSession` gana `cantidad` + `unidad` + `funcion` |
| `lib/periodization/session-objective.ts:23` | `BaseFunction` deja de ser un `objectiveCode` degradable y pasa a campo propio; retirar la rama muerta `"tecnica"` o darle salida |
| `lib/periodization/resolve-catalog-workout.ts:409-419` | El *tier 2* deja de tragarse la función en silencio: o casa, o lo dice |
| `lib/periodization/assign-catalog-workouts.ts:761, 2240` | `resolveLongDurationOverride` deja de ser sólo para la larga: la Z1 recibe su duración del presupuesto |

### Fase 2 — El catálogo de Z1 deja de ser inventado

| Fichero | Qué |
|---|---|
| **Migración nueva** | Sustituye las 40 filas `machine_generated` que sembró `20260625180000_families_z1_z2_aerobic_base.sql`. Bici y carrera: peldaños de duración con su repertorio real (bici 30…150; carrera 30…75). Nado: formas suyas, no continuos |
| `lib/library/catalog-scaffold.ts:56-84` | Retirar la columna `desarrollo_progresion` de Z1 (opción A). **No tocar los 5 objetivos**: son su Excel |
| `lib/ai/rung-generator.ts:268-292` | `CONTINUOUS_CAP` gana fila de Z1 en natación (1.200 m). Hoy empieza en Z4 y deja pasar cualquier continuo |

### Fase 3 — El reparto y la colocación

| Fichero | Qué |
|---|---|
| `lib/periodization/foto-fill.ts:717-745` | `AEROBIC_SESSION_WEIGHT` / `AEROBIC_SESSION_DURATION`: el 6,2× está **refutado** (medido 0,67-1,08×). Reparámetro, con su visto bueno |
| `lib/periodization/build-week-schedule.ts:99-106` | La larga deja de preferir Z2 por defecto: en bici la larga **es** Z1 el 43 % de las semanas |
| `lib/periodization/session-scheduler.ts:636-663` | **No inventar** una regla duro→fácil (medido: no la tiene). Sí dar más peso a `periodization_day_preferences` / `coach-week-pattern.ts`, que es lo que su corpus sí muestra (χ²=22-58) |

### Fase 4 — Generación (sólo si él la quiere para Z1)

| Fichero | Qué |
|---|---|
| `lib/periodization/resolve-catalog-workout.ts:227` | `DEFAULT_GENERATE_MIN_ZONE = 4` — bajarlo sólo si hay ley dura de continuidad puesta (Fase 2) |
| `lib/ai/swim/main-patterns.ts:199-233` | `ZONE_VOLUME_MULTIPLIER.Z1 = 1.8` sobre la tabla de Z4: revisar contra su repertorio real |
| `lib/workouts/cell-matrix.ts` *(bloqueado)* | **Describo, no toco:** hace falta poder pedir el **trozo absoluto**, hoy fundido con el descanso en `densidadDeFila`. Sin eso no se puede expresar «cede repeticiones para alargar el trozo» como intención |

---

## 9. Preguntas de doctrina para él

Son **decisiones suyas**, no cosas que se puedan medir. Van juntas, como pide su
método.

1. **Techo de continuidad en nado.** En dos temporadas su tirón más largo sin
   partir es **1.200 m** (o 25 min). La app escribe **4.800 m de un tirón** en el
   N10. ¿Cuál es el tope de tirón continuo que acepta en Z1 — 1.200 m, o hay un
   número mayor que él sí firmaría?
2. **Techo de volumen por disciplina.** Su máximo observado es 5.400 m (nado,
   n=1), 210 min (bici, n=2), 75 min (carrera). Propongo poner el N10 en el
   **p90** (4.000 m / 150 min / 75 min) y no en el máximo. ¿De acuerdo, o el N10
   debe llegar al máximo?
3. **¿Cuántas Z1 hay?** Escribe «Z1» en el 92 % de los casos, y sólo nombra
   `Z1 LARGO` (n=5) y `regenerativo` (n=5). ¿Son entrenos **distintos** o es el
   mismo entreno con otra duración?
4. **¿Su «Z1» incluye la Z2 de la app?** 230 sesiones de Z1 pura contra 16 de Z2.
   ¿Cuando escribe «Z1» se refiere a toda la banda fácil (≤VT1), o la Z2 la usa
   sólo dentro de otras sesiones a propósito?
5. **¿Progresa la Z1 con el nivel?** El abanico 30'-210' de bici aparece **dentro
   de un mismo mes** en un solo atleta. ¿El nivel cambia la duración de la Z1, o
   sólo el techo de horas de la semana?
6. **La sesión larga de la semana, ¿es Z1 o Z2?** El motor prefiere Z2; en su
   bici la larga es Z1 el 43 % de las semanas.
7. **La Z1 con progresivos de carrera** («30' Z1 + 6x40" prog a z5 + 5' Z1»,
   n=13 como sesión y 10 más como calentamiento de una dura; es lo único suyo que hay en el catálogo de Z1): ¿es una Z1, o es otra cosa que
   sólo empieza en Z1?
8. **La colocación.** No hay señal de que ponga la Z1 después del día duro
   (48 % vs base 41 %), pero sí de que tiene día fijo (lunes = 43 % de la Z1 de
   carrera). ¿Es el día fijo lo que manda, o es que el histórico no refleja la
   intención?

---

## 10. Lo que NO se ha podido medir

- **La intención detrás de la duración.** Se ve *qué* duración pone, no *por qué*.
  Sin eso, `rodaje_facil` / `salida_larga` / `regeneracion` sólo se distinguen por
  el número.
- **Si `Z1 LARGO` y `regenerativo` son coordenadas propias.** n=5 cada una,
  sólo en carrera. Insuficiente.
- **Cuánta Z1 hay dentro de las sesiones sin zona escrita.** 107 nados, 73 bicis
  y 78 carreras no llevan zona en el título; parte de esa Z1 no se cuenta aquí.
- **La correlación trozo↔reps en bici y carrera.** No se puede: no hay trozo,
  no hay estructura (87/87 y 74/79 sin escribir nada).
- **Si su Excel tiene columnas de Z1 vacías o no las tiene.** Se sabe que aporta
  **una sola** coordenada de Z1 con contenido (carrera · mantenimiento); si el
  resto están vacías o ausentes no se ha comprobado en la fuente.
- **La Z1 del atleta real en producción.** Todo lo del catálogo se ha leído; no
  se ha ejecutado el motor para ver qué sale, porque eso son escrituras.

---

## Procedencia

- **Corpus:** `C:\Users\migue\Desktop\historico-tp\{y2425,y2526}\workouts.csv`,
  cargado con `historico-tp/extraccion/_script/csvlib.mjs`.
- **Catálogo:** Supabase `nlxoxzvtykvjuzbwkubs`, tablas `workout_blocks` y
  `workouts`, service role, paginado con `.range()`. Solo lectura.
- **Mediciones:** los diez scripts de [§2](#2-qué-se-ha-medido-sobre-qué-y-qué-se-ha-excluido),
  reproducibles con
  `npx dotenvx run -f .env.local --quiet -- npx tsx scripts/eval/<fichero>`.
- **Medición previa reutilizada, no repetida:** `scripts/eval/_nado-suave-eje.ts`
  (el eje del nado suave es el trozo, `corr(trozo,reps) = −0,68`).
- **Doctrina de referencia:** [`docs/metodologias/z1-base-clasificacion.md`](../metodologias/z1-base-clasificacion.md)
  y [`docs/metodologias/cejuela.md`](../metodologias/cejuela.md).
