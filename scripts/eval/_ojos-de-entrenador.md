# Un entrenador mira la app por primera vez

> [!NOTE]
> **Repasado el 2026-08-24.** Dos de sus quejas están resueltas: el número interno que se
> colaba por la migaja (`e7013bc`) y el «Bloque #id» como titular, que hoy compone
> `lib/library/nombre-de-celda.ts`. **El resto sigue igual**, incluido `desarrollo_progresión`
> a la vista, que reapareció en otro informe dos días después.
>
> **Un punto de este informe está mal dirigido:** denuncia «peldaño» como jerga. **No lo es
> — «peldaño» es palabra suya**, del entrenador, y por eso se respetó en el código. Las otras
> dos que señala, «coordenada» y «casilla», sí son del código; y «casilla» además es la peor,
> porque para él significa otra cosa (ver [`../../docs/biblioteca/VOCABULARIO.md`](../../docs/biblioteca/VOCABULARIO.md)).
>
> Lo que no caduca: los W/kg que no encajan con atletas reales, el N1 con 7.000 metros del
> tirón, y la frase que resume el encargo — «una biblioteca que da miedo tocar es una
> biblioteca muerta».

> Ejercicio del 2026-08-16, idea suya: *«una idea es lanzar un agente que se
> comporte como entrenador sin conocimiento técnico que lance las preguntas»*.
>
> **Condición que se le puso: prohibido leer el código.** Solo navegar y mirar.
> Si lee el código entiende la pantalla por lo que el programa PRETENDE hacer y
> no por lo que se ve, y deja de ser un par de ojos nuevos.
>
> 3 tandas de navegación · 30+ capturas en `tests/e2e/_shots/coach-*.png`.

---

## EL VEREDICTO

**¿Podría preparar la semana de un atleta con esto tal y como está? NO.**

Pulsó «Generar semana» y **funcionó**: sacó tres propuestas para martes, jueves
y sábado. De ahí a firmar la semana, lo que falta:

1. **Las horas sumadas.** «Horas planificadas —» con 8 sesiones puestas. Es el
   primer número que mira un entrenador y no existe.
2. **El reparto entre los tres deportes.** El plan tiene 8 sesiones de carrera y
   CERO de nado y bici, para un triatleta con un olímpico en 5 semanas.
3. **Ver la semana entera de un vistazo, con contenido.** Las siete tarjetas
   ponen «Sin bloques» aunque por dentro tengan calentamiento, principal y
   vuelta a la calma. Con 40 atletas, abrir una por una es imposible.
4. **Saber qué se rompe al tocar algo.** Falta la frase «esto afecta a 3 atletas
   y a 12 sesiones ya planificadas».
5. **Confiar en la zona.** Ver abajo.
6. **La metodología desde el principio.** Deja crear un plan entero sin ella y no
   protesta hasta que ya es tarde.

> «Esto no es todavía una herramienta para entrenar. Es el taller donde se
> construye la herramienta, y me han dejado entrar a mí. La biblioteca está
> montada como una base de datos que se enseña a sí misma —coordenadas,
> peldaños, familias, propagación, geometría— en vez de como un armario de
> entrenamientos. Yo no quiero administrar un catálogo: quiero que el martes mi
> atleta tenga su sesión.»

---

## LOS CINCO ESTORBOS, POR ORDEN

### 1. No sabe qué pasa cuando cambia algo
Si toca el N10, «la familia propaga». ¿A los otros nueve? ¿A los atletas que ya
lo tienen puesto en su semana? ¿Al plan de la semana que viene? Nadie lo dice.
**«Por eso no voy a tocar nada. Una biblioteca que da miedo tocar es una
biblioteca muerta.»**

### 2. Las horas no salen
«Horas planificadas —», la pestaña Foto entera vacía, los totales del plan con 0
de nado y 0 de bici. **«Mi trabajo es cuadrar 9,5 horas semanales entre tres
deportes. Si la app no suma, no hace mi trabajo.»**

### 3. La app se contradice consigo misma
| Dónde | Dice |
|---|---|
| Foto | semana 1 CARGA · 2 IMPACTO · 3 DESCARGA |
| Calendario | las tres MEDIA |
| Tarjeta de sesión | «Sin bloques» |
| Dentro de esa tarjeta | calentamiento + principal + vuelta a la calma |
| Nombre del plan | «dos semanas» |
| Fechas / columna Sem. / calendario | 4 semanas / 4 / 3 |

**«Cuando dos pantallas de la misma app no coinciden, dejo de creerme las dos.»**

### 4. Le cambia las zonas por detrás — lo llamó GRAVÍSIMO
En «Por validar»: *«entrenos que el motor generó adaptando el bloque de la zona
adyacente más cercana porque el catálogo no tenía uno dedicado»*.
**«Si yo pido Z4 y me pones Z3, eso no es un detalle de una pestaña secundaria:
es OTRO entrenamiento. Y lo veo en gris, sin que nadie me avise.»**

### 5. El idioma
Veinte palabras que no significan nada en su oficio, **y están en las etiquetas,
no en la ayuda**: *scheduler, heurística, honrar un pin, día disputado, fallar en
silencio, canónico, esqueleto, coordenada, peldaño, propagación, geometría,
grano, densidad no fiable, colgada, sin procedencia, estructura parcial,
compliance, sync, deload, main, preset, `__clear__`*.

> «No es que la app sea difícil: es que está escrita en otro idioma.»

Cita textual de «Objetivos de los bloques»:
> *«El **scheduler** reclama esos días antes de repartir por **heurística**; si no
> puede **honrar un pin** (día no disponible, **disputado**, o dos calidades
> demasiado juntas), avisa en vez de **fallar en silencio**.»*

---

## ROTO A SIMPLE VISTA (no es opinión)

| Qué | Dónde |
|---|---|
| Opción `__clear__` en 4 desplegables | Ficha del atleta (limitadores, género) |
| Botón «Rellenar N1 → N1» | Editor de nivel |
| El filtro de disciplina NO filtra | Transiciones con filtro Natación muestra un brick de ciclismo |
| `c/2'30"` se guarda y devuelve como `c/150"` | Notación — ningún entrenador escribe 150 segundos |
| «Perdidas» sin tilde | Dashboard |
| «Cooldowns» vs «Vuelta a la calma» | Dos nombres para lo mismo en la misma app |
| «Compliance», «sync» en inglés | Dashboard, app en español |
| Errata «la calidadde cada disciplina» | Objetivos de los bloques |
| Estoy en un entreno de CICLISMO y arriba sigue iluminado «Natación» | `/library/blocks/21` |
| Nombre con guion bajo: `desarrollo_progresión` | Sesiones |
| Código interno a la vista: «Prensa de piernas `prensa_piernas`» | Gimnasio |

---

## DOS COSAS DE DOCTRINA, NO DE INTERFAZ

**Los W/kg no encajan con atletas reales.** Ciclismo N8 → Z4 = **5,20 W/kg**,
Z6 = **7,00 W/kg**. Eso es un profesional de World Tour. *«Si el N8 de diez es
5,2 W/kg en umbral, ¿el N10 qué es, un extraterrestre? Esa escala no encaja con
ningún grupo de atletas reales que yo entrene.»*

**Un N1 de carrera con 7.000 m del tirón.** En la celda de carrera, el N1 dice
«30'» y al lado *«se funden las piezas: 23×300 r25" → 4500+2500 r1' → 7.000 del
tirón»*. *«Un N1 —mi atleta más flojo— con 7.000 seguidos, ¿en 30 minutos? Eso
no lo firma ningún entrenador.»*

Y en esa misma celda, en gris pequeño: *«densidad no fiable en 1, 2, 3, 4, 5, 6,
7, 8, 9»*. **«La app me dice que nueve de mis diez niveles no son de fiar, en
letra pequeña, y no me ofrece ni un botón para arreglarlo.»**

---

## LO QUE SÍ SE LLEVARÍA A SU EXCEL

1. **El dictado por voz** para crear el plan — *«es lo mejor que tiene la app.
   Le hablas en cristiano y rellena el plan. Eso sí lo usaría mañana.»*
2. **La ficha del atleta**: días con piscina, largo del vaso, material de
   gimnasio (*«sin barra no sale sentadilla trasera»*), lesiones que viajan al
   plan. *«Eso es de alguien que entrena de verdad.»*
3. **La pestaña Foto** — *«es mi Excel bien hecho, el día que tenga números
   dentro y me deje escribir»*. Hoy está entera vacía y es de solo lectura.
4. **La celda por dentro** (los 10 niveles con el descanso bajando de 2'30" a
   1'30"): *«esto sí lo entiendo perfectamente y me parece muy bien. Es
   exactamente lo que yo hago a mano.»*

---

## LA PREGUNTA QUE MÁS SE REPITE

Aparece en cuatro pantallas distintas, con distintas palabras, y ninguna la
contesta:

> **¿Esto que estoy viendo es UN entrenamiento o son DIEZ?**

En la ficha del bloque de bici ve diez filas y arriba pone «N10». En natación ve
una fila y pone «N3». Y el panel de la derecha se lo «aclara» diciendo que hay
tres cosas distintas que se llaman escalera:

> *«Distinto de la escalera de peldaños (variantes dentro de este nivel) y de la
> progresión semanal (dentro del nivel, semana a semana).»*

**«O sea que hay TRES escaleras distintas y las tres se llaman escalera. Me
rindo.»**
