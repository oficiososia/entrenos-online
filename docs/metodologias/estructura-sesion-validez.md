# Validez estructural y complejidad de la sesión (natación/triatlón) — brief de evidencia

**Ámbito:** brief de evidencia — NO es una metodología de periodización (eso lo cubren
`cejuela.md`, `polarized_80_20.md`, `pyramidal.md`, `threshold_sweet_spot.md`) ni doctrina de
contenido de una zona concreta (eso lo cubre `umbral-natacion-z4.md` para Z4). Es la **vara de
medir** para juzgar si una sesión GENERADA (natación, extensible a bici/carrera) está
**estructuralmente bien construida** — calentamiento, diseño del *main*, vuelta a la calma,
descansos, y la complejidad/forma del *main* — y **en qué grado** hay que mejorarla. Población
objetivo: **triatleta** (no nadador de club/élite especializado), niveles principiante-avanzado.

> **Naturaleza de este documento.** Encargado explícitamente como base para que el juez de
> calidad (Claude, ver `[[project_qa_copiloto_y_experto]]` / memoria `#1200`) puntúe contra
> **literatura**, no a ojo. Ancla primero en las fuentes ya usadas en el repo
> (`umbral-natacion-z4.md`, `cejuela.md`, `z1-base-clasificacion.md`,
> `reparto-intensidad-por-disciplina.md`, `docs/specs/entrenos-complejos/`) y añade
> literatura peer-reviewed nueva (4 líneas de búsqueda independientes, 2026-07-17). Cada
> afirmación distingue **dato medido** de **recomendación de coach/manual** de **inferencia
> propia** — etiquetadas `[evidencia]` (fuente real medida) / `[heuristica]` (juicio de
> entrenador o ingeniería) siguiendo la convención ya establecida en
> `lib/ai/swim/expert-review-rubric.ts`. Donde la búsqueda no encontró nada, se dice
> explícitamente **"no encontrado"** — no se rellena con inferencia disfrazada de hallazgo.

---

## 0. Resumen ejecutivo (para quien tenga 1 minuto)

| Pregunta | Certeza | Conclusión en una frase |
|---|---|---|
| ¿Calentamiento con activación antes del *main* importa? | **Alta** (dirección) / Moderada (magnitudes) | Sí: debe progresar hacia la zona del *main* y la transición pasiva no debe alargarse (>10-15 min diluye el efecto). Pero MÁS no es mejor: calentamiento excesivo también perjudica. |
| ¿Vuelta a la calma mejora la recuperación/rendimiento? | **Moderada** (aclaramiento de lactato) / **Baja-muy baja** (rendimiento, DOMS, lesión) | Solo el aclaramiento de lactato tiene respaldo consistente; el resto de beneficios que se le atribuyen NO están bien probados. Mantenerla es barato y coherente, pero no es "recuperación milagrosa". |
| ¿La FORMA del *main* (recto/roto/pirámide/compuesto/progresivo) determina la calidad fisiológica? | **Muy baja / no encontrado** | **NO hay ningún estudio que aísle esto.** Es la pregunta con el hueco de evidencia más claro de todo el brief. La complejidad es sobre todo oficio/ejecución/variedad, no un marcador de validez fisiológica. |
| ¿Los descansos deben escalar con la zona/sistema energético? | **Alta** (dirección) / Moderada (magnitudes exactas) | Sí, con claridad creciente Z1→Z8: de continuo largo a descansos muy largos (1:4-1:10) en velocidad pura. |
| ¿El triatleta necesita algo distinto del nadador de club? | **Moderada** | Sí: menor transferencia inter-disciplina, perfil técnico peor (más arrastre, menos fuerza propulsiva) → más foco TÉCNICO, no sesiones "más simples" por decreto. |

---

## 1. Qué hace estructuralmente válida una sesión

### 1.1 Calentamiento y activación con intención

**Ya en el código** (`warmupGuidanceForLevel`, `lib/ai/swim-generator.ts:252`): calentamiento
proporcional al nivel (~15 % N1-3, ~15-20 % N4-6, ~20-25 % N7-10 del volumen), con una
**pre-serie/priming ASCENDENTE obligatoria** antes de un *main* Z4+ (doctrina
`umbral-natacion-z4.md` §5). La evidencia nueva **confirma la dirección y añade dos matices
accionables que hoy NO están codificados**:

- **El calentamiento tiene un "efecto que decae" (decay).** McGowan et al. (2015, *Sports Med*,
  revisión narrativa) llama "fase de transición" al hueco entre el fin del calentamiento y el
  inicio del esfuerzo, y documenta que una transición pasiva larga diluye el efecto (las cifras
  concretas citadas internamente por esa revisión —~40 % de pérdida de la subida de temperatura
  a los 20 min; ~1,2 °C/~45 % de pérdida a los 30 min— las triangulé vía abstract + fuentes
  secundarias, no vía texto completo, así que trátalas con un grado menos de certeza que el
  concepto en sí). **Réplica directa en natación**: Zochowski, Johnson & Sleivert (2007, *IJSPP*,
  n=10, crossover) — 10 min de recuperación pasiva tras el calentamiento rindió mejor que 45 min
  antes de un 200 m (136,80 vs 138,69 s, ~1 %, p<0,05). `[evidencia]` **Criterio accionable
  nuevo**: la transición entre el fin de la activación y el inicio del *main* no debería ser un
  bloque largo y pasivo (Cuenca-Fernández et al. 2022, revisión de alcance, sintetiza ≤10-15 min
  como techo razonable de transición antes de que la caída de temperatura muscular sea rápida).

- **Calentamiento EXCESIVO también perjudica — no solo el ausente.** Neiva et al. (2015, *JSCR*,
  n=11, crossover, nadadores nacionales): comparando calentamientos de 600/1200/1800 m antes de
  un 100 libre, los dos más cortos rindieron mejor (~59,3 s) que el de 1800 m (60,18 s). `[evidencia,
  certeza baja-moderada, n pequeño]`. **Esto es nuevo respecto a la doctrina actual**, que solo
  fija un PISO (`≥400-700 m`) sin techo. Recomendación: la rúbrica debería penalizar tanto un
  calentamiento ausente/insuficiente como uno desproporcionadamente largo para el volumen total
  de la sesión (heurística razonable: no debería superponerse al rango ya codificado de
  15-25 % del volumen — si un calentamiento se va muy por encima de ese rango, es señal de mala
  proporción, no de "más seguridad").

- **La forma del priming (aeróbico vs a ritmo de carrera) importa menos que su mera presencia.**
  Neiva et al. (2017, *JSCR*, RCT n=13): calentamiento "a ritmo de carrera" (4×25 m) vs
  "aeróbico" (8×50 m al 98-102 % de velocidad crítica) no mostraron diferencia de rendimiento,
  aunque sí biomecánica distinta. `[evidencia, certeza baja, n pequeño]`. No hay razón fuerte
  para exigir una forma concreta de priming más allá de que **toque una intensidad ascendente
  cercana a la zona objetivo** (ya exigido por la doctrina Z4, §5) — esto es coherente con el
  volumen amplio (~1000-1200 m en agua) que sintetiza Cuenca-Fernández et al. (2022) para
  calentamiento pre-esfuerzo alto, aunque ese número viene de contexto de **competición**, no de
  entrenamiento — no debe copiarse literal como mínimo de entreno.

- **Post-activation potentiation (PAP): efecto real pero transferencia inconsistente.** Hancock,
  Sparks & Kullman (2015, *JSCR*, n=30) encontró mejora de 0,54 s en 100 libre tras PAP (p=0,029);
  pero Kilduff et al. (2011, *JSCR*, n=9 velocistas internacionales) encontró que el PAP subía
  fuerza/potencia a los 8 min pero **no** mejoraba el tiempo de salida a 15 m. `[evidencia,
  certeza baja, resultados mixtos]` No es una base sólida para exigir bloques de PAP explícitos
  en la rúbrica; queda como técnica opcional de alto nivel, no como criterio de validez.

### 1.1bis Estructura interna del calentamiento — doctrina del coach, no literatura externa

**Naturaleza de esta subsección: distinta de todo lo anterior en §1.1.** Lo de arriba es
literatura peer-reviewed externa. Esto es **doctrina dictada por el propio entrenador
(2026-08-11) y verificada contra su histórico real** (2 temporadas, TrainingPeaks) — dato medido
o dictado, no cita de autor externo. Se documenta aquí, con el mismo rigor de fuente que el resto
del documento, porque responde a la MISMA pregunta de §1 (qué hace válida la estructura de un
calentamiento) — solo que la fuente es el propio coach, no un journal.

- **Un calentamiento es UN BLOQUE con varias series dentro, no una pieza plana.** Re-análisis a
  nivel de ISLA (no del segmento fusionado por el extractor histórico) sobre 120 sesiones de
  natación con principal detectable: **60,0 % tienen 2+ series antes del main, 35,0 % tienen 3+**,
  mediana 2, máximo real 9 `[evidencia, medido — n=120 sesiones, memoria del proyecto
  calentamientos/sesion-completa-varias-activaciones]`. La cifra previa que sugería un
  calentamiento casi siempre plano (77 % en 400/600/800 m) era un artefacto del extractor, que
  FUSIONABA islas adyacentes del mismo rol antes de contar — al deshacer esa fusión, la
  distribución real cae a media 1668 m, mediana 1600 m, sin ningún pico dominante. **Implicación
  para el motor**: el modelo de segmentos múltiples que `SWIM_SYSTEM` ya usa (warmup → drill →
  preset como piezas separadas, ver `lib/ai/swim-generator.ts`) es la forma correcta; una pieza
  de calentamiento PLANA (un solo tramo continuo estirado) no tiene precedente en el histórico
  real — es la razón por la que se retiraron el mismo día 3 piezas "GENERADA" con esa forma (ver
  memoria `calentamientos/bloque-con-series-dentro`).
- **Gramática casi ley: la activación va SIEMPRE al final.** De las secuencias con activación,
  **84,1 % terminan en activación** en natación y **100 %** en ciclismo y carrera; solo 1,2 % de
  las secuencias de nado invierte el orden `[evidencia, medido]`. El 65,9 % de las secuencias de
  nado EMPIEZAN por continuo/técnica. Coincide con el orden que `SWIM_SYSTEM` ya impone (SOLTAR →
  TÉCNICA/DRILLS → ACTIVACIÓN ASCENDENTE): el dato nuevo **confirma** con evidencia real un orden
  que el prompt ya tenía, no lo cambia.
- **El número/presencia de activación escala con la ZONA del principal, no con su tamaño.** El
  tamaño (nº de series o volumen total previo al main) NO correlaciona con la zona
  (r(zona,volumen)=-0,210) — vía muerta. Pero la PRESENCIA de activación sí, y con claridad:
  **Z4 62,5 % · Z6 61,1 % · Z7 100 % · Z8 71,4 %** de las sesiones llevan activación, frente a
  **Z3 10,5 % · recuperación/RT 8,3 %** `[evidencia, medido, r(zona,nActivación)=0,334]`.
  Detectado por CONTENIDO (qué dice la serie), no solo por posición: el detector posicional
  anterior perdía cerca de la mitad de las activaciones reales porque notación pegada tipo
  "5CLPROG-5CLZ1" no cumplía el límite de palabra que exigía el regex.
  **Tensión abierta con el código actual — señalada, NO resuelta aquí.** `activationForMainZone`
  (`lib/ai/swim-generator.ts`) agrupa Z3 y Z4 en la MISMA banda ("ACTIVACIÓN entre umbrales"),
  tratándolas igual. El dato nuevo sugiere que Z3 se comporta más como las zonas SIN activación
  (10,5 %, similar a RT) que como Z4 (62,5 %). No se ha tocado ese código como parte de esta
  ingesta de literatura/prompts — es una decisión de umbral de doctrina, y el criterio de este
  proyecto es que esos valores los calibra el coach, no un agente.
- **`prog 1-N` en un calentamiento es autorregulado, no una rampa prescrita entre dos zonas.**
  Dictado por el coach: *"cada persona lo lleva a donde está cómodo, es una progresión a ritmo de
  entrenamiento en el caso del calentamiento"*. El destino es el RITMO DE ENTRENAMIENTO del
  propio atleta (relativo a la persona), no una zona absoluta declarada — a diferencia de una
  progresión PRESCRITA en el bloque principal (`4x2' progresivo PZ5 a PZ6`), que sí tiene origen
  y destino declarados. `[dictado por el coach, no medido ni de literatura]`. Consecuencia
  directa: la dureza NO debe subir por una progresión autorregulada de calentamiento — es
  preparación, no estímulo dosificado; si una métrica la cuenta como trabajo, sobreestima el
  calentamiento. Sigue ABIERTO (fuera del alcance de esta ingesta) cómo representar esto en el
  schema de `Step`/`repeat` de `lib/workouts/structure.ts` — hoy el parser determinista no
  reconoce "prog 1-N" en absoluto (cae a `status:"unparsed"`).

Fuente de las cuatro doctrinas de arriba: memorias del proyecto `doctrina/progresion-
autorregulada-calentamiento` y `calentamientos/sesion-completa-varias-activaciones` (ambas
2026-08-11). No son literatura externa — son hallazgos verificados contra el histórico real del
entrenador (TrainingPeaks, 2 temporadas) y una decisión que él mismo dictó explícitamente.

### 1.2 Diseño del MAIN — validez (no complejidad; eso es §2)

La validez del *main* es la parte MEJOR respaldada de toda la sesión, y ya está mayormente
codificada: zona correcta (`declaredZone` = zona con volumen real), volumen dentro del rango del
nivel (`volumeRangeForLevel`, ±20 %), y — el punto con más evidencia directa de toda la doctrina
existente — el **tope de continuo en zonas altas** (`capContinuousUmbral`, ≤800 m en Z4+,
fundamentado en Nikitakis et al. 2019, ya citado en `umbral-natacion-z4.md` §4 y reconfirmado
por la nueva búsqueda, ver §2.3). Esto no cambia; lo que este brief añade es el **diseño de
descansos generalizado a TODAS las zonas** (§3), no solo Z4.

### 1.3 Vuelta a la calma

**Ya en el código** (`cooldownRequirementForZone`): ≥300-400 m Z1 tras un *main* Z4+, ≥150-200 m
si no. La evidencia nueva **matiza fuertemente el motivo**, y es importante que el juez no
sobre-venda este criterio:

**Van Hooren & Peake (2018, *Sports Med* 48(7):1575-1595, revisión narrativa — verificada a
TEXTO COMPLETO, no solo abstract)** es la referencia de mayor calidad de todo este brief sobre
cool-down. Sus conclusiones, con precisión:

- **Aclaramiento de lactato** — único beneficio con soporte **consistente**: el enfriamiento
  activo a intensidad baja-moderada acelera la eliminación de lactato. `[evidencia, certeza
  moderada]`. PERO los propios autores matizan que la relevancia práctica es cuestionable: el
  lactato vuelve a niveles basales en 20-120 min incluso SIN actividad, y la mayoría de atletas
  no repite un esfuerzo dentro de esa ventana tras una sesión de entreno normal.
- **Rendimiento al día siguiente** — "probablemente sin efectos sustanciales"; resultados
  contradictorios entre estudios (n=8-40), mayoría triviales. `[evidencia, certeza baja]`.
- **DOMS** — sin efecto significativo en la mayoría de estudios (2 excepciones en élite).
  `[evidencia, certeza baja]`.
- **Lesión** — sin evidencia de beneficio: solo estudios de cohorte (corredores/triatletas/
  maratonianos), **cero ensayos aleatorizados**, todo nulo. `[evidencia, certeza muy baja]`.

**Matiz importante que SÍ cambia la aplicación práctica**: el escenario donde el aclaramiento de
lactato sí importa de verdad es la recuperación **intra-competición** (varias series/mangas el
mismo día). Hinzpeter et al. (2014, *Sports Health*, n=21 nadadores jóvenes competitivos,
crossover) — recuperación activa (20 min al 50-60 %) vs pasiva: lactato 2,76 vs 6,51 mmol/L
(p=0,03) **y** el rendimiento del 100 m subsiguiente EL MISMO DÍA también mejoró (68,11 vs
69,31 s, p=0,04). `[evidencia, certeza moderada, contexto específico]` — esto no contradice a Van
Hooren & Peake, lo confirma exactamente en el contexto que ellos mismos señalan como relevante.

**Implicación para la rúbrica**: mantener el criterio de vuelta a la calma tras Z4+ (es barato,
el mecanismo de aclaramiento es real, y es lo que hace cualquier coach) pero **no puntuarlo como
si previniera lesión o mejorara el rendimiento del día siguiente** — su rationale correcto es
"higiene de lactato / práctica estándar", no "recuperación". El código actual
(`cooldownRequirementForZone`: *"para limpiar lactato"*) ya está bien alineado con esto; no hace
falta cambiarlo, solo evitar que el juez LLM infle su importancia más allá de eso.

### 1.4 Distribución de intensidad dentro de la sesión

El esqueleto validado (doctrina + evidencia de decay) es:

```
calentamiento (Z1-Z2, proporcional al nivel, NI ausente NI excesivo)
  → priming/pre-serie ASCENDENTE (toca la zona del main; SIN hueco pasivo largo antes del main)
  → MAIN (zona declarada, volumen en rango, descanso coherente con la zona — §3)
  → [bloques accesorios opcionales: pull/kick/técnica]
  → vuelta a la calma (Z1, proporcional a si el main fue alta intensidad)
```

Regla adicional razonada (no viene de un estudio específico, es inferencia `[heuristica]` a
partir de §1.1 + §1.3): si la sesión tiene **más de un bloque de calidad**, deben ordenarse de
menor a mayor intensidad/especificidad (build), y un segundo esfuerzo duro nunca debería ir
pegado al *main* sin una transición — mismo principio de decay/priming de §1.1, aplicado en
sentido inverso (evitar apilar sin transición, igual que evitar demasiada transición pasiva).

---

## 2. Complejidad del MAIN: ¿marcador de calidad o preferencia?

### 2.1 Vocabulario (ya establecido, no se reinventa)

`umbral-natacion-z4.md` §3 y `docs/specs/entrenos-complejos/openswim-inspiracion.md` §2 ya
definen el vocabulario de formas, anclado en Maglischo (*Swimming Fastest*, taxonomía EN1/EN2/
EN3) y Swim Smooth (CSS): **recto** (`Nx D`), **roto/broken** (`Nx(A+B)` con micro-pausa),
**compuesto/anidado** (`Nx(Mx D)`), **pirámide** (secuencia asc/desc/diamante), **progresivo/
negative-split** (el ritmo sube dentro de la serie). Este brief NO repite ese trabajo — responde
a la pregunta que quedaba abierta: **¿esa taxonomía tiene respaldo de EVIDENCIA para puntuar
calidad, o es preferencia de coach?**

### 2.2 La pregunta central: qué dice (y qué NO dice) la evidencia

**Respuesta corta, honesta: no se encontró NINGÚN estudio que aísle la forma del *main* (recto
vs. roto vs. pirámide vs. compuesto vs. progresivo) como variable independiente de volumen,
intensidad y densidad.** Tres líneas de evidencia independientes lo confirman, no por
casualidad:

1. **El marco de referencia de diseño de HIIT no reconoce la "forma" como variable.** Buchheit &
   Laursen (2013, *Sports Med*, revisión en 2 partes — Parte I: 43(5):313-338; Parte II:
   43(10):927-954 — la referencia más citada del campo para diseño de intervalos) describe el
   diseño mediante **9 variables paramétricas** (intensidad/duración de trabajo, intensidad/
   duración de descanso, modalidad, nº repeticiones, nº series, descanso entre series) y en
   ningún punto de las dos partes aparece "patrón/forma del set" como dimensión causal distinta
   de esas 9 variables. `[evidencia — ausencia significativa, no solo falta de búsqueda]`.

2. **Pacing/negative-split: hueco de evidencia declarado por la propia revisión de referencia.**
   Skorski & Abbiss (2017, *Front Physiol* 8:102) — la revisión específica sobre manipulación del
   pacing en deportes de resistencia — afirma literalmente que desconocen estudios que hayan
   entrenado deliberada y sistemáticamente el perfil de pacing de un atleta. No discute el
   negative-split como método de entreno ni su transferencia a competición. En natación, lo único
   que existe es **descriptivo** (qué patrón usan los mejores nadadores históricos — Hołub,
   Prajzner & Stanula 2023, *IJERPH* 20(6):4809, n=60, confirma el patrón parabólico
   rápido-lento-rápido en 1500 m), no si **entrenarlo mejora el rendimiento**. `[evidencia — hueco
   explícito]`.

3. **La práctica de entrenadores de élite mundial NO trata la forma como ventaja fisiológica.**
   Tønnessen, Sandbakk, Bucher Sandbakk, Seiler & Haugen (2024, *Sports Med* 54(11):2935-2953) —
   revisión de prácticas de entrenadores noruegos de nivel mundial — menciona el set "roto" en
   natación como **estrategia logística** (permite ejecutar el volumen), no como ventaja
   demostrada frente al recto, y no compara la complejidad por nivel del atleta. `[evidencia]`.

**Estudios que SÍ existen pero responden a una pregunta DISTINTA** (comparan continuo vs.
fraccionado, no forma-vs-forma dentro de lo ya fraccionado):

- Nikitakis et al. (2019, *Sports* 7(1):25 — ya citado en `umbral-natacion-z4.md`): 10×200 m
  intermitente a velocidad crítica iguala el MLSS real; el continuo de 30 min NO es sostenible en
  4/10 niños y 3/10 adolescentes. n=20, población juvenil, `[evidencia, certeza baja-moderada]`.
- Beidaris & Platanou (2025, *Scientific Journal of Sport and Performance* 4(2):257-267): 200 m
  continuo vs. 4×50 m roto (5/10/20 s). Con descansos de 20 s, el roto logró mayor velocidad
  **sin diferencia fisiológica** medida. n=12, juvenil, agudo. `[evidencia, certeza baja — nota:
  metadatos de esta cita verificados solo vía página de buscador, no fetch directo del editor;
  trátese con un grado menos de confianza]`.
- Ksoll, Mühlberger & Stöcker (2021, *Metabolites* 11(11):790): bloques de 30 s producen MENOS
  lactato final (4,2 vs 6,2 mmol/L) que bloques de 3 min con trabajo total igualado. n=24
  recreativos, `[evidencia, certeza moderada, solo agudo]`.
- Rønnestad et al. (2020, *Scand J Med Sci Sports* 30(5):849-857): intervalos CORTOS (13×30/15s)
  superan a LARGOS (5min/2.5min) en potencia pico (+3,7 % vs -0,3 %) y test de 20 min (+4,7 % vs
  -1,4 %, p<0,01), trabajo igualado, n=18 ciclistas ÉLITE, 3 semanas. `[evidencia, certeza
  moderada]`. **Importante**: esto es sobre la DURACIÓN del intervalo (corto/largo), un eje
  distinto de la FORMA/complejidad del set que pregunta este brief.

### 2.3 El matiz que sí tiene respaldo: fraccionar un continuo largo (no "roto > recto")

Es fácil confundir estos dos hallazgos, así que se hace explícito: los estudios de §2.2
(Nikitakis, Beidaris & Platanou, Ksoll) comparan **UN TRAMO CONTINUO LARGO** contra **trabajo YA
fraccionado en repeticiones con descanso**. Un set **recto** (`Nx100 r=15"`) **ya es** trabajo
fraccionado — está del mismo lado de esa comparación que un roto, una pirámide o un compuesto.
Esta evidencia respalda **tener repeticiones con descanso en vez de un tirón único** (ya
codificado en la doctrina como el tope de continuo ≤800 m en Z4+, `capContinuousUmbral`), **no**
respalda que roto/pirámide/compuesto sean superiores a recto entre sí. Es una distinción
conceptual importante para no sobre-extender la evidencia: la doctrina actual YA captura
correctamente lo único que la evidencia real dice sobre fraccionamiento.

### 2.4 Síntesis honesta

La complejidad estructural del *main* (recto vs. roto vs. pirámide vs. compuesto vs.
progresivo), a día de hoy y con una búsqueda razonablemente exhaustiva, es:

- **NO un marcador de validez fisiológica** con respaldo de estudio — no hay ECA ni comparación
  controlada que la aísle. `[evidencia — ausencia confirmada por 3 fuentes independientes]`.
- **SÍ una herramienta de oficio/ejecución** con justificación indirecta razonable: fraccionar
  permite sostener mejor un ritmo objetivo o ejecutar un volumen dado con más fidelidad (extensión
  razonable de §2.3, pero OJO: eso ya lo cubre el tope de continuo, no exige roto/pirámide
  específicamente).
- **Posiblemente relevante para adherencia/motivación**, pero con una salvedad importante — ver
  §2.5 y el hueco confirmado sobre monotonía.
- **Relevante para práctica de pacing en sí misma** (como habilidad a entrenar) — pero sin
  evidencia de que la práctica en entreno transfiera a competición (Skorski & Abbiss 2017).

### 2.5 ¿Es entonces pura preferencia? — el hueco de la variedad/monotonía

Se investigó explícitamente si la variedad de FORMATO tiene respaldo indirecto vía dos marcos
relacionados: monotonía de entrenamiento (riesgo de sobreentrenamiento/enfermedad) y adherencia/
motivación (self-determination theory). Resultado, con el mismo nivel de honestidad:

- **Índice de monotonía de Foster (1998, *Med Sci Sports Exerc* 30(7):1164-1168)**: monotonía =
  carga media diaria ÷ desviación estándar de la carga diaria; strain = carga semanal × monotonía.
  n=25 atletas, observacional. Enfermedad asociada a cruzar umbrales individuales, "sobre todo
  relacionados con el strain". `[evidencia, certeza BAJA]` — **una revisión sistemática
  independiente de 68 estudios longitudinales (Jones, Griffiths & Mellalieu 2017, *Sports Med*
  47(5):943-974) no encontró NINGÚN OTRO estudio que replicara la asociación** entre monotonía/
  strain y lesión/enfermedad. El hallazgo original no está replicado de forma independiente.
- **Variedad y adherencia (self-determination theory)**: Sylvester, Standage et al. (2014, *J
  Sport Exerc Psychol* 36(5):516-527, n=363, prospectivo) y (2016, *J Behav Med* 39(2):214-224,
  ECA n=121) muestran que la variedad PERCIBIDA predice motivación autónoma y adherencia.
  `[evidencia, certeza MODERADA]` — pero en **población general inactiva**, no en atletas de
  resistencia/triatlón, y prácticamente toda la línea depende de un único grupo de investigación
  (Sylvester/Standage/Beauchamp) sin réplica de otros laboratorios.
- **PUNTO CRÍTICO, confirmado explícitamente**: ambas líneas (monotonía y adherencia/SDT) miden
  variedad **INTER-sesión / semanal** (¿varías el tipo de sesión día a día?), **NO** variedad
  **INTRA-sesión** (¿varías la forma del set dentro de una misma sesión?). Afonso, Nakamura et al.
  (2021, *Front Sports Act Living* 3:661200) lo dice explícitamente sobre el índice de Foster: "no
  refleja la diversidad de los CONTENIDOS de entrenamiento" — mide variabilidad de carga día a
  día, no arquitectura interna de la sesión. **No se encontró ninguna literatura que respalde
  científicamente la variedad de formato DENTRO de una sola sesión.** `[evidencia — hueco
  confirmado tras búsqueda dirigida]`.

**Conclusión para la rúbrica**: cualquier peso que se dé a "variedad de forma del *main*" debe
aplicarse **entre sesiones sucesivas** (no clonar el mismo *main* sesión tras sesión — eso sí
tiene apoyo indirecto vía adherencia, aunque extrapolado de población general), y con **peso
bajo**, nunca como marcador de validez fisiológica de UNA sesión aislada.

---

## 3. Diseño de descansos por tipo de set / sistema energético

La doctrina Z4 (umbral) ya está bien fundamentada (`umbral-natacion-z4.md` §4-5: 10-25" en
100-400m, densidad 4:1-6:1, escalando con la distancia — Nikitakis 2019, Dekerle 2005, Toubekis
2013). Este brief **generaliza el mismo principio a las demás zonas**, hueco que no estaba
cubierto:

### 3.1 Tabla consolidada (mapeo de zona del motor → sistema energético → descanso)

| Zona (motor) | Sistema / función | Descanso típico | Densidad aprox. | Certeza | Fuente |
|---|---|---|---|---|---|
| **Z1** | Recuperación activa | continuo 15-25 min | — | Alta (dirección) | Baldari 2005, Lomax 2012 (ya en `z1-base-clasificacion.md`) |
| **Z2** | Base aeróbica | continuo largo / reps largas, descanso mínimo | alta | Alta (dirección) | `z1-base-clasificacion.md` (prescrito por volumen, no por descanso) |
| **Z3** | Tempo / "zona gris" | 10-20", piso DURO 10" | 4:1-7:1 | **Baja-moderada — cerrado 2026-08-11** | Maglischo 2012 "Training Zones Revisited" (En-1); ver `umbral-natacion-z4.md` §5 para el desarrollo completo, incluida la discrepancia código (`ZONE_REST_MULTIPLIER.Z3`=1.0) vs. histórico del coach (0.67 medido) |
| **Z4** | Umbral (≈VT2/MLSS) | 10-25" (100-400m) · 40-45" (600m) | 4:1 a 6:1 | Alta | Nikitakis 2019, Dekerle 2005, Toubekis 2013 (doctrina ya vigente) |
| **Z5-Z6** | VO2max / sobre-umbral | **largos** (≥1-2min esfuerzo): pasivo si descanso <2-3min, activo ≥3-4min submáx si más largo · **cortos** (15-30s esfuerzo): pasivo ≤15-20s (no habituados) o activo ≥20s (~70% vVO2max) | ~1:1 a 1:2 | **Moderada (NUEVO)** | Buchheit & Laursen 2013 Parte I |
| **Z7-Z8** | Velocidad / neuromuscular-glucolítico (**no «aláctico»**: ver §3.3) | **largo** — ni 3 ni 6 min bastan para resíntesis COMPLETA de PCr (~78-85% a los 3,8-6min, no 100%); si el objetivo es máxima calidad por repe, ratio 1:4 a 1:10; si el objetivo es vía glucolítica (tipo SIT ~30s all-out), descanso ≥4min | 1:4 a 1:10 | **Moderada (NUEVO, extrapolación ciclismo→natación)** | Bogdanis 1995/1996, Buchheit & Laursen 2013 Parte II |

### 3.2 Detalle Z5-Z6 (VO2max) — nuevo

Buchheit & Laursen (2013, revisión narrativa de referencia del campo, no metaanálisis — certeza
de la síntesis **baja-moderada** aunque es el estándar citado): los intervalos **largos**
(≥1-2 min de esfuerzo) alcanzan VO2max con formato 2min/2min pero **no** con 1min/1min — el
descanso necesita ser proporcional al tiempo de esfuerzo, no arbitrariamente corto. Los
intervalos **cortos** (15-30 s, 100-120 % vVO2max) usan formatos clásicos (10/10, 10/20, 15/15,
30/30); el trabajo necesita ≥10 s para elevar el VO2 de forma útil. Parte II añade el mecanismo:
mayor ratio trabajo:descanso → menor resíntesis de fosfocreatina + más lactato acumulado — es
decir, descansos más cortos en esta banda desplazan el estímulo hacia lo glucolítico/láctico, lo
cual puede ser deseado o no según el objetivo de la sesión.

### 3.3 Detalle Z7-Z8 (velocidad / vía de los fosfágenos) — nuevo, con cautela de extrapolación

> [!IMPORTANT]
> **«Aláctico» se retira de este documento, y no por matiz: está medido como falso.**
> Hasta el 2026-08-29 esta sección y la tabla de §3.1 llamaban a la banda Z7-Z8
> «anaeróbico-aláctico». **No existe ningún esfuerzo máximo aláctico, a ninguna
> duración**, porque la glucólisis no tiene retraso de activación:
>
> | medición | fuente |
> |---|---|
> | Tras **UN solo sprint de 6 s** la PCr ha caído un **57 %** y el lactato muscular está en **28,6 mmol/kg** de peso seco — el reparto ya es mitad y mitad | **Gaitanos et al. (1993)**, *J Appl Physiol* 75(2):712-719, n=8, **biopsia** |
> | La fosforilasa de glucógeno pasa del **12 % en reposo al 47 % dentro de los primeros 6 s** | **Parolin et al. (1999)**, *Am J Physiol* 277(5):E890-900, n=6, biopsias a 6/15/30 s |
> | Lactato muscular **36 mmol/kg** a los 10 s | **Jacobs et al. (1983)**, *J Appl Physiol* 55(2):365-367, n=22 |
> | «Glycolysis began within 5 s after initiation of contraction» | **Hultman & Sjöholm (1983)**, *J Physiol* 345:525-532, n=9 |
>
> Y la crítica al término está publicada y revisada por pares: **Chamari K & Padulo J
> (2015)**, *Sports Med Open* 1:9, sostienen que en vez de «anaerobic a-lactic pathway»
> debe decirse **«phosphagens pathway»**, y que llamar a estos esfuerzos «anaerobic
> a-lactic exercises» es incorrecto.
>
> **La sustitución, no el borrado.** Lo que la banda Z7-Z8 nombra de verdad es la
> **vía de los fosfágenos como vía DOMINANTE al principio del esfuerzo**, nunca
> exclusiva, y con la glucólisis corriendo desde el primer segundo. En términos
> de rendimiento la Z7 es **neuromuscular por debajo del corte de pieza y
> glucolítica por encima** (la decisión del entrenador del 2026-08-29; el corte
> medido está en `lib/workouts/repertorio-de-descanso.ts`, `CORTE_DE_PIEZA_S`).
> **«El sistema aláctico dura 10-12 segundos» no tiene ninguna fuente primaria:
> sólo divulgación.** Si alguien vuelve a escribir «aláctico» aquí, esta caja es
> el motivo por el que no.

Bogdanis et al. (1995, *J Physiol* 482(Pt2):467-480, n=14; 1996, *J Appl Physiol* 80(3):876-884,
n=8) — **en ciclismo, no natación; extrapolación indirecta** — miden la cinética de resíntesis de
fosfocreatina (PCr) tras un esfuerzo máximo de 30 s: semivida ≈56,6 s; a 1,5 min solo 65 %
recuperado; **a 6 min, todavía solo 85,5 %** (no completo); a 3,8 min, 78,7 %. `[evidencia,
certeza moderada, cross-modalidad]`. Implicación práctica: la regla de coaching "3-5 min =
recuperación casi completa" es optimista. Para series donde se busca **máxima calidad en CADA
repetición** —es decir, donde interesa que la PCr esté lo más repuesta posible al arrancar la
siguiente— y no solo terminar el volumen, ratios trabajo:descanso muy bajos (1:4 a 1:10) están
mejor fundamentados que formatos densos. Si el objetivo es trabajo
glucolítico deliberado (tipo *sprint interval training*, ~30s all-out), Buchheit & Laursen Parte
II señala que se necesita descanso ≥4 min para maximizar esa vía — un descanso corto en este
contexto **limita** deliberadamente la reposición de fosfágenos entre repeticiones, lo cual puede
ser el objetivo correcto según lo que se busque entrenar.

---

## 4. Especificidad para TRIATLETA (no nadador de élite)

### 4.1 Transferencia limitada entre disciplinas

Millet et al. (2002, *Int J Sports Med* 23(1):55-63, n=4 élite, seguimiento 40 semanas): a
diferencia de ciclismo↔carrera (que sí transfieren entre sí), la **natación no transfiere** con
las otras dos disciplinas. `[evidencia, certeza baja — n muy pequeño, pero es la referencia más
citada en este punto]`. Esto refuerza que la natación necesita su propio estímulo dedicado — no
basta con "estar en forma" por bici/carrera — coherente con la doctrina ya vigente de
`reparto-intensidad-por-disciplina.md` (natación tolera más frecuencia porque su cuello de
botella es técnico, no de recuperación muscular).

### 4.2 Perfil técnico distinto → más foco técnico, no sesiones "simplificadas" por decreto

Assíria-Costa et al. (2025, *J Funct Morphol Kinesiol* 11(1):10, n=18: 10 nadadores + 8
triatletas, transversal): los triatletas nadan más lento (1,38 vs 1,75 m/s), con menor fuerza/
potencia propulsiva y más arrastre pasivo que nadadores especializados. `[evidencia, certeza
moderada, n pequeño]`. Los propios autores concluyen que los triatletas necesitan intervención
técnica centrada en **reducir el arrastre y ganar potencia propulsiva** — es decir, el hallazgo
apoya **más** trabajo técnico dedicado, no sesiones deliberadamente "menos técnicas" o más
simples solo por ser triatleta.

**No se encontró ningún ensayo controlado** que testee directamente "sesiones más simples para
triatletas" — es consenso de coaching (blogs TrainingPeaks/MySwimPro), no evidencia
peer-reviewed. `[heuristica — no confundir con hallazgo]`. Lo que SÍ está bien documentado es la
diferencia de contexto: volumen semanal mucho menor que un nadador de club/élite, y un solo
estilo dominante (crol) frente al repertorio completo de un nadador (4 estilos + virajes +
salidas) — esto ya está reflejado correctamente en la doctrina actual (`warmupGuidanceForLevel`
trata N1-3 como "corto y simple", lo cual es razonable como ingeniería conservadora para el
triatleta de bajo nivel de nado, pero su justificación correcta es **nivel de nado bajo**, no
"por ser triatleta" en sí — un triatleta N9 de nado fuerte no necesita sesiones simplificadas).

### 4.3 Material (palas/pull-buoy) y riesgo de lesión de hombro

La doctrina actual (`umbral-natacion-z4.md` §3) desaconseja palas/aletas en el *main* de umbral
"porque desvirtúan el ritmo CSS **y, en fatiga, riesgo de hombro**". La segunda parte de esa
razón necesita matizarse:

- **El predictor real y bien documentado de dolor de hombro es el VOLUMEN, no el material.**
  Heinlein & Cosgarea (2010, *Sports Health* 2(6):519-525, revisión): prevalencia 27-91 % según
  cohorte, ligada a volumen (60.000-80.000 m/semana, ~30.000 rotaciones de hombro/semana) — **no
  menciona palas**. Sein et al. (2010, *Br J Sports Med* 44(2):105-113, n=80, 13-25 años): 91 %
  con dolor, tendinopatía de supraespinoso en 69 % de los 52 con RM, correlacionada con volumen,
  no con material. Feijen et al. (2020, *J Athl Train* 55(1):32-41, revisión sistemática, 12
  estudios, N=1460): volumen asociado a dolor en adolescentes (nivel de evidencia II) — tampoco
  menciona palas/pull-buoy. `[evidencia, certeza baja-moderada, consistente en 3 fuentes]`.
- **Las palas SÍ aumentan la fuerza pico en la mano** (Gourgoulis et al. 2008, *J Biomech*
  41(1):208-215, n=8; Barbosa et al. 2013, *J Sports Sci* 31(9):1015-1023, n=14) — bien replicado
  en biomecánica — pero **ninguno de los dos mide lesión o estrés articular de hombro
  directamente**. `[evidencia, certeza moderada-alta SOLO para "más fuerza en mano", no para la
  cadena causal hasta lesión]`.
- **Conclusión honesta**: "palas/pull-buoy → lesión de hombro" es consenso de coaching con
  plausibilidad biomecánica indirecta (más fuerza de mano podría trasladarse a más carga
  proximal), **sin ningún estudio prospectivo que confirme esa cadena causal completa**. Certeza
  **muy baja** para el vínculo causal directo material→lesión; certeza **moderada-alta** solo
  para el paso intermedio "las palas aumentan la fuerza de la mano". Para la rúbrica: seguir
  desaconsejando palas/aletas en el *main* de alta intensidad es razonable por el argumento del
  ritmo (CSS, sí bien fundamentado) más que por el de lesión (débilmente fundamentado) — hay que
  re-etiquetar el rationale para no sobre-vender la parte de lesión como si fuera tan sólida como
  la parte del ritmo.

---

## 5. Consenso vs controversia

**Consenso bien respaldado:**
- El calentamiento debe progresar hacia la zona del *main* y la transición pasiva no debe
  alargarse en exceso (McGowan 2015, Zochowski 2007, Cuenca-Fernández 2022).
- La vuelta a la calma acelera el aclaramiento de lactato (mecanismo real, Van Hooren & Peake
  2018) aunque su beneficio de recuperación/rendimiento esté sobre-vendido en la cultura de
  coaching general.
- El descanso debe escalar con la zona/sistema energético — más corto en umbral, mucho más largo
  en velocidad pura (Buchheit & Laursen 2013, Bogdanis 1995/1996, y la doctrina Z4 ya vigente).
- El triatleta tiene un perfil técnico de nado distinto al nadador especializado y se beneficia
  de más trabajo técnico, no de sesiones simplificadas por decreto (Assíria-Costa 2025).

**Controversia / huecos genuinos (no zanjados por la literatura):**
- **La complejidad estructural del *main* como marcador de calidad fisiológica — NO hay evidencia
  que la respalde**, pese a ser una intuición extendida de coaching (incluida la nuestra en
  `openswim-inspiracion.md` §4.5, que este brief recomienda templar — ver §7.6).
- **La monotonía como predictor de sobreentrenamiento/lesión** tiene un hallazgo original (Foster
  1998) sin réplica independiente en 68 estudios revisados sistemáticamente — tratar con cautela,
  no como ley.
- **El entrenamiento deliberado del pacing/negative-split** carece de estudios de intervención que
  midan transferencia a competición — la propia revisión de referencia (Skorski & Abbiss 2017) lo
  declara así.

---

## 6. Huecos y cautelas

- **Casi toda la evidencia específica de natación es de muestra pequeña y aguda** (n=10-24,
  frecuentemente población juvenil/adolescente — Nikitakis, Beidaris & Platanou, Zochowski,
  Neiva, Hinzpeter). No hay estudios longitudinales de adaptación al entrenamiento en adultos/
  triatletas para la pregunta de complejidad estructural.
- **Extrapolaciones cross-modalidad marcadas explícitamente**: Bogdanis (PCr) es en ciclismo, no
  natación — se aplica por analogía fisiológica razonable, no por medición directa en agua.
- **Citas con verificación parcial, marcadas explícitamente en el texto**: los números internos
  de McGowan et al. 2015 (decay a 20/30 min) se triangularon vía abstract + fuentes secundarias,
  no vía texto completo (paywall); Beidaris & Platanou (2025) se verificó vía página de buscador,
  no fetch directo del editor; Faghy, Lomax & Brown (2019) solo se confirmó el diseño/población,
  no los resultados cuantitativos (paywall).
- **Foster (1998)**: no se pudo confirmar de primera mano el deporte de la muestra ni un tamaño de
  efecto agregado — las cifras "monotonía >2.0" o "77-89 %" que circulan en fuentes derivadas NO
  están verificadas contra el texto completo.
- **Z3 (tempo/"zona gris") — CERRADO 2026-08-11** (era el hueco anotado aquí; ya no es cierto que
  no haya fuente). Memoria `research/descanso-por-zonas-y-salida-en-nado` + `umbral-natacion-
  z4.md` §5 anclan Z3 en Maglischo 2012 (zona En-1: 10-30", operativo 10-20", piso 10") y en dos
  estudios controlados de natación (Toubekis 2011, Funai 2025) que muestran que el nado se
  prescribe por RATIO trabajo:descanso, no por salida fija — certeza baja-moderada (doctrina de
  entrenador + 2 estudios, no un RCT dedicado a Z3), pero ya no es un hueco sin ninguna fuente.

**Qué búsquedas adicionales subirían la confianza:**
- Acceso a texto completo de McGowan et al. (2015) y Faghy, Lomax & Brown (2019) (ambos
  paywalled).
- Un estudio de intervención longitudinal (no agudo) que compare directamente formas de *main*
  (recto vs. roto vs. pirámide) a volumen/intensidad/densidad igualados, en adultos — no existe
  hoy, sería la pieza que más cambiaría la certeza de §2.
- Verificación de la muestra/deporte original de Foster (1998) contra el texto completo (de
  pago).
- Estudios de entrenamiento deliberado de pacing en natación con medición de transferencia a
  competición (el hueco que la propia Skorski & Abbiss 2017 señala).

---

## 7. RÚBRICA DE VALIDEZ/COMPLEJIDAD PROPUESTA

### 7.1 Principio: dos ejes de peso MUY distinto

Igual que el proyecto ya separa **estructura de periodización** (eje 1) de **contenido del
entreno** (eje 2, `docs/_archivo/specs/motor-mejora-continua/rubrica.md`), dentro del contenido de UNA
sesión hay que separar:

- **Eje A — VALIDEZ ESTRUCTURAL** (certeza alta-moderada, §1 y §3): debe pesar fuerte y puede
  bloquear/penalizar con severidad.
- **Eje B — RIQUEZA/COMPLEJIDAD** (certeza baja/muy baja o hueco confirmado, §2): debe pesar
  **poco**, funcionar como bonus suave, y **nunca bloquear** ni penalizar duro. Esta es la
  corrección más importante que aporta este brief frente a la intuición previa del proyecto.

### 7.2 Eje A — Validez estructural (peso alto)

| # | Criterio | Umbral sugerido | Severidad si falla | Certeza | Ya implementado |
|---|---|---|---|---|---|
| A1 | Calentamiento presente y proporcional (ni ausente ni excesivo) | 15-25 % del volumen según nivel (piso Y techo) | P1 | Alta (piso) / Moderada (techo, nuevo) | Piso sí (`warmupGuidanceForLevel`); techo NO — proponer añadirlo |
| A2 | Priming/pre-serie toca la zona del *main* antes de Z4+, sin hueco pasivo largo | reps explícitas que alcancen la zona; transición ≤10-15 min | P1 | Alta | Parcial (P1-2 de `veredicto-lote-z4.md` ya lo exige; falta el límite de transición) |
| A3 | Vuelta a la calma proporcional tras alta intensidad | ≥300-400 m Z1 tras Z4+ | P1 | Moderada (aclaramiento) — NO vender como "recuperación" | Sí (`cooldownRequirementForZone`) — matizar el rationale |
| A4 | Zona del *main* = zona declarada | volumen real >0 en la zona pedida | P0/P1 | Alta | Sí (`zoneVolume` check) |
| A5 | Volumen del *main* dentro del rango del nivel | ±20 % de `defaultVolumeForLevel` | P1 | Moderada (ingeniería calibrada) | Sí (`volumeRangeForLevel`) |
| A6 | Descanso coherente con la zona/sistema energético del *main* | ver tabla §3.1 (Z4 ya codificado; Z5-Z8 nuevo) | P1/P2 | Alta (Z4) / Moderada (Z5-Z8, nuevo) | Solo Z4; proponer extender a Z5-Z8 |
| A7 | Tope de continuo en zonas altas | ≤800 m continuo en Z4+ | P1 | Alta | Sí (`capContinuousUmbral`) |
| A8 | No apilar un segundo esfuerzo duro sin transición | orden build, no disperso | P2 | Baja (`heuristica` razonada, §1.4) | No |

### 7.3 Eje B — Riqueza/complejidad (peso bajo, nunca bloqueante)

| # | Criterio | Cómo puntuarlo | Severidad máxima | Certeza |
|---|---|---|---|---|
| B1 | Forma del *main* (recto/roto/pirámide/compuesto/progresivo) | Bonus si hay variedad de forma **entre sesiones** recientes del mismo nivel/zona; **NUNCA penalizar un recto por sí solo** | **P2 como máximo**, nunca P0/P1 | Muy baja / no encontrado — ver §2.2 |
| B2 | Fraccionamiento de continuos largos | Ya cubierto por A7 (tope de continuo); no exigir roto/pirámide MÁS ALLÁ de ese tope | — | Alta, pero ya capturado en Eje A |
| B3 | Progresión/negative-split cuando el objetivo lo pide | Exigir SOLO si `objective_code = desarrollo_progresion` (ya así en `objectiveMainGuidance`) — no generalizar a todos los niveles altos | P2 | Baja para "mejora el pacing de competición"; la exigencia real viene de la LÓGICA del objetivo, no de esa transferencia — re-etiquetar el rationale |
| B4 | Variedad de estilo/material/modo | Ya cubierto por la dimensión `variedad` existente — puede extenderse a "forma" con el MISMO peso, no más | P2 | Moderada solo para adherencia general (SDT), extrapolada de población no-atleta |

### 7.4 Cómo puntuar (algoritmo sugerido)

1. **El Eje A determina si la sesión es válida.** Cualquier P0 de A4 bloquea (ya así en
   `runExpertChecks`). Los P1 de A1-A3/A6-A7 degradan la nota pero no bloquean, igual que hoy.
2. **El Eje B es un modificador pequeño, no un gate.** Sugerencia concreta: si se añade
   `complejidad_estructural` como dimensión (6ª, ya propuesta en `openswim-inspiracion.md` §4.5),
   su rango de penalización real debería ser **muy estrecho** (p.ej. máximo ±1 punto sobre 10,
   frente a los ±3-4 que sí se justifican en dimensiones del Eje A como `progresion_intensidad` o
   `realismo`) — precisamente porque la certeza de la evidencia es muy baja/nula.
3. **Nunca usar B1 para penalizar un *main* recto en un nivel alto por sí solo.** Es la corrección
   explícita de este brief — ver §7.6.
4. **Toda cita de evidencia en el rationale del juez debe venir de este documento o de
   `umbral-natacion-z4.md`** (ampliar el `EVIDENCE_ALLOW_LIST` de `expert-review-rubric.ts` con
   los autores nuevos citados aquí que se quieran usar como `[evidencia]`: Van Hooren, McGowan,
   Zochowski, Neiva, Cuenca-Fernández, Buchheit, Laursen, Bogdanis — es una sugerencia de este
   brief, no un cambio de código que yo haya aplicado).

### 7.5 Checklist operativo para el juez (listo para aplicar sesión a sesión)

```
[ ] A1  ¿Calentamiento entre 15-25% del volumen (ni ausente ni >25-30%)?
[ ] A2  ¿Hay priming que TOCA la zona del main antes de un Z4+? ¿Sin hueco pasivo largo?
[ ] A3  ¿Vuelta a la calma >=300-400m Z1 si el main fue Z4+? (razón: aclarar lactato, NO "recuperación")
[ ] A4  ¿El volumen real en la zona declarada es >0?
[ ] A5  ¿El volumen total está en el rango del nivel (+-20%)?
[ ] A6  ¿El descanso del main es coherente con su zona (tabla §3.1)?
[ ] A7  ¿Ningún tramo continuo en Z4+ supera 800m?
[ ] A8  Si hay 2+ bloques de calidad, ¿van en orden build, no disperso?
--- hasta aquí: VALIDEZ. Cualquier fallo aquí es lo que de verdad baja la nota. ---
[ ] B1  ¿La forma del main tiene sentido para el objetivo (progresión->construye; mantenimiento->varía)?
        NO marcar como problema un main recto en N7-N10 "porque podría ser más complejo".
[ ] B3  Si objective_code=desarrollo_progresion, ¿la serie construye de verdad?
[ ] B4  ¿Hay variedad de estilo/material/forma respecto a sesiones recientes del mismo hueco?
--- Eje B: bonus/nit, nunca el motivo principal de una nota baja. ---
```

### 7.6 Corrección explícita a `docs/specs/entrenos-complejos/openswim-inspiracion.md` §4.5

Ese documento propone tentativamente: *"un hard-check... que penalice un main de N7+ que sea
puramente `Nx D` recto"*. Con la evidencia reunida en este brief, **se recomienda NO implementar
esa regla tal cual**. Motivo: §2.2 confirma con 3 fuentes independientes que no hay respaldo para
que la complejidad estructural sea mejor per se en niveles altos — de hecho, ningún estudio
compara siquiera si el nivel del atleta modula ese beneficio (hueco explícito). Penalizar por
NIVEL sería inventar una relación causal que la búsqueda no encontró. **Alternativa recomendada**:
atar cualquier exigencia de forma al **objetivo** (`desarrollo_progresion` ya exige progresión por
lógica de diseño del objetivo, no por evidencia de pacing) y a la **variedad entre sesiones**
(B4, con el respaldo indirecto — aunque extrapolado — de adherencia/SDT), nunca al nivel del
atleta en solitario.

---

## 8. Referencias

**Calentamiento y activación:**
- McGowan CJ, Pyne DB, Thompson KG, Rattray B (2015). Warm-Up Strategies for Sport and Exercise:
  Mechanisms and Applications. *Sports Med* 45(11):1523-1546. DOI: 10.1007/s40279-015-0376-x
- Neiva HP, Marques MC, Barbosa TM, Izquierdo M, Marinho DA (2015). Warm-up for sprint swimming:
  race-pace or aerobic timing? *J Strength Cond Res*. DOI: 10.1519/JSC.0000000000001141
- Neiva HP, Marques MC, Fernandes RJ, Viana JL, Barbosa TM, Marinho DA (2017). Does warm-up
  affect the 50 m crawl start performance? *J Strength Cond Res*. DOI: 10.1519/JSC.0000000000001701
- Zochowski T, Johnson E, Sleivert GG (2007). Effects of Varying Post-Warm-up Recovery Time on
  200-m Time-Trial Swim Performance. *Int J Sports Physiol Perform* 2(2):201-211.
  DOI: 10.1123/ijspp.2.2.201
- Czelusniak O, Favreau E, Ives SJ (2021). Warm-Up Practices and Effects on Swimming Performance:
  A Systematic Review. *J Funct Morphol Kinesiol* 6(4):85. DOI: 10.3390/jfmk6040085
- Cuenca-Fernández F, et al. (2022). Warm-Up Practice in Swimming: A Scoping Review. *Sports Med
  Open* 8:65. DOI: 10.1186/s40798-022-00514-y
- Hancock AP, Sparks KE, Kullman EL (2015). Postactivation Potentiation Enhances Swim Performance
  in Collegiate Swimmers. *J Strength Cond Res* 29(4):912-917. DOI: 10.1519/JSC.0000000000000744
- Kilduff LP, et al. (2011). Effect of postactivation potentiation on swimming starts. *J
  Strength Cond Res*. DOI: 10.1519/JSC.0b013e318201bf7a

**Vuelta a la calma / aclaramiento de lactato:**
- Van Hooren B, Peake JM (2018). Do We Need a Cool-Down After Exercise? A Narrative Review.
  *Sports Med* 48(7):1575-1595. DOI: 10.1007/s40279-018-0916-2 (texto completo: PMC5999142)
- Hinzpeter J, et al. (2014). Active vs passive recovery in youth swimmers. *Sports Health*.
  DOI: 10.1177/1941738113500769
- McMaster WC, Stoddard T, Duncan W (1989). Enhancement of blood lactate clearance following
  maximal swimming. *Am J Sports Med* 17(4):472-477. PMID: 2782530
- Faghy MA, Lomax M, Brown PI (2019). Active vs. passive recovery protocols in junior
  international swimmers. *J Sports Med Phys Fitness* 59(9):1487-1491.
  DOI: 10.23736/S0022-4707.18.09228-9 *(diseño/población confirmados; resultados cuantitativos NO
  verificados, paywall)*
- Baldari C, et al. (2005). Blood lactate removal during recovery in triathletes. *J Sports Med
  Phys Fitness* 45(4):460-466. PMID: 16446676 (ya citado en `z1-base-clasificacion.md`)
- Lomax M (2012). Effect of three recovery protocols on blood lactate clearance after race-paced
  swimming. *J Strength Cond Res* 26(10):2771-2776. DOI: 10.1519/JSC.0b013e318241ded7 (ya citado
  en `z1-base-clasificacion.md`)

**Complejidad estructural, fraccionamiento y pacing:**
- Buchheit M, Laursen PB (2013). High-Intensity Interval Training, Solutions to the Programming
  Puzzle. Part I: Cardiopulmonary Emphasis. *Sports Med* 43(5):313-338.
  DOI: 10.1007/s40279-013-0029-x
- Buchheit M, Laursen PB (2013). High-Intensity Interval Training, Solutions to the Programming
  Puzzle. Part II: Anaerobic Energy, Neuromuscular Load and Practical Applications. *Sports Med*
  43(10):927-954. DOI: 10.1007/s40279-013-0066-5
- Nikitakis IS, Paradisis GP, Bogdanis GC, Toubekis AG (2019). Physiological Responses of
  Continuous and Intermittent Swimming at Critical Speed and MLSS. *Sports* 7(1):25.
  DOI: 10.3390/sports7010025 (ya citado en `umbral-natacion-z4.md`)
- Beidaris N, Platanou T (2025). High intensity intermittent vs race pace 200-m swimming.
  *Scientific Journal of Sport and Performance* 4(2):257-267. DOI: 10.55860/TNRL8814 *(certeza
  reducida — metadatos verificados solo vía buscador, no fetch directo del editor)*
- Ksoll KSH, Mühlberger A, Stöcker F (2021). Central and Peripheral Oxygen Distribution in Two
  Different Modes of Interval Training. *Metabolites* 11(11):790. DOI: 10.3390/metabo11110790
- Skorski S, Abbiss CR (2017). The Manipulation of Pace within Endurance Sport. *Front Physiol*
  8:102. DOI: 10.3389/fphys.2017.00102
- Mauger AR, Sculthorpe N (2012). A new VO2max protocol allowing self-pacing in maximal
  incremental exercise. *Br J Sports Med* 46(1):59-63. DOI: 10.1136/bjsports-2011-090006
- Hołub M, Prajzner A, Stanula A (2023). Pacing Strategy Models in 1500 m Freestyle Swimming.
  *Int J Environ Res Public Health* 20(6):4809. DOI: 10.3390/ijerph20064809
- Rønnestad BR, et al. (2020). Superior performance improvements in elite cyclists following
  short-interval vs effort-matched long-interval training. *Scand J Med Sci Sports* 30(5):849-857.
  DOI: 10.1111/sms.13627
- Tønnessen E, Sandbakk Ø, Bucher Sandbakk S, Seiler S, Haugen T (2024). Training Session Models
  in Endurance Sports: A Norwegian Perspective. *Sports Med* 54(11):2935-2953.
  DOI: 10.1007/s40279-024-02067-4

**Monotonía y variedad/adherencia:**
- Foster C (1998). Monitoring training in athletes with reference to overtraining syndrome. *Med
  Sci Sports Exerc* 30(7):1164-1168. DOI: 10.1097/00005768-199807000-00023
- Putlur P, Foster C, et al. (2004). Alteration of Immune Function in Women Collegiate Soccer
  Players. *J Sports Sci Med* 3(4):234-243.
- Jones CM, Griffiths PC, Mellalieu SD (2017). Training Load and Fatigue Marker Associations with
  Injury and Illness: A Systematic Review. *Sports Med* 47(5):943-974.
  DOI: 10.1007/s40279-016-0619-5
- Afonso J, Nakamura FY, et al. (2021). A Novel Approach to Training Monotony and Acute-Chronic
  Workload Index. *Front Sports Act Living* 3:661200. DOI: 10.3389/fspor.2021.661200
- Sylvester BD, Standage M, Ark TK, Sweet SN, Crocker PR, Zumbo BD, Beauchamp MR (2014). Is
  variety a spice of (an active) life? *J Sport Exerc Psychol* 36(5):516-527.
  DOI: 10.1123/jsep.2014-0102
- Sylvester BD, Standage M, McEwan D, et al. (2016). Variety support and exercise adherence
  behavior. *J Behav Med* 39(2):214-224. DOI: 10.1007/s10865-015-9688-4
- Teixeira PJ, Carraça EV, Markland D, Silva MN, Ryan RM (2012). Exercise, physical activity, and
  self-determination theory: a systematic review. *Int J Behav Nutr Phys Act* 9:78.
  DOI: 10.1186/1479-5868-9-78

**Descansos por sistema energético:**
- Bogdanis GC, Nevill ME, Boobis LH, Lakomy HK, Nevill AM (1995). Recovery of power output and
  muscle metabolites following 30 s of maximal sprint cycling. *J Physiol* 482(Pt2):467-480.
  DOI: 10.1113/jphysiol.1995.sp020533
- Bogdanis GC, Nevill ME, Boobis LH, Lakomy HK (1996). Contribution of phosphocreatine and
  aerobic metabolism to energy supply during repeated sprint exercise. *J Appl Physiol*
  80(3):876-884. DOI: 10.1152/jappl.1996.80.3.876

**Por qué «aláctico» se retira (§3.3):**
- Gaitanos GC, Williams C, Boobis LH, Brooks S (1993). Human muscle metabolism during
  intermittent maximal exercise. *J Appl Physiol* 75(2):712-719. DOI: 10.1152/jappl.1993.75.2.712
  — n=8, **biopsia**: tras UN sprint de 6 s la PCr ha caído 57 % y el lactato muscular está en
  28,6 mmol/kg de peso seco.
- Parolin ML, Chesley A, Matsos MP, Spriet LL, Jones NL, Heigenhauser GJF (1999). Regulation of
  skeletal muscle glycogen phosphorylase and PDH during maximal intermittent exercise. *Am J
  Physiol* 277(5):E890-900. DOI: 10.1152/ajpendo.1999.277.5.E890 — n=6, biopsias a 6/15/30 s:
  la fosforilasa pasa del 12 % al 47 % dentro de los primeros 6 s.
- Jacobs I, Tesch PA, Bar-Or O, Karlsson J, Dotan R (1983). Lactate in human skeletal muscle
  after 10 and 30 s of supramaximal exercise. *J Appl Physiol* 55(2):365-367.
  DOI: 10.1152/jappl.1983.55.2.365 — n=22: 36 mmol/kg a los 10 s.
- Hultman E, Sjöholm H (1983). Substrate availability. *J Physiol* 345:525-532 — n=9:
  «Glycolysis began within 5 s after initiation of contraction».
- Chamari K, Padulo J (2015). "Aerobic" and "Anaerobic" terms used in exercise physiology: a
  critical terminology reflection. *Sports Med Open* 1:9. DOI: 10.1186/s40798-015-0012-1 —
  propone **«phosphagens pathway»** en lugar de «anaerobic a-lactic pathway»; y traza la
  frontera «High Intensity Efforts» → «Endurance Intensive Efforts» en **1 min**.

**Especificidad triatleta:**
- Millet GP, Candau RB, Barbier B, Busso T, Rouillon JD, Chatard JC (2002). Modelling the
  transfers of training effects on performance in elite triathletes. *Int J Sports Med*
  23(1):55-63. DOI: 10.1055/s-2002-19276
- Assíria-Costa L, et al. (2025). Comparison of the Hydrodynamic Profile Between Competitive
  Triathletes and Swimmers. *J Funct Morphol Kinesiol* 11(1):10. DOI: 10.3390/jfmk11010010

**Lesión de hombro y material:**
- Heinlein SA, Cosgarea AJ (2010). Biomechanical Considerations in the Competitive Swimmer's
  Shoulder. *Sports Health* 2(6):519-525. DOI: 10.1177/1941738110377611
- Sein ML, Walton J, Linklater J, Appleyard R, Kirkbride B, Kuah D, Murrell GAC (2010). Shoulder
  pain in elite swimmers: primarily due to swim-volume-induced supraspinatus tendinopathy. *Br J
  Sports Med* 44(2):105-113. DOI: 10.1136/bjsm.2008.047282
- Feijen S, Tate A, Kuppens K, Claes A, Struyf F (2020). Swim-Training Volume and Shoulder Pain
  Across the Life Span of the Competitive Swimmer: A Systematic Review. *J Athl Train*
  55(1):32-41. DOI: 10.4085/1062-6050-439-18
- Gourgoulis V, Aggeloussis N, Vezos N, Kasimatis P, Antoniou P, Mavromatis G (2008). Estimation
  of hand forces and propelling efficiency with hand paddles. *J Biomech* 41(1):208-215.
  DOI: 10.1016/j.jbiomech.2007.06.032
- Barbosa AC, Castro FS, Dopsaj M, Cunha SA, Andries O Jr (2013). Acute responses of biomechanical
  parameters to different sizes of hand paddles. *J Sports Sci* 31(9):1015-1023.
  DOI: 10.1080/02640414.2012.762597

**Ya citadas en `umbral-natacion-z4.md` (reutilizadas aquí, no re-verificadas de nuevo):**
Dekerle J, et al. (2005). *Int J Sports Med* 26(7):524-530. DOI: 10.1055/s-2004-821227 · Martin
L, Whyte GP (2000). *Int J Sports Med* 21(5):366-368. DOI: 10.1055/s-2000-3786 · Toubekis AG,
Tokmakidis SP (2013). *J Strength Cond Res* 27(6):1731-1741. DOI: 10.1519/JSC.0b013e31828dde1e ·
Wakayoshi K, et al. (1993). *Eur J Appl Physiol* 66(1):90-95. DOI: 10.1007/BF00863406 ·
González-Ravé JM, et al. (2021). *IJSPP* 16(7):913-926. DOI: 10.1123/ijspp.2020-0906.

> **Nota de proceso.** Este brief lo produjo el agente `investigador-cientifico` (2026-07-17) vía
> 4 líneas de búsqueda independientes con verificación adversarial (fetch directo de
> PubMed/PMC/editor original, no solo snippets de buscador) sobre: (1) complejidad estructural y
> pacing, (2) monotonía y variedad/adherencia, (3) calentamiento y vuelta a la calma en natación,
> (4) descansos por sistema energético y especificidad triatleta. Cada cita marcada con su grado
> de verificación; ninguna fuente fue inventada.
