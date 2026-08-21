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

## Por tema

- **`metodologias/`** — la doctrina por escuela (Cejuela, Friel, polarizado, piramidal, umbral…) y las reglas transversales: cuantificación de dureza, reparto de intensidad por disciplina, monitorización de carga, clasificación de Z1. **Esto sí se siembra en el RAG.**
- **`bd/`** — esquema, esquemas JSONB, referencia de RPCs y el servidor MCP de dominio.
- **`specs/`** — el diseño de cada arco de trabajo, uno por carpeta. Lo abierto vive aquí; lo cerrado se archiva.
- **`ui-review/`** — la revisión de interfaz por pantallas.
- **`research/`** e **`investigacion/`** — investigación de apoyo (zonas aeróbicas por disciplina, descanso entre repeticiones, patrones de disrupción).
- **`audit/`** — auditorías puntuales, como la convención de nomenclatura de entrenos.

## `_archivo/`

Documentación **retirada**. No la uses como referencia: se conserva porque cuenta
de dónde viene el sistema, no cómo funciona hoy. Cada tanda lleva escrito por qué
se retiró y qué la sustituye — ver [`_archivo/README.md`](_archivo/README.md).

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
   documentos muertos como referencia complementaria viva.

Y una lección de método: **la fecha ordena, pero no decide.** Un documento del
15 de junio acertaba donde los del 21 fallaban. Antes de retirar algo por
antiguo, comprobar contra el código si sigue siendo cierto — y si describe código
que todavía se ejecuta, no se retira aunque sea viejo.
