# Inspiración OpenSwim — vocabulario de patrones para F1

> [!NOTE]
> **Repasado el 2026-08-24: lo que este documento propone YA SE CONSTRUYÓ, con el nombre que
> él mismo le puso.** Su §4.1 pedía un `mainPatternForLevel`, y eso es exactamente lo que hay
> en `lib/ai/swim/main-patterns.ts`, consumido por el generador y por la edición de partes.
> Por tanto §3.2.1 («el prompt no tiene vocabulario de FORMAS para el MAIN») **ya no es cierto**.
>
> Su §3.2.2 está partido en dos: «ninguna de las cinco dimensiones de la rúbrica mide riqueza
> estructural» **sigue siendo verdad** —la rúbrica no se ha tocado— pero «los hard-checks
> tampoco» es **falso**: ya separan validez de riqueza y detectan la forma del principal.
>
> Se queda porque es el porqué de ese vocabulario. El §2 (Maglischo, Swim Smooth) y los
> límites duros de §4.3 no caducan.

> Estado: **investigación completada** (2026-07-17), alimenta F1 ("Gramática de patrones") del
> arco `docs/specs/entrenos-complejos/plan.md`.
> Memoria: `project_swim_generator_openswim`, `project_nado_limites_duros`,
> `project_entrenos_complejos`, `product/north-star` (#1193).

## 0. TL;DR (léelo si solo tienes 30 segundos)

El usuario admira **OpenSwim** (app francesa) y quiere que nuestro copiloto de natación imite
"su forma de generar entrenos". Investigado a fondo: **OpenSwim no publica ningún algoritmo ni
vocabulario de generación** — es una biblioteca de +1000 entrenos **escritos a mano por 3
ex-nadadores de la selección francesa**, con filtros por nivel/estilo/objetivo, no un motor
generativo documentado. No hay nada "de OpenSwim" que copiar a nivel de algoritmo porque no es
público. Lo que sí es imitable — y es probablemente lo que el coach admira de verdad — es el
**estándar de producto**: entrenos con estructura de sesión reconocible, biblioteca amplia,
sin basura, por niveles. Para el VOCABULARIO de tipos de set (roto/pirámide/compuesto/progresión)
la fuente sólida no es OpenSwim, es la **literatura de coaching de natación que ya tenemos citada
en `docs/metodologias/umbral-natacion-z4.md` §3** (Maglischo, Swim Smooth). El resto de este
documento usa esa base para proponer la gramática de F1, aterrizada a nuestro código real
(`lib/ai/swim-generator.ts`, `session_segments`, el juez).

---

## 1. Investigación externa: ¿qué es "OpenSwim"?

### 1.1 Candidatos considerados (el nombre es ambiguo)

| Candidato | Qué es | ¿Genera entrenos? | Descartado por |
|---|---|---|---|
| **OpenSwim** (`open-swim.com`, antes `openswim.fr`, app `fr.openswim.mobile`) | App de entreno de natación, Francia | Biblioteca curada + filtros | **Elegido** — coincide con el nombre exacto y con la referencia explícita del coach en memoria (#1193) |
| Shokz "OpenSwim Pro" (`es.shokz.com/products/openswim-pro`) | Auriculares de conducción ósea para nadar | No — es hardware de audio | Categoría de producto distinta, cero relación con generación de entrenos |
| MySwimPro (`app.myswimpro.com`) | App con "AI Swim Coach" (de pago) | **Sí**, explícitamente con IA | No se llama OpenSwim; mencionada aquí solo como referencia de contraste (§1.4) |
| SwimSets.app, ai4chat, semanticpen | Generadores genéricos de sets por IA | Sí | No se llaman OpenSwim; herramientas genéricas sin marca de coaching |

**Elegido: OpenSwim** (`open-swim.com` / app `fr.openswim.mobile`, antes en `openswim.fr` — el
dominio `.fr` ahora redirige 301 a `open-swim.com`). Es inequívoco: coincide con el nombre exacto
que usa el coach y con la memoria del proyecto (`project_swim_generator_openswim`: "estilo
OpenSwim" ya nombra nuestro propio generador desde junio 2026).

### 1.2 Qué se pudo verificar de OpenSwim

Fuentes consultadas: la web oficial (`open-swim.com`, versión `/en/`), su FAQ, su ficha en
App Store y en Google Play. Citas textuales:

- **Qué es.** *"OpenSwim, l'application d'entrainement de natation, conçue pour des nageurs par
  des nageurs."* — app francesa "diseñada por nadadores para nadadores".
- **Origen del contenido (clave — ver §1.3).** *"Our workouts are carefully prepared by certified
  swimming coaches, all former French national team swimmers."* Los 3 coaches son ex-nadadores de
  la selección nacional francesa.
- **Catálogo.** *"Plus de 1000 entraînements disponibles, adaptés à chaque niveau, créés par nos
  coachs certifiés"* — +1000 entrenos (otras fuentes dicen 800; varía por fecha/mercado), **más
  60+ programas** de varias semanas.
- **Personalización — por FILTROS, no generación.** *"When you register, enter your level and you
  will find the appropriate content on the app"*; *"you can also filter by level, to see only
  content suitable for you"*; *"Définissez votre niveau, votre nage préférée, vos objectifs et vos
  lieux de pratique"* (nivel, estilo favorito, objetivos, lugar de práctica).
  Adicional: *"Every day, we offer you a different workout of the day, directly displayed on your
  homepage."*
- **Programas.** *"It's a series of workouts, to do over several weeks, in order to achieve a
  targeted goal."*
- **Premium (v5.0.1, nota de versión).** Menciona un *"plan de natation entièrement personnalisé,
  adapté à tes objectifs, ton niveau et tes préférences — et qui évolue avec tes progrès"* — un
  plan "que evoluciona con tu progreso". **No se especifica si hay IA/algoritmo detrás**; podría
  ser reglas de progresión, no necesariamente un LLM ni ML.
- **Ecosistema:** sincroniza con Garmin, Apple, Suunto, Coros, Polar, Strava; sección de
  comunidad y retos mensuales; app gratuita con capa Premium.

### 1.3 Lo que NO se pudo verificar (honestidad explícita)

No hay ninguna fuente pública — web, FAQ, App Store, Google Play, ni un blog con contenido técnico
localizado — que documente:

- **El algoritmo o motor de generación.** De hecho la propia FAQ dice lo contrario de lo que se
  podría asumir: el contenido está *"carefully prepared by certified swimming coaches"*
  (preparado a mano por entrenadores), no generado algorítmicamente. No hay mención de IA/ML en
  ningún texto de producto, salvo la nota Premium ambigua de arriba.
- **El vocabulario interno de tipos de set** (roto/pirámide/compuesto/progresivo) — cero mención.
- **El modelo de estructura de sesión** (¿calentamiento/técnica/pre-serie/serie principal/vuelta a
  la calma como bloques explícitos?) — no se documenta explícitamente en ningún texto encontrado.
- **Ejemplos concretos y textuales de un entreno real** (distancias, series, notación) — las
  páginas de marketing no publican ninguno; haría falta tener la app instalada y una cuenta para
  ver entrenos reales, fuera del alcance de esta investigación (no se ha creado ninguna cuenta).
- El blog (`open-swim.com/blog/`) y la FAQ completa no se exploraron artículo por artículo (fuera
  de foco de tiempo); es posible que exista contenido editorial sobre estructura de entrenos ahí,
  pero no apareció en los fetches realizados ni en las búsquedas dirigidas.

**Conclusión honesta:** no existe un "algoritmo de OpenSwim" público que imitar. Grado de certeza
de esta caracterización: **alto** para lo que se afirma arriba (múltiples fuentes oficiales
coincidentes: web, FAQ, App Store, Play Store), **cero evidencia disponible** — ni a favor ni en
contra — sobre generación algorítmica interna real. Lo que sí es razonable copiar (y probablemente
sea lo que el coach admira al usar la app) es el **estándar de producto**: biblioteca amplia y
curada, por niveles, con "entreno del día", programas multi-semana, sin ruido — no un algoritmo
secreto de composición de sets.

### 1.4 Contraste con otras apps de natación (para calibrar expectativas)

Ninguna app de natación investigada publica tampoco su vocabulario de patrones con detalle
técnico (es contenido de producto, no documentación pública) — ni MySwimPro (con "AI Swim Coach"
explícito), ni SwimSets.app. Esto refuerza que la vía correcta para el vocabulario de F1 no es
"encontrar la doc secreta de una app", sino anclarlo en **literatura de coaching real** (§2),
igual que ya se hizo para la doctrina de umbral.

### Fuentes consultadas
- [OpenSwim – Swimming app and open water event organizer](https://open-swim.com/)
- [OpenSwim (EN)](https://open-swim.com/en/)
- [OpenSwim FAQ (EN)](https://open-swim.com/en/faq/)
- [OpenSwim: swimming app – Google Play](https://play.google.com/store/apps/details?id=fr.openswim.mobile&hl=en-US)
- [OpenSwim : App de natation – App Store](https://apps.apple.com/fr/app/openswim-app-de-natation/id1616903136)
- [openswim.fr/en/ → redirige 301 a open-swim.com/en/](https://openswim.fr/en/)
- [Shokz OpenSwim Pro (auriculares — descartado, otra categoría)](https://es.shokz.com/products/openswim-pro)
- (contraste, no elegidas) [MySwimPro AI Swim Coach](https://blog.myswimpro.com/2024/02/08/ai-swim-workouts-created-by-ai-swim-coach/), [SwimSets.app](https://swimsets.app/)

---

## 2. El vocabulario real: literatura de coaching (ya en el repo)

Como OpenSwim no publica vocabulario, la base sólida ya la teníamos:
**`docs/metodologias/umbral-natacion-z4.md` §3** define, con citas peer-reviewed, las formas
canónicas de un set de natación (hoy acotadas a la banda de umbral, pero las FORMAS son
generalizables a cualquier zona):

| Forma | Patrón | Ejemplo real (notación ya parseable hoy) |
|---|---|---|
| **Recto** | `Nx D` | `8x100Z3 c/1'45"` |
| **Roto (broken)** | `Nx(A+B)` con micro-pausa interna | `4x(200+100)Z4 r=10"` con `R=20"` entre bloques |
| **Compuesto / anidado** | `Nx(Mx D)` | `3x(4x100Z6 c/1'40")R=30"` |
| **Pirámide** | secuencia descendente/ascendente/diamante | `400+300+200+100` (todo a Zn, descanso entre tramos) |
| **Progresión / negative split** | misma forma, ritmo que sube dentro de la serie | `6x200Z4` progresivo (las 2 últimas al CSS estricto) |
| **Continuo / test** | 1 tramo largo | `1000Z2` — SOLO en zonas suaves (Z4+ tiene tope, ver §4) |

Fuentes ya citadas y verificadas en ese documento (no se repite el trabajo aquí): Maglischo
*Swimming Fastest* (EN1/EN2/EN3), Newsome & Young *Swim Smooth* (CSS, ± s/100), Wakayoshi et al.
1992/1993 (velocidad crítica), y las 5 citas peer-reviewed añadidas en 2026-07-17 sobre el tope de
continuo (Dekerle 2005, Martin & Whyte 2000, Nikitakis 2019, Toubekis 2013). Esta tabla es el
**vocabulario real de F1** — con más respaldo bibliográfico que cualquier cosa públicamente
verificable de OpenSwim.

---

## 3. Contraste interno: qué ya hacemos vs. el hueco real

### 3.1 Lo que YA existe (base sólida, no partimos de cero)

- **Modelo de datos por bloques.** `workout_sessions` + `session_segments`
  (`lib/sessions/types.ts`): `SegmentKind` = `warmup | main | cooldown | transition | free`. Una
  sesión ya es, en el modelo, una composición de bloques con rol — no una línea de texto.
- **El generador YA emite por rol.** `lib/ai/swim-generator.ts` define `SwimSegmentRole` con 7
  roles (`warmup, drill, preset, main, pull, kick, cooldown`) y ensambla la sesión completa
  concatenando los `Step[]` parseados de cada segmento (`assembleSwimStructure`).
- **El parser YA soporta anidamiento arbitrario.** `lib/workouts/parser.ts::parseSegment` es
  recursivo: reconoce cadenas de reps anidadas (`"2x4x30"`) y grupos `(...)` que a su vez pueden
  contener grupos. La prueba de que YA funciona: el propio prompt `SWIM_SYSTEM` (dentro de
  `swim-generator.ts`) usa como ejemplo válido `"3x(4x50Z6 c/50\")R=100Z1"` — un **compuesto
  anidado real** que el parser ya acepta hoy. **Es decir: el hueco NO es de parser ni de modelo de
  datos — es de qué le pedimos al LLM que genere y de qué medimos.**
- **Ya hay precedente de "código determinista da forma, LLM solo parametriza".**
  `capContinuousUmbral` + `fractionContinuousDistance` (ambas en `swim-generator.ts`) ya
  **reescriben** post-hoc un continuo >800 m en Z4+ a un `repeat` fraccionado de 200-400 m — sin
  pedírselo al LLM, con código puro. Este es el patrón a seguir para F1 (§4.1): no confiar toda la
  complejidad al LLM, envolverla en helpers puros y testeados.
- **Ya existe granularidad de bloque suelto.** `generateSwimBlock`/`generateSwimBlockVariation`
  generan UNA pieza (p.ej. solo el main) reutilizable — la unidad correcta para aplicar patrones.
- **Guardado de sesión completa por bloques (F6, commit `b206408`).** `saveSwimSessionToLibrary`
  ya persiste `workout_sessions` + `session_segments` por rol.

### 3.2 El hueco real (los 3 puntos que hay que cerrar)

1. **El prompt no tiene vocabulario de FORMAS para el MAIN.** `SWIM_SYSTEM` (y
   `SWIM_BLOCK_SYSTEM`) tienen reglas de formato, límites de umbral (§4 de la doctrina) y guía de
   calentamiento — pero **ninguna sección le dice al LLM "usa roto/pirámide/compuesto/progresión
   según el nivel"**. Sin esa guía explícita, un LLM sin restricción estructural converge al
   patrón más probable estadísticamente: `Nx100` recto. Esto es justo lo que observó el coach
   ("el MAIN sale plano tipo `16x100`", `project_entrenos_complejos`).
2. **El juez no mide complejidad.** Las 5 dimensiones de
   `lib/ai/swim/expert-review-rubric.ts::EXPERT_REVIEW_DIMENSIONS` son: `coherencia`,
   `progresion_intensidad`, `ataca_objetivo`, `variedad`, `realismo`. **Ninguna mide riqueza
   estructural** (anidamiento, tipo de patrón, variedad de FORMA entre sesiones — hoy `variedad`
   solo mira estilo/material/modo). Los hard-checks deterministas
   (`scripts/eval/swim-quality-battery.ts::hardChecksGenerate`,
   `lib/ai/swim/expert-checks.ts::runExpertChecks`) tampoco: miden volumen, zona, material,
   warnings — cero check de forma del main. Confirma exactamente el diagnóstico de
   `plan.md` §3.4 ("le falta un eje de riqueza estructural").
3. **La celda del catálogo aplana el resultado** (ya diagnosticado en `project_entrenos_complejos`
   y es el Eje A de `plan.md`) — aunque F1 generase un roto/pirámide perfecto, si la vista sigue
   guardando/mostrando una sola línea, el coach no lo distingue de un `16x100`. F1 (vocabulario) y
   el Eje A (dejar de aplanar) son **complementarios**: uno sin el otro no cierra el problema que
   reportó el coach.

---

## 4. Síntesis: cómo aterrizar el vocabulario en F1

### 4.1 Librería de patrones como código puro, no como "pídeselo mejor al LLM"

Crear `lib/ai/swim/main-patterns.ts` (puro, sin LLM ni I/O, testeado — mismo patrón que
`capContinuousUmbral`/`fractionContinuousDistance` ya establecen en `swim-generator.ts`) con
funciones que **construyen la notación** a partir de parámetros (volumen objetivo, zona, nivel):

```
buildStraightSet(volumeM, zone, repDistance)         → "8x100Z3 c/1'45\""
buildBrokenSet(volumeM, zone, repDistance, breakM)   → "4x(200+100)Z4 r=10\""
buildCompoundSet(volumeM, zone, outerReps, innerReps, innerDist) → "3x(4x100Z6 c/1'40\")R=30\""
buildPyramid(volumeM, zone, steps, shape: "asc"|"desc"|"diamante") → "400Z4+300Z4+200Z4+100Z4"
buildProgressiveSet(volumeM, zone, reps, repDistance) → misma forma que recto + note="progresivo"
```

Cada función devuelve notación **ya garantizada parseable** (se construye desde números, no se
espera a que el LLM la escriba bien) y **ya conforme a los límites duros** (§4.3). Esto reduce el
problema de F1 de "¿cómo hago que el LLM escriba `Nx(A+B)` bien formado?" (frágil, ya se vio con
`normalizeNotation`/`repairNotation` cuánto cuesta esa fragilidad) a "¿qué patrón y qué parámetros
elijo?" — una decisión mucho más fácil de acertar y de testear unitariamente.

### 4.2 Selección de patrón por nivel + objetivo (parametrización, no generación libre)

Extender el esquema existente (`warmupGuidanceForLevel`, `objectiveMainGuidance`, ya en
`swim-generator.ts`) con un `mainPatternForLevel(levelN, objectiveCode, avoidPatterns)`:

| Nivel | Forma por defecto | Razonamiento |
|---|---|---|
| N1-N3 | Recto simple | Coherente con `warmupGuidanceForLevel` (ya trata N1-N3 como "corto y simple") |
| N4-N6 | Roto **o** progresión (alterna) | Empieza a introducir estructura sin sobrecargar |
| N7-N10 | Compuesto **o** pirámide (alterna) | Nivel alto → forma de entrenador de verdad |

Cruce con objetivo (ya hay precedente: `objectiveMainGuidance`):
- `desarrollo_progresion` → fuerza pirámide ascendente o progresión (la serie **debe** construir;
  ya es la semántica actual del objetivo, solo que hoy se pide en prosa al LLM en vez de
  garantizarse con una forma).
- `mantenimiento` → alterna FORMA (no solo estilo/material) respecto a `avoid_signatures` — hoy
  `avoid_signatures` ya viaja en `SwimGenParams`, solo hace falta que la firma capture el TIPO de
  patrón, no solo el texto normalizado.
- `desarrollo_habilidad` → roto (favorece sostener ritmo con calidad, ver doctrina §3 "broken
  threshold").

### 4.3 Todo patrón nuevo respeta los límites duros YA validados (no son negociables)

Los patrones de §4.1 no sustituyen las guardas de `docs/metodologias/umbral-natacion-z4.md` §4 —
las **alimentan**: cualquier patrón en Z4+ debe generarse ya consciente del tope de continuo
(≤800 m por tramo) y el volumen tope por nivel (`defaultVolumeForLevel`), y su salida debe seguir
pasando por `assembleSwimStructure`/`assembleSwimBlock` → `capContinuousUmbral` →
`roundSwimDistancesToPool`, exactamente como hoy. Ejemplo concreto: una pirámide en Z4 no puede
ser `1000/800/600/400` (el primer escalón viola el tope de continuo); si la zona es Z4+, el
generador de pirámide debe limitar cada escalón a ≤800 m (p.ej. `800/600/400/200`); en Z1-Z3 no
aplica el tope y puede ser más larga. Esto es coherente con que las guardas ya son *zone-aware*
(`isHighIntensityZone`).

### 4.4 Composición por slots de `session_segments` (conecta con Eje A del plan)

El rol `main` de `SwimSegmentRole` es donde vive el patrón; el resto de roles
(`warmup/drill/preset/pull/kick/cooldown`) siguen generándose como hoy. F1 solo necesita tocar
**la elección de forma del segmento `main`** (y opcionalmente `pull`/`kick` si se quiere un roto
de patada). Nada del pipeline de ensamblado cambia de forma — se inserta la llamada a
`mainPatternForLevel` donde hoy el prompt pide el main en prosa.

### 4.5 Medir la complejidad (para no perder lo ganado)

- Añadir una 6ª dimensión `complejidad_estructural` a `EXPERT_REVIEW_DIMENSIONS`
  (`lib/ai/swim/expert-review-rubric.ts`): *"El main usa una forma de entrenador (roto, pirámide,
  compuesto, progresión) apropiada al nivel — no un recto plano en niveles altos; hay variedad de
  forma entre sesiones."*
- Hard-check determinista en `lib/ai/swim/expert-checks.ts` (mismo módulo que ya calcula
  `zoneVolume`/`collectFromStructure`): algo como `mainStructuralDepth(structure)` que cuenta
  profundidad de anidamiento + nº de distancias distintas en el main, y penaliza (P2, nit de
  calidad — no P0/P1 bloqueante) un main de N7+ que sea puramente `Nx D` recto.
- Esto cierra el hueco de "el juez no mide complejidad" (§3.2.2) y le da a F1 un gate objetivo,
  igual que ya lo tienen volumen/zona/material.

---

## TOP ideas para F1

1. **No hay algoritmo de OpenSwim que copiar** (no es público) — el vocabulario de F1 se ancla en
   la literatura de coaching **ya citada** en `docs/metodologias/umbral-natacion-z4.md` §3
   (recto / roto / compuesto / pirámide / progresión), que es más sólida que nada verificable de
   OpenSwim. Lo de OpenSwim que sí vale la pena imitar es el **estándar de producto** (biblioteca
   grande, por niveles, sin ruido, estructura de sesión clara) — no un algoritmo secreto.
2. **Construir `lib/ai/swim/main-patterns.ts`**: funciones puras y testeadas que generan la
   notación del patrón desde parámetros (volumen/zona/nivel), en vez de confiar en que el LLM
   escriba bien `Nx(A+B)` a mano — mismo patrón ya probado con `capContinuousUmbral`/
   `fractionContinuousDistance`. Garantiza parseo correcto de raíz.
3. **`mainPatternForLevel(levelN, objectiveCode, avoidPatterns)`**: recto (N1-N3) → roto/progresión
   (N4-N6) → compuesto/pirámide (N7-N10), cruzado con objetivo (`desarrollo_progresion` fuerza
   forma que construye; `mantenimiento` alterna forma vía `avoid_signatures`).
4. **Todo patrón pasa por las guardas existentes** (`capContinuousUmbral`,
   `roundSwimDistancesToPool`, tope de volumen por nivel) — un patrón debe ser *zone-aware*: una
   pirámide en Z4+ limita cada escalón a ≤800 m; en Z1-Z3 no hay ese tope.
5. **Añadir `complejidad_estructural`** como 6ª dimensión del juez
   (`expert-review-rubric.ts::EXPERT_REVIEW_DIMENSIONS`) + un hard-check determinista en
   `expert-checks.ts` que penalice un main recto-plano en niveles N7+ — sin esto, aunque F1 genere
   patrones ricos, nada empuja ni protege esa mejora en el tiempo.
6. **F1 no cierra el problema solo**: coordinar con el Eje A de `plan.md` (dejar de aplanar la
   celda del catálogo) — un MAIN complejo bien generado pero mostrado como una línea de texto
   sigue pareciéndole "crol" al coach.
