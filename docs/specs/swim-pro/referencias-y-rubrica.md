# swim-pro: referencias externas y rúbrica del juez

30-oct-2026. Lo que leen el juez, swim-pro y el programador del bucle de
mejora (`scripts/eval/swim-pro-bucle.ts`). Motivo: una serie principal
generada de 1050 m o de 225 m «sin más», demasiado simple para lo que escribe
el entrenador.

La doctrina del entrenador manda sobre todo lo de aquí: su notación
(`lib/workouts/parser.ts`, `docs/biblioteca/VOCABULARIO.md`), sus siglas
(br = pull, VML = virajes muy largos, X = estilos, SUB OND = subacuático
ondulatorio), su Z1 en los días suaves y sus propias sesiones como vara.

## Qué hacen otros (resumen)

- **OpenSwim** (SSO Active, app oficial de la FFN): NO genera con IA. Es una
  biblioteca curada de más de 1.000 entrenos escritos por exnadadores del
  equipo nacional francés, clasificados por contexto (piscina / aguas abiertas /
  triatlón) × foco (endurance / speed / technique) × nivel. Su valor es la
  autoría experta. https://open-swim.com/faq/
- **MySwimPro**: la IA arma calentamiento, principales y vuelta a la calma; los
  intervalos salen de las marcas del nadador (DynamicSwim). No publica cómo
  elige la principal.
- **FORM**: de 3 a 6 bloques; la pre-serie y la post-serie preparan o refuerzan
  el foco de la principal.
- **USMS**: la principal ocupa de 1/3 a 2/3 de la sesión; descanso fijo para
  broken y ritmo de carrera, salida fija para aprender a repartir; series lo
  bastante simples como para concentrarse en su propósito.
  https://www.usms.org/fitness-and-training/articles-and-videos/articles/how-to-write-a-swimming-workout
- **Swim Smooth** (triatlón): CSS = ritmo sostenible justo por debajo del
  umbral (p. ej. 10×100 a CSS r=10-15″); Red Mist de resistencia (6×400 r=30″,
  3-4 s/100 más lenta); una de cada por semana.
  https://blog.swimsmooth.com/p/red-mist-vs-css-training-why-both
- **Repos abiertos** (ninguno tiene juez ni evaluación):
  - `crdguez/swimworkout` (GPL-3.0): solo ideas. Sus principales son bloques anidados o con progresión:
    `3x(4x100C c/crucero+10″ + 200X ida técnica vuelta pies)`,
    `5x200 impares C pares X`, `8x50ME progresivas 1-4`,
    `4x(100X d/15″ + 2x50C d/15″ + 2x25C d/30″ aumentando)`.
  - `bartneck/swiML` (MIT): la pirámide (inicio, fin, incremento), la
    intensidad que cambia dentro de una serie (start→stop) y cuatro tipos de
    descanso como piezas de primera clase.
  - `robmorgan/swimset` (sin licencia): un prompt con porcentajes fijos. Es el
    ejemplo de lo que da principales planas: lo que NO hay que hacer.
  - `andreiparfenov/swimming-coach-serverless` (MIT): perfiles por nivel ×
    objetivo, con valores genéricos.

## Tipologías de serie principal

- Escalera que sube (salir controlado y aguantar), escalera que baja (final
  fuerte: 5×100, 6×75, 7×50, 8×25), pirámide e invertida, con salidas
  proporcionales a la distancia.
- Descendente (3-5 repeticiones), negativo, broken (trozos por encima del ritmo
  de carrera con unos 10″), build.
- Ritmo de umbral (CSS / T-pace) y de resistencia (Red Mist / Pink Mist).
- Mixtas: `N x (A + B)` con A y B de distinta distancia, estilo o material;
  pares e impares alternos; material con función (palas = fuerza, pull = brazo
  y posición, aletas = velocidad y patada).
- Regla de intensidad (Maglischo, orden de magnitud): cuanto más intensa, más
  corto el trozo y más descanso relativo.

## Mínimo estructural de la principal (regla del bucle)

Una principal debe cumplir al menos 2 de estas 4 condiciones:

1. Progresión o build, dentro de la repetición o entre repeticiones.
2. Alternancia de estilo, material o modo.
3. Bloque anidado `N x (A + B…)`.
4. Cambio de distancia entre repeticiones o rondas (escalera o pirámide).

Si no las cumple, se rechaza y se regenera con el motivo.

## Rúbrica del juez (0-10 por criterio)

| # | Criterio | Peso |
|---|---|---|
| 1 | Estructura: calentamiento → (pre-serie) → principal → (complementaria) → vuelta a la calma, cada bloque al servicio del foco | 1 |
| 2 | Peso y riqueza de la principal: de 1/3 a 2/3 del volumen y con un tipo reconocible y con propósito | 2 |
| 3 | Coherencia zona-descanso-distancia y tipo de descanso (c/ frente a r=) | 2 |
| 4 | Progresión dentro de la sesión: hilo conductor hacia el pico de la principal | 1 |
| 5 | Variedad sin caos: una o dos ideas claras | 1 |
| 6 | Material con función | 1 |
| 7 | Adecuación al triatleta: ritmo anclado (CSS), nado continuo o broken largo, aguas abiertas, otros estilos solo con función | 1 |
| 8 | Volumen realista por nivel y tiempo de sesión | 2 |
| 9 | Encaje con la doctrina del entrenador: su notación, sus siglas, su Z1 en suave | 1 |
| 10 | Legibilidad para el atleta, también en piscina de 25 y de 50 | 1 |

Cómo se calcula la nota:

- La global es la media ponderada.
- Un 0 en el criterio 2 o en el 3 deja la global en 4 como mucho.
- El juez ve las sesiones a ciegas, mezcladas con sesiones reales del
  entrenador, sin saber cuál es cuál.
