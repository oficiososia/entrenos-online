# Vocabulario: sus palabras y las del código

> [!IMPORTANT]
> **Fechado el 2026-08-21.** Las palabras del entrenador y las del código están
> **CRUZADAS**. Dos de ellas significan cosas distintas en cada lado, y una
> tercera —«bloque»— es la misma palabra para dos niveles distintos del
> anidamiento. Si escribes texto que él vaya a leer, usa **las suyas**. Si
> escribes código, di a cuál te refieres.

Esto no salió de una discusión de estilo. Salió de que él contestó **«no
entiendo la pregunta»** a dos preguntas seguidas, y luego: *«tenemos que aclarar
todo el vocabulario para entendernos»*. Tenía razón: las dos preguntas usaban
palabras suyas con el sentido del código.

---

## Su modelo, en sus palabras

> *«Un **bloque** es el conjunto de todos los niveles con todas las rejillas.
> Dentro de una rejilla están las **celdas**, y el conjunto de ellas ordenadas
> por otro agente hace una **progresión**.»*
>
> *«Es una [rejilla] por nivel, porque un bloque es un concepto de
> entrenamiento — pero **puede haber más de un bloque para un objetivo y una
> zona**.»*

```
DISCIPLINA × ZONA × OBJETIVO      p. ej. natación · Z6 · mantenimiento
  │
  ├── BLOQUE ............. un concepto de entrenamiento.
  │     │                  PUEDE HABER VARIOS en la misma zona y objetivo.
  │     │
  │     └── un NIVEL (N1…N10), y cada nivel tiene UNA REJILLA
  │           │
  │           └── CELDA ... cada cuadrito de la rejilla: un entreno
  │
  └── (otro BLOQUE, con sus diez niveles y sus diez rejillas)

PROGRESIÓN = varias CELDAS puestas en orden.
```

## La tabla de traducción

| Él dice | El código dice | Dónde vive |
|---|---|---|
| **bloque** | **familia** | `workout_families` — abarca los diez niveles |
| **celda** | **casilla** | un cuadrito de la rejilla |
| **rejilla** | **rejilla** / matriz | filas × columnas, **una por nivel** |
| **peldaño** | **peldaño** | ✅ coinciden — es su palabra y se respetó |
| **progresión** | — | varias celdas ordenadas; sin entidad propia hoy |
| — | **celda** | la coordenada disciplina × zona × objetivo (¡su «bloque»!) |
| — | **`workout_blocks`** | **UN nivel** de su bloque, no el bloque entero |
| **«en llano»** / **«subiendo puerto»**, **«cuesta 5%»** | **terreno** (`llano` / `subida`) | `terrenoDelPedido` y `celdaDelTerreno` (`lib/library/pedido/buscar.ts`): en bici·Z4 su llano es Mantenimiento y su puerto Activar; sin decirlo, llano |
| **«R’:1’PZ1»** (tras un punto) | descanso de la serie (`rest`) | el punto antes no corta (`segmentar-sesion.ts`, regla 2) salvo que la serie ya tenga el suyo |
| **`br`** / **`BR`** = **pull** (pull buoy), siempre | `equipment: "pull_buoy"` + `mode: "brazada"` | `SWIM_VOCAB` (`lib/workouts/vocabulario-natacion.ts`). Dictado del 2026-10-25: *«`8x100/10" br pa tubo` = pull + palas + tubo»*. Hasta ese día el código lo leía «brazos» (solo el modo) y el pull no salía como material. **No es «brazada»** |
| **`pa`** = palas · **`AL`** = aletas · **`tubo`** = tubo (snorkel frontal) | `palas` · `aletas` · `snorkel` | el mismo `SWIM_VOCAB`; la línea de material de la sesión («Pull 800 m · Palas 800 m…») la suma `lib/workouts/material-de-sesion.ts` |
| **`VML`** = **virajes muy largos** | ejercicio (`EJERCICIOS`) que se nada | `lib/workouts/vocabulario-natacion.ts`. Confirmado por él el **2026-10-26**: *«vml es virajes muy largos»*. Hasta ese día estaba en `CODIGOS_SIN_CONFIRMAR` y swim-pro no lo usaba. Es de viraje, **no de respiración** («4x150/15" AL VML») |
| **`X`** = **estilos** | `stroke: "estilos"` | el lector la lee desde el 17-oct (`parser.ts`, solo la `X` mayúscula sin dígito delante); en el glosario desde el **2026-10-26** (*«la X es de estilos»*): «100X» = 100 m a estilos, «25X-25Z1» = 25 a estilos y 25 en Z1. **No es la `x` de las repeticiones** («8x50»): por eso no va en `SWIM_VOCAB` ni entra en un título |
| **`REM`** = **remada** | ejercicio, sin material fijo | de **varios tipos**, con o sin palas o material (él, **2026-10-26**: *«las remadas pueden ser varios»*). Nada restringe el material de la remada |
| **`SUB OND`** = **subacuático ondulatorio** | ejercicio; **cuenta como apnea** | él, **2026-10-26**: *«sí cuenta para apnea»*. La apnea se permite **en su forma**: trozos SUB de 25 m como mucho (`SUB_TROZO_MAXIMO_M`, medido en sus 40 bloques con SUB de Adarraga) con su descanso escrito (`apneaFueraDeSuForma`, `lib/grupos/alternativas-del-hueco.ts`). Ni c7 ni apneas más largas. Su «REC SUB» (recobro) no es apnea |
| **`RESP`** suelto = trabajo de respiración | marca (`SWIM_MARK_PATTERNS`) | su palabra, la escribe así («2- RESP»), además de «RESP C3-C5» (**2026-10-26**) |
| **«segmento»** («Mis segmentos»: un trozo de TERRENO —una cuesta, una recta— que se cronometra) | **`segmento`**, en español: tablas `segmentos` y `segmento_pasos`, `lib/segmentos/` | Decisión suya del **2026-11-18** (`docs/specs/mis-rutas/MIS-SEGMENTOS.md`, D1): «Segmentos» en las dos apps. **OJO, colisión:** en inglés, `segment*` / `session_segments` son las PARTES de una sesión planificada (en pantalla las tarjetas de sesión ya dicen «partes»: «3 partes», «Parte 1», «Eliminar esta parte»). Cada vez que alguien recorre un segmento es un **paso** (`segmento_pasos`); en pantalla, «Tiempos» y «veces» (no «pasos», que se lee como los del podómetro). **No es «tramo»**: en Nexo «tramo» es la calle apta para las series de hoy (`tramos_zonas`) y el trozo de una ruta en la previsión |

### Las tres colisiones, por orden de peligro

1. **`workout_blocks` NO es su «bloque».** Misma palabra, cosas distintas: una
   fila de `workout_blocks` es **un solo nivel**; su bloque son los diez. Ésta es
   la peor porque la palabra es idéntica y nada avisa.
2. **Su «celda» es la «casilla» del código**, y la «celda» del código es su
   «bloque». Están intercambiadas. Y en español celda y casilla son casi
   sinónimos, así que el código eligió dos palabras indistinguibles para dos
   niveles distintos del anidamiento.
3. **La pantalla le habla en el idioma equivocado**: dice literalmente
   *«pincha una casilla»*, usando la palabra que para él significa otra cosa.

---

## Por qué esto importa: la progresión avanza en DOS ejes

Sus palabras: *«la idea es que entiendan la complejidad de la progresión **en
volumen y en tiempo**, para sacar luego cosas interesantes en los entrenos. Es
lo complejo.»*

No es una progresión: son dos que corren a la vez. **El volumen** (cuánto se
nada) y **el tiempo** (con cuánto se sale, cuánto se descansa). Un peldaño puede
subir por uno, por el otro, o por los dos — y ahí está lo interesante.

Sus tres peldaños seguidos, tal como los escribe:

```
3x(100Z6 r=100Z1 + 6x25 Z6 C/45")R=200Z1      750 m de Z6   ·  salida 45"
3x(150Z6 r=100Z1 + 6x25 Z6 C/30")R=200Z1      900 m         ·  salida 30"
3x(200Z6 r=100Z1 + 8x50 Z6 C/1' )R=200Z1    1.800 m         ·  salida 1'
```

Léelos por columnas y se ve la maniobra:

- **Del 1 al 2** el volumen sube poco (+150 m) y **el tiempo se aprieta**:
  la salida pasa de 45" a 30". Sube por los dos ejes a la vez.
- **Del 2 al 3** el volumen **se dobla** (900 → 1.800 m) y **el tiempo se
  devuelve**: la salida se abre de 30" a 1'. Cede en un eje para poder saltar
  en el otro.

**Eso es lo que hay que entender antes de generar nada.** Un motor que solo sepa
sumar metros escribe el peldaño 3 con la salida de 30" y produce una sesión que
no se puede nadar. Y uno que solo sepa apretar el reloj nunca llega a los
1.800 m.

Es también la razón de que el eje de filas de la rejilla sea **densidad** y no
volumen a secas: la densidad es el eje del tiempo. Él lo mantuvo a propósito
([`README.md`](./README.md)) **aun sabiendo que la continuidad sola reproduce
mejor sus escaleras**, porque el descanso es parte de la progresión, no un
adorno.

## Lo que el código NO soporta de su modelo

**Él dice que puede haber más de un bloque para un objetivo y una zona.**
Hoy **no se puede**, y no porque la pantalla lo esconda: porque **la base lo
rechaza**. Medido el 2026-08-21 sobre los 502 `workout_blocks` (service role,
paginado, contrastado con `count: exact`): **502 bloques → 502 coordenadas
distintas, un 1:1 perfecto**, cero choques y cero entrenos invisibles. De las 55
coordenadas ocupadas, 43 tienen una familia y 12 ninguna; **ninguna tiene dos**.

Hay **dos muros**:

- **`workout_families`** — `20260621120000_familia_propagacion_niveles_f1.sql:31`:
  `unique (discipline_id, zone_id, objective_id, owner_user_id)`, con el
  comentario literal *«Una familia por coordenada (disciplina × zona ×
  objetivo) y owner»*. **Su modelo está prohibido en SQL, y el comentario lo
  dice en voz alta.**
- **`workout_blocks`** — unique sobre `(discipline_id, zone_id, objective_id,
  level_id)`, **vivo en la base pero AUSENTE del repo**: no existe ningún
  `create table workout_blocks` en `supabase/migrations/`, la tabla es anterior
  al directorio.

> [!WARNING]
> **Buscar un `unique` en `supabase/migrations/` y no encontrarlo NO prueba que
> no exista.** Aquí pasó: un grep sobre el repo dio vacío y se concluyó que nada
> lo impedía. Falso. La prueba de que existe es indirecta y dura: los cuatro
> upserts de `lib/library/catalog-cell-core.ts` pasan
> `onConflict: "discipline_id,zone_id,objective_id,level_id"`, y **Postgres
> levanta 42P10 al PLANEAR** si no hay índice único que case — esas migraciones
> habrían abortado, y sus filas sembradas están las 4 de 4.

**El `Map.set` de `cell-levels-screen.tsx:99-103` es inalcanzable**, no un
defecto vivo: la base rechaza la segunda fila antes de que exista. Y
`semillaDeLaMatriz = peldanos[0]` **no pierde nada** — los 337 bloques con más
de un peldaño los listan todos; el `[0]` solo siembra la matriz, es diseño.

> [!NOTE]
> **DECISIÓN SUYA, 2026-08-21: se deja así.** Se le enseñó la divergencia entre
> su modelo (varios bloques por zona y objetivo) y la app (exactamente uno,
> puesto a propósito en SQL) y decidió **no abrirlo de momento**: hoy no tiene
> ningún caso real esperando.
>
> **Esto NO es un bug. No lo «arregles».** Es una divergencia conocida entre
> cómo piensa él y cómo está construida la app, y se abrirá el día que él tenga
> dos bloques de verdad que meter.

### Si algún día se quiere permitir lo que él pide

Hay que tocar **tres sitios a la vez** o el estropicio es inmediato:

1. el `Map.set` de `cell-levels-screen.tsx:99-103`,
2. los cuatro `onConflict` de `catalog-cell-core.ts` (harían falta otro
   conflict target),
3. el `unique` de `workout_families`.

Y hay una **mina colateral ya armada**: `getCatalogSheetRaw`
(`lib/library/queries.ts:1241`) **no pagina**. Hoy la disciplina mayor es
carrera con 226 bloques y no duele; con varios bloques por coordenada cruzaría
las 1.000 filas y **la hoja se serviría recortada en silencio** — exactamente el
fallo que ya dio una cifra falsa esta semana.

## NO VERIFICADO

- **Sin contestar todavía (26-oct-2026):** si en sus días suaves cabe Z2 (hoy:
  Z1 estricto, nada escrito en Z2) y si el descanso de una serie de trabajo es
  exacto (hoy: exacto, `DESCANSO_EN_ZONA_TOLERANCIA_S = 0`).
- **Que su «bloque» sea exactamente la `familia` del código es una inferencia
  mía**, no algo que él haya confirmado con esa palabra. Encaja (la familia
  abarca los diez niveles y puede haber varias por coordenada), pero **si
  alguien se lo puede preguntar, que lo pregunte** antes de apoyarse en ello.
- **El nombre del `unique` de `workout_blocks`, y si incluye `owner_user_id`.**
  No se pudo leer `pg_constraint`: PostgREST no expone `pg_catalog`. Está
  probado por sus consecuencias, no leído del catálogo. **Importa**: si el dueño
  NO está dentro, un bloque global y uno suyo jamás pueden convivir en una
  coordenada. Compruébalo con `\d public.workout_blocks` en consola SQL antes de
  tocar nada.
- **Qué palabra usa él para las series enganchadas dentro de una celda** (lo que
  separa con `+` y una `R=` en medio). Aquí se han descrito sin nombrarlas a
  propósito, porque «bloque» ya está cogido.

---

Ver [`INVENTARIO.md`](./INVENTARIO.md) para el censo del dominio y
[`README.md`](./README.md) para las decisiones con su procedencia.
