# Natación: revisión de lo que hay (Swim Pro y «Pide un entreno»), 17-oct-2026

> Encargo del entrenador: «vamos con el de natación también… lo que importa es que salga
> todo variado» y «ojo, hay que revisar bien los metros para que cuadren». Después cambió el
> alcance: «no se trata de generar de nuevo todo, sino de ver lo que hay hecho».
>
> Esto es una **revisión**: no hay repertorio, prompt ni módulo nuevo. Hay un solo arreglo
> (§4) con su test. Todo lo demás son propuestas (§5) para que él decida.
>
> **La calidad real no está probada contra el modelo:** en el entorno de la revisión no había
> clave de OpenAI ni de Supabase. Lo de abajo sale de leer el código, de ejecutar las
> funciones puras con sus textos reales y de consultar la BD en solo lectura.

## 1. Inventario

### 1.1 Swim Pro (el copiloto de natación): vivo

| Pieza | Dónde | Quién lo llama | Estado |
|---|---|---|---|
| Identidad «Swim Pro» | `lib/ai/agent-identity.ts:103-121` | router y chat | vivo |
| Prompt | `lib/ai/swim-agent-prompt.ts` | `app/api/chat/route.ts:25` | vivo |
| 9 herramientas | `lib/ai/swim-tools.ts:1472-1482` (`generate_swim_session`, `vary_swim_session`, `generate_swim_block`, `vary_swim_block`, `generate_swim_ladder`, `transform_swim_workout`, `propose_swim_warmups`, `generate_swim_technique_block`, `edit_swim_part`) | `lib/ai/tools.ts:4477` (spread) y `NATACION_TOOLS`, `lib/ai/agent-tools.ts:95-111` | vivo, solo en el chat del copiloto |
| Formas de la principal | `lib/ai/swim/main-patterns.ts` (recto, roto, compuesto, pirámide, progresivo) | `swim-generator.ts`, `swim/edit-part.ts` | vivo, solo Swim Pro |
| Repertorio de técnica (drills nombrados por carencia) | `lib/ai/swim/technique-drills.ts:267` | `swim/technique-block.ts`, `swim-tools.ts` | vivo, solo Swim Pro |
| Rúbrica de calidad | `lib/ai/swim/session-quality-rubric.ts` | `expert-checks.ts`, `swim-generator.ts` | vivo |
| Guardarraíl de la salida | `lib/ai/swim/session-validity.ts:363` (`checkSendOffRestFloor`) | `lib/workouts/piso-descanso.ts:109` (`salidasBajoPiso`) | **`salidasBajoPiso` no lo llama nadie fuera de sus tests**: dormido |
| Revisión experta | `lib/ai/swim/expert-review.ts` | `app/(app)/library/expert-review-action.ts` | vivo |

Pendiente de las specs (`swim-pro-por-partes.md` §6, `swim-pro-tecnica.md` §7): F2 (el rol
de la parte sobrevive al guardado; la migración sigue escrita y sin aplicar), la UI por
segmento, `compose_swim_session` y `swap_from_library`.

### 1.2 Su glosario: la única fuente del vocabulario

`lib/workouts/vocabulario-natacion.ts`: `SWIM_VOCAB` (material, modo, estilo),
`SWIM_MARK_PATTERNS` (RESP C3/C5, C6 PAT, 4 POS, N1BZ, PUÑOS, VML, GAMBRILL, PMD, PM, TOPE…),
`SWIM_PHRASES` (MAT CRUZ) y `GLOSARIO`, todo dictado por él (12 y 28 de agosto). Lo usan
el lector (`parser.ts:32`) y los títulos de calentamiento. **Swim Pro no lo usa**: trabaja con
los campos `equipment`, `stroke` y `mode` de la estructura.

### 1.3 «Pide un entreno» en natación: no usa nada de Swim Pro

`components/library/pide-un-entreno.tsx` → `app/(app)/library/pedido-actions.ts` →
`lib/library/pedido/pedir.ts` → `lib/ai/pedido-de-entreno.ts` → `verificar.ts`, `marco.ts`,
`descansos.ts`, `dosis.ts`, `dureza.ts`. `pedido-de-entreno.ts` no importa nada de
`lib/ai/swim/` ni del glosario. `relleno.ts` devuelve `null` en el agua (no hay resto en
nado al copiar una sesión puesta).

## 2. Variedad y vocabulario: por qué sale pobre

1. **Ejemplos.** `EJEMPLOS_DE_NOTACION` (`pedido-de-entreno.ts:114-122`) solo trae UN texto de
   natación, el de natación·Z6 (`3x(5x50Z6 C/1’30) R=100Z1`, workout 1). `ejemplosParaElPrompt`
   quita los de la zona pedida (`:203`). **En natación·Z6, la zona donde más escribe él (330
   peldaños), la IA no ve ningún ejemplo de natación**: solo `8x1’ cuesta 5-7% PZ6…` y
   `10x2’Z4…`. Comprobado ejecutando `ejemplosParaElPrompt`.
2. **Reglas.** `REGLAS_DE_SINTAXIS` (`:124-133`) dice del agua solo «metros sin unidad,
   múltiplos de 25» y `C/…`. Nada de material (AL, PA, TUBO, BR, PN), respiración (RESP C3/C5),
   estilos (ESP, BZ, EST), sus ejercicios (PUÑOS, PMD, GAMBRILL, VML) ni contrastes. La IA no
   sabe que puede usarlos.
3. **Su biblioteca es parca; su histórico no.** Sus `workouts` de natación casi no tienen
   vocabulario técnico: en todo el catálogo de nado solo salen `%RZ6` (40), `REMADAS/TÉCNICA/NADO`
   (12) y `BR PA` (9). Lo rico está en lo planificado de TrainingPeaks (`corpus_sesiones`, 298
   de natación): PROG 127, AL 87, ESP 77, PN 64, PA 63, TOPE 61, TUBO 49, RESP 48, BR 38, RT200
   25, DESC 23, PUÑOS 13, GAMBRILL 8, VML 19, TCA 7, PMD 6… Es el vocabulario de la doctrina P9,
   P10 y P11 (`metodologia-destilada.md`).
4. **El lector lee casi todo su vocabulario.** Probado con `parseWorkoutDescription`:
   `8x100Z4 AL PA r=20"`, `6x200 BR PA Z3`, `6x200Z3 RESP C3`, `8x100Z4 RESP C3-C5 C/1’40`,
   `8x100Z4 MAT CRUZ`, `8x100Z4 espalda`, `6x100Z4 estilos`, `8x50 (25 PMD - 25Z2)`,
   `6x100 (25 PUÑOS - 75Z2)`, `8x50 (25 GAMBRILL - 25Z2)`, `8x75 Z5 VML`, `8x100Z6 RT200 C/1’45`,
   `6x200Z4 PROG`, `8x100 (25Z6 - 75Z1)` y `4x(100Z4 ESP + 100Z4)` salen `parsed`.
   **No lee** (y la verificación lo rechaza por «no lo lee entero»): `12x50 (25X-25Z1)` y
   `8x100 1Z4-1Z1` (su contraste P11, `partial`), `6x200Z4 prog 1-3` y `8x100Z4 N1BZ r=15"`
   (`unparsed`), y los nombres del repertorio de Swim Pro (`8x50Z2 puño cerrado`,
   `8x50Z2 sculling frontal`, `partial`). Así que **el repertorio de drills de Swim Pro hoy
   no se puede usar en «Pide un entreno»**: el lector no lo lee.
5. **«Proponer uno nuevo» solo prohíbe el idéntico.** `excluidoIgual` (`:181-191`) compara con
   `firmaExacta`: `3x(10x50Z6 C/1’15)` no choca con `3x(10x50Z6 C/1’)`. Nada impide la misma
   forma con otros números, y nada empuja a cambiar de palanca (material, respiración, estilo).
6. **La corrección tira hacia su centro.** `corregirLasDosis` (`:369`) lleva cada pieza a sus
   números y `contraLoSuyo` (`:383`) rechaza menos trabajo que su peldaño más pequeño: es
   seguridad, pero entre las dos estrechan la forma. No es un fallo; explica parte de la
   uniformidad.
7. **Un hueco en sus datos:** natación·Z4 N10 son 22 peldaños con `source = 'unknown'`.
   `suyosN10` solo cuenta lo del entrenador, así que en natación·Z4 no hay listón suyo: rige la
   banda o nada.

## 3. Los metros: qué cuadra y qué no

| Comprobación | Estado | Prueba |
|---|---|---|
| Principal en múltiplos de 25 | ✅ La ley dura lo exige (`ley-dura.ts:229`) y `dosis.ts` redondea al grano de piscina (`8x110 → 8x100`) | test nuevo «una principal que no es múltiplo de 25 no pasa» |
| Calentamiento de 100 en 100 | ✅ `marco.ts:92`. En N10 son **1.800 m** (1.600 × 1,1 de factor de nivel, banda 1.300-2.100) | test nuevo |
| Resto de 100 en 100 y «lo que se copia» = TOTAL calculado | ✅ con sus 7 peldaños reales × 2.500/3.000/4.000 m | test nuevo «lo que se copia… suma lo mismo que el TOTAL» |
| Columna TOTAL de la pantalla en el agua | ❌ **arreglado** (§4) | 2 tests nuevos del componente |
| Total contra lo pedido | ⚠️ Con resto, a ±50 m. Sin resto puede pasarse hasta el 10 %: su `3x(6x50Z6 C/1’) R=200Z1` (1.500 m) en 3.000 m da 1.800 + 1.500 = **3.300 m**. Es la tolerancia de diseño (`TOLERANCIA_DE_DURACION`), pero en metros se nota | test nuevo (lo documenta) |
| Pedido menor que el calentamiento | ❌ «natación 1500 m Z6»: el prompt dice «nunca más de **-150 m**» (`pedido-de-entreno.ts:299`, sin `Math.max(0, …)`, al revés que la rama de tiempo) y toda propuesta falla «no cabe»: **dos llamadas pagadas para nada**. Con 2.000 m Z4 quedan 400 m para una principal cuando su listón es 900-1.500 m: contradicción segura | test nuevo «en 1.500 m no cabe ninguna principal» + sonda del prompt |
| Salidas plausibles | ❌ No hay ninguna comprobación. `8x100Z6 C/1’` (60 s por 100 m) pasa la ley dura. El guardarraíl que lo cazaría ya existe (`checkSendOffRestFloor`, `salidasBajoPiso`) pero necesita el ritmo de la zona y nadie lo conecta | `it.todo` en `verificar.test.ts` |
| Pedido en tiempo («natación 1h Z4») | ⚠️ No hay marco (el marco del agua es en metros): ni «cabe», ni resto, ni calentamiento; lo que se copia es solo la principal | sonda |

Sus salidas reales (N1-N10, todo su catálogo de nado) van de **80 s/100 m** (`50 c/40"`, Z8)
a **400 s/100 m** (`75 c/5’`, Z7); en Z6, de 105 a 180 s/100 m. Es la población contra la que
calibrar una comprobación de salidas.

## 4. Lo que se ha arreglado

**La columna TOTAL en el agua no era la suma de «lo que se copia».** En
`components/library/pide-un-entreno.tsx` la celda decidía con `pedido.duracionS != null`, y
en natación lo pedido son metros (`duracionS` es `null`): enseñaba solo la principal (900 m)
mientras «lo que se copia» sumaba la sesión entera (3.000 m). Ahora decide con el marco (la
propuesta) y con `fila.resto` (lo encontrado), que existen justo cuando hay lo pedido en su
unidad. En bici y carrera la condición es equivalente, así que se comporta igual (los 16 tests
que ya había del componente siguen pasando). El textarea de «lo que se copia» no se toca.

## 5. Propuestas, por prioridad (pequeñas, sobre lo que ya hay)

1. **Pedido que no cabe: no llamar al modelo.** Si `pedido × 1,1 − calentamiento` queda por
   debajo del peldaño más pequeño suyo (o es ≤ 0), devolver «En 1.500 m no cabe una principal:
   su calentamiento de N10 son 1.800 m» sin gastar las dos llamadas, como ya hace Swim Pro con
   «sin metros → pregunta» (`swim-pro-tecnica.md` §4). Y `Math.max(0, …)` en
   `pedido-de-entreno.ts:299`. Que él decida si en sesiones cortas el calentamiento baja.
2. **Un ejemplo de natación por zona en `EJEMPLOS_DE_NOTACION`**, sacado de sus peldaños
   (Z5, Z6, Z7, Z8 los tiene), para que en natación·Z6 la IA vea al menos uno de natación de otra
   zona. Es ampliar una lista que ya existe.
3. **Salidas plausibles con lo que ya existe:** conectar `salidasBajoPiso`
   (`piso-descanso.ts:109`) en `verificarPrincipal` para natación, con el ritmo de la zona de
   `level_thresholds` (N10). Sin ritmo, como mínimo una horquilla s/100 m calibrada con su
   población (80-400 s/100 m), marcada «a calibrar».
4. **Su vocabulario en las reglas del prompt, derivado del glosario** (`GLOSARIO`,
   `SWIM_MARK_PATTERNS`): una línea generada, no una lista nueva. Solo lo que el lector ya lee
   (§2.4).
5. **Variación entre pulsaciones:** pasar a la IA, con «Proponer uno nuevo», una palanca
   distinta cada vez (material → respiración → estilo → contraste), elegida por el número de
   propuestas previas; y en la verificación, rechazar la misma forma con otros números (comparar
   el esqueleto sin cifras, no solo `firmaExacta`).
6. **El lector, para su contraste P11:** `25X-25Z1`, `1Z4-1Z1`, `prog 1-3` y `N1BZ` con zona.
   Es su notación y hoy la verificación la tumba.
7. **Total en metros:** decidir si sin resto se acepta pasarse un 10 % (3.300 m por 3.000) o si en
   el agua la tolerancia va en metros (p. ej. ±100 m).
8. **Pedido en tiempo en el agua:** o se pide en metros, o se convierte con el ritmo de N10
   (avisando, como hace `metersFromDuration` en la técnica).

## 6. Para «técnica adaptada a cada persona» (no entra ahora)

> **17-oct-2026, construido lo mínimo:** `tecnica_natacion` (jsonb, claves de
> `technique-drills.ts` + nota) en `athletes` y `athlete_groups` (migración
> `20261017220000_tecnica_natacion`, SIN aplicar); chips en la ficha del atleta y
> en la pestaña Grupo; `generate_swim_technique_block` con `athlete_id`/`group_id`
> usa lo guardado si no se dice la carencia (en el grupo, solo las del grupo, sin
> herencia). Modelo en `lib/athletes/tecnica-natacion.ts`.

- **No hay dónde guardar los problemas de técnica de un atleta.** Lo más cercano es
  `athletes.performance_limiter_swim` (texto libre; lo lee el copiloto como contexto,
  `lib/ai/tools.ts:3983-3998`, y se edita en la ficha, `components/athletes/athlete-ficha.tsx:86`).
  En la BD, 0 de 6 atletas lo tienen relleno. **Los grupos** (`athlete_groups`) no tienen ningún
  campo de técnica: el entrenador quiere poder poner también en el GRUPO lo que se trabaja en
  técnica, igual que en los individuales.
- **El clasificador y el repertorio ya existen:** `classifySwimCarencia` y `drillsForCarencia`
  (`technique-drills.ts:199`, `:684`) pasan de una carencia en sus palabras a ejercicios
  nombrados. Falta: guardar la carencia (atleta y grupo, con herencia como el resto de
  `lib/grupos/quien-manda.ts`), y que el lector lea los nombres del repertorio (hoy `partial`), o
  ceñir el repertorio a lo que él escribe (PUÑOS, PMD, GAMBRILL, VML, N1BZ, PN LAT, 4 POS…).
- **Dos lecturas de TUBO:** la doctrina destilada (P9) dice «TUBO (pull)»; su glosario dictado
  dice `TUBO → snorkel` (y BR es el pull). Manda el glosario, pero conviene que él lo confirme
  antes de prescribir material por persona.

## 7. Hecho el 17-oct (tarde), tras su «que use Swim Pro y lo que ya existe, que salga variado»

Todo sobre lo existente; bici y carrera, iguales (`pedido-de-entreno.bici-carrera.test.ts`,
snapshot sacado con el código de antes).

| Propuesta | Hecho | Dónde |
|---|---|---|
| §5.2 ejemplos | 10 de natación más (11 en total) en `EJEMPLOS_DE_NOTACION`, al menos uno por zona, con cita (`workouts` suyos de N10; Z4 y Z5 del `corpus_sesiones`). Solo en pedidos de natación. El filtro de la celda sigue igual | `lib/ai/pedido-de-entreno.ts` |
| §5.4 vocabulario | Líneas DERIVADAS de `GLOSARIO` + `MARCAS_DE_CARGA` (respiración, `RT200`, contraste: nuevo dato en el mismo fichero del glosario, con test de que el lector las lee). Solo entra lo que el lector lee entero (`N1BZ` se queda fuera solo) | `lib/library/pedido/natacion.ts`, `lib/workouts/vocabulario-natacion.ts` |
| §5.5 variedad | Una palanca por pulsación (material → respiración → contraste → estilo → ritmo), determinista con `excluir`; la verificación rechaza la misma forma con otros números reutilizando `diferencias` (`sesion-leida.ts`). Con `serieDictada`, ni palanca ni forma | `natacion.ts`, `pedido-de-entreno.ts` |
| §5.6 lector P11 | `1Z4-1Z1` pegado (= `1/ Z4 1/ Z1`) y la `X` de su contraste como marca SIN zona (no la ha dictado: la pieza hereda la zona de la celda). `3Z1-1EST` sigue `partial` | `lib/workouts/parser.ts`, `verificar.ts` (pieza muda = zona de la celda) |
| §5.1 no cabe | Aviso ANTES de llamar al modelo (en el agua) y `Math.max(0, …)` | `pedido-de-entreno.ts` (`noCabeLaPrincipal`) |
| §5.3 salidas | Horquilla `SALIDA_S_POR_100_M` = 80-400 s/100 m (⚠️ a calibrar por él) y, con el ritmo de N10 (`ritmoDeLaZonaN10`: `level_thresholds` + `zone_definitions`), `salidasBajoPiso` conectado | `verificar.ts`, `buscar-queries.ts`, `pedir.ts` |

Sin hacer: los patrones de `main-patterns.ts` no entran en el prompt (escriben `r=15"` a
máquina, que no es su notación, y arrastran `swim-generator`); §5.7 y §5.8 siguen para que él
decida. **Calidad real sin probar contra el modelo** (no había clave de OpenAI): los tests
prueban lo que se le pide, no lo que devuelve. Para que él confirme: qué es la `X` de
`25X-25Z1`.
