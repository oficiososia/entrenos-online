# El panel de calentamientos — nota de diseño

> [!IMPORTANT]
> **Repasado el 2026-08-24: este diseño SE CONSTRUYÓ**, en `3ce3149`, la misma noche.
> Los dos estantes, las duplicadas marcadas y no escondidas, los títulos semánticos, la
> matriz de tres variantes con la media al centro y motivo obligatorio, colgar una pieza en
> sus bloques y la paginación: todo eso está hecho. Léelo como el porqué de esa pantalla,
> no como trabajo pendiente.
>
> **Y dos cosas que este documento supuso mal:**
>
> - **«20 piezas sin medida, 7 de ellas de vuelta a la calma»** — falso. Son **13, y cero
>   de vuelta a la calma** (`3ce3149`). El propio documento marcaba esa cifra como en
>   disputa contra `_calentamientos-estado.md`, que contaba 13: ganó el 13.
> - **«el motor sigue sin alcanzar los 46 buenos»** — dejó de ser cierto **19 minutos
>   antes** de que se escribiera: `5bb54a3` los cableó a las 20:15.
>
> Los tamaños de bici y carrera que usa quedaron superados por `f71ac0c` (suelo a 10').
> **Sigue sin zanjar** —y es lo que hay que decidir— la colisión que este documento
> declara: si la variante media conserva su parte intensa o si encoge todo por igual.

**Fecha:** 2026-08-20 · **Estado:** SOLO DISEÑO. Cero cambios en `lib/`, `components/`, `app/`.
Cero escrituras en la base. El lienzo se entrega aparte, como artefacto.

**Siete pantallas:** el panel en natación · el panel en bici y carrera · generar en natación ·
generar en bici · colgar una pieza de sus bloques · las tres variantes y su escalado ·
la celda con su columna nueva.

---

## 1. Lo que decidí, y por qué

### 1.1 Dos estantes, no uno. Es el arreglo de fondo.

La queja («la mitad son de una serie») no se arregla midiendo mejor: se arregla **separando**.
De las 112 piezas, 46 son calentamientos enteros suyos (3 series, 1.750 m de mediana — su forma
exacta de escribirlos) y 55 son series sueltas. **15 de esas 55 son literalmente una serie que ya
vive dentro de uno de los 46.** Comparten estantería, así que el catálogo se enseña a sí mismo dos
veces y la mitad de las fichas parecen pobres cuando son ingredientes.

El panel abre con dos estantes: **Enteros (46)** y **Series sueltas (55)**. Ninguna pieza suya se
borra; las sueltas dejan de contar como calentamientos y pasan a ser la despensa.

Sin tocar un solo dato, la mediana del estante de calentamientos de nado pasa de 2 a 3 series —
que es su mediana real.

### 1.2 La ficha enseña la pieza, no su nombre.

Hoy la tarjeta dice tres veces lo mismo: la insignia «1,2 km», la insignia «2 SERIES» y el nombre
«Calentamiento natacion · 1200 m en 2 series · 2x 400 AL…», que además repite la notación que ya
está debajo. Es la plantilla de `scripts/tmp-generar-migracion-calentamientos.mjs:56`.

En el diseño la ficha enseña **las series, numeradas, con sus metros**, y el nombre solo aparece
si lo escribiste tú. Como 95 de 112 nombres son el contenido repetido, quitarlos no pierde nada:
lo que identifica una pieza es su forma. Consecuencia buena y no buscada: la ficha nueva cabe en
el mismo hueco y dice más.

### 1.3 Los dos modos de generar son la misma hoja, no dos productos.

Se abre la misma hoja lateral en las tres disciplinas. En natación crece (técnica, material,
activación, la banda absoluta); en bici y carrera sale corta y lo dice en su propia cabecera:
*«Aquí no hay técnica ni material: no los escribes — 0 de tus 147 salidas de bici, 1 de 228
carreras. Por eso esto es más corto, y así está bien.»*

**No fuerzo simetría.** El 75 % de sus salidas de bici no llevan calentamiento escrito; ahí lo
rápido es lo correcto y la pantalla lo afirma en vez de disimularlo.

Los dos empiezan por la misma pregunta —**«¿delante de qué va?»**— porque el calentamiento es
función de lo que viene detrás. Con el bloque elegido, la banda, el nivel y la activación salen
solos y no hay que teclearlos.

### 1.4 Las tres variantes, como matriz. Es el argumento entero en un vistazo.

Lo que hay que entender no es que existan tres tamaños: es que **las tres llevan las cuatro
cosas**, y que lo que cambia es cuánto, no qué. Eso no se explica con tres tarjetas; se explica con
una **matriz de 4 partes × 3 variantes**, con la media en el centro y con peso.

Los números de esa matriz son los del arco de esta semana, y cuadran solos:

```
                CORTA      MEDIA      LARGA
Preparación   4x50/15"   8x50/10"   8x50/10"
Técnica       2x100/15"  2x100/15"  4x100/10"
Volumen       2x200/20"  3x200/20"  4x200/15"
Activación    1x400/15"  1x400/15"  2x400/10"
              ───────    ───────    ───────
              1.200 m    1.600 m    2.400 m
```

Y esos tres totales son **exactamente** las modas medidas de sus 63 calentamientos de natación
(1.200 / 1.600 / 2.400).

Debajo de cada columna va su **barra de reparto real**, y aquí hay un matiz que casi se me cuela y
que conviene tener a la vista: **el reparto NO es el mismo en las tres.** La corta y la larga
conservan el de su pieza (16,7 · 16,7 · 33,3 · 33,3 %); la **media lo mueve** (25 · 12,5 · 37,5 ·
25 %) — gana preparación y volumen, pierde técnica y activación. El commit `4620b91` dice «cuotas
16,7 / 16,7 / 33,3 / 33,3 % antes y después» refiriéndose **solo al corto**, y pintar ese número
bajo las tres columnas habría sido justo el defecto que este diseño intenta desterrar. Las tres
barras van con sus porcentajes de verdad; lo que la matriz prueba es que **las cuatro partes
sobreviven**, no que el reparto sea idéntico.

**La media no es una de tres opciones.** Va en el centro, con fondo, rotulada «la referencia», y
con una sola frase debajo: *«es la que repite; si el calentamiento cambia cada día no mide nada»*.
Corta y larga salen en gris y **con un campo de motivo que hay que rellenar** — el requisito es
visible, no una regla escondida en el código.

### 1.5 La asociación se parte en dos direcciones, no se duplica.

`/library/reparto` funciona y su cartel de confirmación es el mejor texto de la app. **No lo toco
y no lo copio.** El reparto va de **muchos bloques → muchas piezas**.

Lo que falta es la dirección inversa: **una pieza → sus bloques**. Eso es lo que vive en el panel,
como diálogo, con los bloques agrupados en «sin calentamiento» / «ya llevan otro» / «ya llevan
este», y una columna «le pega» que dice *mucho / regular / poco* con el motivo (`Z1 no lleva
activación`).

Y una decisión pequeña: **al colgar una sola pieza no hay segundo cartel.** La frase de
consecuencia va en el pie del propio diálogo («se lo pones a 3 bloques; dos son del catálogo
compartido: cambia lo que verás en todos los planes que los usen; para quitarlo tendrías que ir
bloque a bloque»). Un modal encima de un modal para tres filas es fricción; el reparto masivo sí
conserva el suyo porque ahí se escriben 70 filas de golpe.

### 1.6 La columna de la celda enseña, además, cómo escala.

En la matriz de la celda, la columna de la derecha da por peldaño: la pieza en una línea, sus
metros, el nombre corto y qué variante es. Los que no tienen dicen **«Sin calentamiento»** con
dos botones, `Poner` y `Generar`.

Aprovecho la columna para enseñar el escalado **en situ**: es la misma pieza en los ocho peldaños
y lo que cambia es cuánta se sirve, de 1.300 m en N1 a 1.750 m en N10 — el factor de nivel
(0,80 → 1,10) acotado a su banda. Abajo, una barrita de diez que dibuja esa rampa. Es la forma más
barata de que «cómo se escalan las cosas» se entienda sin leer nada.

### 1.7 Lo que no se sostiene, se dice; no se rellena.

- **20 piezas sin medida** salen con «sin medir» y la consecuencia escrita: **«no llega al
  reloj»**, no un «—» mudo ni un número inventado.
- **Las 8 piezas que se comieron la serie principal** salen con la serie sospechosa atenuada y la
  frase completa: *«la serie 3 parece tu principal, no tu calentamiento; sin ella quedan 1.500 m,
  dentro de tu banda; lo decides tú»*. Un error se ve como error.
- **Los tres tamaños de bici** salen marcados como prestados de carrera, con el porqué (12 sesiones
  medibles de 124).
- **La colisión entre dos reglas suyas** —«la referencia no mueve su parte intensa» contra «todo
  encoge»— sale rotulada **colisión**, no fallo, con un enlace para decidirla.

Y ningún botón que ya se sabe que no puede funcionar: en bici, el estante de «enteros» está vacío
y su vacío **es** la herramienta (las mitades a la izquierda, las mitades a la derecha, y un botón
para juntarlas).

### 1.8 La lectura del estante, en cuatro números y sin muro de avisos.

Arriba del panel hay cuatro lecturas: 46 enteros · 55 sueltas · 94 sin colgar · 20 que no llegan al
reloj. Cada una con una frase de una línea, y las dos que son problema con su enlace. **No hay
banda de alerta, ni leyenda de colores, ni códigos.** Los únicos colores con significado son los
que ya usa la app (disciplina y zona), y siempre acompañados de texto.

---

## 2. Qué te estoy pidiendo decidir

En el lienzo van como notas al margen. Aquí, en orden de peso:

1. **Los nombres.** En este diseño la ficha enseña las series y el nombre desaparece salvo que lo
   escribieras tú. La alternativa es ponerles nombre a las 112, y hay precedente esperando tu
   visto bueno (`_titulos-propuestos.md` + `PROPUESTA_NO_APLICADA_titulos_por_familia.sql`, que
   hacen esto mismo para los bloques). **¿Sin nombre, o con nombre?**
2. **Qué pasa con las 55 series sueltas.** Aquí van a un segundo estante y no se borra ninguna.
   ¿Te vale, o quieres que las 15 que ya viven dentro de un entero se escondan del todo?
3. **La colisión de las dos reglas.** Cuando la pieza queda lejos del destino no se pueden cumplir
   las dos. ¿Cuál manda? *Relacionado, y visible en la matriz:* la variante media —la referencia—
   se lleva un 25 % a activación donde tu pieza tiene un 33,3 %. Si la referencia es la que sirve
   para leerte la fatiga por el pulso, quizá sea justo la que no debería moverla.
4. **Los tres tamaños de bici.** ¿Confirmas los prestados de carrera (×0,75 / ×1 / ×1,15), pones
   otros, o prefieres que bici salga **sin variantes** hasta tener datos? (La tercera opción es
   defendible y no la he elegido yo.)
5. **Los 340 bloques de bici y carrera** que comparten una rampa que no escribiste. No se puede
   tirar sin sustituirla. ¿Compongo preparación + activación de tus propias mitades y las reparto?
6. **Dónde vive «Generar».** Lo he puesto como acción principal del panel *y* en cada peldaño sin
   calentamiento de la celda. Si prefieres un solo sitio, dime cuál.
7. **Estático o pulsable.** He entregado maquetas fijas, no un prototipo con controles vivos. Si
   quieres tocar el selector de variante y ver cambiar los números, se hace, pero es otro encargo.

---

## 3. Qué propongo tirar

- **El nombre como identidad de la ficha.** 109 de 112 empiezan por «`<Rol> <disciplina>`», 95
  repiten literal el texto de su propia serie y 82 escriben «natacion» sin tilde.
- **La insignia de series que solo aparece cuando hay más de una**
  (`library-templates-grid.tsx`, `card.segment_count > 1`). En el diseño la cuenta se ve siempre;
  «1 serie» es información, no un hueco.
- **«Sin objetivo»** donde falta la medida. Dice el estado interno; no dice la consecuencia. Se
  sustituye por «no llega al reloj».
- **La tercera repetición del volumen.** Insignia + nombre + notación decían lo mismo. Queda una.
- **Nada de la base de datos.** Ni una pieza tuya se borra en esta propuesta. Las 11 que no son
  tuyas se marcan; retirarlas es decisión aparte.

---

## 4. Qué no he podido ver, y qué hay que comprobar

- **No he entrado en la app.** El servidor de `localhost:3000` está en la pantalla de login y no
  tengo credenciales. Todo lo de arriba está reconstruido de **el código** (`app/(app)/library/*`,
  `components/library/*`, `components/domain/*`, `app/globals.css`) y de **las capturas** de
  `.qa-shots/` (`biblioteca/`, `reparto/`, `composicion-calentamientos/`, `eval-biblioteca/`,
  `tipografia/`). Las medidas del diseño están sacadas de `globals.css` y de los componentes, no a
  ojo, pero **no las he visto renderizadas en la app real**: hay que mirarlo en pantalla antes de
  dar por buena la densidad.
- **No he visto** el diálogo de asociación por bloque tal y como está hoy
  (`block-warmup-cooldown-picker.tsx`) funcionando, solo su código y una captura del panel de la
  derecha en `/library/blocks/260`.
- **No he visto** cómo se comporta el panel a 1280 px ni en pantalla estrecha. Las maquetas están
  a 1440. La rejilla de fichas ya es responsive en el código
  (`md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4`); la tira de cuatro lecturas y la matriz de
  variantes **no** están resueltas para estrecho.
- **Un número que no cuadra y hay que zanjar.** Tú dices **20 piezas sin medida**; el informe
  `_calentamientos-estado.md` §1 cuenta **13** — pero solo entre las 99 de calentamiento. Los 7
  restantes tendrían que ser vueltas a la calma. El diseño usa tu 20 y separa «20 de 112». **Hay
  que confirmar el reparto antes de escribirlo en pantalla.**
- **Aviso técnico que afecta a esta pantalla:** `getWarmupOrCooldownTemplates`
  (`lib/library/queries.ts:324`) **no pagina**. Con 190 segmentos hoy no pasa nada; a partir de
  1.000 filas empezaría a ocultar fichas en silencio — que es exactamente el defecto que este
  diseño intenta desterrar.
- **El motor sigue sin alcanzar los 46 buenos.** `pickTemplateForSegment`
  (`lib/ai/sessions-helper.ts:158`) filtra por `preparation` / `activation` / `cooldown`, y las 52
  piezas marcadas `warmup` —donde están tus 46 enteros— no entran nunca en ese sorteo. **Este
  diseño no lo arregla**: enseña bien un catálogo que el motor todavía no sirve. Merece su propio
  arco.

---

## 5. De dónde salen los números que se ven en las maquetas

Todo lo pintado es real o está marcado. Procedencias:

| Dato en pantalla | De dónde |
|---|---|
| 46 enteros / 55 sueltas / 94 sin colgar / 20 sin medida | `scripts/eval/_calentamientos-estado.md` §§1-3, 6.1 |
| 3 series y 1.750 m de mediana | íd. §5, las 46 `historico` |
| Banda 1.300-2.100 m, objetivo 1.600 | `SWIM_WARMUP_SCALING.bandaAbsoluta`, elegida por él el 16-08 |
| Factor de nivel 0,80 → 1,10 | `factorNivelCalentamiento`, `lib/library/warmup-doctrine.ts:350` |
| 1.200 / 1.600 / 2.400 m | `TAMANOS_MEDIDOS_DEL_HISTORICO.natacion`, n=63 |
| 900 / 1.200 / 1.380 s en carrera | íd. `.carrera`, n=54 |
| Bici sin medir, 12 de 124 | `factoresDeVariante()`, rama prestada |
| Las tres variantes con sus cuatro partes | commit `4620b91`, ejemplo literal |
| Reparto 16,7 / 16,7 / 33,3 / 33,3 % | íd. |
| Banda por zona en bici (Z3+ 10-15', tope 25') | `notaDeRatioEnDisputa()` |
| Activación desde Z2 | `ZONA_MINIMA_CON_ACTIVACION`, doctrina dictada el 10-08 |
| Como mucho 2 series de activación | `MAX_SERIES_ACTIVACION`, medido sobre 82 |
| 340 bloques con la misma pieza | `_calentamientos-estado.md` §6.1 |
| 75 % de las salidas de bici sin calentamiento | íd. §5 |
| La serie sospechosa del 13-08-2024 | íd. §6.2, fila 1 |
| Notación de las fichas | su histórico, tal cual — nada inventado |

Las medidas visuales (color, tipografía, radios, alturas) salen de `app/globals.css` y de
`components/ui/*`: Geist y Geist Mono, radio 10 px, botón de 32 px de alto, ficha con borde
izquierdo de 3 px en el color de la disciplina (`#22D3EE` nado, `#FBBF24` bici, `#4ADE80` carrera
en oscuro), zonas con sus ocho tokens.

---

## 6. La pasada de verificación, y lo que cazó

Sumé a mano cada cifra de las siete pantallas y pasé una revisión aparte encima. **Siete defectos,
y seis eran del tipo que tú llevas toda la semana persiguiendo: un número que no se sostiene.**
Los siete están corregidos en lo publicado; los dejo escritos porque el patrón importa más que el
arreglo.

| Dónde | Qué decía | Qué pasaba |
|---|---|---|
| Matriz de variantes | `16,7 · 16,7 · 33,3 · 33,3 %` bajo las tres columnas | Solo es cierto de la corta y la larga. **La media reparte 25 · 12,5 · 37,5 · 25 %.** El commit lo dice del corto, y yo lo había extendido a las tres |
| Columna de la celda | notación truncada junto al volumen total | Las series visibles nunca sumaban la cifra de al lado. Cambiada por nombre + nº de series |
| Ficha 1 del panel | `8x100/10"` valorado en 550 m | 8×100 son 800. Corregido a `5x100/10"` = 500, total 1.700 |
| Ficha de la pieza | cabecera `2.400 m` | Es el total de la **larga**; la que se guarda es la media, 1.600 m |
| Generar en bici | `8x20"/1'40` valorado en 4' | Con su notación son 16'. Corregido a `3x20"Z5/1'40` = 6', total 14' y dentro de banda |
| Generar en nado | marca de banda al 45 % | 1.550 m cae al 39 %. Con el retargeting a N9 quedó en 1.700 m y al 50 % |
| Celda + Asociar + Generar | tres pantallas contaban historias distintas del mismo peldaño | Ahora las tres coinciden: **N4 y N9 son los vacíos**, y son los que el diálogo ofrece y el generador rellena |

Más un `style` duplicado que el navegador se comía en silencio, un `peldños` y el
`desarrollo_habilidad` que se había colado fuera de la miga de pan.

**La lección, que va contigo:** el defecto que más veces apareció no fue de maquetación, fue
**servir una parte como si fuera el todo** — una notación cortada junto a su total, una cuota
medida en una variante y pintada en las tres. Es el mismo defecto de las 2.414 casillas y del
«1 m» sobre una escalera de 48 minutos, y aparece incluso cuando lo estás vigilando.
