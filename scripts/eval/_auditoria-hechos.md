# Auditoría de hechos — remedición desde cero

> [!NOTE]
> **Repasado el 2026-08-24: sus diez veredictos aguantan, con dos matices.**
>
> - El **nº 6** («la ficha no lee la columna `name`») quedó **cerrado** por `e7013bc`: hoy sí
>   la pide.
> - El **nº 3** (`pieces = 1` funde `6x8'` en una pieza continua) **sigue siendo el
>   diagnóstico bueno**, pero `1a57e3e` cambió la dureza de 63 filas: **las cifras de dureza
>   de este informe ya no son las de hoy**, aunque el mecanismo que describe sí lo sea.
>
> Los otros ocho siguen en pie. Y lo que más vale de aquí no son los veredictos sino el
> método —remedir cada afirmación contra tres fuentes sin leer mensajes de commit— y el
> vocabulario real del descanso que dejó fijado.

**Fecha:** 2026-08-17 · **Alcance:** las 10 afirmaciones numéricas del día + si los tests
de hoy comprueban algo.

**Método.** Ninguna afirmación se ha dado por buena. Cada una se ha vuelto a medir con
consulta propia contra tres fuentes y sólo tres: la **base de datos**
(`nlxoxzvtykvjuzbwkubs`, sólo lectura), el **código ejecutado** (funciones de producción
invocadas de verdad, incluida la versión anterior a hoy sacada de git), y la **pantalla**
(Playwright autenticado como coach contra el servidor del 3000). No se han leído mensajes
de commit, ni comentarios escritos hoy, ni `scripts/eval/_*.md`, ni `docs/investigacion/`:
son justamente el objeto de la auditoría, no evidencia.

---

## Tabla de veredictos

| # | Afirmación | Veredicto | Evidencia propia | Si falla, qué es lo cierto |
|---|---|---|---|---|
| 1 | 44 peldaños de natación son «huecos» (descripción = `zone_volume_meters` + «continuo \<zona\>») y están marcados `source='coach'` | **MATIZ** | Igualdad exacta `description = zone_volume_meters‖'m continuo '‖zona`: **44 filas, todas natación**, 0 en bici/carrera. Pero por `source`: **14 `'coach'` y 30 `NULL`** | El 44 y la forma son exactos. Lo de `source='coach'` vale sólo para 14 (32%). Y son **dos poblaciones distintas**: los 14 `coach` son Z4 (`1900m continuo Z4` — innadable, sí es hueco); los 30 `NULL` son Z1/Z2 (`1500m continuo Z1`) y son **prescripciones plausibles**, no huecos |
| 2 | 8 peldaños del bloque 21 no llevan descanso escrito, y son los únicos del ciclismo | **CIERTA** | De 750 peldaños de ciclismo, 565 tienen repeticiones `NxM`; con regex que acepta apóstrofo recto **y** tipográfico (`r\s*['’´\`]?\s*[=:]`) más `rec\|recup\|descans\|bajada`: **exactamente 8**, y los 8 son del bloque 21 | — |
| 3 | Los 10 peldaños del bloque 21 miden continuidad 1,000 porque su notación no anota descanso | **CIERTA (con mecanismo peor)** | Los 10 tienen `continuity=1`, `recovery_amount=0` — **y `pieces=1`** | Cierta, pero la causa no es sólo «falta el descanso»: el parser **funde las repeticiones en una sola pieza**. `6x8’ PZ4` queda como 1 pieza de 48 min. Contraste con el bloque 22 (mismo formato, con `R’:1’PZ1`): ahí `pieces`=19/15/11… correcto |
| 4 | En natación·Z7·desarrollo_generico·N1 el techo del nivel paraba el eje en 300 m mientras sus peldaños miden 350-450 m | **MATIZ** | Ejecutada `volumeSteps` de la versión **pre-hoy** (43d4728) con base 300 y techo 300: devuelve **una sola columna, 300**, con el aviso `techo de nivel: …`. El techo sale del vecino N+1 (bloque 196 = 300 m) | El freno en 300 es **cierto y reproducido**. El rango de los peldaños es **falso**: no es 350-450 sino **300-500** (300, 300, 450, 350, 350, 400, 500, 375, 350, 300). En pantalla hoy el eje ya recorre 300→350→375→400→450→500 |
| 5 | 329 de 502 bloques tienen `progression_semantics`; los bloques 614-623 (natación Z4 habilidad) no | **CIERTA** | `count(*) where progression_semantics is not null` = **329** de **502** (ninguna vacía). Bloques 614-623 = natación·Z4·`desarrollo_habilidad`·N1-N10, **0 con semántica** | — |
| 6 | `workout_blocks.name` existe, 166 bloques lo tienen, y hasta hoy la ficha del bloque no lo leía | **CIERTA** | Columna presente; **166** filas con `name` no vacío. En `43d4728` el `select` de `blocks/[blockId]/page.tsx` es lista explícita de columnas **sin `name`** (lo que hay es `disciplines(code, name)` y `objectives(name)`, que son otros). En HEAD se añade `"name"` y se usa como título | — |
| 7 | La etiqueta `continuo` está invertida | **CIERTA, y más rotundo** | **Intersección exacta = 0.** 11 bloques llevan la etiqueta: los 11 son Carrera Z3, continuidad media 0,26-0,30, ~9 piezas, y **ninguno** de sus 110 peldaños dice «continuo» (`10x800Z3 r=25"Z1`). 105 bloques cuya notación sí dice «continuo»: **ninguno** lleva la etiqueta | Es inversión pura, no solapamiento: los 11 tampoco llevan `intervalos_series` |
| 8 | Existen entrenos suyos con `r= bajada` / `r':bajada` | **CIERTA** | Literales contados en ciclismo: **`r= bajada` ×30**, **`r’:bajada` ×10**, **`r’:la bajada` ×3**. 53 filas mencionan «bajada», en 11 bloques. También la usa como separador: `10’PZ4/bajada; 5’ prog PZ4-PZ5/bajada;…` | — |
| 9 | `workout_variations` se escribe y no la lee nadie; `execution_notes` vacía en todas las filas | **CIERTA** | En el árbol vivo sólo hay 2 usos: `variation-cache.ts:126` **`.upsert()`** y `blocks/[blockId]/actions.ts:246` **`.delete()`**. Cero `.select()`. Ninguna función SQL la referencia. Sus 40 filas son **de un único bloque (el 83), congeladas el 2026-07-29**. `execution_notes`: **0 de 3.419** filas con valor (0 no nulas) | Matiz menor: `execution_notes` **sí está cableada** en código (la lee `copiar-sesion-actions.ts`, la escribe `catalog-cell-core.ts`); lo que está vacío es el dato, no el cableado |
| 10 | N8 de ciclismo declara 5,20 W/kg en Z4 | **CIERTA** | `level_thresholds` disc 2, nivel 8: `z4_cycling_decimal = 5.20` | Contexto que conviene mirar: la escala es lineal perfecta, Z4 de 2,40 a 6,00 (+0,40 por nivel) y Z6 de 3,50 a 8,00 (+0,50). N10 = 6,00 W/kg de umbral y 8,00 en Z6 son valores fuera del rango humano: la tabla parece generada, no medida |

---

## Lo que esta auditoría añade por su cuenta

**a) El apóstrofo tipográfico, cuantificado.** La advertencia era correcta y el error es
**mayor** de lo que se dijo. Según qué variante ingenua se use, el falso positivo va de
**81,9%** (`r\s*'?\s*[=:]`) a **86,7%** (`r'?=`) y hasta **100%** si la regex *exige* el
apóstrofo recto. La regex correcta —que acepta `’` U+2019 además de `'`— deja **63 de 750
(8,4%)** sin ninguna marca de descanso, y de esos sólo 8 tienen repeticiones. O sea: el
«76%» que circulaba no sale de ninguna de estas variantes, pero el fenómeno es real y peor.
El vocabulario real que hay que cubrir es `r=`, `r:`, `r’=`, `r’:`, `R=`, `R:`, `R’=`,
`R’:` — con `r` minúscula para el descanso entre repeticiones y `R` mayúscula entre series.

**b) La afirmación 1 mezcla dos cosas distintas.** El patrón textual agrupa 44 filas, pero
las 30 de Z1/Z2 son nadables y no llevan marca de coach, y las 14 de Z4 no son nadables y
sí la llevan. Tratar las 44 como un mismo problema —o como «suyas»— es el mismo error de
lente que motivó este encargo. Los 14 bloques de Z4 (604-623) tienen **1 solo peldaño cada
uno**, y en 14 de 20 ese único peldaño es el hueco: ahí sí la cobertura «10/10 niveles» es
engañosa.

**c) El bloque 21 tiene una avería de medición, no sólo de notación.** `pieces=1` para
`6x8’` significa que la dureza, la continuidad y lo que se publique al reloj tratan seis
series como un continuo de 48-60 min en Z4. La afirmación 3 se quedó corta.

**d) La afirmación 4 se arregló aguas arriba, no en el motor.** `volumeSteps` sigue
parando en 300 hoy exactamente igual que ayer (mismo aviso, palabra por palabra). Lo que
cambió está por encima. Conviene saberlo: quien toque el techo creyendo que el motor ya
lo respeta se llevará una sorpresa.

**e) Bonus cazado en pantalla: «tope del nivel» aparece dos veces y se contradice.** En la
matriz de esa celda N1, la marca `tope del nivel` está puesta **a la vez en la columna de
300 m (la base) y en la de 500 m (la última)**. Su significado, según la propia leyenda del
componente, es «el eje de volumen se para ahí» — y el eje evidentemente no se para en 300,
porque sigue hasta 500. Encaja con que el flag `topeDeNivel` lo pone el motor viejo al
frenar en la base y el arreglo de aguas arriba estira el eje **sin limpiarlo**. Es una marca
rancia enseñando algo falso en la casilla más visible de la rejilla.

**f) Aviso de higiene del árbol de trabajo.** Durante la auditoría había **otros agentes
escribiendo en el mismo working tree**: al cerrar, **101 ficheros trackeados modificados**,
ninguno de esta auditoría — ~99 de `components/**` con una rampa tipográfica
(`text-[10px]`/`text-[11px]` → `text-xs`), más acortado de mensajes de error en
`lib/library/casilla-a-estructura.ts`, `propagate-family.ts` y `hueco-sin-rellenar.ts`
(comprobado: sus tests siguen en verde, 65/65). No se ha tocado nada de eso. Con varios
agentes compartiendo árbol, un `git checkout -- .` de cualquiera borra el trabajo de los
demás sin aviso: conviene que nadie use reverts masivos hasta que la sesión cierre.

---

## ¿Comprueban algo los tests de hoy?

Método: para cada par (test, código de producción) se rompe **el código de producción** a
propósito con una mutación semántica —invertir una comparación, devolver una constante,
saltarse un filtro— y se comprueba que el test **falla**. Un test que sigue en verde con el
motor roto no comprueba nada.

**Cobertura del barrido:** 12 pares (test, producción), **25 mutaciones** aplicadas y
revertidas una a una.

### LISTA NEGRA: vacía

**Los 25 rompimientos hicieron fallar su test.** No ha aparecido ni un test de humo. Esto
es notable en un repo que ya ha pagado ese patrón, y conviene decir por qué aguantan:

- **Nada de tautologías** (`expect(x).toBeDefined()`) en las aserciones centrales.
- **Los mocks están donde toca.** En los agentes de bici lo mockeado es la llamada al
  modelo y las server actions; la lógica de medida y doctrina corre de verdad — por eso se
  cazan mutaciones en `esProgresionPorZona` o en el reparto heredadas/introducidas.
- **El test de React no es humo**: `cell-matrix-panel.test.tsx` monta con una matriz salida
  de `construirMatrizCelda` con entrenos reales y comprueba texto, `title`, `aria-label` y
  clases, no sólo que renderice.

Muestra de las mutaciones que sí cazaron (una por fichero):

| Test | Mutación en producción | Falló |
|---|---|---|
| `hueco-sin-rellenar.test.ts` | `Number(m[1]) !== volumenDeZona` → `===` | sí (3) |
| `matriz-celda.test.ts` | filtro de grano de piscina `p % poolLengthM === 0` → `() => true` | sí (3) |
| `casilla-a-estructura.test.ts` | `reps === 1 ? [rep] : [repeat]` → siempre `repeat` | sí (2) |
| `bike/warmup-understanding.test.ts` | `esProgresionPorZona`: `z > zonas[i-1]` → `>=` | sí (1) |
| `bike/warmup-modification.test.ts` | swap `durasHeredadas` ↔ `durasIntroducidas` | sí (4) |
| `contexto-ejecucion.test.ts` | quitado el candado `if (!parseado.structure) return null` | sí (1) |
| `icu-workout-text.test.ts` | descanso: `type === "rest" ? "" : formatTarget(…)` → siempre target | sí (3) |
| `warmup-save-actions.test.ts` | swap `duration_seconds` ↔ `volume_meters` | sí (3) |
| `trainingpeaks-format.test.ts` | `thresholdSuffix`: bici sin potencia `null` → `"FTP"` | sí (3) |
| `cell-matrix-panel.test.tsx` | `peldanosPorCasilla`: `if (col !== 1) continue` | sí (3) |
| `icu-payload.test.ts` | `.zwo` en base64 → XML en claro | sí (1) |
| `usage-recorder.test.ts` | quitado `Math.min(cachedInputTokens, promptTokens)` | sí (1) |

**Verificación independiente de esta auditoría** (para no fiarme del propio barrido):
repetida a mano la mutación de `usage-recorder.ts` (`Math.min(cachedInputTokens,
promptTokens)` → `cachedInputTokens`) → **1 test en rojo**; revertida → **33/33 en verde**.
Y comprobado que no sobrevive ninguna mutación: los 8 ficheros de test de motor corren
juntos en **209/209 verde**.

> **Salvedad honesta del barrido:** dos reverts de `lib/library/hueco-sin-rellenar.ts` se
> hicieron con `git checkout -- <ruta>` **antes** de detectarse el trabajo concurrente. Si
> otro agente tenía una versión intermedia en vuelo de ese fichero, pudo perderse. La
> versión actual del fichero es la del otro agente y está completa. A partir del aviso, los
> reverts pasaron a ser ediciones inversas quirúrgicas, sin `checkout` de fichero entero.

---

## Consultas de referencia

```sql
-- (1) huecos por forma exacta, desglosados por origen
select z.code, coalesce(w.source,'(null)'), count(*)
from workouts w join workout_blocks b on b.id=w.block_id join zones z on z.id=b.zone_id
where b.discipline_id=1
  and btrim(w.description) = b.zone_volume_meters::text || 'm continuo ' || z.code
group by 1,2;

-- (2) ciclismo con repeticiones y SIN descanso (apóstrofo recto Y tipográfico)
select w.block_id, w.description from workouts w join workout_blocks b on b.id=w.block_id
where b.discipline_id=2
  and w.description ~* '[0-9]\s*x\s*[0-9]'
  and w.description !~* 'r\s*[''’´`]?\s*[=:]'
  and w.description !~* '(rec|recup|descans|bajada|vuelta a la calma)';

-- (7) la etiqueta continuo, intersección con quien dice "continuo"
with dicen as (select distinct block_id from workouts where description ~* 'continuo'),
     tag as (select distinct a.block_id from workout_tag_assignments a
             join workout_tags t on t.id=a.tag_id and t.code='continuo')
select (select count(*) from dicen), (select count(*) from tag),
       (select count(*) from dicen d join tag g on g.block_id=d.block_id);
```
