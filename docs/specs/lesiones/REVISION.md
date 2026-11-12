# Lesiones: revisión del ciclo y la recuperación (12-nov-2026)

Revisión del ciclo completo de una lesión en las dos apps (Nexo, el atleta; y
la app del entrenador) y diseño de lo que falta: **la recuperación**, la
**pregunta de dolor al marcar una sesión hecha** y el **resumen semanal del
dolor**. Base: `docs/specs/gestion-de-lesiones/propuesta.md` (L1-L7).

Síntoma de partida: *un atleta no puede decir en Nexo que se ha recuperado de su
lesión.*

## 1. El ciclo tal como está hoy

| Paso | Dónde | Qué hay |
|---|---|---|
| Alta de la lesión | Entrenador: tarjeta «Lesiones y restricciones» (`athlete-injuries-card.tsx` → `injuries-actions.ts` → `lesiones-escritura.ts`). Atleta: solo en el cuestionario de alta (`lib/altas`) | Zona, lado, tejido, etapas (plantilla por tejido), plan de gestión, nota para el atleta |
| Adaptaciones del plan | Motor `lib/athletes/lesiones/adaptar.ts` + `por-lesion.ts` (vista previa) y el banner «Revisar N» (`lo-ya-puesto*.ts`) | Nada se escribe sin su clic; lo aceptado queda en `injury_adjustments` |
| Dolor | Nexo: campo «Dolor» de la hoja «Cómo te ha ido» (`campo-dolor.tsx`), «¿Esta mañana, como siempre?» al día siguiente y el acceso «Me duele algo» | `injury_reports` (tipo `sesion` / `manana_siguiente`) |
| Avisos | Entrenador: banner de la ficha (`banner-de-lesion.tsx`) con los avisos de dolor sobre el umbral del tejido/etapa (`dolor.ts`) y «Visto» | Solo dentro de la ficha de ese atleta |
| Cierre | Entrenador: «Dar el alta» (`darElAltaGuardada`) y, después, «Devolver N» en el banner (lo que sigue adaptado) | Nada se devuelve solo |
| Privacidad | `fn_mis_lesiones()` sin `notes`; IA solo vía `saludParaLaIA`; «Descargar mis datos» exporta `athlete_injuries` (privada), `injury_reports`, `injury_stages`, `injury_adjustments`, `injury_race_decisions`; el borrado va en cascada desde `athletes` | — |

## 2. Fallos encontrados

1. **No hay recuperación del lado del atleta** (el síntoma). Nexo solo lee sus
   lesiones; la única salida es escribir por el chat. Una lesión que el atleta
   ya no tiene sigue pidiendo dolor y restringiendo su plan hasta que el
   entrenador se acuerde de darle el alta.
2. **El dolor casi nunca se apunta.** Solo se pregunta dentro de la hoja «Cómo
   te ha ido», que es opcional; el gesto de verdad, «Marcar hecho», no pregunta
   nada. Sin partes, los avisos de `dolor.ts` y la regla de retroceso no tienen
   con qué trabajar.
3. **El entrenador no ve la tendencia**, solo avisos sueltos sobre el umbral.
   Con músculo, articulación u «otro» sin umbral, el dolor no avisa nunca: un
   3 → 5 → 7 en tres semanas no sale en ninguna parte.
4. **Los avisos solo existen dentro de la ficha de cada atleta.** El roster del
   panel no dice nada de dolor ni de lesión salvo la señal de carga. (Se arregla
   aquí lo de la recuperación; los avisos de dolor en el roster quedan
   anotados, ver §6.)
5. **Tras el alta el atleta no ve nada:** la tarjeta desaparece sin más (no
   sabe si fue el entrenador o un fallo).
6. **«Me duele algo» con lesión abierta abre la hoja de la sesión de HOY aunque
   no esté hecha**: el dolor queda apuntado en una sesión que aún no ha hecho
   (con su fecha). Menor; se deja anotado.
7. **La pregunta de la mañana solo vale para ayer**: si abre la app dos días
   después se pierde. Menor; se deja anotado.
8. **Partes huérfanos.** Si el entrenador borra una lesión, sus partes quedan
   con `injury_id = null` (el FK es `on delete set null`) y no salen en ningún
   sitio; el aviso «¿abrimos una lesión?» de §7.2 nunca se construyó. Anotado.
9. **«Descargar mis datos» incluye `notes` y `title`** de `athlete_injuries`
   (va por `rgpd_mis_datos_privados` con `to_jsonb`), justo lo que
   `fn_mis_lesiones()` le oculta en la app. No es un fallo técnico sino una
   decisión legal pendiente (art. 15: las notas del entrenador sobre él son
   datos suyos); se deja para el dueño, no se toca.
10. **El título de la lesión nunca llegaba a Nexo**: `leerMiLesion` no copiaba
    `title` de `fn_mis_lesiones()` al mapear, así que la tarjeta no lo
    enseñaba ni el selector de lesión del dolor lo usaba. Arreglado aquí.
11. **Coste de leer**: Nexo lee solo 3 días de partes (`DIAS_DE_REPORTES`), sin
    `injury_id`; no alcanza para nada semanal. Se amplía.

## 3. Lo nuevo: diseño

Decisiones del dueño (12-nov): el atleta marca «Me he recuperado» y el
entrenador lo confirma; hasta entonces la lesión y sus adaptaciones siguen
abiertas. Mientras haya lesión abierta, pregunta corta de dolor (0-10 y zona)
al marcar cada sesión hecha, y un resumen semanal con la tendencia para los
dos. Al cerrar, solo se avisa al entrenador, que ajusta el plan a mano: nada
se quita solo.

### 3.1 Recuperación (una fuente: `athlete_injuries`)

No hay tabla nueva: la recuperación es un estado de LA lesión.

- Migración `20261112100000_lesiones_recuperacion.sql` (copia en
  `docs/entregables/aplicar-en-supabase/16-lesiones.sql`, SIN aplicar):
  - `athlete_injuries.recuperacion_pedida_en timestamptz` — cuándo dijo «Me he
    recuperado». `null` = no lo ha dicho (o el entrenador dijo «Aún no»).
  - `athlete_injuries.recuperacion_rechazada_en timestamptz` — el último «Aún
    no» del entrenador.
  - `fn_me_he_recuperado(p_injury_id uuid, p_si boolean default true)`
    (SECURITY DEFINER, patrón `fn_mis_atletas_ids()`): el atleta lo marca o lo
    deshace en SU lesión abierta. Nada más.
  - Un trigger guarda quién escribe cada cosa: solo el atleta pone la fecha de
    la petición (el entrenador solo puede borrarla); en un alta nueva nace
    vacía.
  - `fn_mis_lesiones()` devuelve además las dos fechas (drop + create, como
    hizo 20261024190000).
- Nexo, tarjeta «Tu lesión»: botón «Me he recuperado». Pulsado, la tarjeta dice
  «Esperando a tu entrenador» con «Deshacer». Si el entrenador dijo «Aún no»,
  sale «Tu entrenador aún no la da por cerrada» (y su «nota para el atleta» de
  siempre) y puede volver a pedirlo. Tras el alta, 7 días de «Alta confirmada ·
  fecha»; luego nada.
- Entrenador, banner de la ficha: «Dice que se ha recuperado · fecha» con
  **Confirmar alta** (es el «Dar el alta» de siempre con fecha de hoy:
  `darElAltaGuardada`) y **Aún no**. En el roster del panel, chip «Dice
  recuperado» (señal nueva `dice_recuperado` en `risk-signals.ts`).
- Al confirmar: la lesión pasa a su etapa de alta, deja de restringir el plan
  de AHORA en adelante en el motor, pero **lo ya adaptado no se toca**: el banner
  sigue con «Devolver N» y la línea «Alta dada: ajusta el plan a mano». Sin push
  al atleta (decisión «solo se avisa al entrenador»); el entrenador no tiene
  suscripciones push, así que su aviso es el banner y el chip del roster.

### 3.2 Dolor al marcar hecho (reusa `injury_reports` tipo `sesion`)

- Tras «Marcar hecho» con éxito (botón, deslizar o la traída del reloj al
  pulsar), si tiene una lesión abierta y esa sesión no tiene ya dolor, se abre
  una hoja corta: **Zona** (las de sus lesiones abiertas; con una sola, fija) y
  **Dolor 0-10** con la misma `EscalaDeDiez`. «Guardar» manda el mismo
  `FormData` que la hoja «Cómo te ha ido» (`id`, `dolor`, `dolor_lesion`) a
  `saveAssignmentFeedback`; «Ahora no» cierra. Nada nuevo en la base.
- «Zona» = a qué lesión va el dolor (la elección de `dolor_lesion` que ya
  existía para varias lesiones; ahora se ve siempre).

### 3.3 Resumen semanal (cálculo, no tabla)

- `resumen-de-dolor.ts` (PURO, sin imports, espejo idéntico en las dos apps):
  de los partes de una lesión, la semana lunes-domingo **cerrada** (la pasada;
  el domingo, la que acaba hoy) frente a la anterior: partes, media, máximo,
  mañanas «no como siempre» y tendencia `sube` / `baja` / `igual`
  (`UMBRAL_DE_TENDENCIA` = 1 punto de media; parámetro a calibrar).
- Nexo: una línea en la tarjeta «Tu lesión» («Semana 3-9 nov · media 3 · máx 5 ·
  4 partes · baja»). Entrenador: la misma línea por lesión en el banner.
- Sin push para el resumen: no hay cron que lo mande sin un secreto nuevo de
  BD, y un aviso en la pantalla bloqueada con el dolor sería un dato de salud a
  la vista.

### 3.4 Privacidad

- Todo es dato de salud y vive en tablas que ya están en «Descargar mis datos»
  (`athlete_injuries` lleva las dos fechas nuevas por `to_jsonb`) y en el
  borrado en cascada desde `athletes`: nada que añadir al export ni al borrado
  (los tests de mis-datos lo comprueban por tabla).
- La IA no recibe nada nuevo: ni el resumen ni la recuperación entran en
  ningún prompt; si algún día lo hacen, por `saludParaLaIA` (campo `lesiones`).
- RLS: lectura del atleta solo por `fn_mis_lesiones()`; escritura por la RPC
  con `fn_mis_atletas_ids()`; el entrenador lee y borra la petición con su
  policy de siempre (`fn_athlete_managed_by_coach`), la lectura de varios
  atletas del roster filtra por sus ids.

### 3.5 Despliegue sin romper

Todo es aditivo y fail-soft: sin la migración, Nexo no pinta el botón (la RPC
no existe → `sin-migracion`) y el entrenador no lee las fechas (consulta
aparte, 42703 → nada); la lectura de siempre de `athlete_injuries`
(`INJURY_COLUMNS`) NO cambia.

## 4. Archivos

- Entrenador: `supabase/migrations/20261112100000_lesiones_recuperacion.sql`,
  `lib/athletes/lesiones/{resumen-de-dolor,recuperacion}.ts` (+ tests),
  `para-el-atleta.ts` (espejo), `lo-ya-puesto-queries.ts`,
  `lo-ya-puesto-actions.ts`, `banner-de-lesion.tsx`, `roster-queries.ts`,
  `risk-signals.ts`, `athlete-roster-table.tsx`.
- Nexo: `lib/lesiones/{resumen-de-dolor,para-el-atleta}.ts` (espejos),
  `mi-lesion-queries.ts`, `mi-lesion-escritura.ts`, `app/(app)/actions.ts`,
  `components/lesiones/*`, `components/agenda/estado-de-la-sesion.tsx`.

## 5. Cómo comprobarlo a mano

Ver la lista al final de la entrega (respuesta del agente) y §3.

## 6. Queda fuera (anotado)

Fallos 4 (avisos de dolor en el roster), 6, 7, 8 y 9 de §2.
