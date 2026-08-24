# El sector de la natación: quién genera entrenos de verdad y cómo

Barrido con **fuentes primarias**. Lo no verificable va marcado. Complementa
`_openswim-estado-del-arte.md` y `_myswimpro-como-construye.md`.

> [!WARNING]
> **Dos avisos añadidos el 2026-08-24.**
>
> 1. **La cifra «39 movimientos suyos» de más abajo está cruzada de dominio y no la uses.**
>    39 es el tamaño del catálogo de **gimnasio** (`strength_exercises`); el repertorio de
>    **técnica de natación**, que es de lo que habla ese párrafo, son **26**. Queda marcada
>    como no verificada en vez de sustituida, porque cuál de las dos quería decir el párrafo
>    no se puede saber leyéndolo.
> 2. **Este barrido no dice cuándo se midió cada producto.** Es la foto de mercado peor
>    fechada de las cuatro; lo único seguro es que se escribió el **2026-08-20**. Trátalo
>    como una foto de esa fecha, no como el estado de hoy.
Barrido con **fuentes primarias**. Lo no verificable va marcado. Complementa
`_openswim-estado-del-arte.md` y `_myswimpro-como-construye.md`.

## Quién genera y quién no

| Producto | ¿Genera? | Veredicto |
|---|---|---|
| **Swim.com** | No | Biblioteca + filtros. Warm-up / main / cool-down son **bloques de catálogo intercambiables** — la única idea interesante. |
| **TrainerRoad** | **No hace natación** | Confirmado por su propio personal. El nado es una **prescripción en prosa** y una casilla que marcas. |
| **Zwift** | No | Sus «entrenos de nado» eran prosa con `Duration: -` y 0 puntos de estrés. Retirados en la 1.49. |
| **Garmin Coach** | Sí, y desde 2025 incluye nado | Biblioteca curada + selección adaptativa, no síntesis libre. |
| **FORM** | **Sí, de verdad** | El modelo de natación más completo del sector. |
| **Commit Swimming** | No: **parsea** | Parser de texto libre, vocabulario **abierto y definido por el entrenador**. |
| **TrainingPeaks** | Sí, pero no para nado | Su propio aviso: *«los entrenos de natación pueden no generarse como se espera»*. |
| **Hy-Tek** | No | El entrenador escribe; el software calcula yardaje y % de sistema energético. |

## FORM, que es el análogo más cercano a lo que estamos construyendo

Modelo: `Workout → Sets → Subsets`. Un *Set* tiene tipo y número de rondas; un
*Subset* tiene intervalos, distancia, **estilo o ejercicio**, nivel y tipo de
esfuerzo, y **hasta tres piezas de material**. Los descansos son **obligatorios**
entre cada intervalo, subset, set y ronda.

**Seis tipos de set**: *«los entrenos tienen tan pocos como tres —calentamiento,
principal y vuelta a la calma— o hasta seis, añadiendo **drill set, pre-set y
post-set**»*.

**Y esto contesta directamente su queja**: en FORM **el calentamiento es un Set
con N subsets**, cada uno con su estilo, ejercicio, esfuerzo y material. No es
una línea. *«Los calentamientos varían en longitud e intensidad según la
estructura del entreno completo.»*

**Repertorio cerrado de 9 ejercicios**: Catch Up · 6-kick switch · Dog Paddle ·
Side Kick · One-Arm · Closed Fists · Kick · Pull · Drill a elección del nadador.

**Esfuerzo: 5 nombres anclados a fisiología** (Easy/Moderate/Strong/Fast/Max),
mapeados a RPE, %FCmáx, %FC umbral y un modelo de 7 zonas. Y un eje aparte de
*tipo* de esfuerzo: Steady / Build / Descend.

**Adaptación**: tres entradas del usuario (objetivo, duración 4-12 semanas, nados
por semana), fases Base/Build/Taper hacia la fecha de carrera, y **sin test de
nado** — lo infiere del histórico. Acorta si sueles cortar el entreno, añade
volumen si sueles pasarte, y sustituye entrenos futuros cuando cambia el foco
recomendado.

## El hueco del sector: NADIE tiene vocabulario de ejercicios

Tamaño del repertorio, de menor a mayor:

    TrainingPeaks   0        («los drills no están soportados»)
    FIT / Garmin    1 genérico (+ kick / pull)
    TrainerRoad     4
    FORM            9
    MyProCoach      10
    Wahoo           ~19 documentados
    Commit          abierto, definido por el entrenador

**Ningún formato estructurado tiene vocabulario de ejercicios con nombre.** FIT
da `swim_stroke = 4 (drill)` y ya. Los nombres sobreviven solo en texto libre.
**Es el hueco más claro del sector**, y su repertorio cerrado en código —39
movimientos suyos— está del lado bueno.

## Lo que importa para exportar

El vocabulario de sesión de FIT son **solo cuatro valores**: `active · rest ·
warmup · cooldown`. **No existe «main set», ni «pre-set», ni «drill set».** Todo
lo más rico que eso —los seis tipos de FORM, sus partes— vive **por encima del
formato y hay que aplanarlo al exportar**. Conviene planear ese aplanamiento a
propósito, no descubrirlo el día de la exportación.

Dos avisos concretos:
- **El material SÍ es campo estructurado en FIT** (6 valores, snorkel incluido) y
  casi ningún programa lo emite. Usuarios de intervals.icu se quejan de que sus
  series de nado **«cuentan todas como drill»** en el reloj.
- **TrainingPeaks no tiene primitiva de ejercicio**: *«los drills no están
  soportados; cambia el título del paso para llevar la cuenta»*. Y el descanso es
  un apaño: un bloque de duración con ritmo objetivo cero.

## El artefacto más parecido a nuestro problema

`justinjsmith/adk-workout-agent`: un agente que parsea la notación idiosincrásica
de **un entrenador concreto**. Sus decisiones de diseño, transferibles:

- **Doble representación por campo**: `distanceDisplay` conserva la notación
  original del entrenador (`"300-400"`, `"4x75"`) **junto a** la canónica
  (`distance: 400`). Nunca destruye su voz para estructurarla.
  → **Es exactamente su decisión de los dos campos**, encontrada por otro camino.
- **Documento vivo de convenciones**, versionado, con `confidence` por
  abreviatura y `source: "inferido del contexto"` vs `"confirmado por el
  usuario"`. La confianza sube cada vez que se usa y se aprueba.
- **Marcar lo desconocido en vez de adivinar en silencio**:
  `flags: [{type: "unknown_abbreviation", text: "TX"}]` con estado
  `pending_review | approved | needs_correction`.
- **Bucle de aprendizaje** que compara las correcciones humanas contra el parseo
  y las promueve a convención o a ejemplo.

## Notación: no hay estándar, y está dicho por escrito

*«No hay estandarización real de cómo debe verse un entreno. Cada entrenador
escribe a su manera.»* La referencia publicada más completa (Swim Coach Wiki)
recoge vocabulario que ningún software modela: `debuild`, `flush`, `KWB`, `KOB`,
`IMO`, `RIMO`, `Blast Finish`.

Y **existe una gramática formal publicada** (`mctrusty/swimparser`), cuyo núcleo
son cuatro huecos: `count · skill · zone · interval`. Dos cosas que valida:
**la zona es un hueco de primera clase** —igual que en nuestro modelo— y **el
material está completamente ausente** de la gramática.

La única regla cuantitativa publicada que encontró, de USMS: *«el principal suele
ser de un tercio a dos tercios de la sesión»*. Y también de USMS: *«los
entrenadores incluyen con frecuencia ejercicios de técnica dentro del
calentamiento y de la vuelta a la calma»* — o sea, **el calentamiento es un
bloque compuesto, no una línea**.

## Dos correcciones y una cautela del propio informe

- **Commit no tiene IA para escribir entrenos**: un resumen de buscador lo
  afirmaba; leídas su portada y su página de precios, no aparece. NO VERIFICADO.
- **El «Swim Roulette» de SwimShare** se anunció en marzo de 2019 como *próximo*
  y no hay evidencia de que llegara a existir. NO VERIFICADO.
- **AquaPlan**: aparece en mensajes casi idénticos en dos foros distintos bajo
  usuarios distintos, uno declarando autoría y otro presentándose como usuario
  satisfecho. Patrón de promoción coordinada; sus afirmaciones no se verificaron.
