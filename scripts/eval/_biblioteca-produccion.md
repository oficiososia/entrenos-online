# La biblioteca, vista como la vería un entrenador

> [!NOTE]
> **Repasado el 2026-08-24: de sus bugs, tres están cerrados y el resto sigue abierto.**
>
> **Cerrados:** la medida junto al título que mentía («1 m» sobre una escalera de 48 a 60
> minutos) y la «m» que valía metros en nado y minutos en bici — los dos en `1013442`, el
> mismo commit que nació de este informe; y el muro de 32 avisos por «sin descanso», en
> `8c6eccf` + `a0c4c6f`.
>
> **Siguen abiertos**, y son la razón de que esto se conserve: copiar una casilla de bici
> pierde su prosa; cinco caminos escriben sin avisar; `/library/admin/regenerate` está viva,
> sin enlace y escribe en masa; el nivel bloqueado se enseña en pantalla; hay un
> «DEMO-QA · Sesión Z4+» dentro de su catálogo de bici; 16 calentamientos sin medida y la
> tarjeta calla; el aviso «se sale el peldaño 2» se calcula, se enseña y no hace nada; y el
> 404 responde 200.
>
> Su salvedad de método —que todo está medido **en pantalla** y por eso las cifras no son
> comparables con las de la base— es lo mejor del documento y no caduca.

Evaluación completa recorriendo la biblioteca en pantalla, con sesión de entrenador
iniciada, el 19 de agosto de 2026. La vara: **UI para humanos, no agentes**.

Capturas en `.qa-shots/biblioteca/`. Junto a cada captura hay un `_nombre.txt` con el
texto completo de esa pantalla.

## Antes de leer: sobre qué está medido

- **Todo lo que digo lo he visto en pantalla.** No he consultado la base de datos: las
  cifras que doy son las que muestra la app, y por tanto miden lo que el entrenador ve,
  no lo que hay guardado. Donde una cifra podría no cuadrar con la base, lo digo.
- **Población de calentamientos**: las 103 tarjetas que la app lista (80 natación, 8 bici,
  15 carrera). No son los 190 de los que hablábamos, así que mi recuento de «sin medida»
  (16) **no es comparable** con aquel de 20. Mide otra cosa.
- **El servidor iba a ratos.** Una vez la pestaña de Calentamientos devolvió la página en
  blanco, y al recargar salió entera. Eso es el servidor, no la app; lo he descartado. Lo
  que sí afirmo, lo he repetido.
- **Los tiempos son de servidor de desarrollo compilando a demanda**, muy por encima de
  lo que sería en producción. Los doy solo para señalar cuál es la pantalla más lenta.

---

# 1. Qué está listo, qué está a medias, qué no existe

## Listo — se lo puedes enseñar hoy

| Qué | Dónde |
|---|---|
| **El mapa del catálogo** (zona × objetivo), con el recuento de lo lleno y lo vacío y una invitación clara en cada hueco: «— Z1 Habilidad de mantener. Abrir para crearla» | `/library` |
| **La ficha del bloque**: título de verdad en la migaja, escalera de 10 peldaños con tu notación tal cual, y el aviso honesto «En natación estos peldaños salen como texto: pégalos y estructúralos en TrainingPeaks» | `/library/blocks/3`, `/21`, `/105` |
| **La rejilla de la celda y sus salidas**. Las dos salidas (TrainingPeaks e intervals.icu) aparecen al pasar por encima, y **copian el entreno entero** — comprobado casilla por casilla | ficha de bloque y `/library/celda/…` |
| **El editor de casilla**: dice qué hay ahora, qué se va a guardar, **a qué nivel afecta** y **si alguien lo tiene puesto en el calendario**, antes de escribir | pinchar cualquier casilla |
| **El cartel de confirmación del reparto**. Es el mejor texto de la app: dice a cuántos bloques, cuántas piezas, que son del catálogo compartido, y que deshacerlo es ir bloque a bloque | `/library/reparto` |
| **Cuando una celda no se puede poner en rejilla, lo explica en términos de entreno** («están escritas en Z6 y esta celda cuenta Z5, así que no hay forma de saber cuánto cuenta aquí») | `/library/blocks/69` |
| **Los huecos invitan a escribir con el motivo** («pediría trozos de 112 m y el más largo de esta celda son 100 m») | rejilla, columnas de la derecha |
| **Las casillas con varios entrenos apilados lo dicen** («4 entrenos tuyos — esta tabla no los distingue: mismo volumen y mismo trozo») y enlazan a cada peldaño | rejilla |
| **Gimnasio**: 39 ejercicios agrupados por patrón, con foto, material, prioridad y fase, y un contador honesto de lo que falta («36/39 ejercicios con foto o vídeo») | `/library?type=block&disc=gimnasio` |
| **Transiciones**: 7 bricks legibles, con el tiempo de cada tramo y el total | pestaña Transiciones |
| **Calibrar el escalado**: explica qué es la regla, que sin ella no se deriva nada, y ofrece dos caminos (IA o medido sobre tus datos), diciendo en qué zonas está validado | ficha de bloque |
| **Dictado de voz** y **agente de calentamientos** (proponer / entender / modificar): ambos abren y funcionan | catálogo y ficha de bloque |
| **Pantalla no encontrada**: mensaje humano, sin volcado técnico | cualquier id inexistente |

## A medias — existe, pero no llega

| Qué | Qué le falta |
|---|---|
| **La medida del bloque** | El dato que va junto al título es falso en varios bloques. Ver §2. |
| **La lista de 10 niveles de la celda** | Está construida, pero en la celda Z6 se pinta dentro de una ranura de **95 píxeles** con 1.701 de contenido: ves **un nivel de diez**. Se puede desplazar, pero es leer una familia entera por una mirilla. |
| **El catálogo de calentamientos de bici** | 8 piezas. De esas, **4 sin ninguna medida** y **1 es un registro de pruebas** («DEMO-QA · Sesión Z4+»). Quedan 3 utilizables. |
| **Calentamientos sin medida** | 16 de las 103 tarjetas no muestran medida. La tarjeta **no dice que no la tiene**: simplemente falta la línea. Ver §4. |
| **Sesiones** | 2 en toda la biblioteca, ambas con «Sin duración», ambas con nombre de máquina, y ambas se cuelan además en Calentamientos y en Vueltas a la calma. |
| **Reparto de bici y carrera** | La pantalla tiene sus pestañas, pero el trabajo está hecho para natación (53 piezas, 70 bloques). Bici y carrera no muestran recuento. |
| **La regla de escalado de la familia** | En el bloque 105 no hay regla, y la app lo dice bien. Pero entonces «adaptar a todos los niveles» no escribe nada: la familia está a medias, no la pantalla. |
| **Migrar familias** | Funciona, pero te habla de `level_locked = true`. |

## No existe

- **Crear un ejercicio de gimnasio.** Solo se pueden editar los 39 que ya hay.
- **Volver a las pestañas de biblioteca desde Gimnasio.** Al entrar en Gimnasio
  desaparecen Bloques / Calentamientos / Vueltas a la calma / Sesiones / Transiciones.
- **Índices propios**: no hay una lista de bloques, ni de piezas, ni de celdas. Solo se
  llega a través del mapa del catálogo.
- **Deshacer** cualquiera de las escrituras. No hay papelera ni historial en ninguna parte.

---

# 2. Los defectos de esta casa, uno por uno

## a) Un error mostrado como «no hay datos»

**No he encontrado ningún caso nuevo en la biblioteca.** Donde falta un dato, la app lo
dice con nombre y apellidos: «Esta celda no se puede poner en rejilla todavía» + el
motivo; «Sin regla de escalado calibrada»; «La rejilla todavía no tiene casilla para 3 de
tus 10 entrenos de esta celda». Eso es exactamente lo contrario del defecto. Bien.

Un matiz: **no he podido provocar un fallo de consulta real**, así que no puedo afirmar
que el patrón esté erradicado — solo que en el recorrido normal no aparece.

## b) Una regla que se calcula, se muestra y NO se aplica

**Sí, uno claro, y es el mayor de la sección.**

En la lista de niveles de la celda, cada nivel lleva pegado esto:

> `1*  2*  4*  6*  8*  10*` · `recorrido .10` · `salto 1→2 +.10` · `se sale el peldaño 2`

«**se sale el peldaño 2**» es un juicio: ese peldaño se sale de la curva. Está calculado,
está escrito en pantalla, se repite en los niveles N1 a N6 de la celda Z6 de activar…
y no pasa nada con él. No hay nada que pulsar, no cambia de color el peldaño en la
escalera, y la ficha del bloque no lo menciona. Se calcula, se enseña y se queda ahí.

Y además está escrito en un idioma que no es el tuyo: `recorrido .10`, `+.10`, y unos
asteriscos sin leyenda en ninguna parte.

## c) Un dato parcial servido como si fuera el dato

**Sí — y este es el hallazgo más serio del recorrido.**

La etiqueta que va junto al título del bloque (con el icono de etiqueta) dice cosas que
no son:

| Bloque | Título | Dice | Sus peldaños son |
|---|---|---|---|
| 21 | Ciclismo en Z4 para activar y recuperar | **1m** | 48, 48, 51, 50, 50 min y 1 h ×5 |
| 22 | Ciclismo en Z4 para mantenimiento | **1m** | 32, 34, 36 min… |
| 300 | Carrera en Z8 para mantenimiento | **1'** | 14, 12, 10 min… |
| 3 | Carrera en Z3 para activar y recuperar | 38' | correcto |
| 23 | Carrera series de 2' en Z4 | 40' | correcto |
| 105 | Natación en Z6 para activar y recuperar | 850m | metros, coherente |

Una sesión de ciclismo de **una hora subiendo puerto** se presenta como «1m». Si abres la
ficha para decidir dónde encaja en la semana, el número que ves es falso.

**Y hay un segundo problema encima**: la letra **«m» significa metros en natación
(«850m») y minutos en bici y carrera («1m», «8m»)**, en el mismo sitio de la misma
pantalla. Aunque el número fuera correcto, «8m» en un bloque de carrera no se puede leer.

Otros dos casos del mismo patrón:
- **«Sin duración»** en la tarjeta de una sesión que se llama «Sesión de natación · 2200 m».
- En el reparto, un calentamiento anunciado como «**2800 m** en 3 series» lleva al lado
  «**se sirve como 1.7km**». Que lo diga es bueno; que no diga **por qué** se queda a
  medias — no lo dice en ninguna parte.

**Lo que sí está sano:** hice un barrido pulsando *todos* los botones de copia de dos
bloques (42 casillas: 10 del 105 y 32 del 3) y comparé lo copiado con lo que anuncia la
casilla. **41 coinciden; 1 quedó sin concluir** por un tropiezo de mi propia prueba. La
casilla compuesta `7x100Z6 + 2x25Z6` copia las dos partes, a TrainingPeaks y a
intervals.icu. El corte silencioso de ayer no lo he vuelto a ver.

**Salvo en bici.** La casilla `6x8'Z4` del bloque 21 copia
`6x 8' @ PZ4 (94-105% FTP)` — y se deja «**subiendo puerto**», que es lo que distingue a
ese entreno. El volumen está entero; la instrucción se pierde.

## d) Un botón que no puede funcionar, ofrecido igual

**No he encontrado ninguno.** El caso que más lo parecía (adaptar a todos los niveles sin
regla de escalado) está bien resuelto: el botón no se ofrece en la ficha, y la pantalla de
escalado avisa antes — «sin ella adaptar a todos los niveles no escribe nada».

Dos cosas menores en ese cajón:
- Las salidas a TrainingPeaks e intervals.icu **solo aparecen al pasar el ratón por
  encima**. En una tableta o con el teclado no hay nada que sugiera que existen.
- Dos enlaces no llevan a donde dicen: «volver a mis bloques» desde la ficha
  (`?content=my_blocks`) y una entrada de la paleta de comandos (`?new=1`). No dan error,
  simplemente caen en la vista por defecto.

## e) Una escritura en la base sin avisar de qué va a pasar ni si se puede deshacer

**Sí, y es desigual: donde avisa, avisa muy bien; donde no, no avisa nada.**

Avisan bien — son el modelo a seguir:

> **Poner el calentamiento a 70 bloques.** Se reparten 35 piezas distintas. 50 son del
> catálogo compartido: cambia lo que verás en todos los planes que los usen. Para
> deshacerlo tendrías que ir bloque a bloque. — *Cancelar · Sí, ponerlo*

(Llegué hasta aquí y **cancelé**; no se guardó nada.) Y el editor de casilla:

> **Al guardar:** Se guarda solo en N1, y N1 deja de seguir a tu N10.
> Nadie lo tiene puesto todavía en el calendario.

No avisan — escriben directamente al pulsar:

- **«Regenerar TODOS los pendientes (10)»** en `/library/admin/regenerate`: llamada a la
  IA y escritura en masa, sin cartel.
- **Elegir el calentamiento o la vuelta a la calma por defecto** de un bloque: se guarda
  al soltar la lista, sin confirmar y sin esperar a saber si fue bien.
- **Guardar las series de una pieza**: borra todas las que había y las reescribe.
- **Quitar la foto o el vídeo de un ejercicio de gimnasio**.
- **Ascender una alternativa** o **moverla de nivel**.
- **Guardar una familia desde una propuesta** (incluida la del chat), que puede borrar
  entrenos al propagar.

Los borrados de celda sí preguntan, pero con la ventanita gris del navegador, no con el
cartel de la app.

## f) Vocabulario de máquina en pantalla

Sí, y en sitios a los que se llega:

| Lo que pone | Dónde |
|---|---|
| `level_locked = true` | **Migrar familias** — alcanzable desde el icono de llave inglesa que sale en *todas* las pantallas de biblioteca |
| `{ steps: [...] } v1`, `#594` … `#603`, `pendiente`, `mantenimiento` | Regenerar estructuras |
| «Revisión con el mismo **rubric del juez del proyecto**» | **Pulir con experto**, en cada bloque de natación |
| `desarrollo_progresión` como nombre de pieza | Calentamientos, Vueltas a la calma y Sesiones — la misma pieza en las tres |
| `[Zonas de Intensidad en Triatlón — Sistema Z1-Z8 · Z4 — Umbral]` | tarjeta de sesión: las citas de la base de conocimiento, en bruto |
| «Remodelado desde bloque brick **#364**» | las 7 transiciones |
| «reparto» en minúscula en la migaja | `/library/reparto` |
| «Disciplina: **natacion**» (sin tilde) | Migrar familias |
| «12 aviso(s)», «32 aviso(s)» | pie de cada rejilla |
| `1*  2*  4*  6*  8*  10*` · `recorrido .10` | lista de niveles de la celda |

**Muro de avisos**: en el bloque 3 la rejilla tiene **32 casillas y las 32 llevan ⚠**, y
todas por el mismo motivo («sin descanso»). Cuando el aviso está en todas partes deja de
avisar. Lo mismo con «✎ repetición nueva», que sale en 24 de esas 32.

**Color sin leyenda**: en la rejilla hay volúmenes en naranja (1650 m, 1875 m, 1700 m,
1900 m) y otros en gris. La leyenda de abajo explica ⚠ y ✎, pero **el naranja no está en
la leyenda**. Hay que adivinar qué significa.

**Tildes**: el catálogo de gimnasio las pierde en pantalla — «Sentadilla bulgara»,
«asimetrias», «Ensena el patron antes de cargarlo. Solo adaptacion anatomica»,
«Step-up al cajon», «Curl femoral nordico».

---

# 3. Lo específico de producción

**¿Algún camino escribe en la base sin confirmación clara?** Sí — la lista está en §2.e.
Solo el reparto usa el cartel de la app; el editor de casilla avisa aunque no sea un
cartel; el resto de escrituras van directas.

**¿Qué pasa con los datos que faltan?** Bien, en general. Un bloque sin rejilla lo explica;
un bloque sin calentamiento pone «Sin calentamiento» con su botón para escribirlo; una
familia sin regla de escalado avisa de que no se derivará nada. **Ninguna pantalla se
rompió** en todo el recorrido y no hubo errores de consola más allá de un aviso de
hidratación. La excepción es el calentamiento **sin medida**, que no dice nada (§4).

**¿Pantalla estrecha?** Probado a 390 px:
- La **ficha del bloque aguanta**: las pestañas se reparten en tres filas y comen sitio,
  pero la escalera y la rejilla **se desplazan a lo ancho** correctamente.
- El **mapa del catálogo no**: seis columnas metidas en 427 px dejan las cabeceras pegadas
  unas a otras («HabilidadProgresiónDesarrolloMant.») y los títulos cortados a
  «Natac sua…». Se desplaza, pero ninguna anchura lo hace legible.
- El botón flotante del **Copiloto tapa celdas de la tabla** en las dos.

**¿Pantallas lentas?** Con el servidor de desarrollo compilando a demanda: `/library/new`
7,3 s hasta el primer pintado, `/library/admin/regenerate` 6,0 s,
`/library/celda/…` 5,0 s, `/library/admin/migrate-families` 5,0 s. Ya calientes, el
catálogo y la ficha de bloque bajan a 1,0–2,0 s. **No son cifras de producción**; solo
dicen cuál es el orden.

**¿Botones o pestañas legacy?** Sí:
- `/library/admin/regenerate` **no tiene ningún enlace en toda la app**, pero está viva y
  escribe en masa. Se llega escribiendo la dirección.
- Los dos enlaces que caen en la vista por defecto (§2.d).
- En Gimnasio desaparecen las cinco pestañas de biblioteca.
- La pantalla no encontrada devuelve **200** en lugar de 404, y su migaja enseña el número
  crudo: «Biblioteca › Bloques › 999999».

---

# 4. Los seis puntos abiertos: ¿siguen?

### 1. La migaja del bloque — **RESUELTO**
Enseña el título de verdad: «Biblioteca › Bloques › **Natación en Z6 para activar y
recuperar**». Ni rastro de «Bloque #105».
📷 `05-bloque-105-nado-rejilla.png`

### 2. La casilla compuesta `7x100Z6 + 2x25Z6` — **RESUELTO**
Al pasar por encima salen **las dos** salidas, y copian el entreno entero:
- TrainingPeaks → `7x 100m @ Z6 (112-120% CSS)` + `2x 25m @ Z6 (112-120% CSS)`
- intervals.icu → los dos bloques, `7x / 100 mtr` y `2x / 25 mtr`

Comprobado además en las 42 casillas de los bloques 105 y 3: 41 copian completo, 1 quedó
sin concluir por mi prueba.
📷 `10-105-compuesta-hover.png`

### 3. La casilla con varios entrenos apilados — **RESUELTO**
«**4 entrenos tuyos** — esta tabla no los distingue: mismo volumen y mismo trozo», y
debajo los enlaces «peldaño 3 · peldaño 5 · peldaño 7 · peldaño 9». En el bloque 21 llega a
decir «5 entrenos tuyos».

### 4. Los huecos de la rejilla — **RESUELTO**
«**+ escribe el tuyo** — pediría trozos de 112 m y el más largo de esta celda son 100 m».
El motivo está en términos de entreno, no de tabla.

*Un pero*: al pinchar el hueco se abre el editor de la celda, que muestra lo que hay ahora
y **no arrastra el motivo**. La invitación dice «112 m» y el editor que se abre ya no
sabe de qué hueco venías.

### 5. El cartel del reparto — **RESUELTO, y es el mejor de la app**
Dice a cuántos bloques, cuántas piezas, que son del catálogo compartido, qué se verá
afectado y que **deshacerlo es ir bloque a bloque**. Pulsé **Cancelar** y no se guardó nada.
📷 `31-reparto-confirmacion.png`

*Un pero de redacción*: «Se reparten 35 piezas distintas. **50** son del catálogo
compartido» — ese 50 no tiene sustantivo y es mayor que 35, así que no se sabe 50 de qué.

### 6. Los calentamientos sin ninguna medida — **SIGUE ABIERTO**
De las 103 tarjetas que la app lista, **16 no muestran medida**: 9 de carrera, 4 de bici,
3 de natación. Y **la tarjeta no dice nada**: donde las demás llevan «1.2km» o «15'», estas
simplemente no llevan línea. Nada avisa de que no llegarán al reloj.

Ejemplos: «Activación carrera · 4x20" PROGR», «Activación ciclismo · 4 progresiones de 20"»,
«Preparación carrera · rodaje en terreno roto».

*Aviso*: mis 16 están medidos sobre lo que la pantalla lista, no sobre los 190 de la base.
No son el mismo recuento y no los doy por equivalentes.

**Y de propina, algo que no buscábamos**: entre los 8 calentamientos de bici hay uno que
se llama «**DEMO-QA · Sesión Z4+ (rampa automática)**». Es un registro de pruebas nuestro,
en su catálogo.

---

# 5. Qué falta para producción

## Bloqueante — no se lo puedes enseñar así

1. **La medida del bloque miente.** «1m» en dos bloques de ciclismo de 48–60 min y de
   32–36 min, «1'» en un bloque de carrera de 10–14 min. Se ve junto al título, en la ficha.
   Es el número por el que se decide si un entreno cabe en el día: si miente, la ficha no
   sirve para planificar. *(bloques 21, 22, 300; hace falta un barrido, he mirado 10.)*

2. **La letra «m» significa dos cosas.** Metros en natación, minutos en bici y carrera, en
   la misma etiqueta de la misma pantalla. Aunque se arregle el punto 1, «8m» sigue sin
   poder leerse.

3. **Cinco caminos escriben sin avisar.** Elegir calentamiento por defecto, guardar las
   series de una pieza (borra y reescribe), quitar la foto de un ejercicio, ascender o
   mover una alternativa, y guardar una familia desde una propuesta. Ninguno dice qué va a
   pasar ni que no hay vuelta atrás — y el reparto ya demuestra que sabemos hacerlo bien.

4. **`/library/admin/regenerate` está viva, sin enlace y escribe en masa.** «Regenerar
   TODOS los pendientes (10)» llama a la IA y guarda sin cartel. Y por el camino enseña
   `{ steps: [...] } v1` y `#594`. O se cierra, o se le pone cartel y lenguaje.

5. **`level_locked = true` escrito en pantalla**, en Migrar familias — que está a un clic
   desde el icono de llave inglesa de *todas* las pantallas de biblioteca. Es el nombre de
   una columna de la base de datos puesto delante del entrenador.

6. **«DEMO-QA · Sesión Z4+» en el catálogo de calentamientos de bici.** Datos de prueba
   nuestros mezclados con los suyos, en una lista de solo 8.

## Importante — se puede vivir, pero le va a doler

7. **Los 16 calentamientos sin medida no lo dicen.** La tarjeta calla en vez de avisar de
   que esa pieza no llega al reloj.

8. **El calentamiento de bici casi no existe**: 8 piezas, 4 sin medida, 1 de pruebas.
   Quedan 3.

9. **La lista de 10 niveles de la celda se aplasta a 95 píxeles** en la celda Z6 (1.701 px
   de contenido). Se ve un nivel de diez. En celdas con rejilla más corta (Z1) va bien: es
   que la lista se queda con lo que sobra después de la rejilla.

10. **El muro de ⚠**: 32 casillas, 32 avisos, todos el mismo. Un aviso que sale siempre no
    avisa. Debería ser una frase al pie, no un icono por casilla.

11. **El naranja de la rejilla no está en la leyenda.** Hay números en naranja y números en
    gris, y la leyenda explica los otros dos símbolos pero no el color.

12. **Los contadores no cuadran con las listas**: bici dice «7 plantillas» y pinta 8;
    carrera dice «14» y pinta 15. Natación sí cuadra (80/80). No he averiguado el motivo.

13. **Dos piezas sueltas contaminan tres pestañas.** «Natación Z4 · N5 ·
    desarrollo_progresión (25 m)» y «Sesión de natación · 2200 m» aparecen a la vez en
    Calentamientos, Vueltas a la calma y Sesiones, con nombre de máquina y «Sin objetivo».

14. **La tarjeta de sesión enseña las citas en bruto**, con corchetes y nombres de
    documento dentro del texto del entreno.

15. **«Sin duración» en una sesión de 2200 m**, en la única pestaña de Sesiones.

16. **«Rubric del juez del proyecto»** en el cartel de *Pulir con experto*, que sale en
    cada bloque de natación. Es nuestra fontanería asomando.

17. **El mapa del catálogo no se puede leer en el móvil**: seis columnas en 427 px,
    cabeceras pegadas y títulos cortados. La ficha del bloque sí aguanta.

18. **Gimnasio pierde las pestañas de biblioteca** y no hay forma de crear un ejercicio
    nuevo.

19. **Las tildes del catálogo de gimnasio** — «bulgara», «patron», «adaptacion anatomica»,
    «cajon», «nordico».

20. **Al copiar una casilla de bici se pierde «subiendo puerto»**, que es la instrucción
    que define el entreno.

## Pulido — mejora, no urgencia

21. «se sale el peldaño 2», «recorrido .10», «+.10» y los asteriscos `1* 2* 4*…`: cambiarlo
    a lenguaje de entreno, o esconderlo.
22. El hueco invita con un motivo («112 m») y el editor que se abre no lo arrastra.
23. «12 aviso(s)», «32 aviso(s)» — el «(s)».
24. En el cartel del reparto, el «50» sin sustantivo.
25. La migaja dice «reparto» en minúscula y, en la página no encontrada, «999999».
26. La llave inglesa del topbar no tiene etiqueta visible.
27. Las salidas a TrainingPeaks e intervals.icu solo aparecen al pasar el ratón: en
    tableta no se descubren.
28. La pantalla no encontrada responde 200 en vez de 404.
29. Dos enlaces caen en la vista por defecto: «volver a mis bloques» y una entrada de la
    paleta de comandos.
30. El botón flotante del Copiloto tapa celdas de la tabla.

---

## Lo que no he podido confirmar

- **Si el patrón «error mostrado como no hay datos» sigue vivo**: no logré provocar un
  fallo de consulta real. Solo puedo decir que en el recorrido normal no apareció.
- **El alcance del punto 1** (la medida falsa): he mirado 10 bloques de 400 y aparece en 3.
  Hace falta un barrido completo antes de dimensionarlo.
- **Por qué los contadores de bici y carrera van uno corto.**
- **En el bloque 21 mi barrido automático no encontró los botones de copia** (sí los
  encontró a mano, pasando por encima). No sé si es la app o mi prueba; lo dejo abierto.
