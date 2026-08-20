# MySwimPro: cómo construye realmente un entreno

Investigación con **fuentes primarias verificadas** — su centro de soporte, su
blog, el *bundle* JavaScript de producción de su web app y la metadata OAuth
pública. Lo no verificable va **marcado como tal**, no rellenado a ojo.

Es la app que hace lo que él pidió («un entreno general que se adapta a la
persona»), y **no es OpenSwim**: OpenSwim es un catálogo de sesiones escritas a
mano y no genera nada. Ver `_openswim-estado-del-arte.md`.

---

## Una contaminación que hay que matar primero

La cifra que circula por buscadores —«los entrenos de principiante son siempre
menos de 2.000 yardas»— **NO es de MySwimPro: es de Swim Dojo**, otra app
(verificado en swimdojo.com/what-level-am-i). MySwimPro **no publica** rangos de
distancia por nivel. Si esa cifra llega atribuida a MySwimPro, es falsa.

---

## 1. Su modelo de datos, sacado del bundle de producción

Los enums literales con los que pintan un entreno:

    zona   0..7 : (vacío) · Easy · Moderate · Endurance · Threshold · Best Avg · Race Pace · Sprint
    estilo 0..7 : Free · Back · Breast · Fly · IM · Kick · Pull · Drill

**Dato arquitectónico que importa**: Kick, Pull y Drill son **valores del eje
ESTILO**, no tipos de bloque. No existe un «kick set» como entidad: existe una
serie con estilo = Kick.

    workout  = { title, setGroups[], pool, totalDistance, duration, coachNotes }
    setGroup = { title, reps, sets[] }     <- title es STRING LIBRE
    set      = { reps, distance, stroke, zone, interval, effortVariation,
                 equipment[], notes, video{imageUrl,title}, goalTimes[] }

Y el detalle que les cuesta caro: **la identidad del ejercicio de técnica vive en
un vídeo adjunto**, no en el texto. Reseña de Google Play del 28-07-2026:
«muchas series exigían ver un vídeo para saber siquiera qué era la serie».

## 2. Las partes de la sesión

Fuente oficial: «los grupos de series se llaman típicamente **Warm up, Drill Set,
Pre-Set, Main Set, Post-Set y Cool Down**». Son **seis** — y como `title` es
string libre, **son convención y no enum**, el mismo patrón que sus 10 filas.

Reparto publicado, en % del total:

| Parte | Principiante | Avanzado |
|---|---|---|
| Warm Up | 10-20% | 10-20% |
| Pre-Set | — | 5-20% |
| Main Set | 60-80% | 40-70% |
| Post-Set | — | 5-20% |
| Cool Down | 10-20% | 10-20% |

**Regla dura reutilizable**: *Best Average* pide ratio trabajo/descanso **1:1**;
*Race Pace*, **1:2**.

Dos entrenos reales medidos por su CEO: calentamiento al **23,3%** (700 de
3.000 yd) y al **16,7%** (300 de 1.800).

## 3. Cómo deciden el volumen — y NO es por nivel

Tres mecanismos, y ninguno es «nivel → distancia»:

**(a) El plan trae la distancia.** Su catálogo va de «Getting Started» (500 m) a
«10k Challenge» (6.000 m de media, 10k final). El patrón es una **escalera hacia
una sesión-objetivo nombrada**, con semana de recuperación explícita.

**(b) El Scaler: el volumen lo mueve el USUARIO.** «Desliza para aumentar o
reducir la distancia total… como cada serie se ajusta dinámicamente, nadas la
misma estructura, solo que escalada».

**(c) La rotación del entreno del día**: microciclo determinista de 14 días con
seis tipos de sesión rotando.

## 4. Los niveles: cinco, y definidos por EXPERIENCIA, no por dosis

«Ampliamos los niveles de tres a cinco» (2022). El nivel 1 es «sabes nadar y no
tienes experiencia con entreno interválico; te quedas en unas 200 yardas»; el
nivel 3, «nadas los cuatro estilos, quizá nadaste en instituto o universidad».

**Solo el nivel 1 lleva una cifra.** El eje que los separa es cualitativo.
NO VERIFICADO que sigan siendo cinco en 2026: la fuente es de 2022.

## 5. ¿Un entreno con variantes, o entrenos por nivel?

Publicaron **el mismo entreno en dos versiones**:

| | avanzado | principiante |
|---|---|---|
| 4x50 Free Best Average | **@1:00** | **@1:30** |
| 2x25 Free Race Pace | **@:40** | **@1:00** |
| 1x50 Free Easy | **@1:00** | **@1:30** |
| rondas | 3 | 3 |
| **total** | **1.800 yd** | **1.800 yd** |

**Misma estructura, mismas distancias, mismas zonas. Solo cambian los
intervalos.** Su personalización es una **transformación de reloj, no de
volumen**.

### La única excepción: los Test Sets

«Recibes un Test Set según tu nivel. Siempre haces un 100 a ritmo de competición,
pero **tu calentamiento, pre-set y vuelta a la calma varían según el nivel**».

**Ése es exactamente su patrón**: núcleo invariante + envoltura que se encoge o
crece con el nivel. Ellos lo tienen en UN sitio; él lo tiene como doctrina.

## 6. Técnica: repertorio con nombre, pero SIN diagnóstico

Publican ejercicios con nombre propio (3 Strokes & 6 Kicks, Catchup, 6-Kick
Switch, Fist, Zipper). El total **nunca se ha publicado**.

**No hay ninguna evidencia de selección de ejercicio por debilidad detectada**, y
la que hay apunta a lo contrario: su propio CEO escribe «el ejercicio que yo
elegí fue Fist Drill». La progresión de técnica existe, pero **autorada dentro
del plan**, no algorítmica.

## 7. Ritmo: nada de CSS

**Verificado por ausencia**: ni una mención de Critical Swim Speed en su blog,
soporte ni fichas de tienda. Usan **Seed Times**: el mejor 100 de cada estilo,
**metido a mano** («o haz una estimación generosa»), referido a piscina de 25.

    intervalo = f(repeticiones, distancia, estilo, zona, umbral_del_estilo)

Su definición de umbral es cualitativa: «el ritmo más rápido que puedes mantener
indefinidamente». Y la mejora **no se auto-actualiza**: cuando detectan un cambio
de velocidad, **te lo preguntan**.

**Nuestro cálculo de umbrales desde el histórico está por delante de esto.**

## 8. Su IA

«AI Swim Coach» (feb 2024, iOS, de pago): pregunta «¿cómo tienes la energía hoy?
¿sprint o distancia? ¿qué estilos y material te gustan?», más un **prompt de
texto libre** («quiero que el principal lleve 8x25 de espalda a sprint»). Se
construye con esas respuestas, los Seed Times y **el histórico de sesiones**.

---

## Lo que me llevaría para nuestro motor

1. **La transformación de reloj por persona.** Misma serie, distinto tiempo de
   salida según el nadador. Es barato y es literalmente «un entreno general que
   se adapta a la persona».
2. **La regla de descanso por zona**: Best Average 1:1, Race Pace 1:2.
3. **Núcleo invariante + envoltura que escala** — ya es doctrina suya; sirve de
   corroboración externa, no de novedad.

## Lo que NO copiaríamos

- **Su dosis de calentamiento**: 10-20% de la sesión. La suya es una banda
  absoluta de 1.300-2.100 m. **Están por debajo de él.**
- **Meter la identidad del ejercicio en un vídeo** en vez de en el texto.
- **El volumen movido a mano con un deslizador**: más pobre que la rejilla
  continuidad × volumen que ya existe dentro de la celda.
- **Los Seed Times a mano**: el cálculo desde el histórico es mejor dato.

## No verificado (marcado, no rellenado)

Orden exacto del onboarding y lista completa de objetivos · si siguen siendo
cinco niveles en 2026 · número total de ejercicios y de entrenos («cientos») ·
campos del generador web (detrás del login) · esquema de su servidor MCP
(requiere OAuth) · si la composición, y no solo los intervalos, varía por nivel
fuera de los Test Sets.

---

## Apéndice: su onboarding real, capturado fotograma a fotograma (build de oct-2025)

**24 pasos.** Y el dato que más importa: **no hay ninguna pantalla que pregunte
el nivel.** El nivel se DEDUCE — la pantalla de carga dice literalmente
«Applying Swim Level».

Lo que sí pregunta, en orden aproximado:

- **Objetivos, ORDENADOS por arrastre** (no solo elegidos): mejorar resistencia,
  perder peso, carrera en aguas abiertas, entrenar todos los estilos, nadar más
  rápido, mejorar técnica, forma física de por vida.
- Largo de la piscina · edad · peso actual · peso objetivo.
- **Qué estilos puedes nadar al menos 100 yardas.**
- **Tu ritmo de 100 en cada estilo** — *«tus tiempos se usan para personalizar el
  tiempo de nado y de descanso de cada serie de cada entreno»*.
- ¿Entrenas para una competición? · duración del plan (deslizador, 2-12 semanas)
  · qué días nadas.
- **«¿Algo más que debamos saber?» — texto libre.**
- **En vez de pedir el nivel, una afirmación con la que identificarse**: *«me
  siento seguro en el agua y sé seguir un entreno estructurado por intervalos»*
  → sí / no.
- Material (incluye paracaídas) · **lesiones o limitaciones físicas**: hombro,
  rodilla, espalda, cuello, otra, ninguna.

Tres ideas de ahí que no tenemos y son baratas: **ordenar los objetivos por
prioridad**, **una caja de texto libre de «algo más que deba saber»**, y
**deducir el nivel de una afirmación** en vez de pedirle al usuario que se
autoclasifique en una escala.

Y el punto arquitectónico, otra vez confirmado: **el nivel mueve los intervalos,
no la distancia.** El mismo entreno de 3.000 yardas tarda **74 minutos** para un
nadador rápido y **101** para uno lento. Mismo metraje, distinto descanso.

*(Fuente: captura pública de 202 pantallas del build de octubre de 2025. Corrige
una descripción de terceros muy repetida que hablaba de «elegir tu nivel» y de un
«deslizador de distancia»: el único deslizador es el de semanas del plan.)*
