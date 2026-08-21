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
La base lo permite —ninguna migración pone un `unique` que lo impida, y
`workout_families` abarca los niveles—, pero **la pantalla no**:

```js
// components/library/cell-levels-screen.tsx:99-103
const m = new Map<number, CatalogSheetRow>();
for (const row of rows) m.set(row.level_n, row);
```

`Map.set` machaca. **Dos bloques en la misma coordenada y el mismo nivel → la
pantalla enseña uno solo, en silencio**, y cuál sobreviva depende del orden en
que lleguen las filas. Lo mismo con `semillaDeLaMatriz`, que coge
`peldanos[0]`.

Es el defecto de la casa: **un dato parcial servido como si fuera el dato.**

Y el propio docblock de la página lo dice sin darse cuenta: *«los 10 niveles de
**una** coordenada»* — una escalera por coordenada, no varias.

## NO VERIFICADO

- **Que su «bloque» sea exactamente la `familia` del código es una inferencia
  mía**, no algo que él haya confirmado con esa palabra. Encaja (la familia
  abarca los diez niveles y puede haber varias por coordenada), pero **si
  alguien se lo puede preguntar, que lo pregunte** antes de apoyarse en ello.
- **Si el defecto de arriba está vivo o latente** — es decir, si hoy tiene ya
  dos bloques en alguna coordenada y por tanto entrenos suyos invisibles — está
  medido aparte. Mira la fecha del informe antes de fiarte.
- **Qué palabra usa él para las series enganchadas dentro de una celda** (lo que
  separa con `+` y una `R=` en medio). Aquí se han descrito sin nombrarlas a
  propósito, porque «bloque» ya está cogido.

---

Ver [`INVENTARIO.md`](./INVENTARIO.md) para el censo del dominio y
[`README.md`](./README.md) para las decisiones con su procedencia.
