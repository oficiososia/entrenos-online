# Umbral en natación (Z4) — doctrina de contenido

**Ámbito:** contenido de la banda **Z4 = "Umbral"** de natación (la que en el motor va
de **94–105 %** del ritmo umbral, ver `zone_definitions`). Este documento NO es una
metodología de periodización (eso lo cubren `cejuela.md`, `polarized_80_20.md`,
`threshold_sweet_spot.md`); es la **doctrina de qué es un set de umbral de nado bien
hecho**, para tapar un hueco real del catálogo.

> **Motivación (verificada en BD, 2026-07).** El catálogo de natación tiene bloques en
> Z1 (20), Z2 (10), **Z3 (1)**, **Z4 (0)**, Z5 (30), Z6 (40), Z7 (20), Z8 (12). Es decir:
> **cero contenido de umbral y casi cero de tempo**, pero mucho VO2/velocidad. Cuando el
> motor prescribe un Z4 de nado, `resolveOrGenerate` (lib/periodization/
> resolve-catalog-workout.ts) no encuentra bloque y **cae a la zona adyacente más fácil
> (Z3, y solo hay 1)** → el estímulo de umbral se pierde. Esta doctrina define el
> contenido que debería llenar ese hueco.

> **Naturaleza de este documento.** La **DIRECCIÓN** (qué es umbral, formas de set,
> descansos, cómo se distingue de Z3/Z5) está anclada en literatura de entrenamiento de
> natación revisable (ver Fuentes). Las **MAGNITUDES** de la tabla de volumen por nivel
> son **ingeniería calibrada y conservadora** `[heuristica]`, coherentes con los rangos
> que aparecen en esa literatura pero no copiadas de una tabla única validada (no existe
> una tabla pública "metros de umbral por nivel N1–N10"). Ningún dato aquí está
> inventado: o está anclado en una fuente citada, o está marcado como convención/
> ingeniería.

---

## 1. Qué es el umbral en natación

El **umbral** en natación es el ritmo sostenible en un esfuerzo continuo largo (≈ 20–60
min), en el entorno del **máximo estado estable de lactato (MLSS)** / segundo umbral
(LT2). Operativamente se ancla en el **CSS (Critical Swim Speed)** o **T-pace (threshold
pace)**: el ritmo por 100 m que el nadador puede mantener en una prueba continua de
~1500 m / ~30 min.

- **CSS (Swim Smooth / velocidad crítica).** El CSS es la pendiente de la recta
  distancia-tiempo entre dos test máximos, clásicamente **400 m y 200 m**:

  ```
  CSS (m/s) = (400 − 200) / (T400_seg − T200_seg)
  ```

  Es la formalización práctica del concepto de **velocidad crítica de nado** (Wakayoshi
  et al., 1992), que se demostró muy próximo al umbral de lactato / MLSS. Swim Smooth lo
  usa como **ancla de ritmo** para las series de umbral y expresa las otras intensidades
  como "CSS ± segundos por 100 m".

- **T-pace / threshold (Maglischo).** En la taxonomía de *Swimming Fastest* el trabajo de
  resistencia se divide en **EN1 (aeróbico basal), EN2 (umbral anaeróbico) y EN3
  (sobrecarga / consumo)**. El umbral (EN2) se nada **al ritmo de umbral anaeróbico**,
  con repeticiones medias-largas y **descanso corto**, buscando acumular tiempo cerca del
  MLSS sin cruzarlo.

- **Ancla fisiológica (Cejuela, ya en el repo).** Para natación, Cejuela fija los
  umbrales **por lactato** con un test incremental de **7×200 m**: LT1 en **+0,5 mmol/L**
  y **LT2 en +1,0 mmol/L** sobre la línea base (`docs/metodologias/cejuela.md`,
  "Natación específica"). El Z4-umbral vive en el entorno de **LT2**. La natación se
  prescribe **por ritmo/CSS anclado en lactato, no por metros brutos**: dos series de la
  misma distancia con ritmos distintos tienen cargas opuestas.

**En una frase:** el umbral de nado es *"nadar fuerte pero controlado, al ritmo que
podrías sostener ~30 min, con descansos cortos que no dejan recuperar del todo"*.

---

## 2. Cómo se distingue de Z3 (tempo) y Z5 (VO2) — el error a evitar

El fallo más común (y el que provoca el fallback del catálogo) es que una serie
etiquetada "umbral" **derive** a tempo (más suave) o a VO2 (más rápida con más descanso).
Las tres bandas son cualitativamente distintas:

| Banda | Etiqueta (motor) | % ritmo umbral | Ritmo relativo al CSS | Descanso | Carácter |
|---|---|---|---|---|---|
| **Z3** | Tempo | 85–94 % | **CSS + 4–8"/100** (más lento) | corto-medio | Aeróbico medio, "cómodamente duro", mucho volumen |
| **Z4** | **Umbral** | **94–105 %** | **CSS ± 2"/100** (al CSS) | **corto (10–25")** | Al MLSS: sostenible pero incómodo, sin recuperar del todo |
| **Z5** | Sobre-umbral | 105–112 % | **CSS − 2 a −5"/100** (más rápido) | **medio-largo (20–45")** | Por encima del umbral, empieza VO2; menos volumen, más descanso |

Reglas prácticas para que Z4 **no derive**:

1. **Ritmo:** todo el *main* al ritmo de umbral (CSS). Si el nadador puede "apretar" en la
   última repe como si fuera un 100 suelto, **no era umbral, era Z5**. Si podría charlar,
   **era Z3**.
2. **Descanso corto y FIJO:** 10–25" (o send-off que deje ese resto). Un descanso largo
   convierte el umbral en trabajo de velocidad/VO2 (permite ir más rápido cada repe). Es
   la diferencia operativa clave con Z5.
3. **Densidad:** la relación trabajo:descanso del umbral es alta (≈ 4:1 a 6:1). En Z5 baja
   (≈ 2:1 a 3:1) porque cada repe es más rápida y necesita más recuperación.
4. **Sin "vaciarse":** el umbral se nada *dentro* de las posibilidades; se termina la
   serie con la sensación de "podría haber hecho 1–2 repes más", no fundido.

> **Por qué importa para el motor.** Si el LLM mezcla repes Z3 o Z5 dentro del *main*, la
> foto puntúa "Z4" pero el estímulo real es otro. En la generación (abajo) se mide el
> **volumen en Z4 exacto** y se penaliza el *main* que meta Z3/Z5.

---

## 3. Formas canónicas de set de umbral

Todas son **notación real de coach** (compatible con el parser: distancia+zona pegadas,
`c/` send-off, `r=` descanso intra, `R=` descanso de serie). El ritmo va al CSS.

- **Repeticiones largas, descanso corto** — el patrón nuclear del umbral:
  - `3–5x400 Z4 r=20–30"`  (o `c/` que deje ~20-30")
  - `6–8x200 Z4 r=15–20"`
  - `8–12x100 Z4 r=10–15"`
- **Umbral "roto" (broken threshold)** — misma distancia total, micro-pausas que permiten
  sostener el ritmo con algo más de calidad:
  - `4x(200Z4 r=10"+100Z4)R=20"` (200 al ritmo + 10" de micro-pausa + 100 de cierre, 20"
    de recuperación de serie entre bloques)
  - `3x(4x100Z4 r=10")R=30"`
- **Series descendentes / negativas** (encaja con `desarrollo_progresion`): la serie
  **construye** hacia el ritmo, terminando al CSS o ligeramente por encima:
  - `6x200 Z4` progresivo (las 2 últimas al CSS estricto)
  - escalera `400Z4+300Z4+200Z4+100Z4 R=20"` bajando el ritmo por 100.
- **Threshold de 50s con descanso mínimo** — para nivel/tolerancia alta, mantiene el ritmo
  con densidad muy alta (ojo: descanso ≤10" para que NO se convierta en velocidad):
  - `20–30x50 Z4 r=5–10"`  (idealmente en bloques `Nx(Mx50) R=…`)
- **Continuo / test** — `1000–1500 Z4` continuo o `T30` (nadar 30' y medir): es el umbral
  "puro", útil como referencia de ritmo más que como sesión repetible.

> **Notación SEGURA vs. notación que el parser real rechaza (nuevo, añadido 2026-07-18 —
> verificado empíricamente contra `lib/workouts/parser.ts`, no asumido de la prosa de este
> documento).** El parser solo aplica la zona a un grupo `Nx(...)` completo cuando la cola
> tras el paréntesis de cierre es EXCLUSIVAMENTE la zona (`)Z4`); si esa cola mezcla zona +
> descanso (p.ej. `)Z4 r=10"`), la cola queda "no parseable", el grupo cae a
> `status:"partial"` y **se pierde la zona** — el ejemplo canónico de "roto" que este
> documento tenía antes (`4x(200+100)Z4 r=10"`) sufría exactamente este fallo (confirmado:
> pierde la zona en los dos tramos). Regla segura, ya aplicada en los ejemplos de arriba y
> en el generador determinista `lib/ai/swim/main-patterns.ts` (ver cabecera del fichero
> para el detalle y `main-patterns.test.ts` para la prueba): la zona va pegada a CADA tramo
> numérico (dentro o fuera de paréntesis) y la cola tras el paréntesis se deja SOLO para
> `R=`/`c/` — nunca zona + descanso mezclados en la misma cola.

**Material.** El umbral se nada mayoritariamente **a nado completo (crol)**. El material
se usa con mesura y con intención:
- **pull_buoy** (+ opcional **palas** suaves): sube ligeramente la eficiencia y permite
  sostener ritmo; útil para parte de la serie, no toda. `pull_buoy + palas` es legítimo.
- **snorkel:** para fijar técnica/respiración sin romper el ritmo.
- **Evitar** palas grandes agresivas y **aletas** en el *main* de umbral (las aletas
  cambian la velocidad y desvirtúan el ritmo CSS). Nada de material de carga en el
  calentamiento.

---

## 4. Volumen objetivo en Z4 por nivel (N1–N10) — perfil TRIATLETA

**Volumen EN LA ZONA Z4** (solo el *main* de umbral; no cuenta calentamiento, pre-serie
ni vuelta a la calma). Recalibrado a **perfil triatleta** (capacidad de nado limitada,
2–4 sesiones/sem) — que es el atleta objetivo de la app —, NO nadador de club/élite.
Evidencia (ver §7): los *mains* canónicos de ~1800–2000 m (Swim Smooth/TrainingPeaks:
`20x100`, `10x200`, `5x400`) son el **techo del triatleta FUERTE en nado**, no el punto de
partida; el centro de gravedad del triatleta está en **1000–1600 m de Z4**, y >2000 m ya es
territorio de nadador. Por eso el tope de la tabla es ~2000 m (antes 2600, magnitudes de
nadador). `[evidencia moderada — consenso de coaching + Martin & Whyte 2000 en triatletas]`

| Nivel | Z4 en zona (m) | Formas típicas del *main* | Sesión total ≈ |
|---|---|---|---|
| **N1** | 400–550 | `6–8x50`, `4x100 r=15"` | 1300–1500 |
| **N2** | 500–700 | `8x50`, `6x100 r=15"` | 1500–1700 |
| **N3** | **700–900** | `8x100 r=15"`, `4x200 r=20"` | 1700–2000 |
| **N4** | 850–1100 | `10x100 r=15"`, `5x200 r=20"` | 2000–2300 |
| **N5** | **1000–1300** | `6x200 r=20"`, `12x100 r=15"`, `3x400 r=30"` | 2200–2600 |
| **N6** | 1200–1500 | `7x200 r=20"`, `4x300 r=25"` | 2400–2800 |
| **N7** | **1400–1700** | `8x200 r=20"`, `4x400 r=30"`, broken `3x(3x200)` | 2700–3100 |
| **N8** | 1500–1800 | `5x400 r=30"`, `10x200 r=20"` | 2900–3300 |
| **N9** | 1600–1900 | `5–6x400 r=30"`, `20x100 r=15"` | 3000–3500 |
| **N10** | **1800–2000** | `5x400 r=30"`, `3x600 r=45"`, `20x100 r=15"` | 3300–3700 |

> **Máximo CONTINUO en umbral (constraint DURA del sistema).** El umbral se entrena
> **FRACCIONADO** (Nikitakis 2019: `10x200 a CS r=35–45"` mantiene el lactato en estado
> estable ≈ MLSS; el continuo a CS acumula más lactato y **30–40 % no completa 30 min**).
> Reglas codificables: (a) un tramo **continuo** de Z4 en un *main* repetible **≤ ~800 m**;
> (b) **por encima de ~600 m continuos → fraccionar** (`1x1600` ⇒ `4x400 r=30"` / `8x200
> r=20"` / `2x800` roto); (c) el continuo largo (`T30` / `1x1500`) solo como **test/
> referencia**, y a "ritmo de 30 min" (~3–5 % bajo el CSS estricto — el CSS sobreestima el
> MLSS real **~3–6 %**, y en triatletas **~7 %**: Dekerle 2005, Martin & Whyte 2000). Un
> `1x1600 continuo` de umbral NO se genera. `[evidencia alta para "fraccionado"; moderada para los cortes]`

> **Descanso escala con la distancia de la repe** (matiz de Swim Smooth/TrainingPeaks):
> `100 → 10–20"` · `200 → 15–25"` · `400 → 25–35"` · `600 → 40–45"`. El ritmo es siempre el
> CSS (±2"/100); lo que se aprieta con el nivel es el descanso, no el ritmo.

> **Foco técnico del triatleta — MÁS técnica, no sesiones "más simples" (nuevo, añadido
> 2026-07-17 vía `estructura-sesion-validez.md` §4.2).** El triatleta no transfiere condición
> física de bici/carrera a la natación (Millet et al. 2002, n=4 élite, `[evidencia, certeza
> baja — n muy pequeño]`) y tiene un perfil técnico PEOR que un nadador especializado: nada
> más lento (1,38 vs 1,75 m/s), con menor fuerza/potencia propulsiva y más arrastre pasivo
> (Assíria-Costa et al. 2025, n=18: 10 nadadores + 8 triatletas, `[evidencia, certeza
> moderada, n pequeño]`). Los propios autores concluyen que el triatleta necesita
> intervención técnica centrada en reducir el arrastre y ganar potencia propulsiva. La
> implicación NO es simplificar la sesión "porque es triatleta": es meter MÁS trabajo
> técnico dedicado. Simplificar por NIVEL de nado bajo sigue siendo razonable (N1-N3 =
> calentamiento corto con un solo drill, `warmupGuidanceForLevel`); simplificar u omitir la
> técnica solo por tratarse de un triatleta, no — un triatleta N9 de nado fuerte no necesita
> menos técnica que un nadador de club N9. Codificado en `SWIM_SYSTEM`
> (`lib/ai/swim-generator.ts`) vía `TRIATHLETE_TECHNICAL_EMPHASIS`
> (`lib/ai/swim/session-validity.ts`): el bloque de técnica/drill del calentamiento nunca se
> omite, en ningún nivel.

Notas de dosificación:
- Los niveles en **negrita (N3/N5/N7)** son los que cubre el primer lote de generación.
- El **send-off** se aprieta con el nivel (menos descanso disponible a más nivel), no el
  ritmo (el ritmo es siempre el CSS del atleta). Un N7 hace `100 c/1'30`; un N3 el mismo
  `100` con `c/1'55–2'00`.
- El umbral es una **sesión de calidad**: 1–2 por semana y disciplina como mucho
  (`session-scheduler.ts` ya limita ≤1 dura/día y ≥48 h entre duras). No apilar.

---

## 5. Descansos, send-off y estructura de sesión

- **Descanso intra-serie (r=):** **10–25"** en repeticiones de 100–400; **5–10"** en 50s.
  Es corto **a propósito**: mantiene el lactato elevado y estable (estímulo de umbral). Si
  el descanso sube de ~30" la serie deriva a Z5.
- **Send-off (c/):** debe dejar ese resto corto → siempre **mayor que el tiempo de nado**.
  Regla de seguridad del parser/motor: un 50 nunca sale `c/0'20`. Para descansos fijos
  cortos es más limpio usar `r=` que `c/`.
- **Descanso por zona (Z3-Z8) — Z5-Z8 añadido 2026-07-17 vía `estructura-sesion-validez.md`
  §3.1-§3.3; Z3 cerrado 2026-08-11 vía memoria `research/descanso-por-zonas-y-salida-en-
  nado`.** F1a (`lib/ai/swim/main-patterns.ts`) dejó Z5-Z8 como heurística plana anclada
  solo en Z4 (multiplicadores 1.35/1.7/2.1/2.5); su propio resultado para un `4x100 Z5`
  (20" de descanso) salía DEMASIADO CORTO para esa banda. El descanso debe escalar con el
  SISTEMA ENERGÉTICO, no solo "más rápido = algo más de descanso". Tabla consolidada
  (fuente de verdad en código: `ZONE_REST_MULTIPLIER`, `lib/ai/swim/session-validity.ts`):

  | Zona | Sistema | Descanso 100m (aprox.) | Fuente |
  |---|---|---|---|
  | Z3 | Tempo (entre VT1 y VT2) | 10-20", piso DURO 10" | Maglischo 2012 "Training Zones Revisited" (En-1) |
  | Z4 | Umbral (MLSS) | 15" | Nikitakis 2019, Dekerle 2005 (doctrina §4 arriba) |
  | Z5 | Sobre-umbral / VO2 bajo | 35" | Buchheit & Laursen 2013 Parte I |
  | Z6 | VO2max | 40" | Buchheit & Laursen 2013 Parte I |
  | Z7 | Velocidad / neuromuscular-glucolítico | 35" (a 25m) | Bogdanis 1995/1996, Buchheit & Laursen Parte II |
  | Z8 | Sprint puro / vía de los fosfágenos dominante | 50" (a 25m) | Bogdanis 1995/1996, Buchheit & Laursen Parte II |

  > **«Aláctico» se retiró de esta tabla el 2026-08-29, y no por matiz.** Hasta esa fecha
  > Z7 y Z8 decían «aláctico». No existe ningún esfuerzo máximo aláctico **a ninguna
  > duración**: tras UN sprint de 6 s el lactato muscular ya está en **28,6 mmol/kg** de peso
  > seco y el reparto es mitad y mitad (**Gaitanos et al. 1993**, *J Appl Physiol*
  > 75(2):712-719, n=8, **biopsia**), y la glucólisis arranca «within 5 s» (**Hultman &
  > Sjöholm 1983**, *J Physiol* 345:525-532). La crítica al término está publicada:
  > **Chamari & Padulo (2015)**, *Sports Med Open* 1:9, piden decir **«phosphagens
  > pathway»**. El desarrollo entero, con las cuatro mediciones, en
  > `docs/metodologias/estructura-sesion-validez.md` §3.3.

  Razón Z5-Z6 (Buchheit & Laursen 2013, *Sports Med* 43(5):313-338, Parte I): el descanso
  debe ser PROPORCIONAL al tiempo de esfuerzo, no arbitrariamente corto — un intervalo largo
  (≥1-2 min) de VO2max necesita un formato cercano a 1:1 (2min/2min sí alcanza VO2max,
  1min/1min no). Razón Z7-Z8 (Bogdanis et al. 1995, *J Physiol* 482:467-480; 1996, *J Appl
  Physiol* 80:876-884): la resíntesis de fosfocreatina sigue INCOMPLETA incluso a 6 min
  (~85,5 %, no el 100 %) — para calidad máxima por repetición, ratios trabajo:descanso de
  1:4 a 1:10 (Buchheit & Laursen 2013, Parte II, 43(10):927-954) están mejor fundamentados
  que formatos densos. `[evidencia, certeza MODERADA — dirección alta, magnitud exacta
  moderada; Bogdanis es extrapolación cross-modalidad, ciclismo no natación]`.

  **Z3 — la banda que quedaba sin cubrir, y por qué se prescribe RATIO, no salida fija.**
  `[evidencia, certeza baja-moderada]`. Dos hallazgos controlados en natación anclan la
  DIRECCIÓN (nunca prescribir por salida absoluta, siempre por ratio trabajo:descanso
  proporcional a la duración de la repe): **Toubekis AG, et al. (2011)**, *J Sci Med Sport*
  14(4):363-368, DOI: 10.1016/j.jsams.2011.03.002 — n=10 nadadores, `5x400`/`10x200`/`20x100`
  TODOS a velocidad crítica con ratio de descanso 1:8 sostuvieron el mismo ritmo pese a
  distancias de repe muy distintas; **Funai K, et al. (2025)**, *J Sports Med Phys Fitness*
  65(2):163-170, DOI: 10.23736/S0022-4707.24.15931-2 — n=11, mismo diseño con descanso
  verbatim 60/30/15 s para 400/200/100 (ratio constante ≈4,6:1). Para la banda **Z3
  concreta** (tempo, entre VT1 y VT2), la fuente más específica encontrada es **Maglischo EW
  (2012)**, "Training Zones Revisited", *J Swimming Research* 19(2) — su zona **En-1**
  mapea a Z3 de este motor y recomienda salidas que dejen **10-30"** de descanso (rango
  operativo recomendado 10-20"); certeza **baja-moderada** por ser doctrina de entrenador
  publicada en revista de nado, no un experimento controlado — es, aun así, la fuente MÁS
  ESPECÍFICA que existe para esta banda (nadie más la ha medido). Por qué el PISO importa:
  **Stewart AM, Hopkins WG (1997)**, *Med Sci Sports Exerc* 29(10):1389-1392, DOI:
  10.1097/00005768-199710000-00018 — 96 nadadores observados en 166 series: cumplen
  fielmente la distancia y el descanso prescritos (Spearman r=0,99 en distancia) pero
  **juzgan mal la intensidad** (kappa=0,39) — el descanso es la variable que el nadador SÍ
  ejecuta con fidelidad, así que un piso mal calculado se traduce directo en una serie
  inejecutable, no en una desviación menor. **Bossi AH, et al. (2023)**, *Eur J Appl
  Physiol* 124(4):1201-1216, DOI: 10.1007/s00421-023-05340-y — en ciclismo, anclar la
  intensidad a un referente individual no redujo la variabilidad de la ADAPTACIÓN, pero SÍ
  redujo los FALLOS de ejecución (44,2 % de agotamiento prematuro con %Wmax fijo vs 100 % de
  cumplimiento con el anclaje individual) — la individualización del descanso compra
  ejecutabilidad, no necesariamente un estímulo más igualado, que es justo lo que este piso
  busca garantizar. Confirma la dirección general (el descanso, no la intensidad, cambia el
  estímulo real) **Raimundo A, et al. (2022)**, ya citado en §4 arriba (`docs/metodologias/
  cuantificacion-dureza.md` §3 lo desarrolla completo): a la MISMA velocidad de repetición,
  18" vs 9" de descanso dieron 2,8× más tiempo hasta el agotamiento.

  **Discrepancia código vs. histórico — documentada, NO resuelta aquí.** El código
  (`ZONE_REST_MULTIPLIER.Z3`, `lib/ai/swim/session-validity.ts`) usa hoy **1.0** (mismo
  multiplicador que Z4 → ~15" a 100 m), igualado explícitamente al resto de zonas bajas
  tras revisar que la tabla previa estaba invertida (natación suave pedía MÁS descanso que
  el umbral). El histórico del propio entrenador mide **0.67** (≈10" a 100 m, n=14
  repeticiones) — un tercio menos. Las dos cifras caen dentro del rango operativo 10-20" que
  da Maglischo (§ arriba), así que ninguna de las dos es "incorrecta" frente a la literatura;
  la diferencia es de calibración fina, no de dirección. El código además impone un **piso
  duro** (`ZONE_REST_FLOOR_S.Z3 = 10"`, `isRestBelowZoneFloor`) que ninguna de las dos
  cifras viola. Cuál de las dos (1.0 o 0.67) debe ser el multiplicador de referencia es una
  decisión del coach, no de este documento.
- **Calentamiento:** **≥400–700 m** progresivos (Z1→Z2), con algo de técnica/drill; sin
  material de carga. **TECHO (nuevo, añadido 2026-07-17):** no debe superar el **25 % del
  volumen TOTAL de la sesión** en ningún nivel — calentar de MÁS también perjudica, no solo
  de menos (Neiva et al. 2015, *J Strength Cond Res*, n=11: calentamientos de 1800 m
  rindieron peor, 60,18 s, que 600-1200 m, ~59,3 s, antes de un 100 libre
  `[evidencia, certeza baja-moderada, n pequeño]`). Antes la doctrina solo fijaba un piso;
  ver `WARMUP_VOLUME_SHARE_CEILING` / `WARMUP_VOLUME_FLOOR_M` en `session-validity.ts`.
- **Pre-serie / priming (obligatoria antes de Z4):** una activación **ascendente** que
  toque el ritmo objetivo sin fatigar, p.ej. `4x50 Z2→Z3→Z4` progresivos o `100 build`.
  No se entra al umbral en frío desde el calentamiento suave.
- **Vuelta a la calma:** **≥300–400 m** muy suave (Z1) tras un *main* de alta intensidad
  (Z4+), para aclarar lactato (regla ya codificada en `cooldownRequirementForZone`).
  **Honestidad del motivo (nuevo, añadido 2026-07-17 — Van Hooren & Peake 2018, *Sports Med*
  48(7):1575-1595, revisión verificada a TEXTO COMPLETO):** el ÚNICO beneficio con soporte
  CONSISTENTE es el aclarado de lactato `[evidencia, certeza moderada]`; el rendimiento al
  día siguiente y el DOMS tienen evidencia BAJA, y la lesión evidencia MUY BAJA (cero
  ensayos aleatorizados, solo cohortes). NO vender la vuelta a la calma como si "previniera
  lesiones" o "evitara agujetas" — es higiene post-esfuerzo estándar, no recuperación
  milagrosa. Codificado en `COOLDOWN_RATIONALE_HONEST` (`session-validity.ts`), usado tanto
  por `cooldownRequirementForZone` como por `SWIM_SYSTEM`.

Estructura recomendada: `calentamiento (Z1–Z2) → drill/pre-serie ascendente (→Z4) →
MAIN de umbral (Z4) → [opcional pull/kick suave] → vuelta a la calma (Z1)`.

---

## 6. Objetivos del catálogo y cómo se expresan en umbral

Los objetivos válidos de natación son `desarrollo_progresion`, `desarrollo_habilidad`,
`desarrollo_activar`, `mantenimiento`. En umbral se interpretan así:

- **`desarrollo_progresion`** — la serie **construye**: repeticiones/volumen crecientes,
  ritmo negativo o escalera que termina al CSS estricto. Se nota la progresión dentro de
  la sesión (y entre sesiones: más volumen o send-off más apretado semana a semana).
- **`desarrollo_habilidad`** — sostener el ritmo de umbral con **buena técnica y
  variedad** (partir la serie, alternar pull, cuidar el estilo bajo fatiga). Mantiene el
  volumen de la banda cambiando la forma respecto a mains recientes.
- **`desarrollo_activar` / `mantenimiento`** — dosis menores de umbral para tocar la banda
  sin acumular fatiga (menos volumen en Z4, más pre/técnica).

---

## 7. Fuentes

- **Maglischo EW (2003).** *Swimming Fastest.* Human Kinetics. — Taxonomía de
  entrenamiento de resistencia EN1/EN2/EN3; el trabajo de **umbral (EN2)** al ritmo de
  umbral anaeróbico con repeticiones medias-largas y descanso corto.
- **Newsome P, Young A (2012).** *Swim Smooth: The Complete Coaching System for Swimmers
  and Triathletes.* Wiley. — Método **CSS (Critical Swim Speed)**: test 400/200, cálculo
  del ritmo umbral y prescripción de series de umbral ancladas en CSS ± s/100.
- **Wakayoshi K, Ikuta K, Yoshida T, et al. (1992).** *A simple method for determining
  critical speed as swimming fatigue threshold in competitive swimming.* Int J Sports Med
  13(5):367–371. — Base científica de la **velocidad crítica de nado** ≈ umbral de
  lactato / MLSS (origen del concepto que Swim Smooth operacionaliza como CSS).
  https://pubmed.ncbi.nlm.nih.gov/1521954/
- **Olbrecht J (2000).** *The Science of Winning: Planning, Periodizing and Optimizing
  Swim Training.* — Distinción **capacidad aeróbica vs potencia aeróbica**; el trabajo de
  umbral como desarrollo de la capacidad/potencia aeróbica, dosificado por lactato.
- **Sweetenham B, Atkinson J (2003).** *Championship Swim Training.* Human Kinetics. —
  Clasificación de sets por sistema energético, incluyendo **umbral anaeróbico (AT)** con
  descansos cortos y objetivos de ritmo/pulso; contraste con sets de VO2.
- **Cejuela-Anta R, Esteve-Lanao J (2011)** y **González-Ravé JM et al. (2021)** — ver
  `docs/metodologias/cejuela.md` (test de lactato 7×200 para umbrales de nado; TID de
  natación piramidal por volumen). Anclan el umbral de nado en **LT2 (+1,0 mmol/L)** y la
  prescripción **por ritmo/CSS, no por metros brutos**.

**Evidencia peer-reviewed (constraints §4, añadida 2026-07-17).**
- **Wakayoshi K, Yoshida T, Udo M, et al. (1993).** Does critical swimming velocity represent exercise intensity at maximal lactate steady state? *Eur J Appl Physiol* 66(1):90–95. DOI 10.1007/BF00863406.
- **Dekerle J, Pelayo P, Clipet B, et al. (2005).** Critical swimming speed does not represent the speed at maximal lactate steady state. *Int J Sports Med* 26(7):524–530. DOI 10.1055/s-2004-821227. — CSS ~5 % > MLSS.
- **Martin L, Whyte GP (2000).** Comparison of critical swimming velocity and velocity at lactate threshold in elite triathletes. *Int J Sports Med* 21(5):366–368. DOI 10.1055/s-2000-3786. — en TRIATLETAS CSS ~7 % > V-LT (ancla del recorte de volumen triatleta de §4).
- **Toubekis AG, Tokmakidis SP (2013).** Metabolic responses at various intensities relative to critical swimming velocity. *J Strength Cond Res* 27(6):1731–1741. DOI 10.1519/JSC.0b013e31828dde1e.
- **Nikitakis IS, Paradisis GP, Bogdanis GC, Toubekis AG (2019).** Physiological responses of continuous and intermittent swimming at critical speed and MLSS. *Sports* 7(1):25. DOI 10.3390/sports7010025. — fraccionado mantiene estado estable ≈ MLSS; 30–40 % no completa 30 min continuos a CS (base del tope de continuo).

**Evidencia peer-reviewed (descanso Z3 y por qué se prescribe ratio, no salida fija; añadida
2026-08-11 vía memoria `research/descanso-por-zonas-y-salida-en-nado`, ver §5 arriba para el
desarrollo completo con certeza por cita).**
- Toubekis AG, Douda H, Tokmakidis SP (2011). Influence of different rest intervals during
  active or passive recovery on repeated sprint swimming performance... *J Sci Med Sport*
  14(4):363-368. DOI: 10.1016/j.jsams.2011.03.002. — ratio 1:8 sostiene el ritmo en 400/200/100.
- Funai K, et al. (2025). Effect of rest interval on physiological response during repeated
  swimming at critical velocity. *J Sports Med Phys Fitness* 65(2):163-170. DOI:
  10.23736/S0022-4707.24.15931-2. — descanso verbatim 60/30/15 s, ratio constante ≈4,6:1.
- Maglischo EW (2012). Training Zones Revisited. *Journal of Swimming Research* 19(2). — zona
  En-1 (mapea a Z3), rango de descanso 10-30 s, recomendado 10-20 s; fuente MÁS ESPECÍFICA de
  esta banda, certeza baja-moderada (doctrina de entrenador publicada, no experimento).
- Stewart AM, Hopkins WG (1997). Seasonal training and performance of competitive swimmers.
  *Med Sci Sports Exerc* 29(10):1389-1392. DOI: 10.1097/00005768-199710000-00018. — 96
  nadadores cumplen fielmente distancia/descanso prescritos (r=0,99) pero juzgan mal la
  intensidad (kappa=0,39): el descanso es la variable que el nadador SÍ ejecuta con fidelidad.
- Bossi AH, Naumann U, Passfield L, Hopker J (2023). Effects of individualising a fixed
  percentage... *Eur J Appl Physiol* 124(4):1201-1216. DOI: 10.1007/s00421-023-05340-y. — en
  ciclismo, anclar la intensidad a un referente individual redujo los FALLOS de ejecución
  (44,2 %→0 %) aunque no la variabilidad de la adaptación: la individualización compra
  ejecutabilidad.
- Raimundo A, et al. (2022). Ya citado en `docs/metodologias/cuantificacion-dureza.md` §3 (Front
  Physiol 13:952818, DOI: 10.3389/fphys.2022.952818) — reutilizado aquí sin re-verificar: 2,8×
  más tiempo hasta el agotamiento cambiando SOLO el descanso (18" vs 9"), misma velocidad de repe.

**Evidencia peer-reviewed (estructura de sesión — descansos Z5-Z8, techo de calentamiento,
honestidad de la vuelta a la calma, foco técnico del triatleta; añadida 2026-07-17 vía
`estructura-sesion-validez.md`, no re-verificada de nuevo aquí — ver ese documento para el
detalle de certeza/verificación de cada cita).**
- **Buchheit M, Laursen PB (2013).** High-Intensity Interval Training, Solutions to the Programming Puzzle. Part I: Cardiopulmonary Emphasis. *Sports Med* 43(5):313–338. DOI 10.1007/s40279-013-0029-x. — descanso proporcional al tiempo de esfuerzo en VO2max (Z5-Z6); base de la tabla de descansos §5.
- **Buchheit M, Laursen PB (2013).** High-Intensity Interval Training, Solutions to the Programming Puzzle. Part II: Anaerobic Energy, Neuromuscular Load and Practical Applications. *Sports Med* 43(10):927–954. DOI 10.1007/s40279-013-0066-5. — ratios 1:4 a 1:10 para calidad máxima por repetición en Z7-Z8, donde la vía de los fosfágenos es la dominante al arrancar (nunca la única: ver el aviso de §5).
- **Bogdanis GC, Nevill ME, Boobis LH, Lakomy HK, Nevill AM (1995).** Recovery of power output and muscle metabolites following 30 s of maximal sprint cycling. *J Physiol* 482(Pt2):467–480. DOI 10.1113/jphysiol.1995.sp020533. — resíntesis de PCr incompleta (~85,5 %) incluso a 6 min; extrapolación cross-modalidad (ciclismo) a Z7-Z8 de natación.
- **Bogdanis GC, Nevill ME, Boobis LH, Lakomy HK (1996).** Contribution of phosphocreatine and aerobic metabolism to energy supply during repeated sprint exercise. *J Appl Physiol* 80(3):876–884. DOI 10.1152/jappl.1996.80.3.876.
- **Neiva HP, Marques MC, Barbosa TM, Izquierdo M, Marinho DA (2015).** Warm-up for sprint swimming: race-pace or aerobic timing? *J Strength Cond Res*. DOI 10.1519/JSC.0000000000001141. — calentamientos de 1800 m rindieron peor que 600-1200 m antes de un 100 libre; base del techo de calentamiento §5.
- **Van Hooren B, Peake JM (2018).** Do We Need a Cool-Down After Exercise? A Narrative Review. *Sports Med* 48(7):1575–1595. DOI 10.1007/s40279-018-0916-2 (texto completo: PMC5999142). — único beneficio consistente de la vuelta a la calma es el aclarado de lactato; rendimiento/DOMS/lesión con evidencia baja-muy baja.
- **Millet GP, Candau RB, Barbier B, Busso T, Rouillon JD, Chatard JC (2002).** Modelling the transfers of training effects on performance in elite triathletes. *Int J Sports Med* 23(1):55–63. DOI 10.1055/s-2002-19276. — la natación no transfiere con bici/carrera en triatletas.
- **Assíria-Costa L, et al. (2025).** Comparison of the Hydrodynamic Profile Between Competitive Triathletes and Swimmers. *J Funct Morphol Kinesiol* 11(1):10. DOI 10.3390/jfmk11010010. — perfil técnico peor del triatleta (velocidad, fuerza propulsiva, arrastre); base del foco técnico §4.

> **Cautelas.** (1) La tabla de volumen por nivel (§4) se **recalibró a perfil triatleta**
> con la evidencia peer-reviewed de arriba + validación del coach (techo ~2000 m, centro
> 1000–1600 m anclados); cada peldaño exacto sigue siendo convención revisable — no existe
> tabla validada N1–N10. (2) La correspondencia exacta
> "% de CSS ↔ banda Z" (94–105 % para Z4) proviene de `zone_definitions` del propio motor,
> no de un autor concreto; es el ancla operativa del sistema. (3) El umbral de natación
> tiene menos literatura observacional fina que carrera/ciclismo (ver Huecos en
> `cejuela.md`): trátese la magnitud como convención revisable.
