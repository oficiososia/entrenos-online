# Cómo conviven hoy tus bloques y tus descripciones

> [!NOTE]
> **Repasado el 2026-08-24.** Caducaron tres filas de su tabla «quién manda»: la que
> describe la «Escalera del bloque» y sus columnas (esa sección **ya no existe** — `65e35b1`
> puso la rejilla primero y dejó debajo «Tus peldaños») y la de la matriz de la celda, que
> hoy **sí** pinta su notación literal cuando la casilla tiene un entreno suyo (`0be5f74`).
>
> **Todo lo demás sigue siendo verdad y es lo que importa:** la divergencia del 73,3% entre
> su texto y la estructura, los 342 peldaños que cambiarían en silencio si alguien los abre
> y pulsa Guardar, la mina cargada de la propagación, las 41 anotaciones entre paréntesis
> que no se guardan, y su recomendación de fondo (que mande su texto por defecto).
>
> `0be5f74` abrió además un caso nuevo del mismo género que este documento debería recoger:
> la casilla enseña `10x2'Z4 r=2'Z1` y **copiar sigue dando `10x2'Z4` sin la recuperación**.
> Lo que se ve no es lo que se copia.

Medido el 2026-08-18 sobre la base de datos real. **Nada se ha escrito**: todas
las cifras salen de comparaciones hechas en memoria.

---

## Lo que hay que saber, en una página

Cada entreno se guarda **dos veces**: una como **tu texto** (`4x50/15" + 8x(200Z5/100Z1)`,
tal y como lo tecleaste) y otra como **una estructura** que la máquina construyó
leyendo ese texto. Las dos viven en la misma fila y nadie comprueba nunca que
sigan diciendo lo mismo.

Lo que hemos encontrado:

1. **Guardar ya no destruye a lo bruto.** Existe un freno (desde el 14 de agosto)
   que para el guardado si al re-leer tu texto se perderían metros, series o
   pasos. Hoy protege **19 entrenos** que si no se vaciarían. Eso funciona.

2. **Pero el freno solo mira el tamaño, no el contenido.** De los **361
   entrenos** cuyo texto y estructura ya no coinciden, el freno para **19**. Los
   otros **342 cambiarían en silencio** si alguien los abre y pulsa Guardar:
   cambian de zona, se reescriben los descansos, se pierden tus anotaciones. Como
   no encogen, nada los para.

3. **Tus anotaciones de intención no están guardadas en ningún sitio salvo el
   texto.** Las **41 descripciones** que llevan un `(95%RZ6)`, un `(sensación
   Z4/Z5)` o un `al 100%` al final: **cero** sobreviven dentro de la estructura y
   **cero** están en la columna que se creó para ellas. Solo viven en tu frase.
   El día que algo se dibuje desde la estructura, desaparecen.

4. **Hay una mina cargada y sin disparar.** El botón "adaptar a todos los
   niveles" copia **tu texto de N10 tal cual** a los niveles de abajo, pero al
   lado le pone **la estructura ya escalada**. Simulado en seco: de los **126
   peldaños** que tocaría hoy, **125 (99,2 %)** quedarían con el texto diciendo
   `3000m continuo Z1` y la estructura diciendo 1.500 m. **Todavía no ha pasado**
   —los datos de hoy están limpios— pero el botón está en pantalla.

5. **Y la caja que se va a diseñar mañana ya existe, a medias.** Los
   calentamientos ya se guardan como texto suelto **sin estructura ninguna**:
   **232 de 233 segmentos** de sesión no tienen entreno detrás. De 190
   calentamientos, **20 no tienen ni medida**. Ese texto no lo mide nadie, no
   entra en el motor y no llega al reloj como pasos.

**En una frase:** hoy manda tu texto para *enseñar* y manda la estructura para
*medir*, y nadie vigila que sigan de acuerdo. Funciona mientras nadie vuelva a
guardar.

---

## 1. El mapa de la verdad: dónde vive cada cosa

### Las cuatro copias

| Dónde | Qué guarda | Quién la escribe |
|---|---|---|
| `workouts.description` | **Tu texto, literal.** Nunca se toca al guardar desde el catálogo | Tú, al teclear |
| `workouts.structure` | El árbol de pasos que la máquina leyó de ese texto | El lector automático, en cada guardado |
| `workouts.structure_status` | Si la lectura fue entera (`parsed`), a medias (`partial`) o si la estructura se hizo a mano (`manual`) | Igual |
| `workout_blocks.structure` | Una **copia de resumen** en la cabecera del bloque | Igual, pero solo desde el peldaño 1 |
| `session_segments.custom_description` | Texto suelto de un calentamiento / vuelta a la calma. **No tiene estructura ni estado** | El compositor de sesiones |

Y una quinta que existe pero está **vacía**: `workouts.execution_notes`, la
columna creada para separar «lo que ejecuta el reloj» de «lo que el atleta lee»
(el `remadas/técnica/nado`, el `subiendo puerto`). Hoy tiene **0 filas de 3.416**.

### Quién manda en cada camino

| Camino | Qué usa | Si texto y estructura discrepan… |
|---|---|---|
| **Cuadrícula del catálogo** (donde tecleas) | **Tu texto**. La estructura ni se consulta. Las barritas de al lado salen de columnas calculadas antes | Ves tu frase junto a una medida que dice otra cosa. Nadie lo detecta |
| **Escalera del bloque**, columna Notación | **Tu texto**, crudo y sin recortar | Manda tu texto. La lectura de la máquina va solo en el globito al pasar el ratón |
| **Escalera**, columnas Volumen / Zonas | **La estructura** | Manda la estructura. Si no sabe medir, pone «—»: no se inventa nada |
| **Vista de estructura** del bloque | **La estructura** si la sabe pintar; si no, cae a tu texto. Si la lectura fue a medias, enseña las dos | Manda la estructura, con tu texto debajo |
| **Matriz de la celda** | La estructura, **salvo** que no mida nada y el texto sí: entonces gana el texto | Regla «de nada a algo». Nunca sustituye una lectura buena |
| **Calendario** | Columnas del bloque; solo cae a tu texto si no hay nada más | — |
| **Medir** (volumen, dureza, carga, ECOs) | **Solo la estructura**, siempre | Manda la estructura. Una estructura caducada da una dureza falsa y no se nota |
| **El motor** (elegir qué entreno va cada día) | **Solo la estructura** | El motor ordena por la estructura; a ti se te enseña el texto. Un peldaño mal medido se coloca mal y no lo ves |
| **Publicar a intervals.icu** | Los pasos salen de la estructura. La descripción sale de tu texto… **salvo en natación y carrera por distancia, donde tu texto se sustituye por texto de máquina** | Al atleta le llega la frase de la máquina, no la tuya |
| **Exportar a TrainingPeaks** | Los tramos de la estructura **y** tu texto, en dos campos distintos | Los dos viajan. No compiten |
| **El copiloto** (cuando le señalas un entreno) | **Solo tu texto.** La estructura no entra en el prompt | El copiloto razona sobre tu frase; el motor sobre la estructura. Pueden no estar hablando del mismo entreno |
| **Guardar una celda** | Vuelve a leer tu texto y escribe la estructura resultante | **Aquí es donde se decide.** Ver el punto 2 |

**Los tres sitios donde se te enseña texto que no escribiste tú:**

1. **Publicar a intervals.icu** en natación y carrera por distancia
   (`lib/publish/icu-payload.ts:120-141`): la descripción que ve el atleta se
   reescribe entera desde la estructura. Tu prosa solo sobrevive en el título.
2. **Las propuestas del copiloto** (`lib/ai/tools.ts:2022`, `lib/ai/swim-tools.ts`
   y el resto de agentes de natación): lo que te propone está escrito por la
   máquina, no en tu notación.
3. **Editar la estructura de una asignación**
   (`lib/periodization/assignment-structure-edit.ts:169-185`): éste es el único
   sitio que **guarda** el texto re-dibujado encima. A partir de esa edición,
   todo el mundo cree que esa frase la escribiste tú.

### Cuánto se parece el texto re-dibujado al tuyo

Población: los 3.416 peldaños de la espina.

| | n | % |
|---|---:|---:|
| El re-dibujado coincide con lo que escribiste | 913 | 26,7 % |
| El re-dibujado dice otra cosa | **2.503** | **73,3 %** |

Casi siempre son diferencias pequeñas de forma:

| Tú escribiste | Sale de la estructura |
|---|---|
| `6x50/30" Z6` | `6x50Z6 r=30"` |
| `3x(5x50Z6 C/1'30) R=100Z1` | `3x(5x50Z6 c/1'30")R=100Z1` |
| `2x (3x100 Z6 r=100Z1)R=200Z1` | `2x(3x100Z6 r=100Z1)R=200Z1` |

Pero no todas lo son. Aquí se pierde contenido de verdad:

| Tú escribiste | Sale de la estructura |
|---|---|
| `2x(3x50 c/2' ) R';3' **o 200Z1**` | `2x(3x50 c/2')R=3'` — la alternativa desaparece |
| `2x(3x75 Z7 r':1'45") R':3' **o 200Z1**` | `2x(3x75Z7 r=1'45")R=3'` — igual |

Mientras el re-dibujado se use solo para mirar, es cosmético. En el momento en
que se guarde encima, se pierde.

---

## 2. ¿Guardar destruye?

### Sí re-parsea, y está confirmado

Al guardar una celda del catálogo, tu texto **se vuelve a leer entero** y el
resultado se escribe **encima** de la estructura que había. Pasa en:

| Ruta | Fichero |
|---|---|
| Guardar una celda | `lib/library/catalog-cell-core.ts` → `upsertCellCore` (línea 425) |
| Pegar / rellenar hacia abajo | `upsertCellsBatchCore` (línea 703) |
| Guardar una escalera entera | `setLadderCore` (línea 925) |
| Formulario de pieza nueva | `app/(app)/library/new-piece-actions.ts` |

**Lo que NO pasa:** tu texto no se toca nunca en estas rutas. `description` se
guarda tal y como lo escribiste. Lo único que se sobrescribe es la lectura.

### El freno que ya existe (y funciona)

Desde el 14 de agosto hay una comprobación en el camino común
(`lib/workouts/structure-loss.ts` → `perdidaAlGuardar`): antes de escribir, mide
lo que hay y lo que va a entrar, y **si se encoge, para el guardado y te dice
cuánto**: *«Se perderían 6.600 m de entreno y 12 pasos.»*

Está en los cuatro sitios que pisan, no en cada llamante. Eso es correcto.

### Pero solo mira el tamaño

El freno cuenta **metros, segundos, series, pasos y descansos**. Nada más. Si la
nueva lectura **no encoge**, pasa —aunque diga otra cosa completamente distinta:

- una **zona cambiada** pasa,
- un **descanso reescrito** pasa,
- una **anotación tuya que desaparece** pasa,
- un estilo, un material o una salida-cada que se pierden pasan,
- y **crecer** también pasa, siempre.

### El daño potencial, medido

Población: los **3.416** peldaños de la espina (todos tienen texto y todos tienen
estructura; 3 alternativas colgadas quedan fuera).

| | n | % |
|---|---:|---:|
| Volver a guardar **no cambiaría nada** | 3.055 | 89,4 % |
| Volver a guardar **cambiaría algo** | **361** | **10,6 %** |
| … de esos, **el freno los para** | 19 | |
| … de esos, **cambiarían en silencio** | **342** | |

Por disciplina:

| Disciplina | Peldaños | Cambiarían | Los para el freno | En silencio |
|---|---:|---:|---:|---:|
| ciclismo | 750 | 220 | 8 | 212 |
| natación | 768 | 102 | 10 | 92 |
| carrera | 1.898 | 39 | 1 | 38 |

> **Una cifra que corregí.** La primera medición dio 609 (17,8 %). Era **falsa**:
> mi comparación distinguía dos objetos idénticos escritos en distinto orden,
> porque Postgres reordena las claves al guardar. Con la comparación arreglada
> son 361. Dejo constancia porque el 17,8 % habría sido un número alarmista e
> inventado.

### Las 90 filas hechas a mano

Hay **90 peldaños** marcados `manual`: su estructura se construyó a mano y su
texto **no tiene por qué coincidir**. Eso es legítimo y está documentado.

El problema: **guardar no las respeta**. Los 90 se volverían a leer del texto y
pasarían a `parsed`, borrando la marca de que alguien los hizo a mano.

Hoy el daño es cero: los 90 son continuos sencillos (`1500m continuo Z1`,
`43' continuo Z1`) que el lector reproduce clavados; lo único que cambia es una
etiqueta interna. **Pero el mecanismo está abierto**: el día que haya una
estructura hecha a mano que el lector no sepa reproducir, se perderá — y el freno
solo la salvará si además encoge.

### La mina cargada: propagar a los niveles

Ésta es la más grave y no está en el camino del catálogo.

`lib/library/propagate-family.ts` (línea 791) escribe, en cada peldaño de cada
nivel derivado:

```
description: cp.description        ← tu TEXTO de N10, SIN escalar
structure:   resolved.structure    ← la ESTRUCTURA, YA escalada
```

El módulo **no importa nada que reescriba la notación**. Así que si la regla de
escalado cambia algo —que es su único trabajo— el peldaño derivado queda con el
texto de un nivel y la estructura de otro. Y **no pasa por el freno**.

Se llega desde **tres botones de pantalla**: «adaptar a todos los niveles»,
«aceptar la regla de escalado de la familia», y **guardar una celda** del
catálogo cuando la celda pertenece a una familia.

**Simulación en seco** (población: 43 familias, 388 bloques en familia, de los
cuales 248 están bloqueados y 140 no; 40 familias tienen peldaños en su ancla):

| | n |
|---|---:|
| Peldaños que la propagación tocaría hoy | 126 |
| Quedarían con texto y estructura de acuerdo | 1 |
| **Quedarían diciendo cosas distintas** | **125 (99,2 %)** |
| Familias afectadas | 14 de 43 |

Ejemplo literal de lo que se escribiría:

```
familia natación Z1 · desarrollo_activar · N1 · peldaño 1
   texto que se escribiría (el de N10):  3000m continuo Z1
   estructura que iría al lado:          1500 m
   tu texto dice:                        3000 m
```

**No ha pasado todavía.** Lo comprobé contra los datos reales: **0 peldaños**
derivados llevan hoy el texto del ancla con una estructura distinta, y **0 filas**
tienen la marca de procedencia que deja esta ruta. La mina está cargada, no
disparada.

### Otras dos rutas que se saltan el freno

- **Aceptar una propuesta de entreno del chat**
  (`supabase/migrations/20260606065418_rpc_create_workout_and_assign.sql:99-112`):
  escribe directamente en la base, fuera del alcance de todo el control, y marca
  la fila como `parsed` **sin que ningún lector haya intervenido**. Si la
  propuesta no trae descripción, la fila queda con el literal *«Workout sugerido
  por IA»* como texto y la estructura de verdad al lado.
- **Guardar una pieza del copiloto** (`upsertCellWithStructureCore`): no pisa
  ningún peldaño —inserta uno nuevo, y eso está bien razonado— pero **sí pisa la
  cabecera del bloque**.

### La copia de la cabecera ya está desincronizada

Población: los 502 bloques.

| | n |
|---|---:|
| Bloques con estructura en la cabecera | 336 |
| Coincide con su peldaño 1 | 114 |
| **Ya no coincide** | **200** |
| Sin peldaño 1 con el que comparar | 22 |

No es dramático —es un resumen, y varias rutas lo recalculan— pero es una tercera
copia que ya lleva su propia vida.

---

## 3. ¿Cuánto divergen ya? Por tipo, con ejemplos reales

Población: los **361** peldaños de la espina cuyo texto y estructura ya no
coinciden. Un mismo peldaño puede aparecer en varias filas.

| Qué cambia | Peldaños | Dónde duele |
|---|---:|---|
| Una **anotación** (`note`) | 193 | Tus instrucciones al atleta |
| Un **matiz de ejecución** (`cuesta 5-7%`, `en llano`) | 125 | Cambia de sitio, no se pierde |
| La **zona** de un paso | 86 | El entreno se mide en la zona equivocada |
| Cómo se mide la zona (pulso / potencia) | 73 | Interno |
| Una **distancia** | 69 | El volumen |
| Una **duración** | 41 | El volumen |
| El **número de pasos** | ~30 | La forma del entreno |
| Un paso de esfuerzo pasa a ser **descanso** (o al revés) | 6 | Grave: cambia qué es trabajo |

### Las anotaciones: 146 se pierden de verdad

De los 193 cambios de anotación:

- **38 se mudan de sitio, no se pierden.** El `remadas/técnica/nado` sale de la
  estructura y va a la columna de notas de ejecución. Eso es el diseño nuevo
  funcionando: separar lo que ejecuta el reloj de lo que lee el atleta.
- **146 no aparecen en ningún lado.** Ni en la estructura ni en la columna de
  notas. Se evaporan.

### Las anotaciones entre paréntesis: 41 de 41, ninguna guardada

Éste es tu `(95%RZ6)`. Población: las **41 descripciones** de toda la espina que
llevan una anotación de intención al final.

| | n |
|---|---:|
| Sobrevive dentro de la estructura | **0** |
| Sobrevive en la columna de notas de ejecución | **0** |
| **Solo vive en tu texto** | **41** |

Ejemplos:

```
#327  4x50/10" + 6x200/100Z1 + 12x75/25 Z1 (95%RZ6)
#365  9x300 R=100Z1 (95%RZ6)
#372  2x(350 r=100Z1 + 250 r=100Z1 + 200)R=200Z1 (95%RZ6)
```

En algunas de ellas, la estructura guardada **sí** conservaba un trozo
(`note: "95%R"`) pero el lector de hoy ya no lo produce: volver a guardarlas lo
borraría, y el freno no lo pararía porque no se pierde ni un metro.

### El caso vivo que citas: natación · Z5 · habilidad (bloques 69-72)

Confirmado, y es peor de lo que parecía: **la incoherencia está dentro del mismo
bloque**.

```
#443  bloque 70, peldaño 6, celda Z5   9x300/100Z1 (95%RZ6)
      zonas en la estructura: Z6, Z1                      ← etiquetado Z6

#575  bloque 72, peldaño 2, celda Z5   4x50/15" + 8x(200Z5/100Z1 + 100Z5/100Z1). (95%RZ6)
      zonas en la estructura: Z5, Z5, Z1, Z1              ← etiquetado Z5
```

Cuando escribes la zona a mano (`200Z5`) sale Z5. Cuando la dejas al `(95%RZ6)`,
sale Z6 — porque el lector coge el `Z6` de dentro del paréntesis sin entender que
el `95%R` significa «al 95 % del ritmo de». Resultado: en una misma celda de Z5
conviven peldaños etiquetados Z5 y peldaños etiquetados Z6, y el entreno no se
puede medir de forma consistente.

**Esto no es un caso raro: es una regla tuya que el modelo no sabe representar.**
No hay sitio donde poner «al 95 % del ritmo de otra zona». Ni en el texto (ahí
está, pero nadie lo lee), ni en la estructura (no existe ese campo).

### Otros ejemplos citables

**Un puerto que se queda en un trozo** (ciclismo Z5 · habilidad · N10):

```
#1263   Puerto 4km sensacion PZ4/Z5 últimos 300m PZ6
        guardado: 4.000 m, zonas Z5 y Z6, con la nota "sensacion Z4/Z5"
        al releer: 300 m, solo Z6, sin la nota
        → el freno SÍ lo para: "Se perderían 3.700 m"
```

**Un descanso que se convierte en esfuerzo** (natación Z8 · genérico · N5):

```
#221    3x(50 c/45"+ 25/Z8)/400Z1
        guardado: el 400Z1 final es un DESCANSO de 400 m
        al releer: pasa a ser un esfuerzo de 25 m en Z8
        → cambia qué cuenta como trabajo
```

**Un final que se pierde** (natación Z6 · activar):

```
#16     2x100Z6 C/2'15 + 4x50Z6 C/1'30 + 8x25 Z6 C/45")200Z1
        guardado: 600 m, 7 pasos, con el 200Z1 de vuelta a la calma
        al releer: 400 m, 4 pasos, sin el 200Z1
        → el paréntesis mal cerrado (tuyo, del Excel) desarma el lector
```

---

## 4. El riesgo inmediato: la caja del calentamiento

**Pregunta:** si mañana se añade una caja donde escribes la descripción de un
calentamiento o de un bloque, ¿qué se rompe con el diseño de hoy?

**Respuesta corta: esa caja ya existe a medias, y lo que hoy escribe no lo mide
nadie.**

Los calentamientos y las vueltas a la calma no se guardan como entrenos: se
guardan como **segmentos de sesión**, y esa tabla **no tiene columna de
estructura ni de estado de lectura**. Medido hoy:

| | n |
|---|---:|
| Segmentos de sesión totales | 233 |
| Apuntan a un entreno del catálogo (heredan texto **y** estructura) | **1** |
| **Solo texto suelto** | **232** |
| … de ellos, calentamientos | 190 |
| … calentamientos **sin ni siquiera una medida** | 20 |

Ejemplos de lo que hoy vive ahí, sin estructura ninguna:

```
«8x50/10" PROG 1-4»
«12x50/10" TCA 1- 25 DESC - 25 respirando alante. 1- 25 ESP - 25 Z1»
«300 m soltar Z1: 100 espalda + 100 crol respiración bilateral + 100 crol suave con snorkel»
«4x50 /15" prog 500 tubo (25 rem -75 nado)»
```

### Qué se rompe exactamente

1. **No se mide.** Toda la medición del sistema (volumen, dureza, carga, ECOs)
   lee **solo la estructura**. Un calentamiento que solo es texto **suma cero**.
   20 de tus 190 calentamientos no tienen ni una medida manual: para el sistema
   son aire.
2. **No llega al reloj como pasos.** Lo que se publica a intervals.icu se
   construye desde la estructura. Un segmento sin estructura viaja como comentario.
3. **El escalado por nivel se rinde.** El código que reescribe un calentamiento
   para otro nivel (`app/(app)/library/blocks/[blockId]/page.tsx:444-473`)
   **abandona la sesión entera** si alguno de sus segmentos apunta a un entreno
   con estructura: solo sabe reescribir texto. O sea: hoy funciona *porque* no
   hay estructura, y dejaría de funcionar en cuanto la haya.
4. **Y si en vez de eso la caja escribe en un entreno de verdad**, entonces
   entra en el camino de guardado del punto 2: el texto se re-lee en cada
   guardado, y todo lo que el lector no entienda de tu notación de calentamiento
   (`PROG 1-4`, `TCA`, `25 rem -75 nado`, `1 Z1 1 ESP`) se pierde o se aplana.

### Lo que hay que decidir antes de diseñar esa caja

- ¿El texto del calentamiento **se lee** para producir pasos, o se queda como
  prosa? Las dos son defendibles; lo que no vale es la de hoy, que es «se queda
  como prosa **y** no se mide».
- Si se lee: **la caja tiene que enseñar lo que se entendió** y dejarte
  corregirlo, porque tu notación de calentamiento es la que menos cubre el lector.
- Si no se lee: hace falta **al menos la medida** (metros o minutos), o esos
  calentamientos seguirán valiendo cero en el reparto de horas.

---

## 5. La recomendación

### Lo innegociable (esto no es doctrina, es corrección)

Estas cuatro cosas hay que arreglarlas mandes lo que mandes:

1. **Tapar la mina de la propagación.** Que el texto derivado se escale igual que
   la estructura, o que se deje en blanco, o que se marque como «texto del nivel
   de arriba». Lo que no puede es escribir dos cosas que se contradicen. Ya
   existe la pieza que reescribe notación (`lib/workouts/rescale-notation.ts`) y
   hoy esta ruta no la usa. **125 peldaños de 126** a un clic.
2. **El freno tiene que mirar más que el tamaño.** Que una zona cambiada, un
   descanso convertido en esfuerzo o una anotación que desaparece también paren
   el guardado. Hoy pasan **342 casos**.
3. **`manual` significa manual.** Una estructura hecha a mano no puede volver a
   leerse del texto sin avisar. Son 90 filas y hoy no duele; el día que duela,
   dolerá entero.
4. **El camino del chat no puede escribir `parsed` sin que nadie haya leído
   nada.** Es una mentira en la columna que dice si podemos fiarnos.

### Lo que es decisión tuya

La pregunta de fondo —**cuál de las dos manda**— tiene tres respuestas posibles.
Ninguna es gratis.

#### (a) Manda tu texto; la estructura es una lectura que se puede tirar

*Tu frase es el entreno. La estructura se recalcula cuando haga falta y si sale
mal, mala suerte: se arregla el lector.*

- **A favor:** encaja con cómo trabajas. Escribes en tu notación y esperas que se
  respete letra por letra. Nunca pierdes nada tuyo. Y el 89,4 % del catálogo ya
  se comporta así.
- **En contra:** todo lo que se mide depende de una lectura que hoy falla en el
  10,6 %. Los `(95%RZ6)`, los `PROG 1-4`, los puertos: si el lector no los
  entiende, esos entrenos **no se miden** y el motor los coloca mal. Y no se
  arregla con doctrina, se arregla escribiendo más lector.
- **Qué se rompe:** las **90 estructuras hechas a mano** dejan de tener sentido
  (no habría manera de arreglar a mano lo que el lector no sabe leer), y la
  edición de estructura de las asignaciones tendría que desaparecer o cambiar de
  forma.

#### (b) Manda la estructura; tu texto es un comentario

*La estructura es el entreno. El texto se re-dibuja desde ella.*

- **A favor:** todo mide siempre. Una sola verdad, sin desincronización posible.
- **En contra:** **esto choca de frente con cómo trabajas.** Hoy el texto
  re-dibujado dice algo distinto del tuyo en el **73,3 %** de los peldaños, y en
  algunos pierde contenido de verdad (tus alternativas `o 200Z1` desaparecen).
  Adoptar esto es aceptar que la pantalla deje de enseñar tu notación.
- **Qué se rompe:** tus **41 anotaciones** de intención, tus alternativas, y toda
  la notación de calentamiento. No hay dónde ponerlas.
- **Aviso:** esto **ya está pasando** en dos sitios sin haberlo decidido — al
  publicar natación y carrera a intervals.icu, y al editar la estructura de una
  asignación. Si la respuesta es (a) o (c), esos dos sitios están mal hoy.

#### (c) Conviven, con una marca explícita de cuál manda en cada entreno

*Cada entreno declara quién es su fuente: tu texto o la estructura.*

- **A favor:** es lo único que refleja la realidad, porque hoy conviven los dos
  casos de verdad: 3.326 entrenos que salen de tu texto y 90 que se hicieron a
  mano porque el texto no bastaba. **Y la columna ya existe** (`structure_status`,
  con su valor `manual`): hoy dice qué pasó, no quién manda. Es un cambio de
  significado, no una tabla nueva.
- **En contra:** hay que decidir qué pasa cuando la fuente es el texto y el lector
  no sabe leerlo. Y hay que enseñar la marca en pantalla, porque una marca
  invisible no la respeta nadie.
- **Qué se rompe:** poco. Es lo más barato de las tres.

#### Lo que encaja con cómo trabajas

**(c), con (a) por defecto.** El razonamiento:

- Escribes en tu notación y esperas que se respete letra por letra. Eso descarta
  (b) como norma general: cualquier diseño que re-dibuje tu texto encima va contra
  tu forma de trabajar, y los ejemplos del punto 1 muestran que además pierde
  cosas.
- Pero (a) puro no basta, porque tú mismo has necesitado 90 estructuras a mano y
  porque tienes reglas —el `95%RZ6`— que **no caben en ninguna de las dos
  representaciones**. Ahí no hay verdad que elegir: falta modelo.
- (c) deja lo normal en (a) —tu texto manda, la lectura se deriva— y da una salida
  explícita para lo que el lector no alcanza, en vez de la salida silenciosa de
  hoy.

**Y una cosa que hace falta decidas mande quien mande:** dónde va «al 95 % del
ritmo de Z6». No es un problema de convivencia, es un hueco en el modelo. O es un
campo propio (un objetivo relativo a otra zona), o es prosa para el atleta que
nadie mide. Hoy es lo peor de las dos: **el lector lo confunde con una zona
absoluta y etiqueta Z6 lo que va en una celda de Z5.**

---

## Cómo reproducir estas cifras

Los cuatro scripts son de solo lectura. No escriben nada.

```bash
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-medir.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-detalle.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-propagacion.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-propagacion-seco.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-poblacion.ts
npx dotenvx run -f .env.local --quiet -- npx tsx --tsconfig scripts/eval/tsconfig.json scripts/eval/_convivencia-segmentos.ts
```

| Script | Qué contesta |
|---|---|
| `_convivencia-medir.ts` | Cuánto divergen texto y estructura, por tipo y disciplina |
| `_convivencia-detalle.ts` | Qué campo exacto cambia; las filas `manual`; el re-dibujado |
| `_convivencia-propagacion.ts` | Si la propagación **ya** ha dejado daño (no: 0) |
| `_convivencia-propagacion-seco.ts` | Cuánto daría si se pulsara hoy (125 de 126) |
| `_convivencia-poblacion.ts` | Sobre qué población está medida cada cifra |
| `_convivencia-segmentos.ts` | Cuánto entreno vive solo como texto suelto |

**Dos avisos de método**, por si alguien repite esto:

1. La base de datos **corta las consultas en 1.000 filas** y no avisa. La espina
   son 3.416. Todos estos scripts pasan página en un bucle. Pedir «las 20.000»
   devuelve las mil primeras en silencio.
2. Postgres **reordena las claves** de un objeto al guardarlo. Comparar dos
   estructuras sin ordenarlas a todos los niveles da diferencias falsas: en la
   primera pasada eso solo infló la cifra de 361 a 609.
