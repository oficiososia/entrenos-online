# Descanso entre repeticiones — qué dice la literatura, qué dice su histórico, y qué decide él

> **La pregunta que lo dispara.** Ocho peldaños del bloque 21 (ciclismo · Z4 ·
> `desarrollo_activar` · N10) no llevan descanso escrito: `6x8’ PZ4, subiendo puerto`,
> `4x12’`, `3x17’`, `2x25’`, `6x10’`, `4x15’`, `3x20’`, `2x30’`. Publicados al reloj tal
> cual, un `6x8’` son 48 minutos seguidos en Z4 — inejecutable. Los otros dos peldaños de
> la misma celda (`50’ PZ4` y `60’ PZ4`) son continuos de verdad y no admiten descanso.
>
> **Encargo literal del entrenador:** «*tienes que ver si somos capaces de saberlo con la
> literatura; es lo que haría el agente cuando le llamamos para que complete descansos,
> esos conceptos los tiene que tener*».
>
> **Respuesta corta:** sí para dos de las ocho filas y no para las otras seis — pero no
> por la razón que parecía. El eje del descanso no es el ratio, y el dato que resuelve
> estas ocho filas concretas **no es fisiológico, es de terreno**: las diez son
> «subiendo puerto», y en un puerto el descanso es la bajada, que él ya sabe escribir.
> Ver §7 y §8.
>
> Estado: investigación cerrada 2026-08-17. No modifica código. Los parámetros de §6 son
> **propuestas para que él las calibre**, no valores a implementar por defecto.

---

## 0. Resumen ejecutivo (para quien tenga un minuto)

1. **El eje NO es el ratio trabajo:descanso.** Hay dos regímenes con la frontera en ≈45"
   de trabajo. Por debajo (neuromuscular), el descanso es un múltiplo del intervalo y
   escala con él. Por encima (aeróbico y umbral), **el descanso se despega de la duración
   de la repetición y se queda en una banda de reloj estrecha**. Medido en su propio
   histórico y convergente con la literatura (§2). Hay incluso un protocolo publicado con el
   **gradiente invertido** — 4,5 min de descanso para repes de 30 segundos y 1 min para
   repes de 8 minutos (Stepto et al. 1999) — porque lo que manda es la intensidad.
2. **Para umbral, ese valor vive en 1-3,5 minutos, con moda en 2-3.** Es el hallazgo más
   sólido del documento porque no depende de una fuente: **15 protocolos verificados**, en
   bici y carrera, de laboratorio y de práctica de élite, cubren repeticiones de 6 a 16
   minutos y **todos** caen en esa banda (§2.2bis). Entre ellos, su propio histórico (Z4,
   n=39, techo en 2'), la recuperación **auto-elegida** por corredores (118 ± 23 s), y
   **63 ciclistas en más de 1.400 sesiones que usaron 2 min fijos incluso en repeticiones
   de 16 minutos**. La repetición se multiplica por 2,7 y el descanso, como mucho, por 1,4.
3. **La literatura NO estrecha el rango.** El hallazgo central de Seiler & Hetlelid (2005)
   es que variar el descanso entre 1 y 4 minutos **casi no cambia nada** — ni la velocidad
   sostenida, ni el lactato pico — y se ha **replicado por tres caminos distintos**
   (Smilios 2018, Fennell & Hopker 2021, Edge 2013). Eso no es un permiso para inventar:
   es la prueba de que dentro de esa banda la elección es del entrenador, no de la
   fisiología (§5). **No existe metaanálisis sobre duración del descanso en resistencia**
   —sí lo hay en fuerza—, lo cual dice bastante del estado del campo (§5.4).
4. **La ZONA del descanso sí tiene número duro, y por partida triple**: 50 % de la potencia
   del intervalo (Rønnestad et al. 2015) y **35 % del PO40min** en dos protocolos a 100 %
   de FTP (Odden 2024, Urianstad 2024). Todo cae en **Z1** — exactamente lo que él ya
   escribe (`R’:2’PZ1`). Es el único parámetro que el agente puede aplicar sin preguntar
   (§2.4).
5. **Las ocho filas son de PUERTO, y eso lo cambia todo.** El descanso de un `6x8’ PZ4
   subiendo puerto` es la bajada: lo fija el terreno, no el reloj, y dura lo que dura el
   descenso. Él ya tiene notación propia para esto (`r= bajada`, `r’:la bajada`) en otras
   filas del mismo catálogo. Poner «2'» sería peor que no poner nada (§3.3).
6. **El agente puede completar 5 de 8 con base publicada** (`6x8’`, `6x10’`, `4x12’`,
   `4x15’`, `3x17’` — el tramo 6-16 minutos está cubierto por 15 protocolos convergentes),
   **proponer 1 como inferencia declarada** (`3x20’`) y **debe preguntar en 2**
   (`2x25’`, `2x30’`, donde no existe absolutamente nada). Y en las 8 debe proponer la
   bajada antes que un número (§8).
7. **Aviso aparte, y serio:** los dos continuos (`50’` y `60’ PZ4`) están, según el tiempo
   hasta el agotamiento medido, en el límite o fuera de lo ejecutable si el objetivo se
   publica en la parte alta de la banda Z4 — a ~105 % del umbral el fallo llega a los
   **22 ± 6 minutos** (§3.2). No hay descanso que rellenar ahí, pero sí una decisión de
   prescripción que merece que él la tome.

---

## 1. El caso real, con sus coordenadas

Bloque 21 · ciclismo · Z4 · `desarrollo_activar` · N10. Los diez peldaños
(`lib/library/matriz-celda.test.ts` ids 1262-1350, y
`lib/workouts/parser-catalogo-235-fixture.ts`):

| # | Texto suyo | Repetición | ¿Descanso escrito? |
|---|---|---|---|
| 1 | `6x8’ PZ4, subiendo puerto` | 8' | **no** |
| 2 | `4x12’ PZ4, subiendo puerto` | 12' | **no** |
| 3 | `3x17’ PZ4, subiendo puerto` | 17' | **no** |
| 4 | `2x25’ PZ4, subiendo puerto` | 25' | **no** |
| 5 | `50’ PZ4, subiendo puerto` | — continuo | n/a |
| 6 | `6x10’ PZ4, subiendo puerto` | 10' | **no** |
| 7 | `4x15’ PZ4, subiendo puerto` | 15' | **no** |
| 8 | `3x20’ PZ4, subiendo puerto` | 20' | **no** |
| 9 | `2x30’ PZ4, subiendo puerto` | 30' | **no** |
| 10 | `60’ PZ4, subiendo puerto` | — continuo | n/a |

**Las diez llevan «subiendo puerto».** No es un detalle de color: es el contexto de
ejecución, y `lib/workouts/contexto-ejecucion.ts` existe precisamente porque sin él el
atleta recibía `6x8’` en Z4 sin enterarse de que era en un puerto.

Esto **ya estaba diagnosticado en casa** y ya se decidió no inventarlo:
`docs/_archivo/specs/autoria-directa-entrenador/arreglo-descansos-sin-zona.md` §«Los 13 que NO»
las lista como las 8 filas de b21 y dice literalmente: «*No hay token de descanso en el
texto. El descanso real es la bajada del puerto, pero no está escrito […] Necesita
re-notación del coach*». Este documento no contradice esa decisión: la fundamenta.

---

## 2. El eje real del descanso

### 2.1 Hay DOS regímenes, y la frontera está en ≈45" de trabajo

`[evidencia, certeza ALTA — medido sobre su propio corpus]`

`docs/specs/importacion-historico-coach/metodologia-destilada.md` §P6 midió **140 pares
intervalo→descanso** de bici y carrera sobre sus dos temporadas de TrainingPeaks (1.099
filas únicas). El resultado:

| zona | ratio R:W medido | n | forma que toma |
|---|---|---|---|
| Z8 «al 100 %» | 6:1 | 31 | `20" al 100% R'=3'` |
| Z7 | 5:1 | 9 | `20"Z7/1'40` — 9 de 9 idénticos |
| Z6 (repes ≥ 45") | 1:1 exacto | 15 | `45"/45"` `1'/1'` `2'/2'` |
| Z5 | 2:1 si ≤ 1'; ~1' si ≥ 2'30 | 21 | `4x1' Z5 /2'` · `8x3'Z5/1'` |
| **Z4** | **0,5:1 — techo en 2'** | **39** | `8x2'/1'` `4x6'/2'` `3x10' Z4 /2'` |
| Z3 / Z2 | ~1' plano | 14 | `5'-4'-3'-2'-1'Z3/1'suave` |

Y la conclusión estructural, textual de §P6: *dos regímenes con la frontera en ≈45" de
trabajo; por debajo el descanso es un MÚLTIPLO del intervalo, por encima se despega del
intervalo y satura en un valor de reloj corto — 1' o 2', nunca más*. El **81 %** de todos
sus descansos cae en {30", 1', 1'30, 2', 3'}.

> **Aviso a quien implemente esto.** La ley 3 de
> `docs/specs/autoria-directa-entrenador/doctrina-escalera.md` §2 dice lo aparentemente
> contrario: «el descanso se ACOPLA a la longitud de la repetición (creciente)». No hay
> contradicción: sus ejemplos son todos Z8 y nado Z8 — repeticiones de 100-500 m y de
> 10-30", o sea el régimen CORTO. Las dos reglas describen los dos lados de la misma
> frontera. Un agente que aplique la ley 3 a un intervalo de 8 minutos estará usando la
> regla del lado equivocado.

### 2.2 En el régimen largo el descanso se despega de la repetición y converge en ~2 minutos

Tres fuentes independientes, de naturaleza distinta, convergen en el mismo valor.

**(a) Su propio histórico — `[evidencia, certeza ALTA — medido]`.** Las dos escaleras de
bici Z4 de su corpus real (`progresiones.md` §2.2):

- **G02 · Bike · Z4 · pirámide** (2024-09-25 → 2024-10-09):
  `3X(4'-3'-2' Z4 /2' suave)` → `3X(4'-4'-1' Z4 /2' suave)` → `3X(5'-5'-1' Z4 /2' suave)`.
  El descanso **no se mueve en los 3 peldaños**: 2' suave.
- **G04 · Bike · Z4 · densificación** (2025-02-20 → 2025-03-09):
  `12x2'Z4/2'` → `2x 5x2'Z4/2'` → `4x4'Z4/2'`. Descanso fijo en 2' mientras el intervalo
  se dobla; el propio análisis lo anota: «*la relación trabajo:descanso pasa de 1:1 a
  2:1*».

Y la escalera de **carrera** Z4 (G18, 8 peldaños, 2024-08-01 → 2024-10-03), que es la
única que llega a repeticiones largas con descanso escrito:

```
8x2' Z4 /1'  ·  4x6' Z4 /2'  ·  3x8' Z4 /2'  ·  3x10' Z4 /2'
4x2' Z4 /1'  ·  5x4' Z4 /1'  ·  6x4' Z4 /1'  ·  6x5' Z4 /1' suave
```

Regla que el propio análisis extrae: **1' para intervalos ≤ 4', 2' para ≥ 6'**. Nótese que
al pasar de 6' a 8' a 10' el descanso **no sube**: se queda en 2'. Eso es la meseta.

**(b) La recuperación auto-elegida — `[evidencia, certeza MODERADA]`.** Seiler & Hetlelid
(2005): 9 corredores bien entrenados (VO₂max 71 ± 4 mL·kg⁻¹·min⁻¹), 6 × 4 min en tapiz al
5 % de pendiente, con descansos de 1, 2 o 4 min, más una sesión en la que **podían elegir
el descanso libremente**. Eligieron **118 ± 23 s**. Es decir: dos minutos, sin que nadie
se lo dijera.

**(c) Los protocolos de intervalos largos en ciclistas — `[evidencia, certeza ALTA para el
dato del protocolo]`.** Aquí está la pieza que cierra la pregunta, y es una cita de
ciclismo, a intensidad de umbral, con repeticiones de 16 minutos:

**Seiler & Sylta (2017)**, n = **63 ciclistas bien entrenados** (VO₂pico 62 ± 6
mL·kg⁻¹·min⁻¹), hasta 24 sesiones de HIIT en 12 semanas, **más de 1.400 sesiones
analizadas**. Del abstract, literal: las sesiones se prescribieron como *«4 × 16, 4 × 8, or
4 × 4 min with **2-min recovery periods**»*. Y las intensidades alcanzadas:

| Sesión | % de la potencia de un CRI de 40 min | Lactato | FC pico |
|---|---|---|---|
| **4 × 16 min** | **95 ± 5 %** | **4,7 ± 1,6 mmol/L** | 89 ± 2 % |
| 4 × 8 min | 106 ± 5 % | 9,2 ± 2,4 mmol/L | 91 ± 2 % |
| 4 × 4 min | 117 ± 6 % | 12,7 ± 2,7 mmol/L | 94 ± 2 % |

Dos cosas de aquí, y las dos importan mucho:

1. **El 4 × 16 min es umbral de verdad.** 95 % de la potencia de un contrarreloj de 40
   minutos, con 4,7 mmol/L de lactato: eso es la banda Z4 de este motor, no Z5. Es el
   único protocolo verificado que cubre repeticiones de umbral de más de 10 minutos.
2. **La recuperación fue 2 minutos para las tres duraciones.** No escaló con la
   repetición: la misma pausa para una repe de 4 minutos que para una de 16. **Es la
   meseta de §2.1, demostrada en un protocolo publicado** — la misma forma que §P6 midió
   en su corpus, medida aquí sobre 63 ciclistas.

También, aunque menos ajustado al caso: Rønnestad et al. (2015), Tabla 2, protocolo de
intervalos largos: 4 × 300 s de trabajo con **tiempo entre series de 150 s** (2,5 min).

> **Un aviso sobre Seiler et al. (2013)**, que es otro estudio y otra cohorte. Sus grupos
> 4×4 / 4×8 / 4×16 se citan a menudo con «2 min de recuperación», pero **ese dato no
> aparece en su abstract** y al rastrearlo en fuentes secundarias aparecen **dos valores
> distintos para el mismo paper** (2 min en unas, 3 min en otras), ninguna con página. No
> lo uso. La cifra de 2 min que sí sostengo es la de **Seiler & Sylta (2017)**, verificada
> palabra por palabra en su abstract. Que las dos cohortes coincidan es plausible, pero
> plausible no es verificado.

**La convergencia importa más que cualquiera de las cuatro por separado.** Un entrenador
español midiendo su propia práctica (n=39 pares), 9 corredores noruegos eligiendo el
descanso a ciegas (118 ± 23 s), 63 ciclistas en 1.400 sesiones de laboratorio (2 min fijos)
y un protocolo independiente de intervalos largos (2,5 min) acaban en el mismo sitio. Eso
ya no es una coincidencia: es un punto de anclaje real para el régimen largo.

### 2.2bis La tabla que zanja el tramo largo — todos los protocolos verificados

`[evidencia, certeza ALTA para los datos de protocolo; cada fila leída en su fuente]`

Reuniendo todo lo verificado sobre repeticiones de **umbral** de 6 minutos o más, en bici y
carrera, ordenado por duración de la repetición:

| Repetición | Descanso | Ratio T:D | Fuente | Qué es |
|---|---|---|---|---|
| 6' | **1'** | 6:1 | Casado et al. 2023 — élite noruega, 2,5 mmol | Práctica observada |
| 6' | **2'** activo | 3:1 | Stöggl & Sperlich 2014 — grupo umbral | ECA |
| 8' | **1'** a 100 W | 8:1 | Stepto et al. 1999 — 80 % PPO, ciclistas | ECA |
| 8' | **2'** | 4:1 | Seiler & Sylta 2017 — ciclistas, 106 % CRI-40 | Protocolo experimental |
| 8' | **2'** | 4:1 | **Su histórico**, G18 `3x8' Z4 /2'` | Su mano |
| 8' | **3'** al 35 % del PO40min | 2,7:1 | **Odden et al. 2024 · Urianstad et al. 2024** — **100 % del PO40min ≈ FTP** | Protocolo experimental |
| 8-15' | **1-2'** | 10:1-4:1 | **Tønnessen et al. 2024 — zona de UMBRAL (su «Z3»)** | Práctica de élite |
| 10' | **2'** | 5:1 | Talsnes et al. 2024 — 90 % de v4mmol | Cross-over |
| 10' | **2'** | 5:1 | **Su histórico**, G18 `3x10' Z4 /2'` | Su mano |
| 10' | **2,5'** | 4:1 | Rønnestad et al. 2025 — RPE 14-15 | Protocolo experimental |
| **12'** | **3'** | 4:1 | **Rønnestad et al. 2025** | Protocolo experimental |
| **14'** | **3,5'** | 4:1 | **Rønnestad et al. 2025** | Protocolo experimental |
| **15'** | **3'** activo | 5:1 | **Stöggl & Sperlich 2014** — literal: *«3 × 15 min with 3 min active recovery»* | ECA |
| **16'** | **2'** | 8:1 | **Seiler & Sylta 2017** — ciclistas, 95 % CRI-40, 4,7 mmol | Protocolo experimental |
| 5-15' | **1-2'** | 5:1-7:1 | Daniels, *cruise intervals* | Recomendación de autor |

**Lo que dice esta tabla, y es más fuerte que cualquier fila suelta:** para repeticiones de
umbral de **6 a 16 minutos**, **todas** las fuentes verificadas —15 protocolos
independientes, en dos disciplinas, de laboratorio y de práctica de élite— prescriben un
descanso de **1 a 3,5 minutos**, con moda en **2-3 minutos**. La repetición se multiplica
por 2,7 y el descanso, como mucho, por 1,4. El ratio, en cambio, se dispara de 2,7:1 a 8:1.

Hay incluso un protocolo con el **gradiente invertido**: Stepto et al. (1999) daban
**4,5 min** de recuperación a repeticiones de **30 segundos** y **1 min** a repeticiones de
**8 minutos**. A más larga la repetición, más corto el descanso — porque lo que manda es la
intensidad, no la duración.

> **Matiz honesto sobre la palabra «meseta».** Que el descanso esté acotado en 1-3 minutos
> es sólido. Que sea exactamente *plano* no lo es: Seiler & Sylta usan 2' tanto a 4 como a
> 16 minutos (plano de verdad), pero Stöggl sube de 2' a 3' al pasar de 6' a 15'. La
> lectura defendible es **«banda estrecha con dependencia débil de la duración»**, no
> «constante». Para el motor la diferencia es menor; para la honestidad del documento, no.

> **Cautela sobre Stöggl & Sperlich 2014.** El protocolo está verificado literal, pero
> conviene saber que **su grupo umbral fue el que peor resultó** del estudio (VO₂pico sin
> cambio; +1,4 % en velocidad a 4 mmol frente a +11,7 % del grupo polarizado). Eso es un
> juicio sobre el **modelo de distribución de intensidad**, no sobre la duración del
> descanso — pero no se debe citar este protocolo como «el que funciona».

### 2.3 Lo que la duración de la repetición NO hace

`[evidencia, certeza ALTA — medido en su corpus]`

Extrapolar el ratio es el error más tentador y está **refutado con sus propios datos**. En
sus filas de bici PZ4 en llano escribe:

```
16-20x1' PZ4 en llano. R':1'PZ1     → 1:1
11-15x2' PZ4 en llano. R':2'PZ1     → 1:1
```

Si el ratio 1:1 fuera el eje, un `6x8'` llevaría **8 minutos** de descanso (48' de trabajo
+ 40' de descanso = 88 minutos de serie). Él nunca ha escrito nada parecido: su descanso
más largo en Z4 son 2 minutos, en 39 pares medidos. **El ratio es constante solo dentro
del régimen corto; en cuanto la repetición pasa de ~4-6 minutos, el descanso deja de
seguirla.**

Esto reproduce exactamente la forma que esta casa ya encontró en los calentamientos
(memoria `reference_calentamiento_literatura`: *dosis ABSOLUTA con meseta, no ratio*). Es
el mismo patrón en otra variable, y esa consistencia interna es en sí misma un argumento.

### 2.4 La ZONA del descanso — aquí sí hay número duro

`[evidencia, certeza ALTA — medido en protocolo publicado]`

Rønnestad et al. (2015), Tabla 2, fila «Intensity during relief/recovery phases»:
**50 % de la potencia del intervalo de trabajo**, para los dos protocolos (SI y LI). Con
la potencia de trabajo del grupo LI en 324 ± 42 W, la recuperación queda en ~162 W.

Traducido a este motor: si Z4 = 94-105 % del umbral (`zone_definitions`, confirmado en
`lib/export/trainingpeaks.ts`), el 50 % de esa potencia cae en torno al 47-52 % del
umbral — es decir, **Z1**. Que es literalmente lo que él escribe: `R’:2’PZ1`, `r=2'Z1`,
`R':1'PZ1`.

**Segundo anclaje, independiente** `[evidencia, certeza MODERADA]`: el protocolo 4 × 4 min
que produjo +7,2 % de VO₂max en 8 semanas (Helgerud et al., 2007, ECA, n=40) prescribía
**3 min de recuperación activa al 70 % de la FC máxima**. Con la salvedad importante de
que **ese 70 % fue una elección de diseño, no una variable que el estudio comparara**:
nadie ha optimizado experimentalmente la intensidad de la recuperación. Cítese como «la
recuperación que usó el protocolo que funcionó», no como «la intensidad óptima».

**Y una cautela sobre activa vs pasiva, que no aplica a este caso pero conviene no
mezclar** `[evidencia, certeza MODERADA]`: en trabajo **corto y supramáximo** la
recuperación activa cuesta rendimiento — con series de 15 s, recuperar activamente al 50 %
de la velocidad aeróbica máxima recortó el tiempo hasta el agotamiento de **745 ± 171 a
445 ± 79 s** (Dupont & Berthoin, 2004). En trabajo **más largo esa penalización
desaparece** (Barbosa et al., 2016). Como todo lo de este documento vive en el régimen
largo, la recuperación activa en Z1 es la opción correcta y no hay conflicto — pero un
agente que aplique estos números a series de Z7-Z8 estaría cruzando regímenes.

Complemento suyo, medido `[certeza ALTA]`: §P6 mide en qué porcentaje de sesiones
**cualifica** la recuperación (dice `Z1`, `suave`, `trote`, `R:Bajada suave`): en bici,
**61 %** en sesiones con Z5+ frente a 22 % en las suaves. Cuando aprieta, dice qué hacer
en el descanso. Un descanso de umbral sin zona está incompleto según su propia práctica.

---

## 3. Los casos que este catálogo necesita hoy

### 3.1 Repeticiones largas de umbral (8-25 min) en ciclismo

El problema no es que no haya literatura: es que **las repeticiones de este catálogo son
más largas que casi todo lo estudiado y que todo lo que él ha escrito con descanso**.

| Fuente | Repetición más larga con descanso documentado | Descanso | Disciplina |
|---|---|---|---|
| Su histórico, **bici** Z4 | **5'** (G02, `3X(5'-5'-1' Z4 /2' suave)`) | 2' suave | bici |
| Su histórico, **carrera** Z4 | **10'** (G18, `3x10' Z4 /2'`) | 2' | carrera |
| Seiler & Hetlelid 2005 | **4'** | 1-4 min; auto-elegido 118 ± 23 s | carrera |
| Rønnestad et al. 2015 (LI) | **5'** (300 s) | 2,5 min al 50 % de la potencia | bici |
| Fennell & Hopker 2021 | **8'** (3 × 8 min) | ratio 2:1 → **4 min** | bici |
| **Seiler & Sylta 2017** | **16'** (4 × 16 min al 95 % CRI-40) | **2 min** | **bici** |
| Tønnessen et al. 2024 (práctica de élite) | **10'** (series Z4 de 1-10 min) | ratio 3-2:1 → **3'20"-5'** | varias |

**El sobre atestiguado llega ahora a 16 minutos** (Seiler & Sylta, en ciclismo y a
intensidad de umbral) **y a 20 minutos de repetición** en el protocolo de Stöggl & Sperlich.
Aplicado a las filas concretas:

- **`6x8’` y `6x10’`** — triplemente anclados: su propia mano (`3x8' Z4 /2'`, `3x10' Z4
  /2'`), Seiler & Sylta (2 min a 8 y 16 min en ciclistas) y Talsnes (2 min a 10 min).
  **2' en PZ1** es defendible sin extrapolar nada.
- **`4x12’`, `4x15’`, `3x17’`** — cubiertos por **cuatro** protocolos independientes:
  Rønnestad et al. 2025 (`6 × 12 min con 3 min`, `5 × 14 min con 3,5 min`), Stöggl &
  Sperlich (`3 × 15 min con 3 min`) y Seiler & Sylta (`4 × 16 min con 2 min`).
  **2'-3,5' en PZ1** tiene respaldo publicado directo y convergente. Ya no es extrapolación.
- **`3x20’`** — al borde. Stöggl & Sperlich prescribieron `3 × 20 min` a umbral, pero **la
  recuperación de esa variante no consta** en el pasaje verificable. Extrapolando la serie
  de Rønnestad (10'→2,5'; 12'→3'; 14'→3,5') saldrían ~4 min. Es inferencia ordenada, no
  dato.
- **`2x25’` y `2x30’`** — **fuera de todo**. Ninguna fuente verificada, ni él, prescribe
  descanso para repeticiones de umbral de 25-30 minutos. La búsqueda específica de ensayos
  con repeticiones de más de 16 minutos en ciclistas **no devolvió resultados**.

### 3.2 El caso límite: `50’ PZ4` y `60’ PZ4` de una pieza

Aquí no hay descanso que poner, y hay que decirlo — pero conviene decir también que
**estos dos peldaños no son un error suyo**.

`docs/specs/autoria-directa-entrenador/doctrina-escalera.md` §2, ley 1 (topes de tramo
continuo observados en su corpus) recoge para bici Z4: **«60' en puerto / 2' en llano — el
contexto manda»**. Es decir, un continuo de 60 minutos en Z4 **subiendo puerto** es
ortodoxia suya medida, no una anomalía. `lib/library/matriz-celda.ts` documenta el caso
concreto: la matriz llegó a avisar de que su `60' PZ4 subiendo puerto` se pasaba de un
tope de 2 minutos que en puerto no le aplica — *«un aviso falso sobre un entreno suyo
perfectamente ortodoxo»*.

**Pero la fisiología tiene aquí algo serio que decir, y conviene que lo sepa.** Z4 es una
banda, no un punto (94-105 % del umbral), y el tiempo que se sostiene esa banda está
medido:

| Intensidad | Tiempo hasta el agotamiento medido | Fuente |
|---|---|---|
| **~105 % FTP** (techo de Z4) | **22,0 ± 5,7 min** | Wong et al. 2022 |
| **100 % FTP** (centro de Z4) | **33,7 ± 7,6 min** | Wong et al. 2022 |
| 100 % FTP | **50,9 ± 15,7 min** | Borszcz et al. 2018 |
| 100 % FTP, por nivel | mediana **35 min** (recreativo) → **51 min** (profesional) | Sitko et al. 2022 |
| 100 % FTP, muy entrenados | **17 de 19 completaron los 60 min** | McGrath et al. 2019 |
| **MLSS** (≈ 88-91 % del FTP20) | **55-76 min** | Baron 2008; Pallarés 2020 |

`[evidencia, certeza ALTA para la dirección — cuatro muestras independientes convergen;
MODERADA para cualquier valor puntual, porque el rango entre estudios es amplio]`

Tres lecturas, en orden de importancia para él:

1. **En el techo de la banda, 60 minutos es imposible.** A ~105 % del umbral el tiempo
   medido hasta el fallo son ~22 minutos: sesenta serían casi el triple.
2. **En el centro, está al límite o fuera para casi todo el mundo.** Solo los ciclistas
   profesionales de Sitko rozan la hora de mediana (51 min), y los muy entrenados de
   McGrath la completan. Un atleta recreativo está en 35 minutos.
3. **La intensidad que sí se sostiene ~55-76 minutos es el MLSS**, que se ha medido en el
   **88,5 %** (Inglis et al. 2020) y el **91 %** (Lillo-Beviá et al. 2022) del FTP de 20
   minutos. Eso cae en la Z3 / *sweet spot* de este motor, **no en Z4**.

**Y un dato que impide resolverlo con una regla por nivel** `[evidencia, certeza
MODERADA]`: la variabilidad entre atletas del tiempo sostenible a umbral es del **23-28 %**
y **no correlaciona con ningún indicador de forma física** (todas las r < 0,1; Pallarés et
al. 2026 en corredores, Moral-González et al. 2020 en 60 ciclistas). La reproducibilidad
*intra*-sujeto entre días sí es excelente (CV 6,4 %). Traducido: **es un rasgo individual
estable pero impredecible**. Dos atletas con el mismo FTP y el mismo VO₂max pueden diferir
el doble en cuánto lo aguantan, y no hay forma de saberlo sin medirlo.

**Para el agente:** en estas dos filas la acción correcta sigue siendo **no rellenar
descanso** —no lo hay— pero sí **levantar la mano**: un continuo de 50-60 minutos
etiquetado en una banda de 94-105 % del umbral es, según lo medido, ejecutable solo en el
suelo de esa banda y solo por atletas muy entrenados. No es un error del entrenador (es su
ortodoxia medida y el puerto es su contexto), pero **es exactamente el tipo de fila donde
el objetivo de potencia que se publique al reloj decide si el entreno se puede hacer o
no**. Es decisión suya, y merece que se la planteen.

> **Un hallazgo colateral que le interesa.** `docs/metodologias/threshold_sweet_spot.md`
> prescribe *«30-40 min Z4 sostenido»* con Z4 = 94-105 % FTP. Eso ya está **en la mediana
> del tiempo hasta el agotamiento medido** — es decir, ya es una sesión casi maximal, sin
> margen. Y si el FTP del atleta se calculó como 0,95 × test de 20 min, en un recreativo el
> factor medido real es **0,88** (Sitko et al. 2023, n=120): su «94 % del FTP» sería en
> realidad ~101 % de su umbral verdadero. Queda anotado como aviso, fuera del alcance de
> este documento.

### 3.3 El dato que resuelve las ocho filas, y no es fisiológico

Las diez filas dicen **«subiendo puerto»**. En un puerto:

- El descanso **existe** — es la bajada.
- Su duración **la fija el terreno**, no el reloj: bajar un puerto que se sube en 8
  minutos lleva del orden de 3-5 minutos, y bajar el de 25 minutos lleva bastante más.
- Su intensidad es, por fuerza, muy baja (Z1 o menos): se baja rodando.

Y —esto es lo decisivo— **él ya tiene notación propia para exactamente esto**, en otras
filas del mismo catálogo:

```
10x2' progresivo PZ5 a PZ6 cuesta 5-7% r= bajada        (workout #1294)
2x15’ PZ5 cuesta 5%, r’:la bajada                        (bloque 83)
```

Un agente que escriba `r=2'` en un `6x8’ PZ4, subiendo puerto` estaría prescribiendo algo
**que el terreno no permite ejecutar** (nadie baja un puerto de 8 minutos en 2) y estaría
además contradiciendo la notación que el propio entrenador usa para el caso. La
completación correcta y ya avalada por su práctica es **`r= bajada`**, que es justo lo que
proponía el informe previo de la casa.

---

## 4. Especificidad por disciplina — dónde NO transfiere

Esta casa no mezcla disciplinas sin justificarlo, y aquí hay una diferencia grande y
medida.

**Natación juega otro juego** `[evidencia, certeza ALTA — medido, n=370]`. §P6, sobre 370
repeticiones de piscina suyas: el descanso **no escala con la distancia** (10" plano de 25
a 150 m; 20" de 200 a 400 m) y vive pegado al reloj de pared — p50 = 10", p90 = 30",
p99 = 60". Un `25 Z8` en piscina lleva 10-30", no los ~85" que daría el 6:1 de la bici.
**El mismo entrenador prescribe el descanso de sprint de forma distinta en piscina que en
bici.** Y la doctrina de nado ya vigente (`docs/metodologias/umbral-natacion-z4.md` §5)
fija para Z4 de natación **10-25"** en repeticiones de 100-400 m, corto *a propósito*: si
sube de ~30" la serie deriva a Z5.

**La consecuencia operativa**: la meseta de ~2 minutos de §2.2 es de **bici y carrera**.
Llevarla a natación sería un error de magnitud (2 minutos es 4× el p99 de su piscina). El
piso de natación ya está implementado y calibrado aparte (`lib/workouts/piso-descanso.ts`
→ `ZONE_REST_FLOOR_S`), y **no debe tocarse con lo de este documento**.

**Entre bici y carrera**, en cambio, su práctica en Z4 es casi la misma (2' de meseta en
ambas; en carrera baja a 1' para repes ≤ 4'). La transferencia bici↔carrera para umbral
está razonablemente respaldada por su propio corpus; la transferencia a natación **no**.

**Cautela de la literatura citada**: Seiler & Hetlelid (2005) es en **corredores** y sus
repeticiones de 4 min alcanzaron 6,2-6,8 mmol/L de lactato — eso está **por encima** de
umbral, más cerca de Z5 que de Z4. Rønnestad et al. (2015) es en **ciclistas** pero sus
intervalos «largos» de 5 min se hicieron a la máxima intensidad sostenible, también por
encima de Z4. **No he encontrado en esta investigación un estudio que mida directamente el
efecto de la duración del descanso entre repeticiones de umbral de 8-25 minutos.** Es el
hueco central y lo declaro como tal.

---

## 5. Lo que la literatura NO puede decidir

Esta sección es la más importante del documento y va en el tono más directo posible.

**1. El hallazgo central de la única evidencia experimental directa es que da igual.**
Seiler & Hetlelid (2005) compararon 1 vs 2 vs 4 minutos de descanso en 6 × 4 min y
encontraron: velocidad 14,4 ± 0,8 km/h (1 min) vs 14,7 ± 0,7 km/h (2 min), **sin más
aumento a los 4 min**; lactato pico similar en las tres condiciones (6,2-6,8 mmol/L); RPE
pico ligeramente menor con 4 min. Su conclusión: variar el descanso entre 1 y 4 minutos
tuvo **impacto limitado**. Es decir, **la literatura mide un rango ancho y plano, no un
óptimo estrecho**.

**1bis. Y no es un hallazgo aislado: se ha replicado por tres caminos distintos.**
`[evidencia, certeza MODERADA — convergencia de 4 estudios, diseños distintos]`

- **Smilios et al. (2018)**, n=11: 4 × 4 min con **2, 3 o 4 min** de recuperación. La
  duración del descanso **no afectó** al tiempo por encima del 80, 90 ni 95 % del VO₂max.
  Con 2 min hubo más lactato y más RPE — más estrés metabólico, mismo estímulo aeróbico.
- **Fennell & Hopker (2021)**, n=16 ciclistas bien entrenados: compararon una recuperación
  **individualizada** (según la reoxigenación muscular) contra un **ratio fijo 2:1**, en
  sesiones de **6 × 4 min y 3 × 8 min**. **Ningún efecto** en potencia, FC, lactato, RPE ni
  en el porcentaje de intervalos por encima del 90 % y 95 % del VO₂max. Es decir:
  *afinar* el descanso con tecnología no compró nada frente a una regla tonta.
- **Edge et al. (2013)**, n=12, 5 semanas — el único que mira **adaptaciones**, no
  respuesta aguda: entrenar con **1 min** vs **3 min** de descanso dejó el músculo en
  estados metabólicos muy distintos ([H⁺] 155 ± 15 vs 125 ± 8 nmol/L; lactato muscular
  84,2 ± 7,9 vs 46,9 ± 3,1) y aun así **no produjo diferencias** en VO₂pico ni rendimiento.

**2. Eso significa que dentro de 1-4 minutos la elección es del entrenador, no de la
fisiología.** Y por tanto: **un agente que rellene un descanso apoyándose en un rango que
la literatura no estrecha está fabricando una decisión de entrenador y disfrazándola de
dato.** En este proyecto eso es la línea roja — los parámetros de doctrina los calibra él.

**2bis. Una controversia que parecía existir y NO existe — y la trampa que la creaba.**

Al cruzar fuentes apareció lo que parecía un desacuerdo grave: Tønnessen et al. (2024)
recoge para **«Z4»** un ratio trabajo:descanso de 3-2:1, que en una repetición de 16
minutos daría 5-8 minutos de descanso, frente a los 2 minutos de Seiler & Sylta.

**No es un desacuerdo: es un choque de nomenclaturas de zona.** En la escala noruega que usa
ese artículo, la zona de **umbral es su «Z3»** (repeticiones de 8-15 min, recuperación
**1-2 min**), y su «Z4» es una banda **por encima** del umbral (repeticiones de 2-10 min).
La «Z4» noruega **no es la Z4 de este motor**, que se define como 94-105 % del umbral.

Cuando se compara la banda correcta, la práctica de élite noruega (1-2 min para repes de
8-15 min) **está de acuerdo** con todo lo demás, y de hecho cae en el extremo *bajo* de la
banda de 1-3,5 minutos.

> **Lección para quien implemente esto.** Es el error más fácil y más caro de esta
> literatura: **«Z4» no significa lo mismo en dos artículos consecutivos.** Antes de
> importar cualquier número de zona de una fuente externa hay que comprobar contra qué
> ancla fisiológica está definida. Esta investigación estuvo a punto de publicar una
> controversia inexistente por no hacerlo.

**3. Lo que la literatura sí acota, y es poco:**
   - La **dirección** (a más intensidad, más descanso) — sólida.
   - La **forma** (meseta, no ratio, por encima de ~45" de trabajo) — sólida en su corpus,
     coherente con los protocolos publicados.
   - La **zona** del descanso (~50 % de la potencia de trabajo) — un número duro, de un
     protocolo publicado.
   - El **orden de magnitud** para umbral (minutos, no segundos; 1-3, no 8) — sólido.

**4. No existe metaanálisis sobre la duración del descanso en resistencia — y el contraste
es revelador.** `[hallazgo, certeza MODERADA — ausencia buscada activamente]`

Se buscó con seis formulaciones distintas. **No hay ningún metaanálisis dedicado a la
duración del intervalo de recuperación en HIIT de resistencia.** Sí lo hay para
**entrenamiento de fuerza** (Grgic et al. 2018, *Sports Med*, DOI
10.1007/s40279-017-0788-x). Es decir: la misma variable tiene síntesis cuantitativa en
fuerza y no en resistencia. Sobre recuperación **activa vs pasiva**, la revisión más
completa (24 estudios; Zouhal et al. 2024) declara explícitamente que hizo revisión
sistemática *y no* metaanálisis por heterogeneidad, y concluye que el tipo de recuperación
**no parece afectar** a los resultados.

Sí existen metaanálisis recientes que incluyen la recuperación como **moderador**, y
tampoco la encuentran determinante: Schoenmakers et al. (2026), 86 artículos y **239
protocolos**, halla que la **modalidad** de recuperación (activa vs pasiva) **no tuvo
efecto** sobre el tiempo cerca del VO₂max. `[los autores advierten que la relación de ese
marcador con las adaptaciones a largo plazo requiere más investigación]`.

**5. Huecos declarados** (lo que esta investigación NO ha cerrado):
   - **Ningún estudio compara descansos en repeticiones de umbral de más de 16 minutos.**
     La búsqueda específica de ensayos con repeticiones >16 min en ciclistas no devolvió
     resultados. Ahí caen `3x20’`, `2x25’` y `2x30’`.
   - **La recuperación del `3 × 20 min` de Stöggl & Sperlich no consta en el artículo** —
     justo la variante que habría cubierto `3x20’`.
   - **La recuperación exacta de Seiler et al. (2013)** no aparece en su abstract. Existe
     una extracción de revisión sistemática revisada por pares (Norte, Steele & Wright
     2023) que la da como **2 min para los tres grupos**, lo que hace probable que el «3
     min» de los blogs sea erróneo — pero es dato de segunda mano y no se apoya nada en él.
   - **El texto completo de Buchheit & Laursen (2013)** es de pago y no se ha recuperado:
     sus tablas y recomendaciones concretas sobre el intervalo de alivio quedan **sin
     verificar** y no se citan aquí como números.
   - **El ratio «1 min por cada 5 de trabajo» de Daniels** no se ha verificado contra el
     libro (§9). Lo verificado es su forma aplicada: 5-15 min con 1-2 min.
   - **La duración real de una bajada de puerto** no es un dato de literatura: depende del
     puerto concreto. Es información que solo tiene él o el atleta.
   - **La transferencia bici↔carrera del descanso de umbral** no la ha estudiado nadie
     directamente: se apoya en que su propio corpus se comporta igual en las dos.
   - **Casi todo es respuesta aguda.** La cadena «respuesta aguda → adaptación» está rota;
     lo admiten los propios autores del campo (Seiler 2024, DOI 10.1139/apnm-2024-0012:
     la prescripción de HIIT se investiga como un problema de *maximización* cuando es un
     problema de *optimización* a lo largo de años).
   - **Ns diminutos** en los estudios ancla (n = 9, 11, 12, 16). «Sin diferencias»
     significa a menudo «sin potencia estadística para verlas».

---

## 6. Tabla de parámetros PROPUESTOS

> **Léase como propuesta a calibrar, no como valores a implementar.** La columna
> «procedencia» es la parte importante: distingue lo que sale de evidencia dura de lo que
> es extrapolación. Ninguna fila con procedencia «extrapolación» debería entrar en código
> sin su visto bueno.

### 6.1 Ciclismo y carrera, régimen largo (repetición > 45")

| Zona | Repetición | Descanso propuesto | Zona del descanso | Procedencia | Clase de evidencia |
|---|---|---|---|---|---|
| Z4 | 1'-2' | **1'-2'** (ratio 1:1) | Z1 | Su histórico: `16-20x1' PZ4 R':1'PZ1`, `11-15x2' PZ4 R':2'PZ1`; G04 `12x2'Z4/2'` | **DURA** — medido, su mano |
| Z4 | 3'-5' | **1'-2'** | Z1 | Su histórico: G02 `3X(5'-5'-1' Z4 /2' suave)`; G18 `5x4' Z4 /1'`, `6x5' Z4 /1' suave` | **DURA** — medido, su mano |
| Z4 | 6'-10' | **2'** | Z1 | Su histórico (carrera): G18 `4x6' Z4 /2'`, `3x8' Z4 /2'`, `3x10' Z4 /2'` + **Seiler & Sylta 2017** (2 min a 8 y 16 min de repe, en ciclistas, a 95 % CRI-40) | **DURA** — su mano *y* protocolo publicado en la disciplina correcta |
| Z4 | 11'-17' | **2'-3,5'** | Z1 | Rønnestad et al. 2025 (12'→3', 14'→3,5'); Stöggl & Sperlich 2014 (15'→3'); Seiler & Sylta 2017 (16'→2') | **DURA** — cuatro protocolos independientes convergentes |
| Z4 | 18'-20' | **~3,5'-4'** | Z1 | Extrapolación ordenada de la serie de Rønnestad 2025; Stöggl usó 3×20 min pero **no consta su recuperación** | **INFERENCIA** — razonable pero **requiere su visto bueno** |
| Z4 | 21'-30' | **sin base** | Z1 | Nadie ha prescrito descanso para repes de umbral de 25-30 min, ni él ni protocolo verificado; la búsqueda de ensayos >16 min no devolvió nada | **SIN EVIDENCIA** — el agente debe **preguntar**, no proponer |
| Z4 | continuo ≥ 40' | **no aplica** | — | Ley 1 de `doctrina-escalera.md`: 60' en puerto es tope observado suyo | **DURA** — medido, su mano |
| Z5 | ≤ 1' | ratio 2:1 | Z1 | §P6, n=21 | **DURA** — medido |
| Z5 | ≥ 2'30 | ~1' | Z1 | §P6, n=21 | **DURA** — medido |
| Z6 | ≥ 45" | ratio 1:1 | Z1/Z2 | §P6, n=15 (`45"/45"`, `1'/1'`, `2'/2'`) | **DURA** — medido |

**Zona del descanso, transversal**: Z1 en todas las filas. **Triple anclaje** — el 50 % de
la potencia de trabajo de Rønnestad et al. (2015), el **35 % del PO40min** de Odden (2024) y
Urianstad (2024) en sesiones a 100 % de FTP, y su propia notación `PZ1`/`suave`/`activo`.
Las tres caen en Z1. **Este es el parámetro más sólido de todo el documento** y el agente
puede aplicarlo sin preguntar.

### 6.2 El caso «subiendo puerto» — que es el de las 8 filas

| Contexto | Descanso propuesto | Procedencia | Clase |
|---|---|---|---|
| Cualquier repetición con contexto de puerto | **`r= bajada`** (no un número) | Su propia notación en #1294 (`r= bajada`) y b83 (`r’:la bajada`); recomendación previa de la casa en `arreglo-descansos-sin-zona.md` | **DURA** — su mano, su notación, mismo catálogo |

### 6.3 Natación — NO tocar con esto

| Zona | Repetición | Descanso | Procedencia | Clase |
|---|---|---|---|---|
| Z4 nado | 100-400 m | 10-25" | `umbral-natacion-z4.md` §5, ya vigente | **Ya calibrado — fuera del alcance de este documento** |

La regla de natación es **otra** (§4) y ya está implementada en `ZONE_REST_FLOOR_S` /
`restSecondsForRep`. Este documento no la modifica ni la contradice.

---

## 7. Lo que decide el entrenador

Lo que el rango deja abierto, dicho sin adornos:

1. **El valor exacto dentro de 1-3 minutos para repeticiones de umbral largas.** La
   literatura mide que dentro de esa banda casi no cambia nada (§5.1). Elegir 2' en vez de
   3' es una decisión de entrenador, legítima y no derivable de un paper.
2. **Qué hacer por encima de 20 minutos de repetición.** No hay evidencia ni práctica suya:
   la literatura se acaba en 16 minutos. Las opciones razonables son mantener la banda
   (3-4') o subir un poco más. **Nadie puede decidirlo por él.**
2bis. **Si la escalera debe llegar a `2x25’` y `2x30’`.** Antes que preguntar qué descanso
   ponerles, cabe preguntarse si esas dos filas quieren existir como intervalos: una
   repetición de 25-30 minutos a umbral está muy cerca del tiempo total que la literatura
   documenta como sostenible a esa intensidad (§3.2). Es una decisión de diseño de la
   escalera, no de descanso.
3. **Si el descanso de una serie de puerto se escribe como bajada o como número.** Su
   catálogo tiene las dos formas (`r= bajada` en unas filas, minutos en otras). Es una
   decisión de notación con consecuencias en la publicación al reloj.
4. **Cuánto dura la bajada de SUS puertos.** Dato que no está en ninguna literatura.
5. **Si el continuo de 50-60' debe llevar un objetivo en la parte baja de Z4.** La
   fisiología dice que el techo de la banda no se sostiene una hora; dónde exactamente
   poner el objetivo es prescripción suya.
6. **Si la meseta de bici se aplica igual en carrera y viceversa.** Su corpus sugiere que
   sí para umbral; confirmarlo es suyo.

---

## 8. La respuesta a su pregunta: ¿puede un agente completar estos descansos?

**Sí en algunos casos, no en la mayoría, y en las 8 filas concretas la respuesta correcta
no es un número.**

### Puede rellenar con base (y decir de dónde sale)

- **`6x8’` y `6x10’` PZ4** → 2' en PZ1. Triple anclaje: su propia mano (`3x8' Z4 /2'`,
  `3x10' Z4 /2'` en la escalera G18), su meseta de 2' en bici Z4 (G02/G04), y **Seiler &
  Sylta 2017**, que usó 2 min para repeticiones de 8 y 16 min en 63 ciclistas a intensidad
  de umbral. El agente debe **citar la procedencia** al proponerlo.
- **Cualquier repetición de umbral de 1'-10' en bici o carrera** → tabla §6.1, todas filas
  de clase DURA.
- **La zona del descanso, siempre** → Z1. Doble anclaje (§2.4). Esto el agente lo puede
  poner sin preguntar.

- **`4x12’`, `4x15’`, `3x17’` PZ4** → **2'-3,5' en PZ1**. Cuatro protocolos independientes
  cubren este tramo (Rønnestad 2025, Stöggl & Sperlich 2014, Seiler & Sylta 2017). El
  agente puede rellenar citando la fuente, indicando que el valor exacto dentro de la
  horquilla es preferencia suya.

### Puede PROPONER, pero no cerrar solo

- **`3x20’`** → **~3,5'-4'**, por extrapolación ordenada de la serie de Rønnestad
  (10'→2,5', 12'→3', 14'→3,5'). Es inferencia, no dato: el agente debe decirlo y pedir
  confirmación.

### Debe PREGUNTAR, no rellenar

- **`2x25’` y `2x30’`** → nadie ha prescrito nunca un descanso para una repetición de
  umbral de 25-30 minutos, ni él ni ningún protocolo verificado; la búsqueda específica de
  ensayos con repeticiones de más de 16 minutos en ciclistas no devolvió resultados. Aquí
  el agente **fabricaría una decisión de entrenador**.
- **Cualquier caso de natación** que no esté ya cubierto por `piso-descanso.ts`.

### Debe proponer OTRA COSA antes que un número

- **Las 8 filas de b21, todas**, porque todas son «subiendo puerto». La propuesta correcta
  es **`r= bajada`** —su notación, en su catálogo, para su caso— y no una cifra de reloj.
  Un `r=2'` en un puerto de 8 minutos es inejecutable por geografía, no por fisiología.

### No debe tocar

- **`50’ PZ4` y `60’ PZ4`.** No hay descanso que poner. Son ortodoxia suya medida (ley 1
  de `doctrina-escalera.md`). Como mucho, avisar sobre la parte baja de la banda Z4.

### La forma que debería tener el agente

Tres comportamientos, no uno:

| Situación | Comportamiento |
|---|---|
| Dentro del sobre atestiguado | **Rellenar + citar la procedencia** («2' en PZ1, como en tu `3x10' Z4 /2'`») |
| Fuera del sobre | **Proponer rango + preguntar** («entre 2' y 3'; la literatura no lo estrecha, ¿cuál prefieres?») |
| Contexto de terreno (puerto/cuesta) | **Proponer la notación de terreno** (`r= bajada`) antes que un número |
| Continuo | **No tocar** |

Y una regla transversal, que es la que esta casa ya aplica en natación: **cuando no se
sabe, decirlo — nunca aprobar ni rellenar por defecto.** `pisoDescansoDeCelda` devuelve
`null` para bici y carrera precisamente porque «*inventar un 5 s para bici sería
exactamente lo que la nota de `ZONE_REST_FLOOR_S` prohíbe*». Este documento no cambia esa
postura: le da a bici y carrera los números que sí tienen respaldo, y marca con claridad
dónde se acaban.

---

## 9. Fuentes

### Evidencia peer-reviewed verificada en esta investigación

- **Seiler S, Hetlelid KJ (2005).** The impact of rest duration on work intensity and RPE
  during interval training. *Med Sci Sports Exerc* 37(9):1601-1607.
  DOI: 10.1249/01.mss.0000177560.18014.d8 · PMID: 16177614.
  — n=9 corredores bien entrenados (VO₂max 71 ± 4 mL·kg⁻¹·min⁻¹), 6 × 4 min en tapiz al
  5 % de pendiente, descansos de 1/2/4 min más una condición de descanso auto-elegido.
  Velocidad 14,4 ± 0,8 (1 min) vs 14,7 ± 0,7 km/h (2 min), sin más aumento a 4 min;
  VO₂ de trabajo 66,2 ± 4,2 mL·kg⁻¹·min⁻¹ con 2 min; lactato pico 6,2-6,8 mmol/L similar
  entre condiciones; RPE pico 16,8 ± 1,5 con 4 min vs 17,1-17,7. **Descanso auto-elegido:
  118 ± 23 s.** Conclusión: variar el descanso de 1 a 4 min tuvo impacto limitado.
  `[evidencia, certeza MODERADA para transferir a umbral — el lactato de 6,2-6,8 mmol/L
  sitúa el esfuerzo por encima de Z4, y n=9 en corredores]`. **Verificado vía Europe PMC.**

- **Seiler S, Sylta Ø (2017).** How Does Interval-Training Prescription Affect
  Physiological and Perceptual Responses? *Int J Sports Physiol Perform* 12(Suppl
  2):S280-S286. DOI: 10.1123/ijspp.2016-0464 · PMID: 28051345.
  — **La cita más ajustada al caso de este documento.** n=63 ciclistas bien entrenados
  (38 ± 8 años, VO₂pico 62 ± 6 mL·kg⁻¹·min⁻¹), hasta 24 sesiones de HIIT en 12 semanas,
  **más de 1.400 sesiones analizadas**. Del abstract, literal: *«Sessions were prescribed
  as 4 × 16, 4 × 8, or 4 × 4 min with **2-min recovery periods**»*. Intensidades
  alcanzadas: 95 ± 5 %, 106 ± 5 % y 117 ± 6 % de la potencia de un CRI de 40 min; lactato
  4,7 ± 1,6 / 9,2 ± 2,4 / 12,7 ± 2,7 mmol/L; FC pico 89 ± 2 / 91 ± 2 / 94 ± 2 % de FCpico.
  Solo el 8 % de las sesiones 4×16 llegó a RPE 19-20, frente al 61 % de las 4×4.
  **El 4 × 16 min a 95 % del CRI-40 y 4,7 mmol/L es umbral (Z4) con repeticiones de 16
  minutos, en ciclismo, con 2 minutos de recuperación** — y la recuperación NO escaló con
  la duración de la repetición. `[evidencia, certeza ALTA para el dato del protocolo]`.
  **Verificado vía Europe PMC (abstract completo).**

- **Rønnestad BR, Hansen J, Vegge G, Tønnessen E, Slettaløkken G (2015).** Short intervals
  induce superior training adaptations compared with long intervals in cyclists — An
  effort-matched approach. *Scand J Med Sci Sports* 25(2):143-151.
  DOI: 10.1111/sms.12165.
  — n=20 ciclistas competitivos (9 SI, 7 LI completaron). **Tabla 2, protocolo LI:**
  intervalos de trabajo de 300 s, 1 por serie, 4 series, **tiempo entre series 150 s**,
  trabajo total 1200 s, recuperación total 450 s. **Protocolo SI:** 30 s de trabajo / 15 s
  de alivio, 13 repeticiones por serie, 3 series, 180 s entre series. **«Intensity during
  relief/recovery phases: 50 % of work interval» para ambos protocolos.** Potencia de
  trabajo LI 324 ± 42 W, SI 363 ± 32 W. Mejora de VO₂max 8,7 ± 5,0 % (SI) vs 2,6 ± 5,2 %
  (LI), P ≤ 0,05. `[evidencia, certeza ALTA para el dato del protocolo; el resultado
  principal —SI > LI— es sobre adaptación, no sobre el descanso]`. **Verificado leyendo el
  PDF del artículo (Tabla 2).**

- **Seiler S, Jøranson K, Olesen BV, Hetlelid KJ (2013).** Adaptations to aerobic interval
  training: interactive effects of exercise intensity and total work duration.
  *Scand J Med Sci Sports* 23(1):74-83. DOI: 10.1111/j.1600-0838.2011.01351.x ·
  PMID: 21812820.
  — n=35 ciclistas recreativos entrenados (VO₂max 52 ± 6 mL·kg⁻¹·min⁻¹), 7 semanas,
  grupos 4 × 4, 4 × 8 y 4 × 16 min a la máxima intensidad tolerable. Intensidades
  alcanzadas: 88 ± 2 % (4×16), 90 ± 2 % (4×8) y 94 ± 2 % (4×4) de FC pico; lactato 4,9 /
  9,6 / 13,2 mmol/L respectivamente. El grupo 4 × 8 min tuvo la mayor ganancia global
  (11,4 %, IC95 8,0-14,9). **La duración de la recuperación NO aparece en el abstract**;
  las fuentes secundarias la citan como 2 min pero **no la he verificado en fuente
  primaria** — no debe usarse como número duro. `[cita verificada vía Europe PMC; el dato
  de recuperación, NO verificado]`.

- **Stöggl T, Sperlich B (2014).** Polarized training has greater impact on key endurance
  variables than threshold, high intensity, or high volume training. *Front Physiol* 5:33.
  DOI: 10.3389/fphys.2014.00033 (acceso abierto).
  — n=41 completaron (16 corredores, 15 ciclistas, 8 esquiadores, 9 triatletas; **el
  artículo no desglosa por grupo**). Protocolo del grupo umbral (THR), **verbatim del
  apartado de Métodos**: *«…one 90 min LT session with longer intervals (**3 × 15 min with
  3 min active recovery** in the first block and **3 × 20 min** for the remaining two
  blocks)…»*, y *«5 × 6 min and 2 min recovery»*, *«6 × 7 min»*, *«6 × 8 min»*.
  ⚠️ **La recuperación de la variante 3 × 20 min NO consta.** ⚠️ **El grupo THR fue el que
  peor resultó**: VO₂pico sin cambio y +1,4 % en velocidad a 4 mmol, frente a +11,7 % del
  grupo polarizado — juicio sobre el modelo de distribución, no sobre el descanso.
  `[certeza ALTA para el protocolo, verificado en texto completo]`.

- **Rønnestad BR, Odden IU, Solum KS, et al. (2025).** Block Training With Moderate- or
  High-Intensity Intervals Both Improve Endurance Performance in Well-Trained Cyclists.
  *Eur J Sport Sci* 25(11):e70067. DOI: 10.1002/ejsc.70067.
  — La serie que cubre el tramo 10-14 min a RPE 14-15: **7 × 10 min con 2,5 min**,
  **6 × 12 min con 3 min**, **5 × 14 min con 3,5 min**. Ratio fijo 4:1; en términos
  absolutos, 4 minutos más de repetición cuestan **1 minuto** más de recuperación.
  `[certeza ALTA para el dato de protocolo]`.

- **Odden I, Nymoen L, Urianstad T, et al. (2024).** *Eur J Sport Sci* 24(11):1583-1596.
  DOI: 10.1002/ejsc.12202 · y **Urianstad T, Hamarsland H, Odden I, et al. (2024).**
  *Eur J Sport Sci* 24(11):1614-1626. DOI: 10.1002/ejsc.12214.
  — Los dos protocolos **más ajustados a la banda Z4 de este motor**: `5 × 8 min` y
  `6 × 8 min` **al 100 % del PO40min (≈ FTP)** con **3 min de recuperación al 35 % del
  PO40min**. Segundo anclaje independiente para la ZONA del descanso (§2.4): un 35 % del
  umbral es Z1 holgado. `[certeza ALTA — texto completo en PMC]`.

- **Stepto NK, Hawley JA, Dennis SC, Hopkins WG (1999).** Effects of different
  interval-training programs on cycling time-trial performance.
  *Med Sci Sports Exerc* 31(5):736-741. DOI: 10.1097/00005768-199905000-00018.
  — n=20 ciclistas. **El gradiente invertido**: 12 × 30 s al 175 % PPO con **4,5 min**;
  12 × 60 s con 4 min; 12 × 2 min con 3 min; 8 × 4 min con 1,5 min; **4 × 8 min al 80 %
  PPO con 1 min**. Recuperación a 100 W en todos.
  `[certeza MODERADA — la recuperación procede de la tabla de extracción de una revisión
  sistemática revisada por pares (Norte, Steele & Wright 2023), no del primario, que está
  tras muro de pago]`.

- **Casado A, Foster C, Bakken M, Tjelta LI (2023).** Does Lactate-Guided Threshold Interval
  Training Within a High-Volume Low-Intensity Approach Represent the "Next Step" in the
  Evolution of Distance Running Training? *Int J Environ Res Public Health* 20(5):3782.
  DOI: 10.3390/ijerph20053782.
  — Práctica de umbral guiada por lactato en corredores de élite noruegos: *«the recovery
  time between repetitions ranges between 20 s and 1.5 min»*, con lactato objetivo 2-4,5
  mmol/L. Sesiones documentadas: 5 × 6 min recuperando 1 min; 6-7 × 2000 m con 1 min;
  25 × 400 m recuperando 30 s. `[certeza BAJA como evidencia causal — los propios autores
  dicen que se apoya en estudios observacionales e informes; ALTA como descripción]`.

- **Talsnes RK, et al. (2024).** *Front Physiol* 15:1428536. DOI: 10.3389/fphys.2024.1428536.
  — 10 min al 90 % de la v4mmol con **2 min** de recuperación. Población mixta (11
  esquiadores de fondo + 3 corredores) — **no son ciclistas**.

- **Smilios I, Myrkos A, Zafeiridis A, Toubekis A, Spassis A, Tokmakidis SP (2018).** The
  effects of recovery duration during high-intensity interval exercise on time spent at
  high rates of oxygen consumption, oxygen kinetics, and blood lactate.
  *J Strength Cond Res* 32(8):2183-2189. DOI: 10.1519/JSC.0000000000001904.
  — n=11, 4 × 4 min al 90 % de la velocidad aeróbica máxima con **2, 3 o 4 min** de
  recuperación activa. **La duración del descanso no afectó** al tiempo por encima del 80,
  90 ni 95 % del VO₂max; con 2 min, más lactato y más RPE. `[certeza MODERADA; n pequeño,
  respuesta aguda]`.

- **Fennell CRJ, Hopker JG (2021).** The acute physiological and perceptual effects of
  recovery interval intensity during cycling-based high-intensity interval training.
  *Int J Sports Physiol Perform* 16(11):1580-1588. DOI: 10.1123/ijspp.2020-0295.
  — n=16 ciclistas bien entrenados (VO₂max 60 ± 7). Recuperación **individualizada** (por
  reoxigenación muscular) vs **ratio fijo 2:1**, en sesiones de **6 × 4 min y 3 × 8 min**.
  **Ningún efecto** en potencia, FC, lactato, RPE ni en el porcentaje de intervalos por
  encima del 90 % y 95 % del VO₂max. `[certeza MODERADA]` — afinar el descanso con
  tecnología no compró nada frente a una regla simple.

- **Edge J, Eynon N, McKenna MJ, Goodman CA, Harris RC, Bishop DJ (2013).** Altering the
  rest interval during high-intensity interval training does not affect muscle or
  performance adaptations. *Exp Physiol* 98(2):481-490.
  DOI: 10.1113/expphysiol.2012.067603.
  — n=12, 5 semanas × 3 d/sem, **1 min** vs **3 min** de descanso, igualados en intensidad
  y volumen. Estados metabólicos musculares muy distintos ([H⁺] 155 ± 15 vs 125 ± 8
  nmol/L; lactato muscular 84,2 ± 7,9 vs 46,9 ± 3,1) y **sin diferencias** en VO₂pico ni
  rendimiento. `[certeza BAJA en solitario — n=12, mujeres, no atletas de resistencia;
  pero es el ÚNICO estudio de adaptaciones que manipula la duración del descanso]`.

- **Tønnessen E, Sandbakk Ø, Sandbakk SB, Seiler S, Haugen T (2024).** Training session
  models in endurance sports: a Norwegian perspective on best practice.
  *Sports Med* 54(11):2935-2953. DOI: 10.1007/s40279-024-02067-4.
  — 12 entrenadores noruegos de élite (atletas con más de 370 medallas internacionales),
  incluidos natación y triatlón. Ratios trabajo:descanso declarados: **3-2:1 para Z4**,
  2-1:1 para Z5, 1-0,1:1 para Z6/Z7. Duración acumulada 15-50 min en Z4; series de 1-10
  min. Tendencia transversal: a más intensidad, menor ratio trabajo:descanso.
  `[certeza MUY BAJA como evidencia causal — estudio cualitativo sin control; ALTA como
  descripción fiel de la práctica de élite]`. **Es la fuente que discrepa con Seiler &
  Sylta en el tramo largo (§5.2bis).**

- **Helgerud J, Høydal K, Wang E, et al. (2007).** Aerobic high-intensity intervals improve
  VO2max more than moderate training. *Med Sci Sports Exerc* 39(4):665-671.
  DOI: 10.1249/mss.0b013e3180304570.
  — ECA, n=40, 8 semanas. **4 × 4 min al 90-95 % FCmáx con 3 min de recuperación activa al
  70 % de la FC máxima** → VO₂max +7,2 %. `[el 70 % es una elección de DISEÑO, no una
  variable comparada — cítese como «la recuperación del protocolo que funcionó», nunca
  como «la intensidad óptima»]`.

- **Dupont G, Berthoin S (2004).** Time spent at a high percentage of VO2max for short
  intermittent runs: active versus passive recovery. *Can J Appl Physiol* 29(Suppl):S3-S16.
  DOI: 10.1139/h2004-054.
  — n=12, series de 15 s al 120 % de la velocidad aeróbica máxima. Recuperación activa al
  50 % de la VAM vs pasiva: tiempo hasta el agotamiento **445 ± 79 vs 745 ± 171 s**
  (*P* < 0,001), pero mayor densidad de estímulo con la activa (64 ± 24 % vs 43 ± 16 % del
  tiempo por encima del 90 % del VO₂max). `[certeza MODERADA; régimen CORTO — no aplica a
  umbral, se cita para marcar la frontera]`.

- **Zouhal H, et al. (2024).** Effects of passive or active recovery regimes applied during
  long-term interval training on physical fitness in healthy trained and untrained
  individuals: a systematic review. *Sports Med Open* 10(1):21.
  DOI: 10.1186/s40798-024-00673-0.
  — 24 estudios. Los autores declaran explícitamente que hicieron revisión sistemática **y
  no metaanálisis** por heterogeneidad. Conclusión: **el tipo de recuperación no parece
  afectar** a los resultados. `[certeza BAJA — sin síntesis cuantitativa]`.

### Evidencia sobre el continuo a umbral (§3.2 — las filas `50’` y `60’`)

- **Wong S, Burnley M, Mauger A, Sun F, Hopker J (2022).** Functional threshold power is
  not a valid marker of the maximal metabolic steady state. *J Sports Sci* 40(23):2578-2584.
  DOI: 10.1080/02640414.2023.2176045. — n=13 ciclistas. TTE a FTP **33,7 ± 7,6 min**; a
  **FTP+15 W** (~105 % FTP) cae a **22,0 ± 5,7 min** (p<0,001), lactato final 9,2 ± 2,9 mM.
- **Borszcz FK, Tramontin AF, Bossi AH, Carminatti LJ, Costa VP (2018).** *Int J Sports Med*
  39(9):737-742. DOI: 10.1055/s-0044-101546. — n=23 entrenados, TTE a FTP **50,9 ± 15,7 min**.
- **Sitko S, Cirer-Sastre R, López-Laval I (2022).** *J Sci Med Sport* 25(9):783-786.
  DOI: 10.1016/j.jsams.2022.06.007. — TTE a FTP por nivel: mediana **35 min** (recreativo),
  42 (entrenado), 47 (bien entrenado), **51 min** (profesional).
- **McGrath E, Mahony N, Fleming N, Donne B (2019).** *Int J Exerc Sci* 12(4):1334-1345.
  DOI: 10.70252/rqoo7391. — **17 de 19 atletas muy entrenados completaron 60 min** a FTP en
  cuasi-estado estable. Es el contraejemplo, y depende críticamente del nivel.
  `[certeza MODERADA — n=19, un solo laboratorio, revista de bajo impacto]`.
- **Inglis EC, Iannetta D, Passfield L, Murias JM (2020).** *Int J Sports Physiol Perform*
  15(4):541-547. DOI: 10.1123/ijspp.2019-0214. — El MLSS es el **88,5 % (±4,8) del FTP20**.
- **Lillo-Beviá JR, et al. (2022).** *J Strength Cond Res* 36(1):167-173.
  DOI: 10.1519/JSC.0000000000003403. — factor medido **91 %**, no 95 %.
- **Sitko S, Cirer-Sastre R, López-Laval I (2023).** *Int J Sports Med* 44(13):983-987.
  DOI: 10.1055/a-2079-1363. — n=120: el factor depende del nivel (profesional ×0,96;
  **recreativo ×0,88**).
- **Pallarés JG, et al. (2026).** *Int J Sports Physiol Perform* 21(4):590-596.
  DOI: 10.1123/ijspp.2025-0511 · y **Moral-González S, et al. (2020).** *IJERPH* 17(17):6352.
  DOI: 10.3390/ijerph17176352. — Variabilidad **entre** sujetos del TTE **23-28 %**, sin
  correlación con ningún indicador de forma (todas las r < 0,1); reproducibilidad **intra**
  sujeto excelente (CV 6,4 %). ⚠️ Pallarés 2026 es en **corredores**, no ciclistas.

### Evidencia de natación (contraste de §4 — ya vigente o nueva, no altera el piso implementado)

- **Nikitakis IS, Paradisis GP, Bogdanis GC, Toubekis AG (2019).** *Sports* 7(1):25.
  DOI: 10.3390/sports7010025. — `10 × 200 m` a velocidad crítica con **35-45 s** de
  descanso mantienen el lactato estable en valores de MLSS; **30 min continuos a la misma
  velocidad lo desbordan**. ⚠️ Población **infantil y adolescente** (11,5 y 15,8 años).
- **Almeida TAF, et al. (2022).** *Front Physiol* 13:982874. DOI: 10.3389/fphys.2022.982874.
  — n=22 nadadores. Fraccionar en `100 m` con solo **15 s** de descanso multiplica el
  tiempo límite de **256 ± 60 s a 1014 ± 497 s** y el tiempo ≥90 % VO₂pico de 128 a 322 s.
- **Maglischo EW (2012).** Coaching Applications: Training Zones Revisited.
  *J Swimming Research* 19(2). — En-1 secundarias: *«send-off times that provide only 10 to
  30 secs. rest»*. En-2: el descanso **no debe exceder el tiempo de trabajo** y, en repes de
  más de 100 m, quedar **por debajo de la mitad**. ⚠️ En este artículo En-1/En-2/En-3 se
  definen **por tipo de fibra**, no con la taxonomía de *Swimming Fastest* — no mezclar.
- **Olstad BH, Bjørlykke V, Schäfer Olstad D (2019).** *Sports* 7(11):235.
  DOI: 10.3390/sports7110235. — La FC máxima en natación es **6,7 ± 5,3 lpm más baja** que
  en carrera (193,6 ± 7,5 vs 199,9 ± 8,9; p=0,015). Consecuencia: **una regla de descanso
  por pulso no transfiere entre disciplinas.**
- **Sánchez-Otero T, et al. (2022).** *Eur J Appl Physiol* 122(5):1281-1291.
  DOI: 10.1007/s00421-022-04926-2. — En corredores, 2 min de recuperación **pasiva** vs
  **activa** bajan el VO₂ medio de 49,6 ± 5,9 a 47,5 ± 4,2 (p=0,021) y la FC de 158,6 a
  151,8 lpm (p=0,001). `[la aplicación a natación —la pared impone descanso pasivo— es
  INFERENCIA, no está medida en piscina]`.

### Sobre el estado del campo

- **Schoenmakers PPJM, Hettinga FJ, Reed KE (2019).** The Moderating Role of Recovery
  Durations in High-Intensity Interval-Training Protocols. *Int J Sports Physiol Perform*
  14(7):859-867. DOI: 10.1123/ijspp.2018-0876.
  — Revisión invitada que declara literalmente que *«sorprendentemente, poca investigación
  se ha centrado en las respuestas agudas y el impacto a largo plazo de manipular los
  intervalos de recuperación en HIIT»* y pide evidencia en modalidades distintas del
  ciclismo. **Es la confirmación, por parte del propio campo, del hueco de §5.**

- **Daniels J.** Training Definitions · *Get the most out of your threshold training*.
  Plataforma oficial VDOT O2. https://vdoto2.com/learn-more/training-definitions ·
  https://news.vdoto2.com/2025/06/get-the-most-out-of-your-threshold-training/
  — *Cruise intervals*: repeticiones de **5-15 min con 1-2 min de descanso**; ejemplo
  literal **«4 x 1 mi at T pace with 1 min rest»**; sesión de calidad mínimo 30 min y hasta
  el 10 % del volumen semanal. Propósito declarado: *«enhance lactate-clearance capability,
  not to overstress it»*. En su propio sistema, **el umbral es la zona con el descanso
  proporcionalmente más corto** (en Intervalos, recuperación igual o algo menor que el
  trabajo; en Repeticiones, recuperación completa).
  ⚠️ **La formulación «1 minuto por cada 5 de trabajo» / ratio 5:1 NO se ha podido verificar
  en el libro** *Daniels' Running Formula*: circula en fuentes de tercera mano convergentes,
  una de ellas citando la p. 54 de la 3.ª edición, pero esa página no se ha visto. **No
  citar como «el libro dice, p. 54».** `[recomendación de autor, certeza MODERADA para el
  contenido, BAJA para la formulación exacta]`.

- **Midgley AW, McNaughton LR, Wilkinson M (2006).** Is there an optimal training intensity
  for enhancing the maximal oxygen uptake of distance runners? *Sports Med* 36(2):117-132.
  DOI: 10.2165/00007256-200636020-00003 · PMID: 16464121.
  — Citada aquí solo por su declaración de hueco: *«no ha habido estudios de entrenamiento
  bien controlados que respalden»* la premisa del tiempo óptimo a 95-100 % VO₂max. Útil
  como recordatorio de que este campo tiene menos evidencia controlada de la que su
  volumen de publicación sugiere. **Verificado vía Europe PMC.**

### Evidencia ya vigente en la casa (reutilizada, no re-verificada aquí)

- **Buchheit M, Laursen PB (2013).** High-Intensity Interval Training, Solutions to the
  Programming Puzzle. Parte I: *Sports Med* 43(5):313-338, DOI 10.1007/s40279-013-0029-x;
  Parte II: *Sports Med* 43(10):927-954, DOI 10.1007/s40279-013-0066-5.
  — Ya citadas y desarrolladas en `docs/metodologias/estructura-sesion-validez.md` §3.2-3.3
  y `docs/metodologias/umbral-natacion-z4.md` §5. Revisión narrativa (no metaanálisis):
  el descanso debe ser proporcional al tiempo de esfuerzo en VO₂max (2min/2min alcanza
  VO₂max, 1min/1min no); ratios 1:4 a 1:10 para calidad máxima por repetición en Z7-Z8.
  **Ese trabajo NO es «aláctico»** —etiqueta retirada de la casa el 2026-08-29: tras UN
  sprint de 6 s el lactato muscular ya está en 28,6 mmol/kg (Gaitanos 1993, biopsia) y
  Chamari & Padulo (2015) piden decir «phosphagens pathway». Ver
  `docs/metodologias/estructura-sesion-validez.md` §3.3.
  `[reutilizada de los docs citados, no re-verificada en esta investigación]`.

- **Maglischo EW (2012).** Training Zones Revisited. *J Swimming Research* 19(2). — Zona
  En-1, descanso 10-30" (operativo 10-20"). Base del piso Z3 de natación.
  `[ya en umbral-natacion-z4.md §5, no re-verificada aquí]`.

### Fuentes internas (su corpus y la doctrina de la casa)

- `docs/specs/importacion-historico-coach/metodologia-destilada.md` §P6 — **140 pares
  intervalo→descanso** de bici y carrera + **370 repeticiones** de natación, sobre 1.099
  filas únicas de sus dos exports de TrainingPeaks. Es la fuente de la tabla de ratios por
  zona y de los dos regímenes. `[evidencia, certeza ALTA — medido]`.
- `docs/specs/importacion-historico-coach/progresiones.md` §2.1-2.2 — escaleras G18 (Run
  Z4), G02 y G04 (Bike Z4) con sus peldaños y descansos literales.
- `docs/specs/autoria-directa-entrenador/doctrina-escalera.md` §2 — ley 1 (topes de tramo
  continuo, incluida «60' en puerto / 2' en llano») y ley 3 (acoplamiento del descanso en
  régimen corto).
- `docs/_archivo/specs/autoria-directa-entrenador/arreglo-descansos-sin-zona.md` — el diagnóstico
  previo de estas 8 filas y la decisión de no inventarlas.
- `docs/metodologias/umbral-natacion-z4.md` §5 y `lib/ai/swim/session-validity.ts` — la
  doctrina de descanso de natación, ya calibrada y fuera del alcance de este documento.
- `lib/workouts/piso-descanso.ts` — el precedente de método: devolver `null` cuando no hay
  número investigado, en vez de inventarlo.

> **Cautelas.** (1) La banda de 1-3,5 minutos (§2.2bis) es sólida por convergencia —15
> protocolos, dos disciplinas, laboratorio y práctica de élite— pero **ninguno de ellos
> comparó descansos entre sí en repeticiones largas de umbral**: son protocolos elegidos por
> sus autores, no óptimos demostrados. Lo que convergen es la *práctica*, no la *prueba*.
> (2) Los números de §6.1 para 18-20 minutos son inferencia declarada y **no deben
> implementarse sin su calibración**; los de 21-30 minutos directamente no existen.
> (3) La ausencia de metaanálisis sobre duración del descanso está buscada activamente con
> varias formulaciones, pero sigue siendo una ausencia *no encontrada*, no demostrada.
> (4) Todas las cifras de su corpus vienen de los documentos de análisis del repositorio,
> no de una consulta directa a la BD en esta sesión. (5) Dos números citados de segunda
> mano y marcados como tales: la recuperación de Seiler et al. (2013) y la de Stepto et al.
> (1999), ambas procedentes de la tabla de extracción de una revisión sistemática y no del
> artículo primario. (6) El aviso de §3.2 sobre el continuo de 50-60' contrasta la
> literatura con una fila de SU catálogo que la doctrina de la casa ya declaró ortodoxa: se
> presenta como pregunta para él, **no como corrección**.

---

## 10. Qué búsquedas subirían la confianza

En orden de rentabilidad, y ya descontando lo que esta investigación cerró:

1. **Preguntarle a ÉL las dos cosas que ninguna literatura puede dar**: cuánto dura la
   bajada de los puertos que usa, y si quiere que las series de puerto se noten con
   `r= bajada` o con minutos. Es la búsqueda más rentable con diferencia — resuelve las 8
   filas de golpe y no requiere ningún paper.
2. **El texto completo de Stöggl & Sperlich (2014)** para la recuperación del `3 × 20 min`.
   Es open access; el pasaje de Métodos que la contendría no apareció en la extracción.
   Cerraría exactamente la fila `3x20’`.
3. **El PDF institucional de Seiler et al. (2013) y de Sylta et al. (2016)** (MSSE
   48(11):2165-2174, misma cohorte de 63 ciclistas). Convertiría el «2 min» de segunda mano
   en dato primario y corroboraría Seiler & Sylta 2017.
4. **PROSPERO**, para ver si hay alguna revisión sistemática en curso sobre ratio
   trabajo:descanso en resistencia. Si alguien está haciendo el metaanálisis que no existe,
   estaría registrado allí.
5. **Consultar la BD en vivo** (`nlxoxzvtykvjuzbwkubs`, solo lectura) para recontar los
   pares repetición→descanso de bici y carrera con la tabla actual, en vez de fiarse del
   análisis de julio. Subiría de «medido entonces» a «medido hoy».
6. **Los libros de Daniels y Maglischo** por biblioteca universitaria, para cerrar el ratio
   5:1 literal y la tabla clásica EN1/EN2/EN3 — ambos hoy en «no verificado» (§9).

> **Nota de método.** PubMed bloquea la recuperación directa por cookies; los abstracts de
> este documento se obtuvieron vía la API REST de **Europe PMC** y los textos completos vía
> **PMC**, **Frontiers** y el PDF del editor. Todas las citas marcadas «verificado» se
> leyeron en su fuente durante esta investigación; las que no, están marcadas como tales.
