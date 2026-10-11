# Documentación

Índice de entrada. Si buscas **dónde va un fichero nuevo**, eso está en
[`ESTRUCTURA.md`](ESTRUCTURA.md).

## Empieza por aquí

| Documento | Para qué |
|---|---|
| [`NUCLEO-PERIODIZACION.md`](NUCLEO-PERIODIZACION.md) | **La referencia del núcleo.** El vocabulario, los 32 invariantes y la cascada de decisiones que va del atleta al entreno colocado en un día. Si vas a tocar periodización, empieza aquí. |
| [`ESTRUCTURA.md`](ESTRUCTURA.md) | El canon de organización del repo: dónde vive cada cosa y por qué. |
| [`ARQUITECTURA-copiloto.md`](ARQUITECTURA-copiloto.md) | Cómo está montado el copiloto de IA. |
| [`bd/DATABASE_SCHEMA.md`](bd/DATABASE_SCHEMA.md) | El esquema por dominios. Ojo: la fuente más fiel es `lib/database.types.ts`. |
| [`biblioteca/README.md`](biblioteca/README.md) | Las decisiones del dominio de biblioteca, con su procedencia. Y antes de usar una palabra del entrenador, [`biblioteca/VOCABULARIO.md`](biblioteca/VOCABULARIO.md): su «celda» es la «casilla» del código. |

## Qué hay en cada carpeta

| Carpeta | Qué guarda |
|---|---|
| [`bd/`](bd/) | Esquema por dominios, esquemas JSONB, referencia de RPCs y el servidor MCP de dominio ([`MCP.md`](bd/MCP.md)). |
| [`biblioteca/`](biblioteca/) | El dominio de biblioteca: decisiones (`README.md`), su vocabulario contra el del código (`VOCABULARIO.md`) y el censo [`INVENTARIO.md`](biblioteca/INVENTARIO.md), que **se genera** con `npm run inventario:biblioteca` — no se edita a mano. |
| [`diseno/`](diseno/) | Diseños medidos sobre el corpus del entrenador antes de construir: la Z1 de rodajes fáciles, la Z7 de descanso corto, el mapa del catálogo por densidad. Y los informes de diseño que cita el código (progresiones, títulos, calidad de casillas, dureza ECO/TSS, calentamiento por variantes, salud…), que vivían en `scripts/eval/_*.md` hasta el 2026-10-11, más una propuesta SQL que espera el visto bueno del entrenador. |
| [`metodologias/`](metodologias/) | La doctrina por escuela (Cejuela, Friel, polarizado, piramidal, umbral…) y las reglas transversales: cuantificación de dureza, estructura y validez de la sesión, reparto de intensidad por disciplina, monitorización de carga, clasificación de Z1. **Esto sí se siembra en el RAG.** |
| [`investigacion/`](investigacion/) · [`research/`](research/) | Evidencia y literatura de apoyo: descanso entre repeticiones, progresión, zonas aeróbicas por disciplina, patrones de disrupción. No caduca con el código. |
| [`salud/`](salud/) | [`SALUD.md`](salud/SALUD.md), la última pasada de `npm run salud` (**generado**) con su histórico (`pasadas.json`) y el boceto de la pantalla (`lienzo/`). |
| [`specs/`](specs/) | El diseño de cada arco de trabajo, una carpeta por arco. Lo abierto vive aquí; lo cerrado se archiva. Algunas carpetas solo conservan datos (`eje2-contenido/`, `motor-mejora-continua/` guardan JSON): sus informes están en `_archivo/specs/`. |
| [`ui-review/`](ui-review/) | El índice y backlog de la revisión de interfaz de agosto, y tres mapas que regeneran scripts (parser contra catálogo, prosa contra esqueleto, deriva semántica). Las revisiones por pantalla están archivadas. |
| [`_archivo/`](_archivo/) | Lo histórico — ver abajo. |

En la raíz quedan además [`DEPLOY.md`](DEPLOY.md) (desplegar en Vercel y sus
variables de entorno), [`REPARTO-disciplinas-investigacion.md`](REPARTO-disciplinas-investigacion.md),
[`CREAR-METODOLOGIA-cuestionario-entrenador.md`](CREAR-METODOLOGIA-cuestionario-entrenador.md)
(cuestionario para el entrenador),
[`bloque-motor-progresion-diseno.md`](bloque-motor-progresion-diseno.md) e
[`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) — este último es el plan de mayo, ya
ejecutado; sigue aquí solo porque lo cita código vivo.

## `_archivo/`

Documentación **retirada**: informes fechados, veredictos de baterías, A/B de
modelos y specs cuyo trabajo ya se hizo o se abandonó. No la uses como referencia
del presente: se conserva porque cuenta de dónde viene el sistema. Cada documento
conserva su subruta (`docs/specs/x/y.md` → `docs/_archivo/specs/x/y.md`), y
[`_archivo/README.md`](_archivo/README.md) lleva por tanda —y desde el 2026-10-11, por
documento— qué decidía, por qué se retiró y qué lo sustituye.

## Cómo se mantiene esto

Dos reglas que salieron de una auditoría cara (2026-08-20), en la que cinco
documentos de junio seguían siendo la única lectura disponible sobre el núcleo
mientras el motor se había reescrito entero:

1. **Al sustituir algo, retirar lo viejo en el mismo paso.** Si no se puede
   todavía porque tiene un llamante vivo, decirlo explícitamente en vez de
   dejarlo conviviendo en silencio.
2. **Cortar los punteros antes de archivar.** Archivar un documento sin quitar
   los enlaces que lo avalan no sirve de nada: cualquiera que siga el enlace
   vuelve a leerlo. Pasó de verdad — `bd/DATABASE_SCHEMA.md` avalaba dos
   documentos muertos como referencia complementaria viva. Vale también al revés:
   si un comentario de `app/`, `lib/` o `components/` cita el doc por su ruta, se
   archiva en el mismo paso que se actualiza ese comentario, no antes (la limpieza
   del 2026-10-11 dejó 24 en su sitio por eso; la lista está en `_archivo/README.md`).

Y una lección de método: **la fecha ordena, pero no decide.** Un documento del
15 de junio acertaba donde los del 21 fallaban. Antes de retirar algo por
antiguo, comprobar contra el código si sigue siendo cierto — y si describe código
que todavía se ejecuta, no se retira aunque sea viejo.
