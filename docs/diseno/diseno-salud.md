# La pantalla `/salud` — diseño, para que él lo mire antes de construirlo

> **Esto es un DISEÑO, no está implementado.** El motor sí está construido y
> midiendo (`lib/salud/`, `npm run salud`); la pantalla se para aquí a propósito
> hasta que él la vea.
>
> El lienzo con los tres artboards está publicado como artefacto; sus fuentes
> viven en [`docs/salud/lienzo/`](../../docs/salud/lienzo/) (`Main.dc.html`,
> `Alarma.dc.html`, `Coste.dc.html`, `canvas.json`). Aquí va el porqué de cada
> decisión y las preguntas que quedan abiertas.

---

## El problema, en una frase

La app no sabe decir cuándo se equivoca. La aritmética del descanso llevó
**meses** mal; un aviso se calculaba y se escondía; una regla de gimnasio se
enseña y no se aplica; **18 de 3.058** entrenos tienen la dureza al tope siendo series
—definición: dureza en el tope Y la estructura repite un bloque más de una vez— y el
plan elige por ella. Nada de eso lo dijo la app: lo dijo alguien mirando. Y eso
significa que la calidad depende de cuántos agentes se puedan pagar.

La pantalla tiene que contestar **una sola pregunta** en tres segundos:

> **¿Ha empeorado algo desde ayer?**

Todo lo demás es secundario, y el diseño lo trata como secundario.

---

## Las cinco decisiones de diseño

### 1. Lo primero es un veredicto, no un panel de números

Arriba del todo hay **una frase**: «Nada ha empeorado desde ayer» o «Una cosa ha
empeorado y otra no se ha podido medir». Los trece números viven debajo.

Por qué: un panel de KPIs obliga a leer trece cifras y decidir. Un veredicto ya
ha decidido. Si el veredicto es verde, se puede cerrar la pantalla sin leer
nada más — y esa es justamente la condición para que la mire a diario.

### 2. El color está reservado para los problemas

- **Rojo** (`--destructive`) — algo se ha roto.
- **Violeta** (`--primary`, el acento de marca) — alguien lo ha arreglado.
- **Gris** — quieto.

Nada más lleva color. Si hay color en la pantalla, hay que mirar.

**No se usa verde** a propósito: en esta app el verde ya significa *carrera*
(`MASTER.md` §3, colores de disciplina). Un verde de «todo bien» al lado de una
tabla de disciplinas sería exactamente el tipo de colisión que hace que un
código de color deje de significar nada.

### 3. Un arreglo no puede parecer una avería

Esta es la decisión que salió de un caso real y es la que más me importa que
él juzgue.

El 2026-08-22 el commit `8c6eccf` **arregló** la salida del descanso de nado. El
mismo día movió dos indicadores: las celdas que escriben la salida como él
subieron, y las celdas que la rejilla tiene que retirar por repetidas **también
subieron** — porque al escribir bien el descanso, más celdas colisionan y hay
que retirar más. La segunda subida es la *sombra* del arreglo, no una avería.

Un motor que grite ahí es un motor que grita cada vez que se trabaja, y a la
tercera nadie lo mira. Tres piezas lo evitan, y las tres están construidas:

| pieza | qué hace |
|---|---|
| `mejora` ≠ `empeora` | son direcciones distintas y **solo `empeora` avisa** |
| `mejor: "contexto"` | marca las medidas donde moverse no es bueno ni malo: salen como «se mueve», se ven, y no disparan nada |
| `poblacionMovida` | avisa cuando el que se movió fue el **suelo** (el denominador), no el número |

En la pantalla esto es una sección propia — **«Se ha movido, y no es una
avería»** — con la atribución al commit que lo movió y un botón para **fijar la
nueva referencia**. El histórico guarda el `commit` de cada pasada, así que un
salto siempre se puede atribuir.

### 4. Cada número lleva su población y su fecha, sin excepción

Nunca «184». Siempre:

> **184** de 2.744 celdas de natación pintadas · medido hoy 06:15 UTC · sobre `4bb2700`

Esto no es celo: esta semana una cifra medida sobre el 29% del catálogo se dio
por buena, y otra salió de un campo mal nombrado. En el motor la población es
**obligatoria en el tipo** (`Medida.poblacion`), así que una medida sin
denominador no se puede ni construir.

Y por eso la comparación es entre **proporciones**, no entre cuentas: si él mete
500 peldaños nuevos el numerador sube sin que nada haya empeorado.

### 5. «No pude medirlo» tiene su propia forma, y no es un cero

Una comprobación que falla sale con:

- una franja **rayada** en el borde (no se confunde con una fila normal),
- la etiqueta **NO SE PUDO MEDIR** en rojo sólido,
- **sin cifra** — la columna del número dice «sin cifra», no `0` ni `—`,
- el error literal debajo, en monoespaciada.

Es la regla de siempre —*un error se ve como error, jamás como «no hay datos»*—
aplicada a la propia medición. En el motor lo garantiza el tipo: una
comprobación `rota` no tiene medidas que enseñar, tiene un fallo que enseñar.

---

## Las tres clases, y por qué nunca comparten botón

| clase | qué cuesta | cuándo corre | su botón |
|---|---|---|---|
| **lee el código** | gratis, ~12 s | cada pasada **y al empujar** | «Volver a medir» |
| **lee la base** | tiempo (~3 min), no dinero | una vez al día | «Volver a medir · ~3 min» |
| **llama al modelo** | **dinero**, ~$0,045/columna | sólo si se lo pides | «Medir · ~$0,045» → confirmación |

Cada clase es una sección con su propia cabecera, su propio coste escrito al
lado y su propio botón. **No hay ningún botón que lance las tres.**

La de dinero además pasa por el diálogo del tercer artboard: la cifra en grande
**antes** de gastarla, qué modelo, cuánto tarda, y que lo que se guarda después
es el coste **real**, no la estimación.

---

## Dónde corren solas, y qué se pierde con lo que descarto

**Elijo la tarea programada, y el «dónde» es GitHub Actions**
(`.github/workflows/salud.yml`, escrito y **inerte** hasta que él ponga los dos
secretos).

Por qué ahí:

- La pega de la tarea programada era *«hay que tener dónde»*. **Ya lo hay**: el
  repo vive en GitHub y GitHub trae reloj gratis. Sin cuenta nueva, sin
  servidor, sin plan de pago, sin tabla en la base.
- El resultado se commitea a `docs/salud/`, así que **la línea base queda
  versionada gratis** — que es exactamente lo que necesita «avisa del cambio, no
  del valor».
- Ese commit despliega, y **él lee los números en la pantalla**, no en el diff.

Lo que pierdo con lo que descarto:

- **CI al empujar, como único disparo.** Su pega —él no mira los diffs— es real,
  pero es una pega del *canal*, no del motor: aquí CI mide y la **pantalla**
  informa. Lo que sí conservo es el disparo de empuje **para la clase `codigo`
  solamente**, porque es la única cuya causa es un commit. Lo que pierdo por no
  correr también la clase `lectura` al empujar: nada útil — un empuje no cambia
  3.419 entrenos.
- **Vercel Cron.** Pierdo correr con el mismo entorno que producción. A cambio
  me ahorro lo que costaba: una tabla nueva → migración `PROPUESTA_NO_APLICADA`
  sin aplicar → **el motor entero muerto** hasta que él la aplicara; y pierdo el
  histórico versionado, que aquí sale gratis. En plan Hobby la cadencia sería la
  misma (una vez al día), así que tampoco gano frecuencia.
- **Al abrir la pantalla.** Pierdo tener el número recién hecho. Lo medí: la
  pasada de lectura tarda **168 s**, que no es una carga de página. Y como la
  línea base hay que guardarla igualmente, medir al abrir **no quita el
  almacén**: sólo añade la espera. La pantalla conserva el botón «volver a
  medir» por clase, así que nada queda sin poder refrescarse — sólo deja de ser
  automático.

**El coste de seguridad, dicho claro:** encenderlo exige meter
`SUPABASE_SERVICE_ROLE_KEY` como secreto del repo de GitHub. Es una clave
potente. Está en las preguntas de abajo porque **no es mi decisión**.

---

## Una lección que costó una cifra falsa (mía, en este mismo trabajo)

La primera versión de la comprobación de la rejilla llamaba a
`construirMatrizCelda` directamente, con `columnas: 5` y **sin techo de
volumen**. Contaba **3.799** celdas de nado.

La pantalla no hace eso: entra por `proponerMatrizCelda`, que aplica el techo
del nivel siguiente y usa el número de columnas real —la primera rejilla que
medí tenía **3**, no 5—. Por esa puerta salen **2.744**.

Es decir: mi propia comprobación estaba midiendo un catálogo que él no ve, y el
28% de diferencia se habría dado por bueno. La regla que sale de ahí, y que está
escrita en la cabecera de `lib/salud/comprobaciones/rejilla.ts`:

> **Si la medida quiere hablar de lo que él ve, tiene que pasar por donde pasa
> la pantalla.**

Cuesta tiempo (168 s en vez de 15 s) y obliga a inyectar la dependencia desde el
guion, porque `lib/` no puede depender de `app/`. Merece la pena: con la puerta
buena, la cifra de la salida de nado sale **59,7% de 2.744**, que es la que se
midió por otro camino el mismo día.

---

## Lo que le pregunto

1. **¿Metemos la clave de servicio en los secretos de GitHub?** Es lo único que
   falta para que las comprobaciones de base corran solas. Si prefiere que no,
   la alternativa es que la clase `lectura` se lance a mano (`npm run salud`) y
   que en CI corra sólo la clase `codigo`, que no necesita ninguna clave.
2. **¿«Salud» es la palabra?** La pantalla está pensada como último elemento de
   la barra lateral, junto a «Consumo IA». Otras: «Revisión», «Control».
3. **El botón «fijar esto como la nueva referencia»** (cuando un arreglo mueve
   un número a propósito) — ¿lo quiere, o prefiere que la referencia sea siempre
   automáticamente la pasada anterior, sin poder intervenir?
4. **Las 4 reglas que se enseñan y no se aplican** — tres son de gimnasio
   (`INTENSIDAD_MINIMA_PCT_1RM`, `SEPARACION_MINIMA_H`, `SEPARACION_PREFERIDA_H`)
   y una de lesiones (`ALIAS_LONG_BOUT_CAP_MIN`). ¿Son deuda que hay que cerrar,
   o hay alguna que sea a propósito «consejo y nada más»? Si es a propósito,
   hace falta una lista de exentas, como los veredictos del inventario.
5. **Las 60 pasadas del histórico** (dos meses, una al día) — ¿le vale, o quiere
   más recorrido para ver derivas lentas? La aritmética del descanso llevaba
   meses mal.

---

## Lo que NO pude verificar

- **La pantalla no está implementada**, así que no se ha visto en el navegador.
  Los tres artboards son maqueta, no la app corriendo.
- **La clase `modelo` no se ha ejecutado nunca.** Cuesta dinero y no lo gasto sin
  que él lo diga; su lectura de la salida del guion está escrita pero **sin
  probar contra una ejecución real**. Si la salida no se puede leer, la
  comprobación sale `rota` — nunca inventa un número.
- **`.github/workflows/salud.yml` no se ha ejecutado**: no hay CI en este repo
  todavía y no he empujado nada.
- **La cifra «113 entrenos con dureza máxima» NO está respaldada, y esta línea es su
  único rastro en el repo.** Nació en el mensaje del commit `9674cf7` (2026-08-21) y
  **no aparece en el cuerpo de ningún documento**, tampoco en el que ese commit escribió
  (`_progresion-nueva.md`, que mide **11** peldaños, solo de bici, con otra definición).
  Hay **cuatro cifras en circulación para el mismo fenómeno —11, 18, 113 y 210—** y las
  cuatro miden cosas distintas. La de al lado, **210**, la midió `1a57e3e` el mismo día
  con la definición `pieces=1` + `continuity=1` + `hardness=1`; de esas, 190 estaban bien
  medidas y 20 eran series. **No las promedies ni elijas una: cada una necesita su
  definición al lado.** *Anotado el 2026-08-24.*
- **No pude reproducir el «113 entrenos con dureza máxima»** de partida. Con una
  definición que puedo defender —dureza en el tope Y la estructura repite un
  bloque más de una vez— hoy salen **18 de 3.058**. Lo digo en vez de adoptar un
  número que no sé medir.
