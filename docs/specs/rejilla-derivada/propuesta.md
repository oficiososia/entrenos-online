# Rejilla derivada: derivar de sus peldaños, no repartir metros

> Su decisión del 15-oct: cada casilla sale de UN peldaño suyo, leyendo su
> estructura, en versiones más FÁCILES y más DIFÍCILES; ninguna de partir el
> volumen. **2026-10-15** · `main` `54de7eb` · código leído, parser ejecutado
> sobre sus textos, SELECT a la BD viva.

## §0 · Cómo se lee

Marcas de `../semana-base-progresiones/propuesta.md` §0: **HOY** (lleva
`fichero:línea` o tabla), **DOCTRINA** (su palabra fechada o su histórico
medido), **PROPUESTA** (nadie la ha aprobado; números «a calibrar»).
Vocabulario del código: *celda* = disciplina × zona × objetivo (su «bloque»);
*nivel* = fila de `workout_blocks`; *casilla* = su «celda»; *peldaño* = fila de
`workouts`, con `variation_index` = su orden. En pantalla, sus palabras.

## §1 · Qué se reutiliza y qué se retira

### 1.1 Lo que sirve (HOY)

| Pieza | Dónde | Límite medido |
|---|---|---|
| Lector único | `parseWorkoutDescription` `lib/workouts/parser.ts:3106` | pierde `1’all out` de la pirámide (`partial`) |
| Cambiar números *in situ* y verificar re-parseando; piscina | `rescale-notation.ts:185`, `:240` `reescalarMetros`, `:406` `reescalarDuraciones`; `pasoDePiscina` `:62`, `redondearAPiscina` `:74` | **reescala también `r=` y `R=`**: `3x(200Z6 r=100Z1 + 8x50 Z6 C/1’)R=200Z1` ×0,875 → `r=75Z1 … R=175Z1` (ejecutado). Salta las dosis `3’30` (`:383`): `6x3’30Z4` → `null` |
| Sus dos mecánicas | `escalado-nivel.ts:52`, `escalarANivel` `:211` | solo la usan calentamientos (`warmup-cooldown-resolver.ts:400`) |
| Su tabla pieza → salida | `anclasDeCelda` `anclas-de-celda.ts:484`, `salidaSuyaDePieza` `:732` | es por celda; hace falta por pieza **y nivel** (sus 50: `C/1’30` N1-N3, `C/1’15` N4-N6, `C/1’` N7-N10) |
| Innegociable / variación | `veredictoDeFamilia` `:922`; `<30` `cell-matrix-generator.ts:697-700`; `checkHardLaw` `rung-generator.ts:393`; `continuousCapFor` `:364`; `pisoDescansoDeCelda` `piso-descanso.ts:51` | `verifyCompositionText` (`cell-matrix-generator.ts:626`) exige volumen = columna y continuidad = fila: muere con la matriz |
| Sus granos | `cell-matrix.ts:881` (salida), `:962`/`:976` (descanso) | viven en el fichero que se retira |
| La única puerta | `escribirPeldanoCore` `catalog-cell-core.ts:1258` | tope 10 por CHECK (`:1310`); 64 % de niveles llenos (`crecer-rejilla.ts:65-69`) |
| «Bajar desde N10 con vista previa» (14-oct) | `escribir-entreno-panel.tsx:806-837` → `adapt-levels-actions.ts:588/:665` → `propagateFamily` | valen la vista previa y `esPeldanoDelEntrenador` (`propagate-family.ts:277`); el motor no: `resolveWithRule` (`:941`) escala la estructura, deja la notación **en blanco** (`:1034`) y aborta sin `scaling_rule` (`:760`) |
| Procedencia | `SOURCE_FAMILY` `version-lineage.ts:78` | `machine_composed` existe con 0 filas: sirve para lo derivado |

**No se reutiliza** `checkMechanic` (`rung-generator.ts:519`): su (b) es PARTIR
y rechazaría `4x100→4x75`, que es su N10→N9 #2. Vale la suya, en proporción
(DOCTRINA 14-ago).

### 1.2 Lo que se retira (llamantes por `git grep`, 15-oct, sin tests)

| Qué | Dónde | Llamantes a reescribir en el mismo paso |
|---|---|---|
| Relleno aritmético | `cell-matrix.ts`: `buildCellMatrixSkeleton` `:2133`, `validShapes` `:1740`, `mejorCompuesta` `:1897`, `volumeSteps` `:3235`, `dosisVecina` `:3674` | `matriz-celda.ts`, `anclas-de-celda.ts`, `crecer-rejilla.ts`, `repertorio-de-descanso.ts` y los de abajo |
| «sin forma — …» | `textoDeHueco` `cell-matrix.ts:2707`, pintado en `cell-matrix-panel.tsx:1097-1109` | — |
| La matriz | `construirMatrizCelda` `matriz-celda.ts:1491` | `cell-matrix-actions.ts`, `ritmo-de-celda.ts`, `lib/salud/comprobaciones/rejilla.ts`, `scripts/eval/filas-celda.ts` |
| Sus acciones | `cell-matrix-actions.ts:254/:436` | `escribir-entreno-panel.tsx:184`, `copilot-grid-actions.ts:190`, `progresiones-actions.ts:616`, `scripts/eval/salud.ts:95` |
| Crecer la rejilla | `cell-matrix-write-actions.ts:590/:766/:930`, `crecer-rejilla.ts` (`TOPE_ESPINA` se muda), `crecer-rejilla-dialog.tsx` | copiloto, `library-write-tools.ts:27-33` |
| Generador IA de casillas | `lib/ai/cell-matrix-generator.ts` (2 llamadas en vivo en su vida) | antes se mudan `firmaDeForma` (`:773`) y la ley `<30` |
| Pantalla | `cell-matrix-panel.tsx`, montado en `cell-levels-screen.tsx:551-560` | — |

## §2 · El modelo (PROPUESTA)

### 2.1 La sesión leída

Del árbol del parser sale una `SesionLeida`: **series** (`1x100 + 16x50` son
DOS, DOCTRINA 21-ago), cada una con **vueltas** (`3x(…)`) y **piezas**; cada
pieza con reps, dosis, zona y descanso: **salida** `C/`, **recuperación** `r=` o
**abierto** (`/bajada`, `structure.ts:270-280`); y la `R=` entre vueltas. Cada
número guarda su tramo de texto. Papeles, leídos de la estructura: **larga**,
**en salida**, **con recuperación**, **progresiva**. Ningún operador quita un
papel ni funde dos: `200 + 8x50 C/1’` sigue siendo «larga + rápidas».

### 2.2 Operadores

Cambian NÚMEROS de UNA pieza o UNA serie, escritos como él (`3’30`, `C/1’15`).
No tocan `r=`/`R=` en metros, material, estilo ni palabras técnicas.

| Operador | Toca | Fácil / difícil | Eje | Suyo |
|---|---|---|---|---|
| `quitarRep` / `ponerRep` | reps de una pieza | − / + | volumen | (a) |
| `quitarVuelta` / `ponerVuelta` | N de `Nx(…)` | − / + | volumen | (a) |
| `quitarUltimaSerie` | última de una cadena de ≥3 piezas sueltas | − | volumen | N7→N6: fuera `1’all out` |
| `bajarDosis` / `subirDosis` | dosis de una pieza | − / + | volumen | (b) |
| `bajarTodas` / `subirTodas` | dosis de todas, en proporción | − / + | volumen | (b) |
| `trocear` / `concentrar` | n±1 reps, pieza = `ceil_grano(V/n')`, n' ≥ 2 | − / + | densidad | `2x14’→3x10’` |
| `abrirSalida` / `cerrarSalida` | salida de una pieza → su siguiente salida para esa pieza en la celda | − / + | densidad | `C/30"→C/45"` |
| `masRecup` / `menosRecup` | `r=` en tiempo, su rejilla 5"/30" | − / + | densidad | bici, carrera |

**Dosis nueva**: el valor más cercano a `dosis × escalón`, más allá del
original, de (i) esa pieza en su columna (mismo `variation_index`, otros
niveles), (ii) su vocabulario de la celda, (iii) el grano. En `bajarTodas`, la
pieza en el tope de su columna se queda. **Escalón** = `zone_volume_*` del nivel
vecino / el propio.

**Salida de una pieza nueva**: la suya para esa pieza en el nivel destino; si
no, en su columna; si no, en la zona. Nunca proporcional (él: `75 C/1’30`; la
proporción: `1’19"`). Sin salida suya, no se ofrece (§8.5). Dos salidas para la
misma pieza son a propósito (DOCTRINA 25-ago): se toca una, nunca se igualan.

**Rechazos** (mudos en pantalla): no queda `parsed` o cambia algo no tocado;
≥30 reps; tramo > `continuousCapFor`; distancia no múltiplo de 25; salida bajo
el piso; n = 1 con recuperación detrás (el `1x24’Z4 r=5’Z1` de hoy); volumen
sobre el del nivel de arriba; |ΔV| > 1/3 por paso; diagonal con ΔV > 15 % (a
calibrar: su carrera·Z4·N10 sube +4, +12, +7 %).

**Variación**: lo que él no escribe en la celda → «nueva». Si el texto
normalizado coincide con un peldaño suyo, se pinta como él (`N9·#1`); por texto,
no por `firmaDeForma`, que ignora el descanso.

**Cuál va en la casilla**: (1) la que él usó para bajar ESTE `variation_index` de
este nivel al de abajo; (2) la más usada en sus transiciones de la celda (P1);
(3) (b) antes que (a), como `escalado-nivel`; (4) menor |ΔV|. Las demás, al
tocar.

### 2.3 Lo medido que lo sostiene

Parser sobre sus 311 pasos N(k+1)→N(k) del mismo `variation_index` (7 celdas
del volcado + ciclismo·Z6·habilidad): **114 iguales** (37 %, sus mesetas). De
los 197 que cambian, **un operador explica 158 (80 %)**: (b) 97, (a) 49,
salida 4, diagonal 8; dos a la vez, 23. **Al bajar nunca mueve `r=` ni `R=`**.

## §3 · La pantalla de un nivel (PROPUESTA)

Tabla densa. **Filas = sus peldaños en SU orden**; los de máquina, con la marca
«máquina». **Columnas: −vol · −dens · tuyo · +dens · +vol.** En la casilla, la
notación; «nueva» o `N9·#1` cuando toca; vacía = en blanco. Toque ≥ 44 px.
Tocar abre «Escribir un entreno» con el texto, su origen y las otras derivadas
del eje.

**Lo que cambia del 21-ago, dicho claro**: volumen y tiempo siguen, ahora como
columnas; la FILA deja de ser banda de densidad y pasa a ser su peldaño. Hoy las
bandas le desordenan la escalera (carrera·Z4·N10: #1 en fila 3, #2 en 4, #3 en
6). **Decide él**: (A) esta tabla o (B) filas de densidad con sus peldaños
dentro (`densidadDeFila`, `cell-matrix.ts:674`), sin su orden. Se recomienda A.

## §4 · Ejemplos calculados a mano

`#8 2x20’` es el de N7-N8; en N10 es `2x25’`.

### carrera · Z4 · desarrollo_progresion · N10 (escalón 3000/3300 = 0,909)

| # | −vol | −dens | tuyo | +dens | +vol |
|---|---|---|---|---|---|
| 1 | `6x3’30Z4 r=2’Z1` = N8·#1 | `7x3’30Z4 r=2’Z1` nueva | `6x4’Z4 r=2’Z1` | `5x5’Z4 r=2’Z1` = #2 | `6x5’Z4 r=2’Z1` nueva |
| 3 | `4x6’Z4 r=2’Z1` = N8·#3 | `5x6’Z4 r=2’Z1` nueva | `4x7’Z4 r=2’Z1` | `3x10’Z4 r=2’Z1` nueva | `4x8’Z4 r=2’Z1` nueva |
| 8 | `2x23’ Z4 r=5’ Z1` = N9·#8 | `3x17’ Z4 r=5’ Z1` nueva | `2x25’ Z4 r=5’ Z1` | `2x25’ Z4 r=4’30 Z1` nueva | `2x30’ Z4 r=5’ Z1` nueva |

- **`concentrar` reproduce su escalera**: 24’/5 → `5x5’`, 25’/4 → `4x7’`,
  28’/3 → `3x10’` son sus #1→#4, y es su `2x14’→3x10’`.
- #3 +dens: `3x10’ r=2’` no es su #4 (`r=3’`): otro descanso, otra sesión.
- #8: (a) daría `1x25’ r=5’` (rechazado: n = 1, −50 %); `concentrar` llega a
  n = 1, así que +dens es `menosRecup` 5’ → 4’30.

### natación · Z6 · desarrollo_habilidad · N10

| # | −vol | −dens | tuyo | +dens | +vol |
|---|---|---|---|---|---|
| 1 | `3x(200Z6 r=100Z1 + 7x50 Z6 C/1’ )R=200Z1` = N9·#1 | `3x(200Z6 r=100Z1 + 8x50 Z6 C/1’15 )R=200Z1` nueva | `3x(200Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1` | | `3x(250Z6 r=100Z1 + 8x50 Z6 C/1’ )R=200Z1` nueva |
| 2 | `3x(200Z6 r=100Z1 + 4x75Z6 C/1’30)R=200Z1` = N9·#2 | `3x(200Z6 r=100Z1 + 4x100Z6 C/2’)R=200Z1` nueva | `3x(200Z6 r=100Z1 + 4x100Z6 C/1’45)R=200Z1` | | `3x(200Z6 r=100Z1 + 5x100Z6 C/1’45)R=200Z1` nueva |

- #1 +vol: `ponerRep` daría 3 × (1 + 9) = **30 reps: la ley `<30` lo rechaza**;
  pasa a `subirDosis` en la larga, 200 → 250 (suya en N5-N8).
- +dens vacías: no hay salida suya más corta que `C/1’` (50) ni que `C/1’45`
  (100) en Z6; `concentrar` lleva el 50 a 75 con +21 %, y su 150 nunca lleva
  salida.
- #2 −vol: `C/1’30` es su salida del 75 (N7-N9), no la proporcional.
- `r=100Z1` y `R=200Z1` intactos en las ocho.

### ciclismo · Z6 · desarrollo_habilidad · N7 #5

`10’PZ4/bajada; 7’ prog PZ4-PZ5/bajada; 5’PZ5/bajada; 3’PZ6/bajada; 1’all out`

**HOY no se puede derivar**: el parser lee cuatro piezas y pierde `1’all out`
(`partial`); cinco minutos escritos contra cuatro duraciones, y
`reescalarDuraciones` devuelve `null`. Con el parser arreglado (P3):

| −vol (`bajarTodas` ×0,875) | +vol (`subirTodas` ×1,125) |
|---|---|
| `8’PZ4/bajada; 5’ prog PZ4-PZ5/bajada; 4’PZ5/bajada; 2’PZ6/bajada; 1’all out` nueva | `10’PZ4/bajada; 8’ prog PZ4-PZ5/bajada; 6’PZ5/bajada; 4’PZ6/bajada; 2’all out` = N10·#5 |

Cada pieza toma el valor de su columna más cercano (10 → 8,75 → 8; 7 → 5;
5 → 4; 3 → 2); `1’all out` está en su suelo y `10’PZ4` en su techo: se quedan.
Densidad vacía: descansos abiertos. Él, de N8 a N9, crece la punta y encoge el
`PZ5` → §8.1.

## §5 · Peldaños de máquina (PROPUESTA sobre cifras de HOY)

Los 417 (395 `machine_generated` + 22 `unknown`) llevan «máquina». Rehacerlos
bajando desde su peldaño de arriba **solo cabe en una parte** (SELECT 15-oct):

| Caso | Peldaños | Qué se hace |
|---|---|---|
| Hay uno suyo más arriba en el mismo `variation_index` | 151 | cadena −vol desde el suyo más bajo (natación·Z6·mantenimiento N7→N1 desde su N8) |
| Solo hay suyos de otro `variation_index` en ese nivel | 152 | se ofrece cambiarlo por una derivada de uno suyo del nivel |
| Celda sin NADA suyo (11 celdas, 110 niveles) | 112 | **no se puede como está pedido**; natación·Z3·activar (`6x100…14x100`) es de éstas. Esperan a que escriba uno (§6) |
| El suyo está por debajo (ciclismo·Z3 N9-N10) | 2 | §8.3 |

«Sin sentido» (preselecciona en la vista previa): no parsea, cae en un rechazo,
supera al nivel de arriba (natación·Z4: N7 1800 > N8 1650) o no se alcanza desde
el suyo con un operador por nivel. Vista previa de `AdaptToLevelsDialog`; se
escribe con `machine_composed` y Deshacer.

## §6 · Lo que consume el selector de planificación (PROPUESTA)

> **15-oct, tras la revisión:** `leerNivelParaSelector` se construyó y se
> RETIRÓ: duplicaba la lectura del selector que ya existía
> (`escaleraDelNivel`/`ordenarEscalera`, `lib/periodization/progresion-por-orden.ts`,
> la que usa «Duplicar semana»). Una sola lectura de «sus peldaños de un nivel
> en su orden»; las derivadas de un nivel, cuando se pidan, salen de
> `derivarNivel` (el mismo motor que la rejilla). Y lo derivado se escribe como
> `machine_generated`, no `machine_composed` (§5).

Hoy el plan ordena por dureza (`select-rung-by-semantics.ts:418-428`): p5→p3→p4→p9.

```ts
leerNivelParaSelector(coord, nivel): Array<{ workout_id; variation_index; texto;
  procedencia: SourceFamily; derivadas: Record<"menos_vol"|"menos_dens"|"mas_dens"|"mas_vol", Derivada[]> }>
Derivada = { texto; operador; de_workout_id; coincide_con: {nivel; variation_index} | null; nueva; volumen }
```

En su orden; saltar vale (DOCTRINA 15-oct).

**Generar para los diez** (peldaño nuevo escrito en el plan, nivel k): (1) se lee
con `leerEntreno` (`lectura-de-entreno.ts:142`); (2) se guarda en k con
`escribirPeldanoCore` (`destino: "nuevo"`); nivel lleno → §8.4; (3) k−1…1 con la
−vol de cada nivel, k+1…10 con la +vol, el MISMO motor; (4) se escribe con lo de
la familia: `resolveOrCreateFamily` (`resolve-or-create-family.ts:42`), candados,
`esPeldanoDelEntrenador`, vista previa de `adapt-levels-actions.ts:588`. De
`propagateFamily` sale su núcleo (`:941`, `:1034`) y entra la cadena, que
escribe notación. Deja de hacer falta `scaling_rule`.

## §7 · Plan para un agente de implementación (PROPUESTA)

Cada paso: `tsc`, tests, lo viejo fuera EN EL MISMO PASO (`git grep` a cero);
pantalla a 1366×1024 y 1024×1366.

| Paso | Ficheros | Tests |
|---|---|---|
| **P1 Oráculo** | `lib/library/derivar/oraculo.ts` + fixture de sus pares N(k+1)→N(k) (paginar: PostgREST corta en 1.000) | % que explica un operador, por celda; umbral tras la primera pasada (hoy 80 %) |
| **P2 Granos fuera** | `lib/workouts/grano.ts` ← `cell-matrix.ts:192/210/881/913/962/976/1487` | sin cambio de comportamiento |
| **P3 Parser** | `N’all out`; tramos de `10+9+…+1’` y `3’30`/`2’45"` | pirámide N7/N10, carrera·Z3 #6, `6x3’30Z4` |
| **P4 Operadores** | `lib/workouts/sesion-leida.ts`, `operadores.ts`; `escalado-nivel.ts` pasa a llamarlos (una sola (b)) | cada operador sobre sus textos; los de `escalado-nivel`, de regresión |
| **P5 Derivar** | `lib/library/derivar-nivel.ts` | las tablas del §4, casilla a casilla |
| **P6 Pantalla** | `components/library/rejilla-derivada.tsx` + acción; montaje en `cell-levels-screen.tsx:551` | se borra el §1.2; `npm run inventario:biblioteca`; la comprobación de salud pasa a «derivadas que rompen un rechazo = 0» |
| **P7 Máquina** | `lib/library/rehacer-maquina.ts` + acción | los cuatro casos del §5 |
| **P8 Diez niveles** | núcleo de `propagate-family.ts` | bajar su N10 #1 de natación·Z6·habilidad reproduce sus N9…N1 #1 al % del oráculo; `git grep` de quién lee `parent_workout_id` antes de usarlo como origen |
| **P9 Contrato** | `leerNivelParaSelector` | sale en orden 1…10 |

**Mutaciones que deben matar**: tocar `r=`/`R=`; salida proporcional; quitar
`<30`; n = 1 con recuperación; deduplicar por firma; saltarse la prioridad (1);
en P8, volver a `resolveWithRule`. Cada una tumba una casilla del §4.

## §8 · Preguntas de doctrina (suyas)

1. En una escalera de zonas (`10’PZ4; 7’ prog; 5’PZ5; 3’PZ6; 1’all out`), ¿se facilita o endurece tocando la pieza más dura, la más larga o todas en proporción?
2. La `R=` entre series (y la `r=` en metros en nado), ¿se puede mover para facilitar o es fija? Al bajar de nivel no la mueves nunca.
3. Un nivel por ENCIMA de tu peldaño más alto, ¿se rellena subiendo con las mecánicas al revés o espera a que escribas tú?
4. Un peldaño nuevo del plan en un nivel con 10, ¿sustituye a uno o se sube el tope de 10?
5. Si al bajar la dosis no hay salida tuya para la distancia nueva, ¿no se ofrece o se calcula en proporción?
