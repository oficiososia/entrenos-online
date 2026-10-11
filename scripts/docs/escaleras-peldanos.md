# Escaleras de Peldaños — Doctrina Fraccionado→Continuo (Eje Variación)

> **BORRADOR — pendiente de que el entrenador lo corrija.** Este documento no
> es doctrina cerrada. Es una redacción hecha a partir de sus palabras
> (2026-08-12) y de mediciones sobre su catálogo real y su histórico, no una
> regla que él haya dictado frase por frase. Donde falta su confirmación
> explícita queda marcado como **pregunta abierta** en la última sección. No
> sustituye su criterio — lo recoge para que lo corrija.
>
> **Qué cambió respecto a la versión anterior de este documento**: la versión
> previa presentaba la "Regla de Oro" (mismo volumen en todos los peldaños)
> como si fuera la única forma de progresión del catálogo. Medido en el
> catálogo real, la correlación entre nivel del atleta y volumen es **+0,95**
> — el entrenador SÍ hace progresar el volumen, sistemáticamente, solo que en
> otro eje (subir de nivel), no en éste. Esta versión no borra la regla
> anterior — la sitúa: describe uno de los dos mandos de este eje, no los dos.
>
> **Documento hermano:**
> [`progresion-de-nivel.md`](./progresion-de-nivel.md) — cubre el OTRO eje de
> progresión del catálogo (entre niveles del atleta, N1→N10). Hoy los dos ejes
> comparten el nombre "peldaño" en el habla del proyecto; ver §9 antes de leer
> cualquiera de los dos documentos como si fuera el único que existe.

Una escalera de peldaños es la progresión que ocurre **dentro del nivel** del
atleta: la mecánica para desarrollar la capacidad de sostener un bloque de
trabajo continuo en una zona determinada, sin cambiar de nivel. El eje
hermano (subir de nivel) es una historia distinta — dónde está el atleta, no
cómo progresa dentro de donde está.

## 0. El objetivo "desarrollo", en sus palabras

**[Dicho, 2026-08-12]**, sobre a qué sirve progresar en general (aplica a los
dos ejes, no solo a éste): *"Desarrollo es desarrollar esa zona: entrenos en
los que se intenta mejorar los ritmos de esa zona."* Este documento no
resuelve a qué `objective_code` concreto de `objetivos-catalogo.md` mapea la
frase — ese documento no se ha tocado aquí (ver pregunta abierta, última
sección). Lo que sí es seguro: `desarrollo_progresion` (el código que hoy usa
toda familia con estructura fraccionado→continuo, según ese mismo documento)
vive en el eje de aquí.

## 1. Los dos mandos de la progresión dentro del nivel

**[Dicho, 2026-08-12]**, la cita que reencuadra todo este documento:

> *"Al final son progresiones del entrenamiento, y hay dos formas: dentro de
> que el atleta está en su nivel, puede ir aumentando la continuidad del
> entrenamiento, o aumentando el tiempo que está en la zona, o las dos a la
> vez."*

Es decir: dentro de un nivel fijo hay **dos mandos independientes**, no uno:

1. **Continuidad** — de más fraccionado a más continuo, **a volumen
   constante**. Es lo que documentaba la versión anterior de este documento
   íntegra (§2-§3 de aquí abajo).
2. **Tiempo en zona** — más dosis, manteniendo la forma. Es el mando que
   faltaba (§4).

Y pueden moverse **los dos a la vez** — lo cual, medido, resulta ser la
excepción, no la norma (§5).

**[Medido]** Esto encaja con la propia arquitectura del catálogo: dos
mecánicas nombradas, literales en el Excel original del entrenador, a
volumen-en-zona constante — **densidad** (`8x3'Z4 r=2'` → `r=1'50"` → … →
`r=30"`) y **consolidación** (`9x2'` → `6x3'` → `3x6'` → `2x9'` → `18'`
seguidos). Fuente: engram `project_dureza_motor` (medido directamente sobre
su Excel, 2026-08-02). En el código, la mecánica derivada por nivel se
persiste en `workout_blocks.progression_mechanic` ∈
`densidad`\|`consolidacion`\|`mixta`\|`plana`
(`supabase/migrations/20260802130000_workout_hardness_metrics.sql:77`,
calculada por `computeLadderMechanic()` en `lib/workouts/hardness-metrics.ts`).
Nótese que esta columna describe la mecánica del mando de **continuidad**
específicamente — el mando de **tiempo en zona** (§4) no tiene hoy una
columna derivada equivalente.

## 2. Mando 1: Continuidad — la "Regla de Oro" (para este mando en concreto)

Este mando es una **progresión de densidad**: desde lo más fraccionado a lo
más continuo, manteniendo el mismo volumen total de trabajo en zona en todos
los peldaños que mueve.

Lo que **varía**:
- El número de series (decrece)
- La duración de cada serie (aumenta)
- El tiempo de recuperación entre series (aumenta en términos absolutos, pero
  disminuye en proporción al trabajo)

Lo que **no varía** (mientras el mando de continuidad actúe solo, sin
combinarse con el de tiempo en zona — ver §5):
- El volumen total de trabajo en la zona objetivo (en metros, minutos o
  vatios equivalentes)
- La zona de intensidad
- La disciplina

**Ejemplo básico ciclismo Z4** (mando de continuidad puro): el volumen
objetivo es 40 minutos en Z4.
- Peldaño 1 (más fraccionado): `8x5' Z4 r=3'` → 40 min totales en Z4
- Peldaño 2: `4x10' Z4 r=4'` → 40 min totales en Z4
- Peldaño 3: `2x20' Z4 r=5'` → 40 min totales en Z4
- Peldaño 4 (bloque continuo): `1x40' Z4` → 40 min totales en Z4

Los cuatro peldaños acumulan exactamente el mismo volumen de trabajo en Z4. La
progresión representa un aumento de la densidad metabólica: el peldaño
continuo final es fisiológicamente más exigente que el fraccionado inicial
con idéntico volumen — ver §7 para qué dice la literatura sobre esa
afirmación en concreto (no es tan simple como suena).

**[Medido]** Este mando, medido en el histórico + catálogo (28 bloques con
escalera completa muestreados por zona×disciplina): **iso-volumen en 8-9 de
cada 10 peldaños**. Ejemplo citado: carrera Z4 bloque 41, 14.000-15.000 m
clavados del peldaño 1 al 10. Fuente:
[`docs/specs/autoria-directa-entrenador/doctrina-escalera.md`](../../docs/specs/autoria-directa-entrenador/doctrina-escalera.md)
§1 (ahí este mando se llama "peldaño-tier").

**[Medido]** Pero no es perfectamente constante: sobre el catálogo completo,
`corr(variación, volumen) = +0,28` (294 grupos, agrupando por
disciplina×zona×objetivo con el nivel fijo, recorriendo `variation_index`) —
positiva y no-cero, aunque bastante más débil que la del eje hermano (+0,95).
Hay una deriva sistemática de volumen incluso dentro de lo que se etiqueta
como "mismo volumen". `corr(variación, piezas) = -0,53` (mismos 294 grupos) —
negativa, como es de esperar: más continuidad implica menos piezas. Fuente:
`scripts/tmp-dos-ejes.ts` (archivo 2026-10-11-scripts-versionados), engram `motor/agente-constructor-de-progresiones`.

## 3. Cuándo termina la escalera de continuidad

La escalera termina cuando se alcanza el **bloque continuo objetivo**. No se
añaden peldaños adicionales después del bloque continuo — la escalera está
completa en ese punto.

Erróneo: `8x5' Z4 → 4x10' Z4 → 2x20' Z4 → 1x40' Z4 → 1x50' Z4` (el último
peldaño rompe la regla de mismo volumen y no es un peldaño de densidad — sería,
en todo caso, un movimiento del OTRO mando, tiempo en zona, y debería tratarse
como tal, no colarse dentro de una escalera de continuidad)

Correcto: `8x5' Z4 → 4x10' Z4 → 2x20' Z4 → 1x40' Z4` ← la escalera termina aquí

El número de peldaños viene dado por la **estructura natural de la
progresión**, no por una cantidad fija arbitraria. Una escalera puede tener 3
peldaños o 6 peldaños dependiendo de qué intermedios sean fisiológicamente
coherentes.

**[Medido]** La escalera termina con freno el 82% de las veces (descarga,
recorte o activación pre-carrera) — solo el 25% pica en el último peldaño. Un
plan cuya escalera acaba en máximo es sospechoso por defecto. Fuente:
`docs/specs/autoria-directa-entrenador/doctrina-escalera.md` §2.

## 4. Mando 2: Tiempo en zona — cuando el volumen SÍ debe subir

Este es el mando que la versión anterior de este documento no nombraba. A
diferencia del mando de continuidad, aquí el volumen total en zona **sí**
sube — manteniendo la forma (número de piezas, fragmentación) razonablemente
estable. Es el mecanismo que el entrenador confirmó que también usa ("a veces
subo en repes cortas"), medido apareciendo en bici Z7/Z4 (fuente: engram
`project_dureza_motor`).

**Ejemplo de la mecánica** (ilustrativo, sin dato medido de una familia
concreta — hueco marcado en la última sección): mantener `8x5' Z4 r=3'` en
forma pero subir a `10x5' Z4 r=3'` — mismo esqueleto, más dosis.

Este mando es el que naturalmente conecta con el eje hermano
(`progresion-de-nivel.md`): subir el volumen manteniendo la forma es,
estructuralmente, el mismo tipo de movimiento que separa un nivel del
siguiente. La diferencia es que aquí ocurre **dentro** de la misma celda del
catálogo (mismo `level_id`), mientras que en el eje hermano separa celdas
distintas (`level_id` distinto).

## 5. Cuando los dos mandos se acoplan: la excepción del 3×10

**[Dicho, 2026-08-12]**, la corrección explícita del entrenador sobre por qué
los dos mandos no siempre son independientes:

> *"Ojo: en el de 14 no se puede subir una serie, es demasiado salto. Puedes
> pasar de 2x14 a 3x10, por ejemplo."*

La aritmética, hecha explícita:

| Transición | Volumen total | Pieza más larga | Nº de piezas |
|---|---|---|---|
| `2x14'` (partida) | 28 min | 14 min | 2 |
| `3x14'` (ingenuo: +1 serie con el mismo tamaño) | 42 min → **+50%** | 14 min | 3 |
| `3x10'` (su corrección) | 30 min → **+7%** | 10 min → **-29%** | 3 |

`2x14'→3x14'` mueve un solo número (`nReps`) pero el salto de volumen (+50%)
es inasumible. `2x14'→3x10'` es su solución: añade una pieza (`series`, +1) Y
**acorta** las otras (`repSize`, -29% en la pieza más larga) — a propósito.
Es un movimiento **compuesto**: rompe continuidad para poder meter volumen sin
pasarse del salto asumible. Va en contra de la consolidación pura del mando 1,
y es deliberado, no un error.

**[Medido]** Este patrón — mover un solo número casi siempre, y mover dos como
excepción — está cuantificado, aunque el corpus donde se midió con precisión
es el eje hermano (recorriendo `level_id`, no `variation_index`): de las
transiciones que cambian algo y mantienen el andamio del texto, el **81%
mueve un solo número**. La fuente que conecta explícitamente ese 81% con la
corrección `2x14'→3x10'` de aquí arriba es el propio informe que sintetiza
ambos: *"Es la excepción al 81% 'un solo número'. El motor debería
registrarlo como compuesto, no como progresión de volumen"* — engram
`research/progresion-continuidad-vs-volumen`. Ver
`progresion-de-nivel.md` §3 para el detalle completo de dónde sale el 81%.

## 6. Ejemplos reales por disciplina (mando de continuidad)

Los ejemplos de esta sección ilustran el mando de continuidad actuando solo
(§2) — volumen constante. No cubren el mando de tiempo en zona (§4) ni el
acoplamiento compuesto (§5); ambos siguen sin un ejemplo medido de una familia
real citable (hueco marcado en la última sección).

### Natación — Z3 (tempo-resistencia)
Volumen objetivo: 1.600m en Z3

| Peldaño | Descripción | Volumen Z3 | Descanso total |
|---------|-------------|-----------|----------------|
| P1 | `16x100m Z3 r=25"` | 1.600m | 6'40" |
| P2 | `8x200m Z3 r=30"` | 1.600m | 4'00" |
| P3 | `4x400m Z3 r=35"` | 1.600m | 2'20" |
| P4 | `2x800m Z3 r=40"` | 1.600m | 0'40" |

Nota: el descanso en natación se expresa como send-off time (tiempo de
salida) o como recuperación explícita. En P1 la recuperación es corta en
términos absolutos pero representa más porcentaje del tiempo de nado (25"
sobre ~1'30" = 28%). En P4 la recuperación de 40" sobre ~12' es solo el 5.5%.

### Ciclismo — Z4 (umbral)
Volumen objetivo: 40 minutos en Z4

| Peldaño | Descripción | Volumen Z4 | Recuperación total |
|---------|-------------|-----------|-------------------|
| P1 | `8x5' Z4 r=3'` | 40 min | 21 min |
| P2 | `4x10' Z4 r=4'` | 40 min | 12 min |
| P3 | `2x20' Z4 r=5'` | 40 min | 5 min |
| P4 | `1x40' Z4` | 40 min | 0 min |

La sesión total varía entre ~61 min (P1) y 40 min (P4), más
calentamiento/vuelta a la calma. El bloque principal se mantiene en 40 min de
trabajo efectivo en todos los peldaños.

### Ciclismo — Z5 (VO2max)
Volumen objetivo: 25 minutos en Z5 (recordar: series mínimas de 3 min para
alcanzar el VO2max)

| Peldaño | Descripción | Volumen Z5 |
|---------|-------------|-----------|
| P1 | `5x5' Z5 r=5'` | 25 min |
| P2 | `4x6'15" Z5 r=6'` | 25 min |
| P3 | `3x8'20" Z5 r=8'` | 25 min |

Nota: en Z5 las recuperaciones son más largas en relación al trabajo (1:1 a
1:1.5) para preservar la calidad de la zona. Las series nunca bajan de 3
minutos.

### Carrera — Z5 (VO2max)
Volumen objetivo: ~4.000m en Z5

| Peldaño | Descripción | Volumen Z5 |
|---------|-------------|-----------|
| P1 | `10x400m Z5 r=90"` | 4.000m |
| P2 | `5x800m Z5 r=2'` | 4.000m |
| P3 | `3x1200m Z5 r=3'` | ~3.600m (±5%) |
| P4 | `2x2000m Z5 r=4'` | 4.000m |

Tolerancia del ±5% en volumen es aceptable cuando no hay múltiplos exactos. En
P3 el 3x1200m son 3.600m vs 4.000m (desviación del 10%, que se puede ajustar a
4x1000m para mantener el volumen).

## 7. Lo que dice la literatura

Fuentes: `docs/metodologias/cuantificacion-dureza.md` (brief de evidencia ya
en el repo) y engram `research/progresion-continuidad-vs-volumen` (brief
posterior, específico de este eje).

**[Literatura] El eje de continuidad NO se puede validar con la percepción
del atleta.** A trabajo igualado (48 min, ratio 1:1), comparando `24x1'`,
`12x2'`, `6x4'` y `4x6'`: el RPE pico fue **~17±1 en las cuatro** (sin
diferencia significativa) — Seiler S, Sjursen JE (2004). *Scand J Med Sci
Sports* 14(5):318-325. Dos réplicas independientes confirman el mismo patrón:
Fleckenstein et al. (2025), *Front Sports Act Living* 6:1507957 (p=0,26, sin
diferencia) y Bossi et al. (2020), *Int J Sports Physiol Perform* 15(7):982-989
(sin diferencia en RPE). Tres estudios independientes, mismo resultado: si se
valida esta escalera con feedback subjetivo del atleta, va a dar empates
donde SÍ hay diferencia fisiológica real.

**[Literatura] El atleta compra intensidad con el troceado.** En el mismo
estudio de Seiler & Sjursen (2004): la velocidad autoseleccionada CAE al
alargar la pieza — 93/88/86/84% de vVO2max para `24x1'/12x2'/6x4'/4x6'`
respectivamente (P<0,01). Es la contrapartida fisiológica exacta de "ganar
continuidad": se sostiene menos velocidad cuanto menos se trocea, a pesar de
que el volumen total y el ratio trabajo:descanso son idénticos.

**[Literatura] El descanso, aparte y no lineal.** De 1 a 2 minutos de
descanso la velocidad sostenida sube (P=0,02); de 2 a 4 minutos **no cambia
nada** — Seiler S, Hetlelid KJ (2005). *Med Sci Sports Exerc* 37(9):1601-1607.
En natación, doblar el descanso (9"→18") casi triplica el tiempo hasta el
agotamiento (301s→856s) sin tocar la velocidad de la repetición — Raimundo A,
et al. (2022). *Front Physiol* 13:952818. Relevante para el mando de
continuidad porque el descanso es una de las variables que se mueve al
consolidar (§2).

**[Literatura] No hay evidencia sobre el ORDEN** (¿consolidar primero o
alargar tiempo en zona primero, cuando se mueven "las dos a la vez"?). Ningún
estudio encontrado randomiza el orden de manipulación entre estos dos mandos.
Lo más cercano es teórico, no empírico: Hofmann & Tschakert (2017), *Front
Physiol* 8:337, propone una jerarquía intensidad→duración pero los propios
autores la describen como "just marginally evidenced". En fuerza (dominio
distinto, no resistencia), Plotkin et al. (2022), *PeerJ* 10:e14142 encontró
que progresar carga vs. progresar repeticiones da diferencias despreciables —
los dos mandos fueron intercambiables para el resultado en ESE estudio. Es
decisión del entrenador, no algo que la literatura zanje — debe quedar
registrado como tal, no como regla derivada de evidencia.

**[Literatura] Hay un óptimo intermedio de duración de repetición, y su rango
(10-18 min, por los ejemplos que cita) está fuera de lo estudiado.** Seiler
(2013), *Scand J Med Sci Sports* 23(1):74-83 (n=35 ciclistas recreativos, 7
semanas): `4x8'` (32 min) ganó a `4x4'` y a `4x16'` — ni "más corto siempre"
ni "más largo siempre". Pero el hueco es real: ningún estudio encontrado
compara repeticiones ≥10 minutos a trabajo igualado; el más largo estudiado
(`4x16'`) perdió contra `4x8'`. Un meta-análisis reciente en élite (Wiesinger,
Stöggl & Hopkins, 2025, *Front Physiol* 15:1486526, 34 estudios) apunta en
dirección contraria — intervalos más largos y de menor intensidad mejoran más
el VO2max — y Rønnestad et al. (2020), *Scand J Med Sci Sports* 30(5):849-857
(n=18 ciclistas élite, 3 semanas, effort-matched) encontró lo contrario otra
vez: intervalos cortos ganaron. Es controversia real, no zanjada — las tres
referencias son buena evidencia y apuntan a sitios distintos.

**[Literatura, hueco explícito] Sobre por qué el ciclismo nunca mueve el mando
de continuidad en el catálogo (0 de 264 transiciones, medido en el eje
hermano, `progresion-de-nivel.md` §3): no se ha encontrado literatura que
respalde que la continuidad importe menos en ciclismo que en las otras
disciplinas.** Lo más cercano en este brief (Rønnestad 2020, Seiler 2013) es
sobre duración óptima de intervalo dentro de ciclismo, no sobre si el eje de
continuidad en sí deba pesar menos. Es razonable tratar esto como **doctrina
suya, o límite de lo que el catálogo de ciclismo llegó a construir — no como
un hecho fisiológico** hasta que él lo confirme.

## 8. Diferencias por disciplina

### Natación
- La fragmentación se controla con el send-off time (tiempo de salida), no
  con recuperación explícita
- `8x100m Z3 @send-off 1'45"` difiere de `8x100m Z3 r=25"` — el primero es
  relativo al ritmo del atleta
- Las recuperaciones en natación son cortas en términos absolutos (20-60")
  pero suficientes porque el esfuerzo es de menor impacto muscular que correr
- En peldaños de natación el volumen se expresa en metros (distancia), no en
  tiempo
- Es la única disciplina que usa la palanca `salida` para progresar (30 de 31
  usos medidos en el eje hermano) — coherente con que el send-off sea su forma
  nativa de controlar la fragmentación

### Ciclismo
- El volumen se expresa en tiempo (minutos) y puede validarse con potencia
  normalizada vs % FTP
- La recuperación entre series suele ser pedaleo suave (Z1) — no detención
  total
- El calentamiento antes del primer peldaño es crítico: el cuerpo tarda más
  en alcanzar la zona objetivo en ciclismo que en carrera
- En series de Z5 con rodillo, la potencia target se fija con precisión (%
  FTP)
- **[Medido, pregunta abierta]** Nunca usa las palancas `continuo` ni
  `repSize` en las 264 transiciones medidas (eje hermano): solo mueve `nReps`
  y `series`. Ver §7 — no hay respaldo de literatura para esto, es una
  pregunta pendiente para el entrenador, no un hecho fisiológico asumido.

### Carrera
- El volumen puede expresarse en distancia (metros) o en tiempo
  (segundos/minutos)
- La recuperación puede ser trote suave (Z1) o pausa completa — especificar
  siempre
- El impacto articular crece con la duración de las series: peldaños
  continuos de carrera tienen mayor carga de impacto que los fraccionados, lo
  que justifica la progresión gradual
- En carrera la cadencia es un indicador secundario de la zona — a igual
  ritmo, mayor cadencia suele indicar mayor comodidad en la zona

## 9. El nombre: "peldaño" no alcanza para los dos ejes

Ver el desarrollo completo, con la propuesta de nombres, en
[`progresion-de-nivel.md`](./progresion-de-nivel.md) §5. Resumen: la propuesta
de trabajo de este par de documentos es que **"peldaño" se quede aquí** (eje
variación, `workouts.variation_index`) y que el eje de subir de nivel
(`workout_blocks.level_id`, documento hermano) reciba un nombre distinto —
"nivel" a secas, o "planta" si se prefiere una metáfora que no reutilice una
palabra ya cargada de otros usos. **No es una decisión tomada** — es una
propuesta para que el entrenador elija.

## 10. Errores comunes al diseñar escaleras de continuidad

### Error 1: Subir el volumen SIN que sea una decisión explícita del mando 2
Incorrecto: `8x5' Z4 → 4x10' Z4 → 3x20' Z4` (P3 tiene 60 min vs 40 min de los
anteriores, y nada en la notación indica que esto sea una subida de dosis
deliberada en vez de un error de diseño de la escalera de continuidad)
Correcto (mando de continuidad puro): `8x5' Z4 → 4x10' Z4 → 2x20' Z4`
También correcto, pero como movimiento DISTINTO y declarado (mando de tiempo
en zona, o el compuesto de §5): documentarlo como tal, no mezclarlo dentro de
una escalera que se etiqueta como consolidación pura.

*(Nota sobre la versión anterior de este documento: aquí decía "un error
común es aumentar el volumen al subir de peldaño", presentado como un error
sin matices. No lo es siempre — el mando de tiempo en zona (§4) sube volumen
a propósito, y el compuesto de §5 lo hace de forma deliberada y documentada
por el propio entrenador. El error real es el volumen que sube **sin
intención declarada**, mezclando los dos mandos por descuido.)*

### Error 2: Mezclar zonas en los peldaños
Incorrecto: `16x100m Z3 r=25" → 8x200m Z3 r=30" → 2x600m Z3 + 400m Z5`
El último peldaño introduce Z5, rompiendo la especificidad de la escalera Z3.

### Error 3: Añadir calentamiento o vuelta a la calma como peldaños
Los peldaños son el **bloque principal únicamente**. El calentamiento y la
vuelta a la calma son fijos para todas las sesiones y no forman parte de la
escalera. Una escalera que empieza con "10' Z1 calentamiento" como P1 está mal
diseñada.

Incorrecto como peldaño: `10' calentamiento Z1`
Incorrecto como peldaño: `5' Z4 + 10' enfriamiento Z1`
Correcto como peldaño: solo el bloque principal en la zona objetivo

### Error 4: Peldaños post-continuo
La escalera de continuidad termina al llegar al bloque continuo. No se añaden
peldaños de mayor volumen a continuación dentro de la MISMA escalera — eso es
el mando de tiempo en zona (§4) actuando, y debería tratarse y notarse como
tal, no como una extensión silenciosa de la escalera de densidad.

### Error 5: Recuperaciones decrecientes en peldaños avanzados
Un error sutil: reducir la recuperación Y aumentar la duración simultáneamente
entre peldaños consecutivos incrementa dos variables a la vez. La escalera de
densidad solo incrementa la duración de serie; la recuperación puede subir
ligeramente en términos absolutos (aunque baja en % relativo) para mantener la
calidad de zona en series más largas.

## 11. Notación de Peldaños en el Catálogo

Los peldaños se expresan en texto con la siguiente notación:

- Natación: `{reps}x{distancia}Z{n} r={recuperación}` → ejemplo: `8x200Z3 r=30"`
- Ciclismo: `{reps}x{minutos}'Z{n} r={recuperación}'` → ejemplo: `4x10'Z4 r=4'`
- Carrera: `{reps}x{distancia o tiempo}Z{n} r={recuperación}` → ejemplo: `5x800mZ5 r=2'`
- Bloque continuo: `{distancia o tiempo}Z{n} continuo` → ejemplo: `40'Z4 continuo` o `1.600mZ3 continuo`

## 12. Huecos — lo que falta confirmar con él

1. El mando de tiempo en zona (§4) no tiene todavía un ejemplo medido de una
   familia real citable, a diferencia del mando de continuidad (§2, §6). ¿Puede
   señalar una familia/celda concreta donde lo use de forma clara, para
   documentarlo con el mismo rigor?
2. ¿A qué `objective_code` de `objetivos-catalogo.md` mapea mejor su frase
   sobre "desarrollo" (§0)? Ese documento no se tocó en este encargo.
3. ¿Por qué el ciclismo nunca mueve `continuo`/`repSize` (§7, §8) — decisión
   suya o límite del catálogo actual de ciclismo?
4. ¿Confirma el orden de precedencia cuando mueve los dos mandos a la vez
   (§5) — es siempre "añadir pieza y acortar" como en el 3×10, o depende de la
   zona?
5. ¿Cuál de los dos nombres propuestos en §9 prefiere para el eje hermano — o
   ninguno de los dos?
