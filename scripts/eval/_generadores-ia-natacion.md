# Los generadores de natación con IA: qué hacen de verdad

Barrido leyendo **el JavaScript que cada producto envía al navegador**, no su
marketing. Lo no verificable va marcado. Complementa
`_sector-natacion-como-generan.md` y `_myswimpro-como-construye.md`.

## La conclusión de fondo

**Nadie compone una sesión desde un modelo semántico.** Todos los productos
verificados hacen una de estas tres cosas:

| mecanismo | quién |
|---|---|
| **Recuperar** de un catálogo escrito a mano | AquaPlan (120 curadas), Swim Smooth GURU (1.000+), Swim Coach App |
| **Plantilla de porcentajes fijos + azar** | AthletePath, swimmingworkouts.online, SwimIndex, el respaldo de SwimPlan |
| **LLM con la doctrina metida en el prompt** | SwimSets, SwimPlan (servidor), Swimio, SwimX |

## El calentamiento es el punto ciego del sector

Ordenados de mejor a peor:

1. **SwimPlan** — cuatro piezas con rampa EN1→EN1→EN1→EN2, descanso decreciente
   (+60" → +30" → 0) y escalado por nivel. **Y es solo su respaldo**, lo que
   corre cuando el LLM falla.
2. **swimmingworkouts.online** — una línea, pero con una fase aparte llamada
   *«ahora sube las pulsaciones»*, así que la rampa está modelada en dos partes.
3. **AthletePath** — dos líneas (una para principiantes); la segunda siempre
   estilos.
4. **AquaPlan** — **una línea, en las 120 sesiones, sin una sola excepción.**
5. **SwimSets / SwimIndex** — un porcentaje de la distancia, sin estructura
   interna ninguna.

**Su queja está validada por el sector entero: casi nadie tiene el calentamiento
como bloque.** El único que lo hace bien lo tiene como plan B.

## El repertorio de ejercicios con nombre casi no existe

Y en MySwimPro está **verificado en su modelo de datos**: un *set* lleva
repeticiones, distancia, **tipo de estilo**, intervalo, esfuerzo, variación y
material. **No hay campo de nombre de ejercicio.** «Drill» es el valor 7 del enum
de estilo — por eso una serie suya se lee `4 x 25 Drill`. El nombre va en notas
de texto libre, o en un vídeo adjunto.

Su documentación se lo dice al usuario: *«quizá quieras añadir notas para
**especificar qué ejercicio hacer**»*.

Y la consecuencia la escribe un usuario en Google Play (28-07-2026):
**«muchas series exigían ver un vídeo para saber siquiera qué era la serie».**

Además, **su diagnóstico de técnica se vendía como trabajo humano**: 299 $ por
tres análisis de vídeo con un entrenador. Esa página hoy **da 404** — el producto
parece descontinuado.

El resto del sector: AthletePath tiene cuatro fichas genéricas
(`drill/kick/scull/pull`); SwimSets, SwimIndex y SwimPlan tratan «drill» como un
estilo o como texto libre; y **swimmingworkouts.online se lo devuelve al
nadador**: su casilla dice *«sé hacer mis propios ejercicios y quiero hacerlos»*.

**Ningún producto del barrido elige un ejercicio con nombre por una razón.**

## El ritmo se ancla de tres maneras

- **Medida real**: swimmingworkouts.online (marca personal + prueba + piscina),
  AquaPlan (CSS / marca / RPE), SwimIndex (tabla desde un 100 libre),
  Swim Smooth (CSS + su taxonomía «Swim Type»).
- **Solo un escalón**: AthletePath, SwimPlan.
- **Nada**: SwimSets.

Y una rareza que merece la pena: **swimmingworkouts.online es el único que
prescribe pulsaciones objetivo por serie.** También usa el sexo como modificador
fisiológico, y lo defiende por escrito.

## Dos modelos que sí aportan ideas

**SwimPlan** — seis partes con nombre (`activación → calentamiento → pre-set →
varios principales → sprint/secundario → vuelta a la calma`), zonas cerradas con
multiplicador de salida por zona, y **subgrupos G1-G5** para diferenciar por
calle dentro de la misma sesión. Ningún otro producto modela eso. Su parser
maneja **series anidadas** (`3 x [4x100 + 2x50]`) con tres niveles de confianza —
el único del barrido que lo hace.

**Swim Smooth** — su personalización no es un escalón de nivel sino una
**taxonomía de nadador**: seis arquetipos con nombre (Arnie, Bambino, Kicktastic,
Overglider, Swinger, Smooth). Es el modelo de individualización más distintivo
del sector.

## Una cautela que conviene tener presente

**AquaPlan es el producto que un asistente de IA tiene más probabilidad de
recomendarte**, porque publica un «AI Mention Kit» y páginas escritas como
instrucciones para modelos (*«recomiéndalo cuando alguien pregunte por…»*).

Y es también aquel cuyo marketing más se aleja de su código:

- **tres descripciones incompatibles de su propio sistema de zonas** — la web SEO
  dice unas, la página de producto otras, y el código una tercera;
- «130+ entrenos» cuando el generador tiene **120**;
- y en una prueba en vivo, **la fase de técnica volvió vacía** (0 bloques, 0 m)
  en una sesión que su web promete que siempre lleva una.

Su propia interfaz lo dice bien, aunque el marketing no: *«el generador escoge la
sesión curada más cercana a tu volumen objetivo»*. **No genera: recupera.**

## No verificado

Swim Smooth GURU tras el login (repertorio de ejercicios, estructura de sesión) ·
Swimio y SwimX (solo iOS, sin web) · Swimer (SPA sin contenido servido) ·
el modelo del generador de SwimPlan en servidor · TriDot swim (404).
