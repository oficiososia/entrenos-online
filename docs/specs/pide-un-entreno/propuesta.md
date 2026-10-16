# Pide un entreno: buscar, bajar a su nivel o proponerlo con IA

> Su encargo del 16-oct: pedir *«dos horas en bici con series en zona 4»*;
> buscarlo, si no, sugerirlo, generar los niveles que faltan y guardarlo. Sus
> decisiones del mismo día: si no hay nada, **IA poco anclada con un mini**; en
> la semana 1 de un bloque, **también la progresión**. **2026-10-16** · `main`
> `1cf2bbaf` · código leído, lector ejecutado, SELECT a la BD.

## §0 · Cómo se lee

**HOY** lleva `fichero:línea` o consulta; **DOCTRINA**, su palabra fechada o su
histórico medido; **PROPUESTA**, sin aprobar (números «a calibrar»). Código:
*celda* = disciplina × zona × objetivo; *nivel* = fila de `workout_blocks`;
*peldaño* = fila de `workouts` (solo la principal). En pantalla, sus palabras.

## §1 · El flujo

### 1.1 Qué es hoy una sesión (HOY)

| Hecho | Dónde |
|---|---|
| Sesiones completas guardadas: 12 (3 de prueba, 7 bricks sembrados, 2 de nado); ninguna «2 h de bici con Z4» | `workout_sessions` `full_session` |
| La sesión real = **peldaño** + piezas del nivel; en bici y carrera, rampa 15' (309 niveles) + vuelta 10' Z1 (310) | `copiar-sesion-actions.ts:155` |
| `workouts` no tiene duración; la del nivel, vacía en bici·Z4 | `target_duration_seconds` |
| Bici·Z4: 2 celdas, **solo N10**, 10 suyos cada una: mantenimiento `16x1’…15x2’ PZ4 en llano` y activar `6x8’…60’ PZ4, subiendo puerto` (a medias) | SELECT |
| **Su histórico** (`corpus_sesiones`): 19 bicis de ~2 h con Z4. Escribe **solo la principal**; las 2 h, aparte (1h48-2h12). Z4 de 8' a 33'. Progresa por semanas: `9x3'→10x3'`, `2x10'→2x12'→2x12'→2x14'` | DOCTRINA medida |

### 1.2 La pantalla (PROPUESTA)

Una línea **«Pide un entreno»** sobre los deportes del pop-up «Nueva sesión»
(16-oct); el mismo componente en la biblioteca, donde guarda sin
poner. Escribe *«2 h bici series Z4»* y sale una tabla (filas de ejemplo):

| Entreno | Origen | Total | Zona |
|---|---|---|---|
| `20x1’ PZ4 en llano R’:1’PZ1` | tuyo · N10 #5 | 2 h · resto 55' | Z4 20' |
| el mismo | bajado a N7 | 2 h | Z4 … |
| `6x5’ PZ4 r=3’ PZ1` subiendo puerto | IA · nueva | 2 h | Z4 30' |

Tocar abre la ficha del 16-oct (la sesión entera y **cómo le queda a cada nivel
del grupo**, o al del atleta) → **«Poner»**. Lo nuevo se escribe con **vista
previa, «Guardar» y «Deshacer»**.

## §2 · Entender el pedido (PROPUESTA)

**Lector de reglas, puro** (`leer-pedido.ts`): deporte (bici, rodillo, rodaje,
tirada, piscina…; sobra si el pop-up ya lo trae), duración (`2h`, `1h30`,
`120'`, «dos horas y media») o metros en nado, zona (`Z4`, `PZ4`, «zona 4» y una
tabla editable: «umbral» = Z4, «aeróbico» = Z2), forma (`NxM`, «series» /
«continuo», «rodaje») y, si la escribe, **la pieza** (`4x12' PZ4`) con el lector
de siempre (`parseWorkoutDescription`). La duración pedida **no** se redondea
(16-oct: «1h15» es 1h15; su grano, `roundCoachSessionMinutes`, es para las dosis
que él escribe, no para lo que pide).

**Medido** con un prototipo sobre 20 frases en su vocabulario (mías: sesgo
declarado): **17/20 enteras**; fallan «umbral», «aeróbico» y unas «cuestas» sin
zona. Con la tabla, **19/20**; lo que falte se pregunta con botones. **IA de
respaldo** solo si queda texto sin leer: la que ya hay (`leerConIA`,
`escribir-entreno-actions.ts:449`, nano, 0,0003 $ medido): la IA traduce, el
lector decide. Sus frases reales se registran.

## §3 · Buscar: qué es «lo encontró»

**HOY nada busca por duración**: `searchWorkouts` (`lib/ai/tools.ts:149`) y
`fetchSuggestedWorkouts` (`queries.ts:1044`) filtran zona, objetivo, nivel y
texto; `proposeSession` (`tools.ts:1855`) coge el primer candidato y
`createSessionFromMain` (`sessions-helper.ts:378`) no rellena. Sí existe
`tiempoDeLaSesion` (`tiempo-de-la-sesion.ts:455`).

**Encaja** (PROPUESTA) un peldaño con la misma disciplina y zona, la forma
pedida, la pieza si la escribió (`firmaExacta`) y que **quepa**: calentamiento
de su doctrina + principal + vuelta ≤ duración × 1,10 (sus «2 h» van de 1h48 a
2h12, 19/19). Lo que sobra es el resto.

**Orden**: dentro de su banda de dosis (histórico: Z4 8'-33' en 2 h; parámetro)
→ suyo antes que máquina → su nivel antes que bajado → en la semana 1, el
primero de su orden que encaja, para que quede escalera delante. Sin total
calculable («subiendo puerto» a medias), al final, «sin total».

**Su ejemplo, medido**: en N10 salen **los 10 de mantenimiento** (25' de marco +
32'-60'; Z4 16'-30', en su banda) y 8 de activar «sin total»: **no llama a la
IA**. En N7 no hay bici·Z4: se baja de su N10 con `generarParaDiezNiveles`
(`generar-diez-niveles.ts:194`). La IA entra donde no hay **ni un peldaño
suyo**: carrera Z2, bici Z1-Z2, nado Z1, Z3 y **Z4**. Un continuo Z1-Z2 no la
necesita (sin escalera por diseño, `trayectoria-escalera.ts:121`): `75' Z2`.

## §4 · Proponer cuando no hay nada: la IA, poco anclada

### 4.1 La llamada

**HOY** `findOrGenerateRung` (`lib/ai/rung-generator.ts:916`) busca → genera →
mide, pero **anclado** (tres hermanos, mecánica, dureza) y sin guardas (`:1017`):
lo descarta su *«si lo anclamos no funciona»*. Se reutiliza su ley dura
(`checkHardLaw`, `:245`).

> **HOY (16-oct, tarde)**: el botón es **«Proponer uno nuevo»** y sale
> SIEMPRE bajo la tabla, haya resultados o no (su «¿cómo hago aquí un nuevo
> entreno?»). Cada pulsación es una propuesta, arriba como «IA · nueva»; la IA
> recibe como lista de lo que NO puede devolver lo encontrado y lo ya
> propuesto, y la verificación lo hace cumplir (misma `firmaExacta` = violación).

**PROPUESTA**: botón **«Proponer con la IA (≈ 0,005 $)»**, como «Que lo lea la IA». Tarea nueva
`workout_request` (`TASK_MODEL_SPEC`, `model-config.ts:118`) por
`generateObjectGuarded` (`generate-object-guarded.ts:170`): 60 s, `maxRetries:
0`, `reasoningEffort: "low"`, `maxOutputTokens: 4000`, `esVacia` sin principal;
`recordAiUsage` por intento, fallidos incluidos (`usoDeLlamadaFallida`).

**Modelo**: pide gpt-5.5-mini, que **no está** en `ModelId` (`model-config.ts:70`)
ni en `pricing.ts`; el mini configurado es **gpt-5-mini** (0,25/2 $ por M) → §8.1.

**El prompt lleva**, y nada más: el pedido; el nivel (N10 para él); **el marco**
de su doctrina (calentamiento Z3+ 10-20', `warmup-doctrine.ts:398`; vuelta 10'
Z1), para que escriba solo la principal; **su sintaxis** en seis reglas (`NxM’`,
`r=`, `R=`, `C/`, `PZ`, contexto aparte) con tres ejemplos de **otras zonas** que
el lector lee enteros (`10x2’Z4 r=1’30"Z1`, `4x(3’Z5 r=1’ +1’Z5)R=3’`,
`2x(5x300Z5 r=1’)r=5’Z1`); la ley dura; y en la semana 1, el bloque (§4.3).
**Ningún peldaño suyo de esa celda** (un test lo comprueba).

**Sale**, plano, sin mínimos en opcionales y con `nullable` (lección de
`reference_esquema_que_congela_la_tool`): `{ principal, contexto|null,
zona_del_resto|null, progresion: { descarga|null, siguientes[] }|null }`. Sin
calentamiento ni resto en el texto: **medido**, `15' Z1-Z2 + 4x12' PZ4 r=4' PZ1
+ 35' PZ2 + 10' Z1` lo lee `leerEntreno` con el calentamiento sin entender y el
`35' PZ2` como **segunda principal**.

### 4.2 Verificar: seguridad, no ancla

`verificar.ts`, puro, en orden: (1) la principal **leída entera** (el contexto
aparte: «subiendo puerto» la deja a medias y sube el tope de bici·Z4 a 60');
(2) zona de trabajo = la pedida; (3) **ley dura**: <30 repeticiones, tope de
tramo continuo (`tope-continuo.ts:59`), múltiplos de 25 en piscina, piso de
descanso, nada de `n = 1` con recuperación detrás; (4) **cabe** (§3); (5) la
forma; (6) no es ya un peldaño del nivel (`firmaExacta`: entonces es
«encontrado»). Si falla, **un** reintento con las violaciones literales; si
vuelve a fallar, se enseña con lo que falla marcado y «Guardar» apagado.

**Coste**: ~1.300 tokens de entrada, salida con tope 4.000 → **≈ 0,004 $**
típico, **0,008 $** de techo, **0,017 $** con reintento (en `ai_usage`, mini con
razonamiento por defecto: 0,012 $ de media).

**Medido, y choca con (3)**: de sus 19 bicis de 2 h con Z4, **14 llevan tramos
de Z4 de más de 2' sin puerto** (`2x16' Z4 en llano`, `10x3' Z4`); el tope en
llano es 2' → §8.5. Y el lector lee enteras **8 de las 19** (no `3X(4'-3'-2'Z4
/2' suave)` ni `Z4/Z5`): los ejemplos del prompt salen de su biblioteca (93 %
leída).

### 4.3 La progresión en la semana 1

**HOY** «Duplicar y progresar» avanza +1 por semana de carga dentro del bloque y
en la descarga baja uno desde la base (`pasosRelativosDesdeLaBase`,
`duplicate-week.ts:267`), y **solo recorre los suyos**
(`progresion-por-orden.ts:224`).

**PROPUESTA**: en la semana 1 de un bloque (o si lo pide), la misma llamada
escribe la escalera: la base, una por semana de carga siguiente y una de
descarga (3+1 de cuatro semanas = 4; de ocho = 7; tope 10), con semanas y patrón
(`descargas.ts:28`) en el prompt. Cada paso pasa §4.2 y además: el volumen en
zona **no baja** al subir y sube como mucho +15 % por paso (la literatura solo da
señal a +10 % por sesión; parámetro), alguno sube, la descarga queda bajo la
base; las mesetas valen (él, 37 % de sus pasos). Etiqueta de
`explicarTransicion` (`oraculo.ts:69`): «+1 rep», «forma nueva»…; informa, no
rechaza.

Se escribe **contigua, en su orden**: descarga, base, +1… (`"nuevo"` = último + 1,
`catalog-cell-core.ts:1458`). Para que la recorra sola, tiene que contar como
suya → §8.2.

### Decisión 16-oct: progresión de la escalera

**DOCTRINA** (él, 16-oct, tras el brief de literatura). Sustituye el «+15 % por
paso» de arriba: la IA escribe solo la base y la escalera la **calcula la app**
(`escaleraDesdeLaSemana1`, `pedido/escalera-del-bloque.ts`), editando su texto
con los operadores del lector; `verificarEscalera` comprueba lo mismo en una
escalera escrita a mano y **avisa, no bloquea**. Los números son ⚠️ parámetros.

1. **Palanca**: +1 repetición o +1' por repetición, lo que cuadre mejor; siempre
   enteros (nunca 5'30"). El **descanso no es palanca**: se queda fijo. En el
   agua, solo +1 repetición.
2. **Salto grande**: si +1 repetición sube el tiempo en zona más del **35 %**, se
   alarga cada repetición +1' (o +2' si es de 8' o más): `2x8' → 2x9' → 2x10'`.
   Regla de «cuadrar»: la primera palanca, en ese orden, que sube al menos un
   10 % sin pasar el 35 %; si ninguna llega, la que más suba.
3. **Techo** de trabajo por sesión: **Z4 60'**, **Z5 24'**; Z3 configurable sin
   número. Si el paso siguiente lo pasa, se mantiene (la meseta no se escribe
   dos veces).
4. **Descarga**: la misma sesión y la misma intensidad con el **40-60 %** del
   tiempo en zona de la semana de carga más alta, en repeticiones enteras:
   `5x5'` → `2x5'` (`3x5'` es la base).

Literatura: ningún estudio compara palancas; los ensayos mantienen el formato
fijo y progresan por intensidad (Seiler 2013, *Scand J Med Sci Sports*
23:74-83; Sylta 2016, *Med Sci Sports Exerc* 48:2165-74, el orden de las
series no cambia el resultado); acortar el descanso baja la intensidad
sostenible (Seiler & Hetlelid 2005, *Med Sci Sports Exerc* 37:1601-7); dosis
útil ≥ 15' de trabajo con piezas ≥ 2' (Wen 2019, *J Sci Med Sport* 22:941-7);
descarga extrapolada del taper, −41-60 % del volumen manteniendo la intensidad
(Bosquet 2007, *Med Sci Sports Exerc* 39:1358-65).

### Decisión 16-oct: descansos, listón y lo que no se llena

Él, 16-oct: lo de la IA salía «durísimo, mal enfocado». La validación lo midió
(engram `validacion/pide-un-entreno-proponer`): el prompt decía «la principal
dura como mucho X'» y la IA la llenaba (2 h Z4 → 8x10' = 80' de Z4).

1. **La duración es la de la SESIÓN**, no la de la principal: el prompt lo dice
   así, con su listón (el trabajo en zona de sus peldaños de la celda) y el
   techo; el marco rellena en Z1-Z2 lo que falte. Cada pieza del marco, en
   múltiplos de **5'** (`GRANO_DEL_MARCO_S`); el total que se enseña es la suma
   real.
2. **Sus descansos, no los de la IA** (`pedido/descansos.ts`, después de que
   conteste): si él dijo el descanso («con dos de descanso»), ése; si no, el de
   la IA se acota a sus extremos de esa disciplina·zona (su doctrina del 29-ago,
   `lib/workouts/repertorio-de-descanso.ts`, retirada con la matriz el 15-oct y
   de vuelta tal cual); en el agua, de su lista {50, 100, 200}. Y
   `Nx(una sola repetición r=…)R=…` se escribe `NxM r=…`: la R= era el descanso
   que se hacía de verdad.
3. **Contra lo suyo** (`pedido/dureza.ts`): ni más dura ni con más trabajo en
   zona que su peldaño más duro y más grande de la celda en N10, ni con menos
   que el más pequeño ni piezas más cortas que las suyas. Y el techo por sesión
   (Z4 60', Z5 24') en la verificación de cada principal.
4. **La ley dura** suma: dos descansos seguidos en el mismo grupo y una R= de
   serie de más de 2 veces su trabajo. Los **cambios de ritmo** («Z2 con cambios
   de ritmo») son piezas de una zona más alta, cortas (≤ 2', ≤ 25 %); en la
   misma zona no son cambios.

## §5 · Niveles (PROPUESTA)

Se genera **en N10** (*«él elige siempre en el nivel 10»*, 16-oct) y cada
peldaño nuevo baja a los otros nueve con `generarParaDiezNiveles` (mismo
`variation_index`, `machine_generated`, vista previa): eso pinta la ficha. El
hueco del grupo guarda familia + peldaño + `nivel_ref` (`group_plan_slots`) y
cada uno recibe el suyo. «Poner» guarda la duración en `planned_duration_s`.

**Tope 10** (CHECK 1-10): rige su regla del 15-oct (`escribirSemillaDelPlan`,
`generar-diez-niveles.ts:446`): sustituye uno de máquina libre; si los diez son
suyos, pregunta. **Medido: 32 de sus 55 N10 están llenos de los suyos** → §8.3.
Un sitio ocupado en otro nivel no se pisa (la ficha lo dice). **Riesgo**: detrás
de una escalera suya, su último peldaño «avanzaría» a la nueva; el segundo
bloque (§8.3) lo quita.

## §6 · Guardar y no duplicar (PROPUESTA)

**Sin tabla nueva.** Lo guardado es un peldaño y lo encuentra **la misma
búsqueda** del §3: se escribió porque cabía, así que el mismo pedido lo devuelve
«encontrado · IA» y **no llama**. La firma del pedido se calcula: disciplina |
zona | forma | duración pedida | nivel | pieza. `firmaExacta`
(`firma-exacta.ts:27`) ya impide escribirlo dos veces en un nivel.

El resto **no va en el peldaño** (como en su TP): va en `planned_duration_s` y
`componerSesionParaCopiar` lo añade al copiar o publicar; el contexto, a
`execution_notes`.

## §7 · Plan

Cada paso: `tsc`, tests, lo viejo fuera a la vez; iPad a 1366×1024 y
1024×1366.

| Paso | Ficheros | Reutiliza | Tests |
|---|---|---|---|
| **P1 Una ley dura** | `lib/workouts/ley-dura.ts`; `rechazo` (`derivar-nivel.ts:405`) y `checkHardLaw` la llaman | `tope-continuo`, `piso-descanso` | los de hoy, sin cambios |
| **P2 Leer** | `lib/library/pedido/leer-pedido.ts` | parser, `roundCoachSessionMinutes` | las 20 frases |
| **P3 Buscar** | `pedido/buscar.ts` + `-queries.ts` | `leerCeldaDerivable`, `tiempoDeLaSesion`, `warmup-doctrine` | su ejemplo: 10 + 8, cero llamadas |
| **P4 Llamada** | `lib/ai/pedido-de-entreno.ts`, `pedido/verificar.ts`; `workout_request` en `model-config`, `pricing`, `usage-labels` | `generateObjectGuarded`, `recordAiUsage` | proveedor falso; esquema sin mínimos; prompt sin peldaños de la celda; un reintento |
| **P5 Escalera** | `pedido/escalera-del-bloque.ts` | `pasosRelativosDesdeLaBase`, `explicarTransicion` | 3+1 de 4 y de 8 semanas |
| **P6 Guardar** | `pedido/guardar.ts`; `app/(app)/library/pedido-actions.ts`, fina | `escribirPeldanoCore`, `escribirSemillaDelPlan`, `generarParaDiezNiveles` | un «Deshacer» lo deja todo como estaba |
| **P7 Pantalla** | `components/library/pide-un-entreno.tsx`, en el pop-up y la biblioteca | `EntrenoEntero` | sin textos que expliquen |
| **P8 Resto** | `componerSesionParaCopiar` | `planned_duration_s` | 2 h = marco + principal + resto |

**No se duplica** lector, ley dura, búsqueda ni puerta. Quedan dos generadores
con IA (éste y `findOrGenerateRung`, del copiloto): unirlos tras medir éste.

## §8 · Preguntas abiertas

1. **Modelo**: gpt-5.5-mini no está dado de alta; ¿gpt-5-mini, el que hay? — *Sí; 5.5-mini entra con su tarifa cuando esté en tu cuenta.*
2. Lo que propone la IA y **tú guardas**, ¿cuenta como tuyo (entra en tus diez y «Duplicar y progresar» lo recorre solo) o «máquina» (solo si lo eliges cada semana)? — *Tuyo en N10, como una derivada que guardas (15-oct); los otros niveles, máquina.*
3. **Nivel lleno con tus diez** (32 de tus 55 N10): ¿abrimos un segundo bloque por zona y objetivo (tu modelo; hoy la base lo prohíbe) o eliges cuál sustituir? — *Segundo bloque; hasta entonces, eliges.*
4. El **resto** hasta la duración pedida, ¿en Z1 o en Z2? — *Z2 en bici y carrera; Z1 en nado.*
5. El **tope de Z4 en llano en bici** es 2', y tú escribes `2x16' Z4 en llano` y `10x3' Z4`: ¿lo subimos? — *Sí: a tu tramo más largo en llano (16'), hasta que fijes otro.*
