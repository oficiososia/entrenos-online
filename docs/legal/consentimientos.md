# Los consentimientos, con su texto exacto

> Actualizado el 10-nov-2026 (auditoría `AUDITORIA-CUMPLIMIENTO-2026-11-10.md`, R-01, R-03,
> R-04, R-08; decisión del dueño: **consentimiento de IA aparte**). Un consentimiento solo
> vale si se puede demostrar **qué texto** vio la persona y **cuándo** dijo que sí (RGPD
> art. 7.1). Cada texto lleva versión y cambiar una coma es una versión nueva.
>
> **UN sitio:** la tabla `consentimientos` (migración
> `supabase/migrations/20261110100000_consentimientos.sql`, SIN APLICAR: entregable
> `docs/entregables/aplicar-en-supabase/13-consentimientos.sql`). Una fila por cada «sí» o
> «no», con tipo, versión, **texto literal**, fecha (la pone la base), origen (`alta`,
> `nexo`, `ajustes`, `migracion`), quién y tutor; nunca se reescribe. El vigente: vista
> `consentimientos_vigentes`. Los textos y versiones viven en `lib/consentimientos/textos.ts`
> (espejo idéntico en las dos apps).

| Tipo | Versión vigente | Dónde se pide | Se retira |
|---|---|---|---|
| `terminos` — Términos de uso y política | `terminos-2026-11-10.1` | Alta (casilla) y, a quien le falte, pantalla al entrar a Nexo | No: para irse, «Borrar mi cuenta» |
| `salud` — Datos de salud (obligatorio) | `salud-2026-11-10.1` (antes `salud-2026-10-24.1`; a quien la tenga se le pide la nueva al entrar) | Alta y pantalla al entrar | Ajustes › Privacidad (con confirmación) |
| `ia_salud` — Salud en el asistente de IA (**opcional, desmarcado**) | `ia-salud-2026-11-10.1` | Alta y pantalla al entrar (se puede dejar sin marcar) | Ajustes › Privacidad, un toque |
| Enviar entrenos a Garmin | `garmin-envio-AAAA-MM-DD` | Al conectar Garmin | ⏳ Tipo nuevo de la misma tabla cuando exista |
| Datos de Garmin en la IA | `garmin-ia-AAAA-MM-DD` | Al conectar Garmin | ⏳ Ídem |

**Dónde se hace cumplir el de IA:** `lib/consentimientos/ia-salud.ts` (`saludParaLaIA`) en
la app del entrenador. Sin `salud` **y** `ia_salud` en «sí», ningún dato de salud (lesiones
con su nota, dolor y restricciones, peso, ciclo, RPE, sensación, nota del atleta sobre una
sesión, pulso para valorar su estado) sale hacia OpenAI ni Anthropic; lo no comprobado es
NO. Lo prueban `lib/consentimientos/ia-salud.test.ts` (copiloto y borradores de mensajes).
**Límite conocido:** el hilo del chat que entra en el borrador de un mensaje es texto libre
y puede contener salud escrita por el atleta; no se filtra.

**Al borrar la cuenta (decisión de este cambio, la política §9 debe decir lo mismo):** la
prueba NO se borra con la ficha. Queda **bloqueada** (invisible con sesión) durante **3
años** —tipo, versión, texto, fecha, origen y tutor— y la quita `consentimientos_purgar`
(cron RGPD; **falta enchufarla** en `lib/rgpd/purga.ts` con el corte de 3 años). Frase para
la política §9: «Solo se conserva, bloqueada, la prueba de tus consentimientos (qué texto
aceptaste o retiraste y cuándo) durante 3 años, para poder demostrar que se trataron con tu
permiso.» ⚖️

**Columnas antiguas:** `altas_pendientes.consentimiento_salud*` siguen escribiéndose como
registro del envío del alta, pero ya no son el estado. Retirarlas cuando
`rgpd_mis_consentimientos` y la bandeja del entrenador lean de `consentimientos`.

## Los textos vigentes

Salen de `textoDe(tipo, conTutor)`; con tutor (menos de 14 años) van en boca de la madre,
padre o tutor. El correo, `CONTACTO_CONSENTIMIENTOS` (= `CONTACTO_DATOS` de
`lib/legal/titular.ts` de Nexo, lo vigila un test).

- **Términos:** «He leído y acepto los términos de uso y la política de privacidad de
  Entrenos.» (con los dos enlaces debajo de la casilla).
- **Salud:** «Acepto que mi entrenador trate mis datos de salud (lesiones y su evolución,
  dolor que se reporte, restricciones, peso, ciclo menstrual si lo activo, notas de salud,
  el esfuerzo y las sensaciones anotadas tras entrenar y el pulso de mis actividades cuando
  se use para valorar mi estado) para planificar y adaptar mis entrenos. Puedo retirarlo
  cuando quiera desde Ajustes › Privacidad o escribiendo a oficiososia@gmail.com; desde
  entonces no se usarán.»
- **IA:** «Permito que los asistentes de inteligencia artificial que usa mi entrenador (de
  OpenAI y Anthropic, con servidores en EE. UU.) lean también mis datos de salud (lesiones,
  dolor, restricciones, peso, ciclo menstrual, esfuerzo y sensaciones tras entrenar, y
  pulso) para ayudarle a preparar mis sesiones. No se usan para entrenar ningún modelo. Si
  no lo permito, la app funciona igual y el asistente no los verá. Lo puedo cambiar cuando
  quiera desde Ajustes › Privacidad.» ⚖️ («no se usan para entrenar» depende de los DPA de
  R-02.)

  **14-dic-2026 (la IA pasa a Claude):** el texto NO cambia y la versión tampoco. Sigue
  siendo verdad: el copiloto y los borradores los hace Anthropic, y OpenAI aún recibe el
  texto de las búsquedas del copiloto en la metodología (sin nombre, puede llevar algo de
  salud) y el dictado del entrenador. Por qué no hace falta volver a pedirlo y la
  versión preparada si se quiere quitar a OpenAI: [`cambio-encargado-ia-2026-12.md`](cambio-encargado-ia-2026-12.md).

## Historia: el de salud de antes (`salud-2026-10-24.1`)

> No nombraba la IA, era la única casilla y no se retiraba en la app (R-01). Se migra a la
> tabla con su fecha y versión (origen `alta`, texto NULL: el de esa versión en el
> historial de git de `lib/altas/cuestionario.ts`).

## Enviar entrenos a Garmin (nuevo)

Pantalla «Tus entrenos, a tu reloj»:
> Para que tus entrenos lleguen a tu reloj, Entrenos enviará a tu cuenta de Garmin
> Connect el nombre, la fecha, el deporte y los pasos con sus objetivos de cada
> sesión que te asigne tu entrenador. Garmin los tratará según su [política de
> privacidad de Garmin Connect](https://www.garmin.com/privacy/connect). Puedes
> dejar de enviarlos cuando quieras desde Ajustes.
>
> ☐ Acepto enviar mis entrenos a Garmin Connect.

## Datos de Garmin en la IA (nuevo; desmarcado por defecto)

Pantalla «¿Puede el asistente usar tus datos de Garmin?»:
> Tu entrenador usa un asistente de inteligencia artificial (Claude, de Anthropic) que le ayuda a
> preparar y revisar tus sesiones. Si lo permites, el asistente podrá leer un resumen
> de tus actividades de Garmin (duración, distancia, carga y pulso, potencia o ritmo
> medios). No se usan para entrenar ningún modelo. Si no lo permites, la conexión con
> Garmin funciona igual. Puedes cambiarlo cuando quieras desde Ajustes. Más detalle en
> la [política de privacidad](/privacidad).
>
> ☐ Permito que el asistente de IA use mis datos de Garmin.
