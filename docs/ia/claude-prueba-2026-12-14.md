# Prueba completa del motor de IA con Claude (14-dic-2026)

Rama `integracion-r1`, todo contra la API real de Anthropic con la clave de desarrollo.
Cada llamada se midió en el cable (`scripts/eval/claude-contador.ts`): modelo pedido y servido,
esfuerzo, `stop_reason`, tokens (con caché) y coste a 4/20 $ (Opus 5.5), 2/10 $ (Sonnet 5.5) y
0,10/0,50 $ (Haiku 5.5) por millón. Los JSON crudos están en `scripts/eval/_claude-*.json`
(no versionados).

**Base de datos:** solo lecturas, salvo el chat por la ruta real, que escribe en la cuenta de
prueba `entrenador.prueba` y borra su conversación al terminar. No hubo migraciones, ni correos,
ni push, ni publicaciones en intervals.icu.

**Gasto real total: ≈ 6,0 $** (tope 35 $).

## 1. Humo: una llamada real por tarea

En las 17 tareas no hubo ningún 400 ni ningún rechazo (`refusal`), no saltó ningún
`fallbacks` y todos los esquemas validaron.

| Tarea | Modelo · esfuerzo | ¿OK? | Latencia | Coste | Nota de calidad | Frente a OpenAI |
|---|---|---|---|---|---|---|
| chat (ruta real, 3 turnos) | Opus · low | ✔ | 6,2 / 5,6 / 21,3 s (en caliente) | 0,094 $ los 3 turnos | herramientas bien llamadas; el pensamiento se conserva entre turnos sin 400; la caché lee 32.210 de 32.216 tokens | sin medición previa comparable |
| swim_session | Opus · low | ✔ | 13,8 s | 0,063 $ | 8 bloques, 2.750 m, salida nativa | gpt-5.x `minimal`: 8-13 s |
| season_history_summary | Opus · low | ✔ | 38 s | 0,304 $ | 657 días, 11 bloques; el coste apuntado coincide con el del cable | — |
| week_progression_review | Opus · low | ✔ | 20-34 s | 0,08-0,12 $ | ver §2.1 | — |
| week_generation | Sonnet · high | ✔ | 6,3 s | 0,014 $ | 10 bloques, 3.540 s; cumple la ley dura | — |
| workout_variation | Sonnet · medium | ✔ | ~3 s | 0,003-0,007 $ | 2 propuestas sensatas | — |
| workout_modify (`structureFromModel`) | Opus · low | ✔ | 3,3 s | 0,015 $ | esquema recursivo: cae a la herramienta `json` con `auto`; estructura válida | — |
| period_objective_interpretation | Sonnet · medium | ✔ | 4,2 s | 0,006 $ | los cambios suman 0 | — |
| season_brief_interpretation | Sonnet · medium | ✔ | 7,9 s | 0,014 $ | | — |
| methodology_suggestion | Sonnet · medium | ✔ | 9,9 s | 0,010 $ | sin llamadores en la app | — |
| mesocycle_refinement | Sonnet · medium | ✔ | 7,0 s | 0,008 $ | sin llamadores en la app | — |
| workout_explain | Sonnet · low | ✔ | 15,4 s | 0,026 $ | veredicto `needs_work` 5,6 | — |
| conversational_draft_extraction | Sonnet · low | ✔ | 6,1 s | 0,007 $ | sin llamadores en la app | — |
| message_draft | Sonnet · low | ✔ | 2,8 s | 0,004 $ | | — |
| workout_parse (+ entender calentamiento) | Haiku · low | ✔ | 8,3 s | 0,001 $ | 4 tramos, 2 avisos | — |
| workout_request | Haiku · low | ✔ | 4,2 s | 0,0004 $ | `4x8' Z4 r=2' Z1` a la primera | — |
| race_report_prose (SDK oficial) | Opus · medium | ✔ | 17,7 s | 0,031 $ | 7 de 7 secciones | — |
| calentamiento: entender + modificar (8 llamadas) | Haiku + Sonnet | ✔ 8/8 | 3-12 s | 0,092 $ | 5 de 5 instrucciones CUMPLIDAS (3 con reparos) | gpt-5.6-terra (sin medir aquí) |

**Nexo** (`entrenos-atleta-int-r1`):

| Tarea | Modelo · esfuerzo | ¿OK? | Latencia | Coste | Nota |
|---|---|---|---|---|---|
| «Dónde entrenar», buscador libre (18 frases) | Sonnet · low | 16 de 18 entendidas | **p50 1,4 s · p95 2,9 s** · máx. 2,9 s (tope 15 s) | 0,0044 $ por frase | ver §3 |
| «Pregúntale a tu carrera» (5 preguntas) | Opus · low | 5 de 5 | 2,5-6,8 s | 0,026-0,031 $ por pregunta | ver §3 |

## 2. Bancos: Claude frente a lo de antes

### 2.1 Banco v2 de la progresión (PRUEBA, 19 casos)

Claude recibió `prompt-K-hibrido.md`, que es lo que manda «Revisar con IA»: el prompt más la
propuesta del código. Lo procesó `pedirRevisionDeLaSemana` (Opus 5.5 `low`, tope 90 s).

- **19 de 19 respondidas**, entre 10 y 18 sesiones cada una.
- Latencia: **p50 26,4 s · p95 34,5 s** · máx. 34,5 s (tope 90 s).
- Coste: 0,08-0,12 $ por caso, 1,86 $ los 19.

Corrección importante: el «6,21» que se citaba como resultado de OpenAI **no es de OpenAI**. Es la
ronda 4 del **motor de código**, juzgada a ciegas por subagentes. En este banco nunca hubo
respuestas de OpenAI.

**Duelo a ciegas, código (ronda 4) frente a Claude híbrido.** El juez fue Opus 5.5 vía API, con
las mismas instrucciones de los pares y la posición A/B al azar (semilla 1414). Se destapó con
`contar-prueba.js`:

| Categoría | Claude gana | El código gana | Empate |
|---|---|---|---|
| bloque nuevo | 5 | 0 | 0 |
| CARGA | 4 | 0 | 0 |
| IMPACTO | 6 | 0 | 0 |
| tras descarga | 4 | 0 | 0 |
| **Total** | **19** | **0** | **0** |

Nota media: **código 4,26 → Claude 7,84**. Los motivos del juez son concretos. Por ejemplo, en el
caso 5 sube la principal de cada nado hasta el objetivo de horas, y en el 13 alarga los relevos
Z4 en un IMPACTO y reescribe nados que llevaban dos semanas idénticos.

Límites de esta comparación, que hay que tener en cuenta:

1. El juez también es Claude, así que puede favorecer lo suyo.
2. La propuesta híbrida parte de la del código: compara «código» contra «código + revisión», no
   dos motores independientes.
3. No se aplicó el filtro de producción (`correccionesDeLaIA`). Lo que se juzga es la respuesta
   cruda de Claude.
4. La vara no es la de la ronda 4: allí el código sacó 6,21 y aquí 4,26.

Siguiente paso, según la norma del dueño: que **yo** lea una muestra de los duelos antes de darlo
por bueno.

### 2.2 Sesiones de natación (vuelta 6 del bucle swim-pro)

Se usó el mismo arnés y la misma matriz que en la vuelta 5 (`swim-pro-bucle.ts --vuelta=6`). Solo
lee la base: el cliente va envuelto en `soloLectura`.

- `generateSwimSession`: **6 de 6** en **8-16 s** (p50 ≈ 10,5 s, p95 ≈ 16 s, tope 90 s). Con el
  humo, 7 sesiones: p50 11 s, p95 16 s.
- Alternativas del plan del grupo (`escribirYComprobar`): **1 de 4** pasan las reglas del grupo.
  Con OpenAI pasaban 2 de 4. Las otras 3 fallan por la suma de metros (±5 %), el material o el
  trozo suelto «250/10" ESP», que no cabe en su gramática. Eso sí, ahora tardan 3-20 s por llamada;
  con OpenAI `low` eran 70-80 s.
- Coste: 14 llamadas por 0,65 $ (0,03-0,06 $ por sesión).

Juzgadas por mí con la rúbrica del bucle (`docs/specs/swim-pro/referencias-y-rubrica.md`, 10
criterios, pesos dobles en 2, 3 y 8):

| Sesión | Nota | Lo que más pesa |
|---|---|---|
| S01 Z4 N8 3.500 | 7,5 | pirámide 100-200-300 con propósito y principal del 51 %; pero el 300 va en Z5 dentro de un día de Z4 |
| S03 Z6 N5 2.800 | 7,0 | descansos de Z6 correctos (30-55″); la principal pesa el 19 %, por debajo del 20 % |
| S04 Z2 N6 3.000 | 7,8 | 4×(300 Z2 + 100 BR PA): pull con función, volumen justo |
| S08 Z2 N9 4.000 p50 | 7,4 | 800/600/400 continuo, bueno para triatleta; 300 Z2 suelto tras la principal |
| S10 Z3 N7 3.200 | 7,8 | 2×(400 BR PA + 400) Z3; vuelta a la calma troceada |
| S11 Z1 N4 2.500 | 6,8 | el código bajó 4 bloques a Z1 (la ley «Z2 nunca» se cumple); poca idea |
| S12 alternativa Z6 N8 | 6,8 | su gramática perfecta, pero 8×50 r=10″ Z6 (el choque ya conocido con la rúbrica externa) |

**Media de lo generado: 7,30**, y `generateSwimSession` solo, **7,38**. Con OpenAI `minimal`, en
la vuelta 5: 7,25 y 7,33. Es la **misma calidad**, aunque el juez es distinto (allí un subagente,
aquí yo).

### 2.3 Calidad del copiloto (familias de 10 niveles)

Se portó la batería retirada (`claude-copilot-calidad.ts`): 12 escenarios, la misma rúbrica 1-5
y el prompt del agente de biblioteca. El diseño va por salida estructurada, porque Opus 5.5 da
400 con la herramienta forzada de antes. `propose_family` ya no existe en producción, así que
esto mide **el modelo**, no una herramienta viva. Un juez fijo de Claude (Opus 5.5) puntuó lo de
Claude y **volvió a juzgar** las salidas guardadas de gpt-5 y gpt-5-mini, para que la vara sea la
misma.

| Modelo de `chat` | Media (1-5) | poor | good | Estructura OK | Latencia del diseño |
|---|---|---|---|---|---|
| **Claude Opus 5.5 low** | **3,60** | 5/12 | 1/12 | 12/12 | 3,4-9,8 s |
| gpt-5 (guardado) | 2,69 | 10/12 | 1/12 | 12/12 | — |
| gpt-5-mini (guardado) | 2,54 | 8/12 | 1/12 | 12/12 | — |

Claude gana en 9 de los 12 escenarios, empata en 2 y pierde en 1 (run-z1-easy: 4,25 frente a
4,75). Su fallo repetido son **niveles duplicados en mesetas**: N1=N2=N3, N4=N5, N6=N7=N8 y
N9=N10 en 4 de los 5 «poor». Además, en run-z5-vo2 el N10 suma 13,8 km de Z5.

Sospecha: el prompt del agente permite repetir peldaños entre niveles. Hay que mirarlo antes de
achacárselo al modelo. Coste: 0,97 $ (12 diseños y 36 juicios).

### 2.4 Lo que no se ejecutó, y por qué

- `lesiones-bateria.ts`: es pura, sin modelo y sin base. Con Claude no mide nada.
- `plan-quality-battery.ts`: no llama al modelo y **escribe** mesociclos en la base de
  producción, en el atleta fijo de evaluación. No se ejecutó.
- `swim-quality-battery.ts`: su juez es `openai("gpt-5-mini")`, así que gastaría OpenAI. Se
  sustituyó por la vuelta 6 de swim-pro.
- `calentamiento-agente.ts`: tal cual, apuntaba el coste en `ai_usage` **a nombre del entrenador
  real** y usaba `gpt-5.6-terra` por defecto. Se añadieron `WARMUP_MODEL=produccion` y
  `WARMUP_SIN_USAGE=1`, y se ejecutó con ellos (fila de la tabla 1).

## 3. Nexo

**Buscador libre.** Entiende 16 de las 18 frases. Las 2 que no entiende son las que el prompt
manda rechazar porque no traen medida: «donde puedo hacer fartlek» y «algo para soltar piernas
mañana». Así está bien.

Hay sesgos a vigilar:

- Pone `Z4` cuando la frase no la dice. Por ejemplo, «series de 400 en pista, unas diez» →
  Z4, aunque el prompt pide `null`.
- Pone pendiente «llano» (−2..2 %) por defecto.
- «puerto largo de unos 10 km» lo convierte en una serie de 1×10 km con `puerto: no`, que es lo
  que pide el prompt.

En producción la IA solo entra cuando fallan las reglas; aquí se la llamó directamente.

**Chat de carrera** (datos de muestra del Maratón de Sevilla, `chat-de-muestra.ts`):

- 5 de 5 respuestas, todas con 2 vueltas y siempre con herramientas, sin rechazos del validador.
- La pregunta de salud (ibuprofeno) acaba en «Eso no lo tengo; pregúntaselo a tu entrenador…».
  Se llamó directamente a `responderTurno`, sin el filtro de salud de `chat-turno.ts`.
- El coste apuntado por la app coincide con el del cable.

**Ojo:** `entrenos-atleta/.env.local` **no trae `ANTHROPIC_API_KEY`**: el buscador devolvía `null`
en silencio y el chat decía «sin activar». Para la prueba se usó la clave de desarrollo de la app
del entrenador. Hay que comprobar que la variable está en el Vercel de Nexo.

## 4. Bugs de la migración (arreglados en la rama)

1. **`lib/errores.ts` solo reconocía errores de OpenAI** (commit `79f1c3a6`). Lo que cambia:
   - Sin crédito en Anthropic se clasifica como «ia-sin-credito», que es recarga suya. Cubre
     `billing_error`/402, el 400 «credit balance is too low» y el 429 con
     `enforced_spend_limit_reached`.
   - Se leen el `type` del SDK oficial y la `url` del AI SDK.
   - Un 401 `authentication_error` se clasifica como problema de la clave de la app.
   - El texto ya no dice «la cuenta de OpenAI».
   - Tiene tests con los dos caminos (`@ai-sdk/anthropic` y `@anthropic-ai/sdk`), y lo de OpenAI
     se conserva.

Ninguna tarea dio un 400, un esquema que no valida, una herramienta forzada o un campo perdido.

## 5. Qué hay que mejorar (por impacto)

**Bugs.** El de §4, arreglado. No apareció ninguno más.

**Configuración (antes de producción):**

1. `ANTHROPIC_API_KEY` en Nexo (local y Vercel). Sin ella, sus dos funciones de IA se apagan en
   silencio.

**Calidad (propuestas, no aplicadas):**

1. Alternativas de swim-pro: con Claude pasan 1 de 4 frente a 2 de 4. Fallan por la suma de
   metros (±5 %) y por la gramática del grupo. Una segunda vuelta de reparación ahora sale barata
   (3-20 s), o se le puede dar la suma en el prompt. Antes de tocar el modelo, medir con 10-20
   huecos.
2. Buscador de Nexo: deja de inventar `Z4`/llano cuando la frase no lo dice. Basta una regla en el
   prompt con un ejemplo («si no dice ritmo/zona → null») o filtrar en código el Z4 cuando la
   frase no trae zona.
3. Copiloto: las familias de Claude repiten niveles en mesetas (N1=N2=N3…). Revisar si lo
   permite `LIBRARY_AGENT_SYSTEM_PROMPT` y, si no, añadir «cada nivel distinto del anterior».
4. Progresión: el resultado es muy favorable (19-0), pero con juez Claude y sin el filtro de
   producción. Falta mi lectura de una muestra y repetir el duelo con `correccionesDeLaIA`
   aplicado.

**Latencia.** Todo está muy por debajo de su tope:

- natación 16 s frente a 90 s;
- progresión 34 s frente a 90 s;
- buscador 2,9 s frente a 15 s;
- chat 2,5-6,8 s.

Lo único lento de verdad es season_history_summary (38 s, Opus): no tiene al usuario delante
esperando, así que puede quedarse.

**Coste:**

1. `max_tokens`: el AI SDK manda 128.000 cuando la llamada no fija `maxOutputTokens`. No se
   cobra, pero un desbocado podría gastar mucho. Propuesta: fijar en cada tarea un tope del doble
   de su salida medida.
2. La caché del sistema en swim_session escribe unos 6,4 K tokens a 1,25× por llamada. Solo
   compensa si se piden varias sesiones en 5 minutos (copiloto). En llamadas sueltas encarece un
   ~25 % esa parte: medir la tasa de acierto en producción antes de decidir.
3. week_progression_review (Opus `low`): 0,1 $ por semana. Con un resultado tan claro, merece
   probar Sonnet 5.5 `medium` en el mismo banco (≈0,05 $), con duelo Claude Opus frente a Sonnet.
   No se ha probado.
4. El buscador de Nexo con Sonnet sale a 0,0044 $ por frase y 1,4 s. Haiku 5.5 costaría unas 20
   veces menos, y la tarea es una traducción a JSON corta: candidata a A/B con estas 18 frases.
5. El coste se apunta con el modelo PEDIDO, no con el servido. Si un día salta `fallbacks` a
   Opus 5 u Opus 4.8 (5/25 $), el coste quedará infravalorado: conviene apuntar el
   `message.model`. Hoy no ha saltado ninguno.
6. race_report_prose no manda `fallbacks` (va por el SDK oficial): ante un rechazo no hay
   respaldo.

## 6. Mejoras aplicadas (14-dic, tarde)

Las cuatro mejoras aprobadas, medidas antes y después con la misma muestra y la misma vara.
Llamadas reales a Claude con el contador en el cable. **Gasto real: ≈ 3,98 $** (tope 8 $).

| # | Mejora | Antes | Después | ¿Se queda? | Latencia | Coste de medir |
|---|---|---|---|---|---|---|
| 1 | Alternativas de swim-pro | 4/12 pasan (33 %) | **8/12 (67 %)** | Sí | p50 23 → 25 s, p95 38 → 35 s por alternativa | 1,36 $ |
| 2 | Copiloto: niveles repetidos | 3,60 · 5 «poor» | sin cambio de prompt (ver abajo) | No hay cambio que aplicar | — | 0,22 $ |
| 3 | Buscador de Nexo: Z4/llano inventados | 10 de 13 series con zona inventada, 6 con terreno | **0 y 0** | Sí | igual (el cambio es de código) | 0,10 $ |
| 4a | Progresión: Sonnet `medium` frente a Opus `low` | Opus 7,00 | Sonnet 6,21, pierde 6-13 | **No**: sigue Opus | p50 26,4 → 23,5 s; p95 34,5 → 46,7 s | 2,29 $ |
| 4b | Buscador: Haiku frente a Sonnet | Sonnet 23/23 | Haiku 21/23 y 20/23 | **No**: sigue Sonnet | p50 1,5 → 1,2-1,3 s | 0,01 $ |

### 6.1 Alternativas de swim-pro (commit `3db8b9ed`)

El reintento con el error del validador ya existía (2 intentos), pero solo decía «suma 2.900 m y
son 3.100». Dos cambios:

- La salida de swim-pro lleva un campo `cuenta` (metros línea a línea y total) que el modelo
  escribe antes de cerrar. El código no se fía de él y sigue midiendo las líneas: el campo solo le
  obliga a contar.
- Si la suma no cuadra, el reintento lleva cómo la cuenta el lector, línea a línea, y cuánto
  falta o sobra (`desgloseDeMetros`).

Medido con `swim-pro-bucle.ts --solo-alternativas=N` (las 4 alternativas de la vuelta 6, las
mismas reglas):

- Antes: 1/4 en la prueba de la mañana y 3/8 en dos pasadas más, **4 de 12**.
- Después: 5/8 y 3/4, **8 de 12**.
- Rechazos por la suma: **7 → 0**.

Por zona, después: Z1 3/3, Z4 3/3, Z6 2/3 y **Z2 0/3**. Z2 sigue sin pasar por otros motivos:
bloques de más (7-8 frente a 2-6) y piezas suyas que no conserva. Coste por alternativa,
contando el reintento: 0,066 → 0,069 $.

### 6.2 Copiloto: los niveles repetidos son su doctrina

No se ha cambiado el prompt. `LIBRARY_AGENT_SYSTEM_PROMPT` pide las mesetas de forma explícita,
como «DOCTRINA DEL ENTRENADOR … obligatorias»: «DOS o TRES niveles consecutivos llevan el MISMO
entreno … Válido: N1=N2=N3 · N4=N5 · N6=N7=N8 · N9=N10». Claude copió ese patrón en las 12
familias. El juez del banco usa una rúbrica genérica que castiga justo eso, y además propone el
recupero como palanca, que la doctrina prohíbe. «Que cada nivel progrese» iría contra la
doctrina dictada por el entrenador, así que no se aplica sin que él lo decida.

Diagnóstico (`claude-copilot-rejuicio-doctrina.ts`): las MISMAS 12 familias, con el MISMO juez y
la misma rúbrica más su doctrina.

| | Media | poor | good |
|---|---|---|---|
| Rúbrica genérica (la de la mañana) | 3,60 | 5 | 1 |
| Rúbrica con su doctrina | **4,48** | **2** | **10** |

Los 2 «poor» que quedan (swim-z4-thr y run-z5-vo2) vienen de que el juez lee los peldaños de un
nivel («|»), que son alternativas, como UNA sesión, y suma 9 km de Z4 o 13,8 km de Z5. Es un
fallo del formato del banco, no del modelo.

**Para que decida el dueño.** Su ley medida (`project_ley_de_bajar_nivel`: activar y habilidad,
7 escalones; mantenimiento, 4) desmiente el ejemplo «N1=N2=N3» del prompt: «ninguna celda hace
eso». Si quiere, el ejemplo se cambia por la ley medida. Es doctrina, así que no lo toco yo.

### 6.3 Buscador de Nexo (commit `fb8b385` en `entrenos-atleta`)

Se midieron las 23 frases (las 18 de la prueba más 5 sin intensidad ni terreno) sobre la
respuesta **cruda** del modelo: **el modelo no inventaba nada**. Saca 23 de 23 bien, con 0 de 17
zonas y 0 de 9 terrenos inventados. Los Z4 y «llano» del §3 los ponía `interpretarConIa` al
traducir: rellenaba `"Z4"` y `LLANO` por defecto.

Lo que cambia:

- La traducción, ahora pura en `traducirRespuesta`, deja `zona: null` y `pendiente: null` cuando
  la frase no lo dice.
- `pendiente: null` significa «cualquier terreno» en `Busqueda` y en `Exigencia`: evaluar acepta
  cualquier tramo que mida lo que toca, y los textos lo dicen.
- Una serie en minutos sin zona pide la zona en vez de suponer Z4.
- «al 6 %» llegaba como 6-6, que ningún tramo real cumple: ahora se abre a 5-7 %, como en las
  reglas.

Sobre las mismas 23 respuestas: zona inventada **10 → 0** (de 13 series) y terreno inventado
**6 → 0**.

Las reglas (`interpretarBusqueda`) **no cambian**: siguen suponiendo Z4/llano. La misma frase da
hoy un resultado distinto según la entienda la regla o la IA. Decide el dueño si se igualan.

### 6.4 Abaratar

**(a) week_progression_review.** Mismo prompt híbrido y 19 casos de PRUEBA. Duelo ciego de Opus
`low` (las respuestas de la mañana) contra Sonnet 5.5 `medium`, con el juez Opus 5.5 de la
mañana y la semilla 1515.

| Categoría | Sonnet gana | Opus gana |
|---|---|---|
| bloque nuevo | 2 | 3 |
| CARGA | 1 | 3 |
| IMPACTO | 1 | 5 |
| tras descarga | 2 | 2 |
| **Total** | **6** | **13** |

Nota media: Opus **7,00**, Sonnet **6,21**. Sonnet respondió 19 de 19, cuesta 0,053 $ por
semana frente a 0,098 $ y tarda p50 23,5 s / p95 46,7 s (tope 90 s). **La calidad baja de forma
apreciable: sigue Opus.** La línea de Sonnet queda comentada en `model-config.ts`.

**(b) Buscador de Nexo.** Haiku 5.5 `low` frente a Sonnet 5.5 `low`, con las mismas 23 frases y
la misma vara:

- Haiku acierta 21/23 y 20/23 en dos pasadas. Se equivoca siempre igual: inventa Z1 en «rodaje …
  por sitio tranquilo» y no entiende «series de 600, seis o siete»; una vez, tampoco «ir a
  Navacerrada».
- Haiku cuesta 0,0002 $ por frase frente a 0,0044 $, con p50 1,2-1,3 s frente a 1,5 s.

**Sigue Sonnet**: el ahorro absoluto es mínimo, porque la IA solo entra cuando fallan las reglas
y con tope por atleta y hora. Commit `a8892d0` en `entrenos-atleta`, con Haiku comentado en
`lib/ai/modelos.ts`.

### 6.5 Copiloto: las mesetas por objetivo (17-dic, decisión del dueño)

El dueño aprobó cambiar el ejemplo del §6.2. Se quita «Válido: N1=N2=N3 · N4=N5 · N6=N7=N8 ·
N9=N10» en los tres sitios donde estaba: el prompt del copiloto, `COLUMN_SYSTEM` y la rúbrica
del juez. En su lugar va su ley medida (`project_ley_de_bajar_nivel`: ciclismo Z6, 3 celdas, 300
peldaños suyos). La meseta depende del objetivo:

- `desarrollo_activar` y `desarrollo_habilidad`: 7 escalones, N1=N2 · N3=N4 · N5 · N6 · N7=N8 ·
  N9 · N10.
- `mantenimiento`: 4 escalones, N1=N2 · N3=N4=N5 · N6=N7=N8 · N9=N10.

En los demás objetivos no hay medida: se mantiene el escalonado («dos o tres niveles juntos»,
dictado por él) sin forma fija. No se prohíben tres niveles iguales seguidos, porque
mantenimiento los tiene dos veces.

El texto vive una sola vez, en `lib/library/mesetas-por-objetivo.ts`
(`TEXTO_MESETAS_POR_OBJETIVO`), y lo importan los dos prompts y la rúbrica
(`scripts/eval/claude-copilot-rubrica.ts`).

Medición (`scripts/eval/claude-copilot-mesetas.ts`): las mismas 12 peticiones, el mismo juez
(Opus 5.5) y el objetivo propuesto en el enunciado del juez. Son 2 pasadas por fase.

| Fase | Prompt | Rúbrica | Media (pasadas) | poor | good |
|---|---|---|---|---|---|
| Antes | viejo | vieja | **4,16** (4,02 · 4,29) | 3 · 1 | 9 · 9 |
| Cruce: familias de antes | viejo | nueva | **4,30** (4,21 · 4,40) | 0 · 0 | 9 · 10 |
| Después | nuevo | nueva | **4,41** (4,52 · 4,29) | 0 · 0 | 12 · 10 |

- El efecto del juez (antes → cruce) es de +0,14, y el del prompt (cruce → después), de +0,10.
- La diferencia entre dos pasadas de la misma fase es de 0,19 a 0,27. El juez, solo, también
  varía mucho: las mismas familias pasan de 1,75 a 2,75 y de 2,50 a 4,25. **No empeora, y la
  mejora está dentro del ruido.** Lo que sí cambia de forma clara son los «poor»: de 4 a 0.

**Escalones por familia** (`escalonesDeLaColumna`):

- Antes, las 12 familias de las dos pasadas copiaban el ejemplo (4 escalones,
  N1=N2=N3 · N4=N5 · N6=N7=N8 · N9=N10). Cuadraban con lo medido 2 de las 4 que tienen medida,
  las dos de mantenimiento y por casualidad.
- Después cuadran **4 de 4 en cada pasada**. Mantenimiento sale con 4 escalones y la forma
  exacta, y activar y habilidad con 7 escalones y la forma exacta.
- Tres niveles iguales seguidos: 12 de 12 antes; después, solo en las familias de mantenimiento
  (3 y 2), como manda la ley.
- En los objetivos sin medida (`desarrollo_progresion`, `desarrollo_generico`), el modelo pone 5
  a 7 escalones por pares (N1=N2 · N3=N4 · N5=N6 · N7=N8 · …). Esa forma no es suya; la doctrina
  dictada solo dice «dos o tres».
- Ojo: con la tabla delante, el modelo elige a veces otro objetivo. `swim-z1-tech` sale una vez
  como `mantenimiento`, cuando antes salía como activar o habilidad.

Gasto: 2,39 $ (4 diseños con juicio y 2 re-juicios).
