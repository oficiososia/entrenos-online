# Nueva progresión: pinchar celdas y que se queden marcadas

**Qué es esto.** Tu idea —*«un botón que sea "nueva progresión" y entonces el
usuario haga click encima de las celdas; éstas se ponen de un color, sombreadas,
y se guardan como la progresión en el orden del click»*— medida contra tus datos
antes de dibujar nada, y luego diseñada. **No se ha implementado.** Lleva tabla
nueva, y esas se diseñan antes de codificarlas.

Todo lo de aquí es **solo lectura**: ni un `UPDATE`, ni un `INSERT`, ni una
llamada a ningún modelo. Las medidas están en `scripts/eval/_prog-*.ts` y se
vuelven a correr.

---

## 0. La pregunta que decidía la forma, contestada midiendo

Se te preguntó si una progresión tuya vive dentro de **una rejilla** (un nivel) o
**cruza niveles**, y no contestó nadie. Se ha contestado midiendo, que es mejor.

### La respuesta corta: **cruzan niveles. Tu propio ejemplo lo hace.**

Los tres peldaños que escribes en `docs/biblioteca/VOCABULARIO.md` para explicar
los dos ejes están en la base, literalmente, y están **en tres niveles
distintos**:

| Lo que escribes | Dónde está | Volumen Z6 | Reloj |
|---|---|---|---|
| `3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1` | bloque 115 · **N1** · peldaño 1 | 750 m | `C/45"` |
| `3x(150Z6 r=100Z1 + 6x25 Z6 C/30")R=200Z1` | bloque 119 · **N5** · peldaño 1 | 900 m | `C/30"` |
| `3x(200Z6 r=100Z1 + 8x50 Z6 C/1')R=200Z1` | bloque 124 · **N10** · peldaño 1 | 1.800 m | `C/1'` |

Los tres son **peldaño 1**. Son la **misma columna recorrida hacia abajo por los
niveles**, no tres columnas de un mismo nivel.

Y la columna entera de esa coordenada (natación · Z6 · «Habilidad de mantener»)
es tu maniobra de principio a fin:

```
N1   750 m  C/45"     ┐
N2   750 m  C/45"     ├ mismo peldaño, mismo entreno
N3   750 m  C/45"     ┘
N4   900 m  C/45"     ← sube el volumen
N5   900 m  C/30"     ← aprieta el reloj      ← tu peldaño 2
N6   900 m  C/30"
N7 1.350 m  C/1'      ← dobla y DEVUELVE el reloj
N8 1.500 m  C/1'
N9 1.650 m  C/1'
N10 1.800 m C/1'                              ← tu peldaño 3
```

**Y es tuya, no la generó nadie.** Comprobado antes de dar la respuesta por
buena: los diez bloques tienen `derived_from_canonical_at` a nulo, `source` a
nulo (la importación original de tu corpus, no `llm_variation`), y se crearon
todos el 2026-05-24. En todo el catálogo solo **9 de 502** casillas-nivel están
derivadas del canónico, y solo **1 de las 55 coordenadas** tiene alguna. Si la
columna fuese un producto del escalado, este documento no valdría; no lo es.

### La respuesta larga: **hay las dos cosas, y son maniobras distintas**

Medido sobre el catálogo entero (502 casillas-nivel · 3.419 peldaños, paginado y
contrastado contra `count: exact`), con el reloj leído **de tu texto** (`C/45"`,
`r=100Z1`, `R'=3'`) y el volumen de `zone_amount`:

| | **COLUMNA** (mismo peldaño, nivel a nivel) | **FILA** (mismo nivel, peldaño a peldaño) |
|---|---|---|
| Secuencias de ≥3 pasos | **355** | **335** |
| El volumen sube siempre | **86,2 %** | 16,7 % |
| El reloj cambia alguna vez | 49,6 % | **96,7 %** |
| **Se mueven LOS DOS ejes** | 48,2 % | **82,1 %** |
| Pasan la definición de progresión | 96,3 % | 95,5 % |

Y transición a transición (2.991 pares por columna, 2.919 por fila):

- **Por la columna** el volumen sube el 59,1 % de las veces (mediana **+10,0 %**)
  y el reloj se mueve solo el 15,5 %. **La columna es el eje del volumen.**
- **Por la fila** el volumen se queda igual el 47,4 % y baja el 17,9 %
  (mediana 0,0 %), pero el reloj se mueve el **68,6 %**. **La fila es el eje del
  tiempo.**

**Las dos son progresiones tuyas y no son la misma cosa.** El diseño tiene que
aguantar las dos: por eso el modo NO puede vivir encerrado en una rejilla.

### Lo que NO se ha podido medir bien, y hay que decirlo

La única fuente con **fechas** es tu histórico crudo de TrainingPeaks
(`historico-tp/{y2425,y2526}`): 1.112 filas → **604** de nado/bici/carrera con
descripción. De ésas, **solo 30 (5,0 %) casan** con un peldaño del catálogo por
texto —y la contención literal da lo mismo, 5,1 %—. El catálogo tiene 3.419
peldaños y tu CSV 604: **no salieron el uno del otro**, así que el puente
cronológico es delgado y no se sirve como si fuera el dato.

Con esas 30 sesiones salen 19 transiciones (hueco de 21 días): **68,4 % se
quedaron en el mismo bloque, 26,3 % saltaron de nivel.** Va en la misma
dirección que lo de arriba —existen las dos cosas—, pero **con n=19 no decide
nada.** El titular se sostiene en tu ejemplo del VOCABULARIO y en las 355
columnas, no en esto.

> **El hueco de 21 días es un parámetro tuyo, no un criterio mío.** Se barrieron
> 14 / 21 / 35 días y la respuesta apenas se mueve (68,8 % / 68,4 % / 66,7 %
> mismo bloque), pero el número sigue siendo tuyo.

---

## 1. Lo que ya hay, y que no hay que reinventar

- **La rejilla es la de `/library/blocks/[blockId]`**, y hay una por nivel. La
  pantalla `/library/celda/natacion/Z6/mantenimiento` enseña **esa misma
  rejilla** con un **conmutador de nivel `1 2 3 4 5 6 7 8 9 10`** arriba a la
  derecha. Ahí es donde tiene que vivir el modo: es la única pantalla desde la
  que se puede encadenar cruzando niveles sin perder nada.
- **La casilla ya es un botón** (`CASILLA_PINCHABLE`) que abre `EditorCasilla`.
  El modo no añade un clic nuevo: **cambia lo que hace el que ya hay**.
- **La casilla ya tiene tres estados**, y son tuyos: `guardado`
  (`border-foreground/30 bg-muted/50`), propuesta de la rejilla
  (`border-border/60 bg-background`) y hueco (borde discontinuo).
- **`peldanosUbicados`** ya coloca TODOS tus peldaños en su casilla, con un 96 %
  de acierto. La progresión no tiene que volver a ubicar nada.
- **Una casilla en blanco puede serlo por dos motivos** —no cabe nada, o se
  retiró por repetida— y el segundo trae **puntero a la que se queda**
  (`MotivoDeHueco.mismaQue`). Es la diferencia que hace el agujero 2 (§3).
- **Cambiar de nivel NO recarga la página.** Comprobado en el código antes de
  prometerlo: `cell-levels-screen.tsx:117` guarda el nivel en
  `React.useState` y los botones del conmutador solo llaman a `onChange(n)`
  (`:464`). No hay navegación de ruta. **La cadena del modo puede vivir en ese
  mismo estado y sobrevive al cambio de nivel sin persistir nada.** Es lo que
  hace que el modo que cruza niveles sea barato y no una promesa.

> [!WARNING]
> **Ya cortaste una vez el color que decía «esto es tuyo».** El comentario de
> `cell-matrix-panel.tsx:960` recoge tu decisión del 2026-08-17: *«que no haya
> dueños y tal; puede estar si lo ha propuesto el agente o lo ha hecho el
> entrenador, y punto»*, y por eso el verde se fue. **Un sombreado nuevo que
> reintroduzca color por casilla va justo contra eso.** Es la razón de que abajo
> la progresión se dibuje como un **camino numerado**, y no como un relleno.

---

## 2. La avería de fondo: la rejilla es **calculada**, no guardada

Esto decide el esquema, así que va antes que el dibujo.

`CoordenadaCasilla { fila, col }` (`lib/library/matriz-celda.ts:231`) es una
**posición dentro de una rejilla que se construye al vuelo** desde la semilla
(`peldanos[0]`) y los parámetros de doctrina. Si cambias el peldaño 1, o si se
recalibra un parámetro, **la rejilla se reordena y esa coordenada apunta a otro
sitio, en silencio**.

**Conclusión dura: una progresión no puede guardarse como una lista de
posiciones.** Tiene que ser una lista de **cosas**: `workouts.id`, que es una
fila real con clave ajena. La posición se recalcula al leer, con
`peldanosUbicados`, que es lo que ya hace la pantalla.

De ahí salen dos consecuencias que contestan el agujero 2 sin margen de opinión:
un **hueco** no tiene `workouts.id`, y una **propuesta de la rejilla** tampoco.
Ninguno de los dos se puede guardar como paso.

---

## 3. Los tres agujeros, resueltos

### Agujero 1 — una celda puede estar en VARIAS progresiones

Si el sombreado significa «usada», con tres o cuatro progresiones la rejilla
acaba sombreada entera y deja de decir nada. **Así que el sombreado no significa
«usada» nunca.**

**Solo hay una progresión encendida a la vez.** Sobre la rejilla, un selector:

```
Progresiones de esta celda:   ( Ninguna )  ( Volumen largo · 6 )  ( Aprieta el reloj · 10 )   + Nueva progresión
```

- **«Ninguna» es el estado por defecto**, y con él la rejilla se ve
  EXACTAMENTE como hoy. Nada cambia si no pides nada.
- Al elegir una, sus casillas se marcan con **un número de orden y un aro**
  —no con un relleno—: ①②③. El número es el dato; el aro solo lo agrupa. Con
  cuatro progresiones nunca ves cuatro marcas, ves una.
- Las casillas que **no** son de la progresión encendida no se apagan ni se
  atenúan: siguen legibles. La progresión se suma a la rejilla, no la tapa.

**Y la huella permanente, que es lo que de verdad querías:** una casilla que
pertenece a alguna progresión lleva **un punto** en la esquina, siempre, aunque
no haya ninguna encendida. Al posarte: *«en 2 progresiones»*. Es un cuarto canal
(esquina) que no pelea con los tres estados que ya tiene la casilla (relleno,
color de borde, trazo).

> **Corrección a la premisa, medida.** «Hoy no hay forma de saber qué casillas ha
> tocado nunca» **no es exacto**: `workout_assignments` tiene 2.738 filas y el
> **100 %** apunta a un peldaño del catálogo. Eso ya cubre **235 peldaños
> distintos (6,9 %)** y **108 casillas-nivel de 502 (21,5 %)**. Lo que no hay es
> **dónde verlo**: ese dato no llega a la rejilla. Y las 2.738 están todas en
> `planned` — dicen «el motor lo metió en un plan», no «lo elegiste tú». Son dos
> huellas distintas y el diseño no las mezcla.

### Agujero 2 — qué pasa al pinchar un hueco vacío

**Solo se encadenan casillas que ya tienen algo escrito.** Lo impone §2: un hueco
no tiene `workouts.id` y guardarlo sería guardar una posición que puede evaporarse.

Pero el clic **no se ignora en silencio** (eso sería un botón que no funciona).
Y aquí hay una cosa que descubrí mirando la rejilla de verdad y que cambia la
respuesta: **una casilla en blanco lo está por DOS motivos distintos**, y no se
contestan igual.

**1 · Hueco de geometría.** Ahí no cabe ninguna forma. La casilla contesta:

> **Aquí no hay nada escrito todavía.**
> Escríbelo y entra en la progresión como peldaño 3. · **Escribir** · Saltar

**2 · Retirada por repetida.** La rejilla la quitó porque se pintaba
*exactamente igual* que otra de su columna — y **ya sabe dónde está la que se
queda**: `MotivoDeHueco.clase === "repetida"` trae `mismaQue: { fila, notacion }`
(`cell-matrix.ts:1748`). Ofrecer «escribir» aquí sería ofrecerte **duplicar un
peldaño que ya tienes**. Así que contesta otra cosa:

> **Esto ya está en la fila 4.**
> `1x100Z6 + 16x50Z6 C/1'45" + C/1'` · **Encadenar la de la fila 4** · Saltar

Un clic, dos respuestas, y ninguna de las dos es tragárselo. La casilla que está
en pantalla ahora mismo en `natación · Z6 · mantenimiento · N10` (fila 1,
columna 900 m) es del segundo tipo: dice literalmente *«esta fila daba
«1x100Z6 + 16x50Z6 C/1'45" + C/1'», que ya está en la fila 4»*.

**Escribir** abre el `EditorCasilla` de siempre, con la propuesta de la rejilla
prellenada. Al guardar, el peldaño nuevo entra en la cadena en la posición donde
pinchaste.

Igual con una **casilla de propuesta** (la que la rejilla sugiere pero no está
guardada): no tiene fila propia, así que primero se guarda y luego encadena. El
texto lo dice: *«esto lo propone la rejilla; guárdalo para encadenarlo»*.

> [!WARNING]
> **La ruta de escritura NO es la que parecía, y esto hay que resolverlo antes
> de codificar nada.** `EditorCasilla` guarda hoy con **`upsertCatalogCell`**
> (`editor-casilla.tsx:64`), y esa acción **no añade un peldaño: pisa el
> `variation_index = 1`** de ese nivel (`catalog-cell-core.ts` ·
> `upsertCellCore`), marca el nivel como `level_locked`, y si estás en el nivel
> de anclaje **propaga a la familia entera** (`handleCanonicalSave`). O sea que
> «escribo en el hueco y entra en la progresión» por esa puerta **te machacaría
> el peldaño 1 del nivel**. Sería exactamente el botón que ya se sabe que no
> puede funcionar.
>
> La puerta buena existe y está probada:
> **`upsertCellWithStructureCore`** (`catalog-cell-core.ts:503`), cuyo docblock
> lo dice literal — *«En vez de pisar `variation_index=1` (el canónico),
> INSERTA una VARIACIÓN NUEVA (`variation_index = max+1`)… sin sobrescribir el
> peldaño base de la celda»*. Hoy solo la llama
> `app/(app)/library/swim-catalog-actions.ts`.
>
> **No propongo cambiar `EditorCasilla`**: hay otra sesión trabajando en esa
> zona ahora mismo, y además hay ficheros sin commitear que apuntan justo ahí
> (`app/(app)/library/cell-matrix-write-actions.ts`,
> `lib/library/insertar-peldanos.ts`). Lo que sí digo es que **este agujero no
> está cerrado hasta que se decida por cuál de las dos puertas entra el hueco
> escrito**, y que la respuesta no puede ser `upsertCatalogCell` tal cual.

### Agujero 3 — salir, deshacer un clic, y reordenar

Mientras el modo está activo hay **una barra fija encima de la rejilla**. No hay
modo escondido:

```
┌──────────────────────────────────────────────────────────────────────────┐
│  NUEVA PROGRESIÓN · 3 peldaños                                           │
│                                                                          │
│   ① N1 · 750 m  C/45"    ② N5 · 900 m  C/30"    ③ N10 · 1.800 m  C/1'    │
│      volumen   ───────────── +150 ─────────────  ×2                      │
│      reloj     ──── aprieta ────  ──── devuelve ────                     │
│                                                                          │
│   [ Guardar la progresión ]   [ Quitar el último ]   [ Descartar ]       │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Salir**: `Descartar`, o `Esc`. Con la cadena vacía sale directo; con algo
  dentro pregunta una vez (no se tira trabajo sin avisar).
- **Deshacer un clic**: **volver a pinchar la misma casilla la quita** de la
  cadena y renumera. Y `Quitar el último` en la barra, para el caso más común.
  Las dos, porque son gestos distintos.
- **Reordenar sin empezar de nuevo**: los chips de la barra **se arrastran**. Al
  soltar, la rejilla renumera en vivo. Nunca hace falta volver a empezar.
- **Cruzar niveles**: cambiar de nivel en el conmutador **NO rompe el modo**. La
  cadena se mantiene, cada chip lleva su nivel escrito (`N1`, `N5`, `N10`) y la
  rejilla marca solo los pasos que caen en el nivel que estás mirando. Es el
  requisito que sale de §0 y es el que más consecuencias tiene.

---

## 4. Los dos ejes, visibles al mirar (lo que hace que valga la pena)

Una progresión que no deja ver **volumen y tiempo a la vez** se queda corta. Por
eso la barra lleva **dos carriles bajo los chips**, y no un número por paso:

- **Carril de volumen** — la cifra en zona y el salto, en tus términos:
  `750 → 900` es `+150`, `900 → 1.800` es `×2`.
- **Carril de reloj** — la salida tal como TÚ la escribes (`C/45"`, `C/30"`,
  `C/1'`), y hacia dónde va: **aprieta** cuando baja, **devuelve** cuando sube.

Leídos juntos se ve la maniobra que describes: *del 1 al 2 sube poco y aprieta;
del 2 al 3 dobla y devuelve*. La misma barra sirve para una progresión de fila
(donde el volumen se queda plano y el que se mueve es el reloj el 96,7 % de las
veces) sin cambiar de forma: ahí el carril de volumen se ve quieto, y eso **es**
la información.

**Ni una nota, ni una puntuación, ni un semáforo.** El juez eres tú. La barra
enseña lo medido y se calla.

---

## 5. Antes de escribir en la base

Copiado del tono del cartel de `/library/reparto` (`reparto-panel.tsx:445-470`):
qué va a pasar, sobre cuántas cosas, y si se puede deshacer.

> **Guardar «Volumen largo» · 3 peldaños**
> Natación · Z6 · Habilidad de mantener. Cruza 3 niveles (N1, N5, N10).
> No cambia ningún entreno: solo guarda el orden en que los encadenas.
> Puedes editarla o borrarla después desde el selector.
> `Cancelar` · `Sí, guardarla`

Dos cosas que el cartel dice a propósito:

- **«No cambia ningún entreno»** — y es verdad: la tabla nueva no toca
  `workouts` ni `workout_blocks`. Es la diferencia con el reparto, que sí
  escribía encima, y por eso allí el aviso era más duro.
- **«Puedes editarla o borrarla después»** — sí se puede deshacer, y se dice.
  Cuando algo no se pueda deshacer, se dirá con esa misma claridad.

**Borrar una progresión** lleva su propio cartel y es la operación que sí quita
algo: *«Se borra la progresión, no los entrenos. Los 3 peldaños siguen en su
sitio.»*

---

## 6. La tabla nueva

Escrita como `PROPUESTA_NO_APLICADA_progresiones_de_celda.sql`, idempotente, con
su `drop` de vuelta al final comentado.

> **APLICADA 2026-08-27** como
> `supabase/migrations/20260827153158_progresiones_de_celda.sql` (registrada en
> `supabase_migrations.schema_migrations`). Las dos tablas existen en la base
> remota con RLS y una policy de coach cada una.
>
> **Y el camino se recorrió en pantalla el 2026-08-29**, que es la única prueba
> que vale: encadenar dos peldaños en `natacion·Z6·desarrollo_habilidad`,
> guardar, salir, volver a entrar y ver la pastilla en el selector, y borrarla.
> `cell_progressions` fue de 0 filas a 1 (2 pasos) y volvió a 0.
>
> Con la tabla puesta se retiró el camino `sin_tabla` entero —constante,
> estados, aviso de pantalla y el script que comprobaba lo contrario—, por el
> mismo criterio que se aplicó a `formas_vetadas` el 2026-08-24: un 42P01 deja
> de ser un caso esperado y pasa a ser una avería, y se sirve como error.
>
> Lo que sigue, de aquí abajo, es el diseño tal como se escribió antes de
> aplicarla. Se deja como estaba: es el porqué, no el estado.

Decisiones, con el porqué:

| Decisión | Por qué |
|---|---|
| La progresión cuelga de la **coordenada** (disciplina × zona × objetivo), **no del nivel** | §0: cruzan niveles. Atarla a `workout_blocks` la encerraría en uno |
| Un paso apunta a **`workouts.id`**, no a `(fila, col)` | §2: la rejilla es calculada; una posición se pudre en silencio |
| `workout_id` es **nullable**, `on delete set null`, y el paso guarda **`notacion_al_guardar`** | Si borras el peldaño, la progresión dice *«aquí había un peldaño que ya no existe: «3x(150Z6…»»* en vez de encogerse sola. Un error se ve como error |
| `orden` 1-indexado, `unique (progresion_id, orden) deferrable` | La pantalla ya cuenta desde 1 («peldaño 1»). `deferrable` porque reordenar intercambia |
| **Sin** `unique (progresion_id, workout_id)` | **Si un peldaño puede repetirse dentro de una progresión es doctrina tuya.** Se deja permisivo y se pregunta (§8) |
| RLS por `owner_user_id`, calcado de `workout_blocks` | No se inventa un modelo de permisos nuevo |

---

## 7. Lo que NO hace este diseño

- **No genera nada.** Ni propone progresiones, ni las completa, ni llama a un
  modelo. Encadena lo que ya está escrito.
- **No juzga.** Ni «esta progresión es buena», ni una nota, ni un semáforo.
- **No toca** `lib/workouts/cell-matrix.ts`, `lib/library/matriz-celda.ts`,
  `anclas-de-celda.ts`, `cell-matrix-panel.tsx` ni `cell-matrix-actions.ts` más
  allá de leer: hay otra sesión trabajando ahí.
- **No mezcla** la huella de progresión con la de `workout_assignments`.

---

## 8. Lo que hay que preguntarte

1. **¿Puede repetirse un peldaño dentro de una progresión?** Es una regla de
   conteo tuya y no la decido yo. Hoy la migración lo permite.
2. **Al pinchar un hueco, ¿te vale con que se abra el editor**, o prefieres poder
   dejar el hueco «apuntado» dentro de la progresión aunque todavía no tenga
   entreno? Lo segundo se puede hacer, pero es una posición y las posiciones se
   pudren (§2): habría que guardar además el volumen y la continuidad de la
   casilla para recolocarla. Dilo y se diseña.
3. **¿Una progresión puede cruzar de objetivo o de zona?** El diseño la ata a
   una coordenada. Tu tramo de carrera Z6 del 2024-11-27 al 12-24 cruzó de
   `desarrollo_activar` a `desarrollo_habilidad`; con n=1 no es doctrina, pero
   está ahí.
4. **La palabra «progresión» está cogida UNA vez más**, y sale en pantalla:
   - (Había una segunda: `lib/library/build-progression.ts` la usaba para la
     trayectoria semana a semana de UNA sesión dentro de un mesociclo. Ese módulo
     se borró el 2026-08-29 tras medirlo contra el corpus — ver
     `docs/specs/copiloto-biblioteca/progresion-de-entrenos.md`.)
   - Y es el nombre de uno de tus cinco objetivos: `desarrollo_progresion` se
     lee **«Progresión a máximo volumen de zona»**. O sea que una progresión
     tuya puede vivir dentro del objetivo «Progresión».

   En pantalla la tuya se llama **progresión** porque es tu palabra. **¿Cómo
   llamas tú a las otras dos?** Sin eso, el selector de la celda de
   `desarrollo_progresion` dirá «Progresiones de Progresión».
5. **Y una que sale de la medida, y que ya choca en pantalla.** Tus tres
   peldaños del VOCABULARIO los llamas **peldaños**, y resulta que son
   **niveles** (N1, N5, N10). El código llama «peldaño» al `variation_index`
   dentro de un nivel. **Tu «peldaño» es cualquier paso de una progresión, y el
   código lo ha estrechado.**

   Esto no es teórico: **en la misma rejilla van a convivir dos numeraciones y
   las dos dicen «peldaño 1»** — el rótulo que la casilla ya lleva hoy (el
   `variation_index` del nivel) y el primer paso de la progresión encendida. En
   el ejemplo del lienzo, la casilla que pone «peldaño 1» en N10 **no** es el
   peldaño 1 de la progresión, que está en N8.

   Se ha esquivado en el dibujo (los pasos se marcan con un número dentro de un
   círculo y su nivel al lado, nunca con la palabra), pero **la colisión sigue
   ahí y es tuya**. ¿Lo dejamos así, o la rejilla deja de llamar «peldaño N» a
   lo que llama hoy?

---

## 9. Lo que NO he podido verificar

- **El puente cronológico.** 5,0 % de casado (30 de 604). Las 19 transiciones
  con fecha van en la buena dirección pero no deciden.
- ~~**`workout_week_steps`** contestó `count` nulo sin error~~ — **resuelto, y
  con una trampa que conviene dejar escrita.** `.select("*", { count: "exact",
  head: true })` **NO da error con una tabla que no existe**: devuelve `count`
  nulo y `error` nulo, o sea que un nombre inventado parece existir. Lo probé
  con cuatro nombres que me saqué de la manga (`block_usage`, `casilla_usos`,
  `progresiones`, `progression_paths`) y los cuatro contestaron igual que
  `workout_week_steps`. **La forma que sí distingue es un `select` normal**, que
  devuelve `Could not find the table 'public.X' in the schema cache`.
  Con control positivo (`workout_blocks`) y negativo (un nombre inventado):
  `workout_week_steps` **no existe**, y no me he apoyado en ella.

  Es el mismo patrón de avería que ya está documentado con el tope de 1.000
  filas: **la consulta no falla, contesta algo que parece un dato.**
- **Cuántas casillas se retiran hoy por repetidas.** Se me pasó el dato de que
  con `8c6eccf` pasaron de 46 a 407. **Mi medición da 201**, no 407 — pero
  **mi lente no es la de la pantalla y por eso no sirve para contradecir
  nada**: `scripts/eval/_prog-repetidas.ts` (archivo 2026-10-11-scripts-versionados) llama a `construirMatrizCelda` sin
  `ritmoZona` ni `techoVolumen`, que sí los mide `cell-matrix-actions.ts` antes
  de pintar; sin techo, las columnas siguen subiendo y la rejilla no es la
  misma. **No uso ninguna de las dos cifras en el diseño**, y ninguna de las que
  sí uso depende de ella: todo lo que cuento son filas de `workout_blocks`
  («casillas-nivel») y de `workouts` («peldaños»), nunca cuadros dibujados.
  Lo que sí me llevo de ahí es **estructural y no numérico**: hay dos clases de
  blanco, y una de ellas sabe dónde está su gemela.
- **La pantalla se ha vuelto a mirar contra `8c6eccf`** (el commit que cambió lo
  que escribe la casilla), autenticado y en el servidor vivo — que está en
  **`localhost:3005`**, no en el 3000. La rejilla de
  `natación · Z6 · mantenimiento · N10` sale idéntica a la que dibuja el lienzo:
  mismas tres columnas (600 · 650 · 900 m) y mismas casillas.
- **Las columnas de `carrera|Z3|desarrollo_activar`** suben 6.900 → 20.700 y
  **caen a 1.200-3.600 en N10**, en las seis columnas a la vez. O el N10 de esa
  coordenada es otra cosa, o hay una medida mala. **No lo he tocado ni lo he
  usado para ninguna cifra**, pero conviene mirarlo.
- **Nada de esto se ha visto funcionando**, porque no se ha implementado. Lo que
  sí se ha mirado en pantalla, autenticado, es la rejilla de
  `natación · Z6 · mantenimiento · N10` (bloque 144) y la pantalla de los 10
  niveles con su conmutador. Las capturas están en `tests/e2e/_shots/prog-*.png`.

---

## Apéndice — cómo reproducir cada cifra

```
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json <script>
```

| Script | Qué mide |
|---|---|
| `scripts/eval/_prog-ejes.ts` (archivo 2026-10-11-scripts-versionados) | Los dos ejes dentro del nivel y entre niveles; y tus tres peldaños localizados |
| `scripts/eval/_prog-columna-vs-fila.ts` (archivo 2026-10-11-scripts-versionados) | La coordenada entera en cruz; columna contra fila sobre todo el catálogo |
| `scripts/eval/_prog-reparto.ts` (archivo 2026-10-11-scripts-versionados) | Cuántas columnas y cuántas filas pasan la definición de progresión |
| `scripts/eval/_prog-procedencia.ts` (archivo 2026-10-11-scripts-versionados) | Si la columna que cruza niveles la escribió él o la generó el escalado |
| `scripts/eval/_prog-cruza-niveles.ts` (archivo 2026-10-11-scripts-versionados) | El puente cronológico con su histórico crudo (el que sale al 5 %) |
| `scripts/eval/_prog-puente-probe.ts` (archivo 2026-10-11-scripts-versionados) | Por qué solo casa el 5 %: contención literal crudo ↔ catálogo |
| `scripts/eval/_prog-huella-uso.ts` (archivo 2026-10-11-scripts-versionados) | Qué huella de uso existe HOY (`workout_assignments`) |
| `scripts/eval/_prog-rejilla-dump.ts` (archivo 2026-10-11-scripts-versionados) | La rejilla real de una casilla-nivel, por el mismo `construirMatrizCelda` de la pantalla |
| `scripts/eval/_prog-cadena-ejemplo.ts` (archivo 2026-10-11-scripts-versionados) | Los números exactos de la cadena que se dibuja en el lienzo |
| `scripts/eval/_prog-esquema-probe.ts` (archivo 2026-10-11-scripts-versionados) | Qué columnas traen `workouts` / `workout_blocks` / `workout_families` |
| `scripts/eval/_prog-repetidas.ts` (archivo 2026-10-11-scripts-versionados) | Las dos clases de casilla en blanco, y cuántas se retiran por repetidas |

Todos paginan con `.range()` y contrastan contra `count: "exact"` — PostgREST
corta en 1.000 filas y `.limit()` no lo levanta.
