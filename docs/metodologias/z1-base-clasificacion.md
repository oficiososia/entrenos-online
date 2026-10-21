# Clasificación de la base aeróbica (Z1/Z2) — función × volumen, no objetivo × nivel

**Ámbito:** doctrina transversal de catálogo (no es una metodología en sí; es la regla de cómo se
clasifica el trabajo de baja intensidad). Ancla metodológica: **Roberto Cejuela** (ver
[cejuela.md](cejuela.md) y `scripts/cejuela-doc.md`), validada por la literatura general de
distribución de intensidad.

---

## 1. El problema

El catálogo clasifica **todas** las zonas (Z1–Z8) con el mismo molde:
`Objetivo (Activar / Habilidad / Progresión / Desarrollo / Mantenimiento) × Nivel (N1–N10)`
(ver `lib/library/catalog-scaffold.ts`). Ese molde está pensado para **zonas de calidad**, y al
aplicarlo a la baja intensidad produce celdas sin sentido: una "Activar" de Z1 sale a 1.500–3.000 m,
"Progresión a máximo volumen de zona" en una zona de recuperación, etc.

**La sospecha del entrenador es correcta y la evidencia la respalda:** la base aeróbica y la
recuperación **no se clasifican como las zonas de calidad**.

## 2. Veredicto (con evidencia)

La zona baja **no es una intensidad-objetivo que se "desarrolla" por peldaños**, sino el **sustrato de
volumen aeróbico fácil + recuperación**, que se prescribe por **volumen / duración / frecuencia**.

- Se define por un **techo fisiológico** (≤ VT1 / LT1, lactato ≤ 2 mmol/L), no por un target de
  rendimiento (Seiler 2010; Stöggl & Sperlich 2015).
- El **volumen fácil aislado no mejora el rendimiento**: en el RCT de Stöggl & Sperlich (2014) el grupo
  de alto volumen (83 % en zona baja) **no** mejoró el VO₂peak; el polarizado sí (+11,7 %). → "Desarrollo"
  y "Progresión a máximo volumen de zona" **como objetivo** no aplican dentro de la zona baja.
- **"Habilidad de mantener"** es un concepto de umbral (sostener cerca del límite). La zona baja está,
  por definición, lejos de cualquier límite sostenible: no hay nada que "mantener".
- **Cejuela ya lo dice** en su propio marco: *"Z1 = continuo fácil = el grueso del volumen (≤VT1), NO
  recuperación mínima"*. Por **tiempo** la zona baja es el 78–88 % del volumen; por **carga ECO** baja a
  ~50 % (la ponderación de intensidad es exponencial). El tiempo en zona baja correlacionó con MEJOR
  rendimiento (r = −0,92, Ironman 2014). → es sustrato de volumen, no una zona que se afina.
- Lo que **escala con el nivel** del atleta en la base es **metros y frecuencia** (volumen total), no el
  objetivo ni la intensidad.

## 3. La trampa de granularidad: 3 macro-zonas (Cejuela) ↔ 8 zonas (catálogo)

Cejuela razona en **3 macro-zonas** ancladas en umbrales; el catálogo usa **8 zonas operativas**. La
"Z1" del catálogo (1 de 8) **no es** la "Z1" de Cejuela (toda la banda ≤VT1). Mapeo propuesto,
coherente con la doctrina de zonas por tiempo ya migrada
(`supabase/migrations/20260626120000_zone_templates_time_based_doctrine.sql`, donde la base aeróbica
vive en **Z2** y la alta intensidad en **Z6–Z8**):

**Anclaje canónico (decisión del entrenador):** los **dos umbrales de Cejuela** caen en el techo de
**Z2 (VT1 / umbral aeróbico)** y de **Z4 (VT2 / umbral anaeróbico)** del esquema de 8 bandas. De ahí:

| Macro-zona Cejuela | Umbral | Zonas del catálogo (8) | Función |
|---|---|---|---|
| **Macro-Z1** | ≤ VT1 (techo de **Z2**) | **Z1 + Z2** | Sustrato de volumen fácil: **recuperación (Z1)** + **base aeróbica (Z2)** |
| **Macro-Z2** | VT1 – VT2 (**Z2 → Z4**) | **Z3 + Z4** | "Entre umbrales" / tempo–umbral (la **zona gris** a controlar) |
| **Macro-Z3** | ≥ VT2 (techo de **Z4**) | **Z5 + Z6** (+ **Z7 + Z8** neuromuscular por encima) | Alta intensidad (VO₂máx / anaeróbico / neuromuscular) |

**Consecuencia:** la reclasificación por **función × volumen** aplica a **Z1 y Z2** del catálogo (la
macro-Z1). **Z3–Z8 mantienen el molde actual** `objetivo × nivel` (son zonas de calidad).

> **CAMBIO DE DOCTRINA, 21-oct-2026 — leer antes que el resto de esta sección.** El entrenador
> adoptó las zonas de Cejuela tal cual (migración `20261021120000_zonas_cejuela_por_deporte.sql`,
> brief `docs/investigacion/zonas-cejuela.md`). Lo que cambia frente a lo de abajo:
>
> 1. **Z2 ya no es «Aeróbico base»: es el UMBRAL AERÓBICO** (VT1 está DENTRO de Z2, no en su techo),
>    una banda estrecha: carrera 0,86-0,90, bici 0,73-0,78, natación 0,82-0,85 del umbral.
> 2. **El rodaje fácil es Z1** («Aeróbico extensivo»: carrera 0,60-0,86, bici 0,60-0,73, natación
>    0,60-0,82). Z1 no es «recuperación mínima»: es el grueso del volumen. Sus rodajes del catálogo
>    ya lo escribían así («40' suaves + 6x40" progresivos» está en Z1).
> 3. **Z4 = 0,98-1,02** en los tres deportes (antes 0,94-1,05), y **Z6 = VO2max** como hito.
> 4. La tabla de abajo (macro-Z1 = Z1+Z2 con VT1 en el techo de Z2) queda como APROXIMACIÓN: una
>    parte de Z2 cae ya por encima de VT1. La reclasificación por **función × volumen** sigue
>    valiendo para Z1; Z2 pasa a ser una zona de calidad ligera (umbral aeróbico), no relleno.
>
> **Lo que NO se ha cambiado y depende de él:** las plantillas de reparto
> (`methodology_zone_templates`) ponen el 50-70 % del tiempo en Z2 (Cejuela base: Z1 18 % · Z2
> 70 %), y el planificador semanal y su generador mandan los rodajes y los largos a Z2
> («RODAJES AERÓBICOS / LONG: Z2 puro. NUNCA en Z1», `app/api/ai/generate-week-v2/route.ts`;
> `endurance`/`long` → Z2 en `lib/ai/week-planner.ts`). Con la Z2 nueva eso prescribe el grueso
> del volumen a VT1. Ver el informe del cambio para la propuesta.
>
> **Anclaje de antes (hasta el 21-oct-2026).** La tabla canónica `zone_definitions`
> (`supabase/migrations/20260528000000_athlete_thresholds_and_zones.sql`) define Z4 "Umbral" cruzando el
> **1.0** (= VT2) y Z2 "Aeróbico base" terminando en **0.850** (= VT1, frontera Z2/Z3). Por tanto el
> anclaje del entrenador (VT1 = techo de Z2, VT2 = techo de Z4) **coincide exactamente** con el esquema
> de zonas ya seedeado. La alta intensidad real (≥VT2) empieza en **Z5** ("Sobre-umbral").
>
> Implicaciones de alineación pendientes: (a) `polarized_80_20.md` usa "Z4+" de forma laxa como alta
> intensidad; (b) la migración `20260626120000_zone_templates_time_based_doctrine.sql` trataba Z5 como
> zona gris a minimizar, cuando por el anclaje Z5 ya está por encima de VT2 (es calidad, no gris).

## 4. El eje correcto para la base (Z1/Z2)

En lugar de `objetivo de desarrollo × nivel`, la baja intensidad se clasifica por
**FUNCIÓN × VOLUMEN-DURACIÓN**, con el **nivel como multiplicador de volumen** (no como escalera de
objetivos):

| Función | Zona catálogo | Se prescribe por | Progresión real |
|---|---|---|---|
| **Recuperación / regeneración** | Z1 | Duración corta + colocación (entre sesiones duras) + intensidad de aclaramiento | No progresa por objetivo; escala levemente en metros con el nivel |
| **Base aeróbica** | Z2 | Volumen / frecuencia / duración de la sesión larga | Crece el volumen total fácil hacia una meseta, según recuperabilidad |
| **Técnica a baja intensidad** | Z1–Z2 | Va **integrada** en la zona baja por % de esfuerzo | No es un objetivo-peldaño aparte |

## 5. Prescripción práctica (anclada en Cejuela + literatura)

**Recuperación (Z1):**
- Duración ~15–25 min de nado/rodaje activo; el aclaramiento de lactato se estabiliza a ~20 min
  (Baldari 2005; Lomax 2012, natación).
- Intensidad: **cerca del techo de Z1, no lo más lento posible** (el aclaramiento es más eficiente cerca
  del umbral; Lomax 2012, Menzies 2010). Natación ~60–70 % del mejor pace de 100.

**Base aeróbica (Z2):**
- Se prescribe por **volumen y frecuencia**, no por intensidad. En natación, sesiones tipo 6–10×400 o
  20×100 a descanso corto.
- **Natación es menos polarizada en el extremo fácil:** por **volumen** la Z1 supera el **90 %**
  (parece piramidal), mientras que por **frecuencia de sesiones** ronda el ~75 % (parece polarizada)
  (González-Ravé 2021). No asumir una plantilla 80/20 genérica para el nado. *(El número "55–70 % bajo
  2 mmol/L" que circula en material de coaching NO está confirmado en el abstract de González-Ravé;
  trátese como secundario hasta verificar en full-text.)*
- **Cejuela: la base es PIRAMIDAL** (Z2 sustancial ~10 % del total, base populares Z1 88 / Z2 10 / Z3 2),
  no polarizada pura — la zona "entre umbrales" (macro-Z2) tiene presencia real en base.

**Volúmenes de natación orientativos por nivel** (guardarraíles; élite medido, principiante calidad
blog — refinar con datos reales del entrenador):

| Nivel | Volumen semanal nado | Sesión recuperación |
|---|---|---|
| Novel / triatleta principiante | 4.000–8.000 m | ~1.000–1.500 m |
| Age-group intermedio | 8.000–12.000 m | ~1.500–2.000 m |
| Élite | 29.000–58.000 m | ~2.000–3.000 m |

> Lo que cambia con el nivel es **metros y frecuencia**, no el "objetivo" de la sesión.

## 6. Qué cambia en el sistema (para la fase de implementación)

1. **Catálogo / scaffold:** Z1 y Z2 dejan de usar los 5 objetivos `desarrollo_*`; pasan a un eje
   `función (recuperación / base aeróbica / técnica)`. Z3–Z8 se quedan como están.
2. **Volumen del generador de natación:** hoy `defaultVolumeForLevel(level)` (`lib/ai/swim-generator.ts`)
   deriva el volumen **solo del nivel**, ignorando la función. Debe pasar a `volumen = f(función, nivel)`:
   recuperación corta, base aeróbica larga, técnica integrada.
3. **Carga ECO:** ya pondera la baja intensidad con valor de zona bajo (Cejuela) — coherente con tratar
   Z1/Z2 como volumen. No requiere cambio doctrinal, solo que la clasificación lo refleje.

## 7. Resumen en una frase

> Las zonas de calidad (Z3–Z8) se clasifican por **"qué adaptación de intensidad persigues y a qué
> nivel"**; la base (Z1–Z2 = macro-Z1 de Cejuela) se clasifica por **"qué función cumple (recuperar /
> base / técnica) y cuánto volumen-frecuencia"**, con el nivel como multiplicador de volumen.

## Fuentes

- Cejuela R, Esteve-Lanao J (2011). *Training load quantification in triathlon.* J Human Sport & Exercise 6(2):218-232. https://rua.ua.es/bitstream/10045/17808/1/jhse_Vol_VI_N_II_218-232.pdf
- Muñoz I, Cejuela R, Seiler S, et al. (2014). *Training-Intensity Distribution During an Ironman Season.* IJSPP 9(2):332-339. https://pubmed.ncbi.nlm.nih.gov/23921084/
- Cejuela R, Sellés-Pérez S (2022). *Road to Tokyo 2020: Training Characteristics of a World Class Male Triathlete.* Front Physiol. https://pmc.ncbi.nlm.nih.gov/articles/PMC9065268/
- Stöggl T, Sperlich B (2014). *Polarized training has greater impact on key endurance variables…* Front Physiol 5:33. https://doi.org/10.3389/fphys.2014.00033
- Stöggl T, Sperlich B (2015). *The training intensity distribution among well-trained and elite endurance athletes.* Front Physiol 6:295. https://doi.org/10.3389/fphys.2015.00295
- González-Ravé JM, et al. (2021). *Training Intensity Distribution, Volume, and Periodization Models in Elite Swimmers: A Systematic Review.* IJSPP 16(7):913-926. https://pubmed.ncbi.nlm.nih.gov/33952709/
- Lomax M (2012). *The effect of three recovery protocols on blood lactate clearance after race-paced swimming.* JSCR 26(10):2771-2776. https://doi.org/10.1519/JSC.0b013e318241ded7
- Baldari C, et al. (2005). *Blood lactate removal during recovery at various intensities below the individual anaerobic threshold in triathletes.* J Sports Med Phys Fitness 45(4):460-466. (PMID 16446676)
- Seiler S (2010). *What is best practice for training intensity and duration distribution in endurance athletes?* IJSPP 5(3):276-291. doi:10.1123/ijspp.5.3.276
