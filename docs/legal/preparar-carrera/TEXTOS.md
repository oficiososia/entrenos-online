# Preparar la carrera — textos legales

> **DEFINITIVOS desde el 4-dic-2026** (decisión del dueño: los valida contra la norma vigente, sin
> abogado; `VALIDACION-DATOS.md` §14 y §18). Las versiones con «borrador» siguen en la base como
> prueba de lo que aceptó cada uno y no se reescriben. Lo de abajo, hasta el 3-dic, es historia.

> **Borrador, 27-nov-2026. No es asesoramiento jurídico**: todos los textos los revisa el
> abogado antes de publicarse (⚖️ **AB-11**). Voz de la app: **tú**. Las llaves `{…}`
> salen de `entrenos-atleta/lib/legal/titular.ts` (`{RESPONSABLE}` =
> `RESPONSABLE_NOMBRE`, `{CONTACTO}` = `CONTACTO_DATOS`, `{TITULARES}` =
> `OPERADOR_NOMBRE`, `{MARCA}` = `OPERADOR_MARCA`); `{carrera}`, `{fecha}`, `{enlace…}`
> los pone el producto.
>
> **Un concepto, un sitio:** cuando se construya, los textos con casilla viven junto a
> los demás en `lib/consentimientos/textos.ts` (espejo en las dos apps), con **versión**:
> cambiar una coma es una versión nueva y se guarda el texto literal aceptado (RGPD
> art. 7.1). Versiones propuestas: `pc-condiciones-2026-11-27.1`,
> `pc-salud-2026-11-27.1` (solo versión B), `pc-comercial-2026-11-27.1`. Ojo: la tabla
> `consentimientos` actual cuelga de un **atleta**; la página pública necesita guardar la
> prueba **por petición**, sin ficha (decisión de diseño del producto,
> `CHECKLIST.md` A-06).
>
> **Revisión del 30-nov-2026 (formulario sin correo, decisión del dueño; validado en
> [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §12).** Ya no hay doble confirmación ni correo
> obligatorio: la persona se lleva en pantalla su **enlace personal**. Cambian §1.1, §1.2, §1.3,
> §2 (hoy no sale ningún correo), §2.4 y §6.1. La casilla comercial pasa a ser **«Avisos de
> Nexo»**, versión `pc-nexo-borrador-2026-11-30.1` (sustituye a `pc-comercial-2026-11-27.1`).
>
> **Revisión del 1-dic-2026 («mi hotel» encendido; [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md)
> §13).** Cambian §1.1 («Para qué», «Quién más los trata» y la pista del campo, §1.1 bis) y §6.
> La casilla de las condiciones pasa a `pc-condiciones-borrador-2026-12-01.1` **sin cambiar su
> texto** (la información básica que dice haber leído es otra). Política `privacidad-2026-12-01.1`
> y `terminos-2026-12-01.1` (se vuelve a pedir en Nexo).
>
> **Revisión del 2-dic-2026 («Generar y entregar al recibir», migración 52;
> [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §14).** Con el interruptor del entrenador encendido,
> §1.1 enseña la variante de «Para qué» y «Perfil» de abajo, la casilla de las condiciones va con
> **`pc-cond-auto-borrador-2026-12-02.1`** (mismo texto) y el enlace personal (§2.4) y el PDF dicen
> «Este plan se ha generado automáticamente y tu entrenador aún no lo ha revisado» en lugar de su
> firma. Política `privacidad-2026-12-02.1`; `terminos` no se vuelve a pedir.
>
> **Revisión del 3-dic-2026 (reparto comida a comida y bibliotecas de ideas de hidratos;
> [`VALIDACION-PLAN-COMIDAS.md`](VALIDACION-PLAN-COMIDAS.md) y [`VALIDACION-BIBLIOTECAS.md`](VALIDACION-BIBLIOTECAS.md)).**
> §4.6 nueva: lo que va junto a la tabla de la carga, con «ideas de tu entrenador», la línea de después de meta y
> la de firma (apagada). **Ninguna casilla nueva ni versión nueva de la política**: no hay datos nuevos.
>
> **Revisión del 3-dic-2026 (la primera capa, corta; decisión del dueño: la tabla entera afeaba el
> formulario; validado en [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §15).** A la vista, antes del
> botón, va la **capa corta** de §1.1 (responsable, para qué, IA y perfil, derechos y dónde está el
> resto); la tabla de siempre pasa **palabra por palabra** a su propia página,
> `/preparar/{entrenador}/privacidad`, que se abre en **otra pestaña** (el formulario no pierde nada).
> Las dos salen de `lib/consentimientos/textos.ts` (`informacionBasicaDelFormulario`,
> `informacionCompletaDelFormulario`; ESPEJO). La casilla de las condiciones sube a
> **`pc-condiciones-borrador-2026-12-03.1`** y su variante a **`pc-cond-auto-borrador-2026-12-03.1`**,
> **sin cambiar su texto**: lo que tuvo a la vista es otro. La política y `terminos`, no.
>
> **Revisión del 4-dic-2026 (textos definitivos; decisiones del dueño; [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md)
> §14 y §18).** (1) **Información por capas, art. 11 LOPDGDD; WP260 rev.01 §35-38**: la capa corta deja de
> ser un recuadro y pasa a **una línea** junto a la casilla («Responsable: {RESPONSABLE}. Para preparar tu
> plan. Tus derechos y todo lo demás, en [Información sobre tus datos ↗]»; `primeraCapaDelFormulario`);
> todo lo demás, en la completa. (2) **Ningún texto que ve el corredor habla de la revisión del
> entrenador**, ni para decir que la hay ni que no: ni la venta, ni la espera, ni las capas, ni la
> política, ni el cierre del plan (`lineaDeLaAutoria`: solo «Plan generado automáticamente a partir de
> tus respuestas; parte del texto lo redacta una IA sobre cifras calculadas con reglas.»). Sí se dice
> que lo hace una IA sobre reglas y cuándo llega. La firma en primera persona del entrenador solo sale
> cuando lo ha revisado de verdad. (3) Lo que recibe se llama **plan** («Pedir mi plan», «condiciones del
> plan»); el corredor ve un nombre, **Nexo**; {MARCA} solo en lo legal. (4) Versiones **definitivas**:
> `pc-condiciones-2026-12-04.1`, `pc-cond-auto-2026-12-04.1` (al momento), `pc-cond-auto-2026-12-04.2`
> (con retraso), `-c` si se ve el campo del correo, `pc-nexo-2026-12-04.1`; política
> `privacidad-2026-12-04.1` (`terminos` no se vuelve a pedir). La base no cambia: solo mira la forma
> `^[a-z0-9.-]{1,40}$` y el prefijo `pc-cond-auto-` (sin migración).
>
> Marcas: ⚖️ **AB-nn** · 🟧 **DU-nn** · **[VERIFICAR]**.

## 1. En el formulario (primera capa)

Fuentes: RGPD arts. 12.1, 13 y 7.2; **LOPDGDD art. 11** (información por capas: la
primera capa lleva como mínimo responsable, finalidad, derechos y, si hay perfiles, que
los hay); AEPD, *Guía para el cumplimiento del deber de informar* (modelo de tabla
básica); WP260 rev.01 §§ 35-38 (enfoque por capas).

### 1.1 Junto a la casilla de las condiciones: la primera capa, en una línea

*Desde el 4-dic (`VALIDACION-DATOS.md` §18; información por capas, art. 11 LOPDGDD; WP260 rev.01
§35-38). Letra pequeña, sin caja ni negritas. Igual con o sin la entrega automática. Texto:
`primeraCapaDelFormulario` de `lib/consentimientos/textos.ts`.*

> Responsable: {RESPONSABLE}. Para preparar tu plan. Tus derechos y todo lo demás, en
> [Información sobre tus datos ↗]({enlace a /preparar/{entrenador}/privacidad, en otra pestaña}).

*Hasta el 3-dic, un recuadro «Información básica sobre protección de datos» con cuatro filas
(responsable, para qué, IA y perfil, derechos) y, con la entrega automática, la frase «sin que él lo
haya revisado» en negrita. Retirados el 4-dic.*

#### La completa, en su propia página (`/preparar/{entrenador}/privacidad`)

*Texto: `informacionCompletaDelFormulario`; la página la pinta con las mismas circunstancias que el
formulario (el nombre del entrenador de la base, «mi hotel», la casilla del correo, su entrega
automática). Con su formulario apagado, 404. Versión del 4-dic: sin nada de la revisión.*

**Información sobre tus datos**

| | |
|---|---|
| **Responsable** | {RESPONSABLE}, entrenador. Contacto: {CONTACTO}. |
| **Para qué** | Preparar tu plan para la carrera que eliges y dártelo en tu enlace personal. Las cifras salen de reglas basadas en estudios publicados y parte del texto lo redacta una inteligencia artificial. {Con la entrega automática:} Si tienes 18 años o más, te llega en unos minutos. {Con retraso, en su lugar:} Si tienes 18 años o más, te llega a la hora que te decimos al pedirlo. Si dejas marcada la casilla, lo actualizamos 7 días antes con la previsión del tiempo. {Con «mi hotel»:} Si nos dices dónde duermes la noche antes, guardamos solo un punto aproximado (unos 100 m), nunca la dirección, para medir los trayectos a pie y ver qué tiendas tienes cerca. {Con el campo del correo:} Tu correo, solo si nos lo das para avisarte cuando esté listo: un único correo con tu enlace, y lo borramos al enviarlo. Solo con 18 años o más; no lo usamos para nada más. «Avisos de Nexo», solo si marcas su casilla. |
| **Por qué podemos** | Porque nos pides el plan (art. 6.1.b del RGPD). Avisos de Nexo: tu consentimiento (art. 6.1.a del RGPD y art. 21 de la LSSI), que puedes retirar cuando quieras. |
| **Quién más los trata** | Nadie los recibe para sus propios fines{Con «mi hotel»:, salvo el nombre o la dirección de tu alojamiento si lo escribes: ese texto, sin nada tuyo, se busca en OpenStreetMap (Nominatim, de la Fundación OpenStreetMap, en el Reino Unido, con decisión de adecuación de la UE), que lo trata con su propia política; nosotros no lo guardamos}. Los tratan por encargo del entrenador quienes mantienen la plataforma y sus proveedores (alojamiento, base de datos y la inteligencia artificial de Anthropic{Con el campo del correo:, y el envío de correo de Resend}), algunos en EE. UU. con las garantías del RGPD (cláusulas contractuales tipo). **La IA nunca recibe tu nombre{Con «mi hotel»:, tu correo ni dónde te alojas}{Sin él: ni tu correo}.** Los sitios del plan llevan un enlace a Google Maps. Solo se abre si lo pulsas: tu navegador va entonces a Google, que trata tus datos con su propia política. En el enlace solo va el sitio (público), nunca tu hotel ni datos de tu plan; el PDF no se conecta a Google por sí solo. |
| **Perfil** | Las cifras se adaptan a tu objetivo y a tu nivel. No se toma ninguna decisión automática que te afecte: es una pauta que sigues o no. |
| **Cuánto tiempo** | Hasta 30 días después de tu carrera, y nunca más de 12 meses. Avisos de Nexo: 12 meses o hasta que lo retires. {Con el campo del correo:} El correo del aviso: hasta enviarlo (o antes, si lo quitas desde tu enlace). |
| **Tus derechos** | Desde tu enlace personal: ver y descargar tus datos, borrarlos y retirar Avisos de Nexo. Para corregir, oponerte o limitar, escribe a {CONTACTO}. Puedes reclamar ante la Agencia Española de Protección de Datos (aepd.es). |
| **Más información** | [Política de privacidad › Preparar la carrera]({enlace a /privacidad#preparar-carrera}) |

**La versión de la casilla de las condiciones** sigue diciendo qué información se le enseñó
(`versionDeLaCasillaDeCondiciones`, un sitio): `pc-condiciones-2026-12-04.1` sin la entrega
automática; `pc-cond-auto-2026-12-04.1` con ella al momento; `pc-cond-auto-2026-12-04.2` con
retraso; y `-c` al final si la página enseñó el campo del correo (solo con Resend configurado;
`VALIDACION-DATOS.md` §16.2). La base solo entrega sola con una `pc-cond-auto-…`
(`private.informe_auto_motivo`). Las frases {Con «mi hotel»} van solo con
`HOTEL_EN_EL_FORMULARIO_PUBLICO` encendido (lo está desde el 1-dic; `VALIDACION-DATOS.md` §13.5).
Los enlaces a Google Maps (`ENLACES_A_GOOGLE_MAPS`) son informativos (§13.9).

*Las versiones de este apartado hasta el 3-dic (con «Ahora mismo {RESPONSABLE} tiene activada la
entrega automática… sin que él lo haya revisado») están en el historial de git.*

### 1.1 bis El campo «Dónde duermes la noche antes» (plegado, opcional; 1-dic; INTERACTIVO desde la tarde del 1-dic)

> **Nombre del alojamiento, calle y número (sin piso ni puerta) o enlace del mapa**
> [campo de texto] **[Buscar]**
> Se busca en OpenStreetMap desde nuestro servidor, sin nada tuyo; no guardo lo que escribas.

Con resultados: «He encontrado N sitios. Toca el tuyo:» (o «He encontrado esto. Tócalo si es el
tuyo:»), cada uno con su nombre corto y «a X m de la salida»; debajo, «¿No está? Prueba con la
calle y el número, o pega el enlace del mapa de tu reserva.» Al tocar uno, el mapa de la carrera
con el punto y: «● **Tu alojamiento**, a X m de la salida. Si no lo he puesto justo, toca el mapa
o arrastra el punto.» y «Guardo solo este punto, aproximado (unos 100 m), con el resto de tu
petición: ni el nombre ni la dirección. No va a la IA. **Quitarlo**».

La línea junto a «Buscar» es la información «justo a tiempo» (WP260 rev.01) del momento en que
sale el texto (`VALIDACION-DATOS.md` §13.8), además de la primera capa. Resumen del plegable:
«Mido el camino a la salida, andando y trotando, y qué supermercados tienes cerca.»

### 1.2 Las preguntas de control y las casillas (en este orden)

**Edad** (obligatoria, **sin opción marcada por defecto**):

> ¿Qué edad tienes?
> ◯ 18 años o más ◯ Entre 14 y 17 ◯ Menos de 14

- *Menos de 14* → no se envía nada y se muestra: «Con menos de 14 años no podemos
  preparar el plan desde aquí. Pídeselo a tu entrenador o habla con tu madre, padre o
  tutor.» (LOPDGDD art. 7.1; RGPD art. 8.)
- *Entre 14 y 17* → el formulario sigue, **sin** la casilla «Avisos de Nexo» (la base la
  rechaza aunque llegue; ⚖️ **AB-05**, cerrado en `VALIDACION-DATOS.md` §6 y §12.4).

**Casilla 1 — condiciones del plan** (obligatoria, **sin marcar**; 4-dic, `pc-condiciones-2026-12-04.1` o su variante `pc-cond-auto-…`). No es un
consentimiento: la base del informe es la petición (6.1.b); la casilla deja constancia de
que ha leído la información y el descargo.

> ☐ He leído la información sobre protección de datos y las condiciones del plan.
> Entiendo que el plan es una **pauta orientativa general, no consejo médico ni
> dietético**. [Leer las condiciones ↗]({enlace §5})

*Hasta el 3-dic: «…la información básica de protección de datos y las condiciones del informe.
Entiendo que el informe es…».*

**Casilla 1b — solo en la versión B. No se usa (`VALIDACION-PESO.md`, 30-nov):** el peso no
se pide ni se recibe; con su peso, la cuenta la hace su navegador (§4.5). Se queda escrita
solo por si un día el peso fuera al servidor. (🟧 **DU-01** cerrado; aparecería **solo** si
rellena el peso; obligatoria para usar el peso, no para pedir el informe). Consentimiento
explícito, RGPD art. 9.2.a; Directrices EDPB 05/2020 §§ 91-98:

> ☐ Doy mi consentimiento explícito para que se use **mi peso**, que es un dato de salud,
> **solo** para calcular los hidratos de los días previos de este informe. No se envía a
> la inteligencia artificial, mi entrenador no lo ve y se borra con el informe. Si no lo
> marco, el informe trae la tabla por kilos.

**Actualización D-7** (marcada por defecto, porque es parte del servicio pedido; se puede
quitar):

> ☑ Actualiza mi plan 7 días antes de la carrera, con la previsión del tiempo (lo verás
> en mi enlace personal).

*(Hasta el 30-nov decía «Mándame el informe actualizado…»: hoy no se manda nada por correo.)*

**Casilla (a) — aviso por correo** (opción del **servicio**, 6.1.b; no es un
consentimiento; sin marcar). **Hoy NO se muestra** (`VALIDACION-DATOS.md` §12.2: guardar un
correo para un aviso que no se manda incumple el art. 5.1.c). Se pinta solo cuando haya
enviador de correo, con este texto y el campo del correo debajo:

> ☐ Avísame por correo cuando esté listo. Uso mi correo solo para ese aviso, y se borra
> con mi petición.

*El texto que proponía el dueño para hoy («hoy ese aviso no se manda por correo… guardamos
tu correo para cuando se activen los avisos») no se valida: §12.2.*

**Casilla (b) — «Avisos de Nexo»** (comercial; opcional, **sin marcar**, en un bloque
**aparte** con su propio título y el mismo peso visual para marcar y no marcar; solo 18+;
versión `pc-nexo-2026-12-04.1` (antes `pc-nexo-borrador-2026-11-30.1`, mismo texto), tipo `comunicaciones_entrenador`; el texto literal
se guarda en `consentimientos` por petición). RGPD arts. 4.11, 7.2 y 7.4 y considerando 32;
LOPDGDD art. 6.3; LSSI arts. 21.1 y 22.1; TJUE C-673/17 *Planet49*; EDPB, Directrices 3/2022
sobre patrones de diseño engañosos. Con su campo de correo debajo, que solo aparece al marcarla:

> **Avisos de Nexo** (opcional)
>
> ☐ Sí, quiero que {RESPONSABLE} me avise por correo de Nexo, su app de entrenamiento, y
> de sus planes y plazas. Es aparte de mi plan: lo recibo igual aunque no marque esto.
> Puedo retirarlo cuando quiera desde mi enlace personal o con el enlace de baja de cada
> correo.

Texto de la retirada (se guarda igual): «Darme de baja de los avisos de Nexo».

**Regla que va con esta casilla** (`VALIDACION-DATOS.md` §12.3): el correo **no se verifica**
al pedir, así que **no se manda nada comercial** mientras `correo_verificado_at` sea NULL; el
primer correo que reciba será una petición de confirmación (§2.1). Sin verificar, el contacto
se borra con la petición. *Sustituye a la «Casilla 2 — comunicaciones comerciales»
(`pc-comercial-2026-11-27.1`, «¿Quieres saber de {RESPONSABLE}?»).*

### 1.3 El botón y lo que pasa después

- Botón: **«Pedir mi plan»** (4-dic; antes «Pedir mi informe»; nunca «Aceptar y suscribirme» ni
  nada que mezcle las dos cosas).
- **Dentro del navegador de una app** (Instagram, Facebook, TikTok, WhatsApp…), antes del botón, sin
  bloquear el envío: «Estás dentro de {app}: para no perder tu plan, ábrelo en {Safari|Chrome}.»
  **[Copiar enlace]** (iPhone) o **[Abrir en Chrome]** (Android).
- ~~Debajo: «Te enviaremos un correo para confirmar tu dirección…72 horas…»~~ Retirado el
  30-nov: ya no hay confirmación.
- **Pantalla de éxito** (la petición ya está en firme y la ve el entrenador):

> **Pedido. Tu plan está en marcha.** {entrenador} prepara tu plan con tus datos, para {carrera}.
> *(4-dic: antes «Tu entrenador lo prepara y lo revisa antes de dártelo»; ya no se habla de la revisión.)*
>
> Tu enlace personal: `{enlace}` **[Copiar enlace]**
>
> **Guárdalo: es tu acceso.** Con él ves cómo va, abres tu plan cuando esté listo y
> gestionas tus datos. No lo mandamos por correo y **no podemos recuperarlo**: solo
> guardamos una huella cifrada. Si lo pierdes, no sabremos cuál es tu petición, y se
> borrará sola 30 días después de la carrera.

- Si BotID lo toma por un robot: «No hemos podido enviar tu petición. Vuelve a intentarlo
  dentro de un rato o escribe a {CONTACTO}.» (Sin fingir que se envió.)

## 2. Correos del servicio (no comerciales)

> **30-nov: hoy no sale ningún correo.** El plan, la D-7 y los derechos están en el enlace
> personal (§1.3 y §2.4). §2.1 a §2.3 se quedan para cuando haya enviador (Resend), con los
> cambios que se dicen en cada uno.

Ninguno de estos correos puede llevar **ofertas, plazas ni novedades** del entrenador: si
las llevara, serían comunicaciones comerciales (LSSI anexo f) y necesitarían la casilla 2 (desde el 30-nov, «Avisos de Nexo»)
(⚖️ **AB-06**). Pie común a los cuatro:

> Te escribimos porque pediste un informe de carrera en {enlace a la página}.
> Gestiona tus datos (ver, descargar o borrar): {enlace personal}. Privacidad:
> {enlace a /privacidad#preparar-carrera}. Responsable: {RESPONSABLE} · {CONTACTO}.

### 2.1 Confirmación del correo (doble confirmación)

*Sustituido el 30-nov como confirmación del informe (ya no hay). Cuando haya enviador, la
confirmación sirve **solo** para verificar un contacto de «Avisos de Nexo» antes del primer
comercial (`VALIDACION-DATOS.md` §12.3), con este texto, una sola vez y sin nada promocional:*

> **Asunto:** Confirma que quieres los avisos de Nexo
>
> Alguien —esperamos que tú— pidió con esta dirección los avisos de Nexo de {RESPONSABLE}
> al preparar su plan para {carrera}. Si eres tú: **[Sí, quiero los avisos]**.
> Si no, no hagas nada: borraremos tu correo en 72 horas y no te volveremos a escribir.

*El texto de abajo es el del 27-nov, ya sin uso:*

> **Asunto:** Confirma tu correo para recibir tu informe de {carrera}
>
> Hola{, nombre}:
>
> Alguien —esperamos que tú— ha pedido un informe para **{carrera}** con esta dirección.
> Para prepararlo, confírmalo: **[Confirmar mi correo]**
>
> {Solo si marcó la casilla 2:} Al confirmar, también se activan los correos de
> {RESPONSABLE} que pediste. Si ya no los quieres: **[Confirmar solo el informe]**.
>
> Si no lo has pedido tú, no hagas nada: borraremos estos datos en 72 horas y no te
> volveremos a escribir.

### 2.2 Entrega del informe

*30-nov: la entrega es **en su enlace**. Cuando exista la casilla (a), el aviso es solo:
«**Asunto:** Tu plan para {carrera} está listo · Ábrelo con tu enlace personal.» **Sin** el
enlace personal ni nada del plan (si el correo fuera de otro, que no lo abra;
`VALIDACION-DATOS.md` §12.2). El texto de abajo es el del 27-nov, ya sin uso:*

> **Asunto:** Tu informe para {carrera}
>
> Tu informe para {carrera} está listo: **[Abrir mi informe]** (el enlace caduca el {fecha}; puedes pedir otro desde
> {enlace personal}).
>
> Recuerda: es una pauta orientativa general, no consejo médico ni dietético. Prueba en
> tus entrenos lo que vayas a tomar en carrera.
>
> {Si no quitó la D-7:} El {fecha D-7} te mandaremos la versión con la previsión del
> tiempo. ¿No la quieres? **[No mandarme la actualización]**

*El cuerpo no repite cifras del informe ni lleva el PDF adjunto (`CHECKLIST.md` H-05).*

### 2.2 bis «Ya está listo» (55, 3-dic; solo 18+ y solo con Resend configurado)

*El único correo que hoy puede salir, a quien marcó «Avísame por correo cuando esté listo: un solo
correo con mi enlace, y borras mi correo al enviarlo.» Uno, cuando el plan ya está en su enlace
(lo entregue el sistema a su hora o el entrenador), y el correo se borra. Servicio, no comercial
(LSSI anexo f). `correoDeAvisoListo` (`lib/preparacion-carrera/correo.ts`, ESPEJO).*

> **Asunto:** Tu plan está listo
>
> Tu plan para {carrera} ya está listo:
> {su enlace personal}
>
> Es tu enlace personal: guárdalo. Con él ves tu plan y tus datos, y puedes borrarlos cuando
> quieras.
>
> Te escribo porque me pediste que te avisara. Ya he borrado tu correo: no te escribiré más por esto.
>
> —
> {entrenador} · Privacidad: {/privacidad#preparar-carrera}

*Sin cifras del plan (H-05), sin ofertas (C-08), asunto sin la carrera. Lleva el enlace personal
a propósito (cambia §12.2(2): VALIDACION-DATOS §16.1, con sus condiciones).*

### 2.3 Actualización D-7

> **Asunto:** Tu informe de {carrera}, actualizado con el tiempo
>
> Hemos rehecho tu informe con la previsión para el día de la carrera: **[Abrir]**.
> {Si cambió algo de la organización:} Ha cambiado información de la carrera desde tu
> primer informe; compruébala en la web oficial.

*Aviso push en Nexo (actividad 13):* «Tu informe de {carrera} está actualizado con el
tiempo.» Sin cifras (auditoría R-11).

### 2.4 Página del enlace personal (derechos sin cuenta)

*Versión del 30-nov: es la pantalla de `/preparar/mis-datos/<secreto>`, el único sitio donde
la persona ve su petición. Sustituye a la del 27-nov (enlace que iba en cada correo).*

> **Tu plan para {carrera}**
>
> Estado: {Pendiente: tu entrenador lo está preparando · Listo · No se ha podido hacer:
> {motivo corto del entrenador}}.
> {Si está listo:} el plan, **[Imprimir o guardar en PDF]** y, con 18 o más, la calculadora
> del peso (§4.5).
>
> **Tus datos.** Lo que tenemos: la carrera, tus respuestas en tramos, tu tramo de edad, qué
> casillas marcaste y cuándo{, tu correo para el aviso}. {Si marcó Avisos de Nexo:} Tu correo
> para los avisos de Nexo se guarda **aparte**, sin tus respuestas.
> **[Descargar mis datos]** (fichero JSON) · **[Quitar la actualización de 7 días antes]** ·
> **[Darme de baja de los avisos de Nexo]** · **[Borrar todo]**
>
> Para corregir algo, oponerte o limitar el uso, escribe a {CONTACTO}. Te contestamos en un
> mes como máximo (art. 12.3 del RGPD). Este enlace no se puede recuperar: guárdalo.

**Con «Generar y entregar al recibir» (2-dic, migración 52).** Mientras se prepara solo (y los 10
minutos tras pedir): **«Estoy preparando tu plan…»**, con «Aparecerá aquí en unos minutos, sin que
{entrenador} lo haya revisado todavía.» (la página se vuelve a pedir sola cada 15 s). Ya listo, en vez
de «{entrenador} lo ha revisado el {fecha}», **«Este plan se ha generado automáticamente y tu
entrenador aún no lo ha revisado.»** (`TEXTO_SIN_REVISAR`), que el PDF repite en «Antes de usar» y
en el cierre, donde iba «Lo he revisado y aprobado yo…».

> **4-dic-2026 ([`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §14.6): sustituido.** En la espera,
> solo «Aparecerá aquí en unos minutos.» (con retraso: «Aparecerá aquí, en esta página. Para no
> perderlo:», y en «Cómo va», «Se prepara con tus respuestas y llega aquí a esa hora.»), sin
> mencionar la revisión. Ya listo, arriba solo **«Listo · Entregado el {fecha}.»** Nada de la IA ni
> de la revisión arriba del plan ni en «Antes de usar»: UNA línea en el cierre, donde iría la firma
> (`lineaDeLaAutoria`): **«Plan generado automáticamente a partir de tus respuestas; parte del texto
> lo redacta una IA sobre cifras calculadas con reglas. {entrenador} puede revisarlo y mandarte una
> versión nueva a esta misma página.»** `TEXTO_SIN_REVISAR` ya no existe.

> **4-dic-2026, decisión final del dueño ([`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §14): sustituye
> a la nota anterior y a lo que dice la revisión en esta página.** Ningún texto habla de la revisión.
> Recién pedida y hecha a mano: **«Pedido. Tu plan está en marcha.»** — «{entrenador} prepara tu plan
> con tus datos, para {carrera}. Aparecerá aquí, en esta página.»; en «Cómo va», «{entrenador} lo
> prepara» — «Prepara tu plan con tus respuestas, para tu carrera. Vuelve a esta página en unos días.»
> Lista: **«Listo · Entregado el {fecha}»** siempre (antes, «{entrenador} lo ha revisado el…»). La
> línea del cierre (`lineaDeLaAutoria`), sin revisar: **«Plan generado automáticamente a partir de tus
> respuestas; parte del texto lo redacta una IA sobre cifras calculadas con reglas.»**; la firma «Lo he
> revisado y aprobado yo» solo cuando lo ha revisado. **«Estoy preparando tu plan…»** lleva ahora
> «Aparecerá aquí en unos minutos. Para no perderlo:» y, ARRIBA, los mismos recordatorios que la espera
> con retraso (WhatsApp, «Recuérdamelo» a 10 minutos y, dentro de una app, «Ábrelo en Safari/Chrome»).
> Dentro de una app, la pista de «Guarda esta página» no habla de favoritos: «Estás dentro de {app}:
> mándate el enlace por WhatsApp o ábrelo en {Safari|Chrome} para no perderlo.» y «Guardar en PDF» pasa
> a «Para guardarlo en PDF, ábrelo en {Safari|Chrome}.» con su botón (`window.print()` no funciona ahí).

**Con la entrega CON RETRASO (55, 3-dic).** Mientras espera su hora, el título es **«Tu plan estará
listo hacia las {HH:MM}»** (u «el {día} hacia las {HH:MM}»; «Pedido.» delante si es recién pedida), con
«Aparecerá aquí, en esta página, sin que {entrenador} lo haya revisado todavía. Para no perderlo:» y
los recordatorios, que **no guardan nada**: **[Envíatelo por WhatsApp]** (`wa.me/?text=`, sin número:
«Mi plan para {carrera}: {enlace}») y **[Recuérdamelo]** (un .ics de 15 minutos a esa hora con el
enlace, hecho en el navegador). Dentro de Instagram, Facebook o TikTok, una línea más: **«Ábrelo en
Safari para no perderlo.» [Copiar enlace]** (iPhone) o **«Ábrelo en Chrome para no perderlo.» [Abrir
en Chrome]** (Android). En «Cómo va», el paso 2: «Listo hacia las {HH:MM}» — «Se prepara con tus
respuestas y llega aquí a esa hora, sin revisar. {entrenador} puede revisarlo antes o después.» Con
el aviso por correo pedido: «Te aviso en {a•••@dominio} cuando esté listo. **[Quitar]**» (hecho:
«Hecho: no te avisaré por correo y he borrado tu correo.»), y en «Guarda esta página», en vez de «No
te la mandamos por correo…», «Te la mandamos una vez por correo cuando esté listo y borramos tu
correo. Aparte de eso no podemos recuperarla…». A su hora la página se vuelve a pedir sola.

«Borrar todo» pide confirmación; borra la petición, el plan y el contacto de Avisos de Nexo
(si no estaba verificado, se borra sin más; si lo estaba, la huella del correo pasa a la lista
de exclusión), y deja solo la prueba bloqueada de lo aceptado (`REGISTRO.md` actividad 12). Ni
el JSON ni la pantalla muestran el relleno `@sin-correo.invalid`: dicen «sin correo».

## 3. Comunicaciones comerciales (LSSI arts. 20, 21 y 22)

### 3.1 En cada correo comercial

- **Remitente reconocible** (LSSI art. 20.1): nombre «{RESPONSABLE}» y una dirección del
  dominio que se elija (🟧 **DU-03**).
- **Identificable como comunicación comercial** (art. 20.1): asunto honesto, sin
  aparentar ser un correo del informe. La antigua obligación de poner «publi» al
  principio del asunto se suprimió (Ley 56/2007) **[VERIFICAR con el abogado]**.
- **Pie obligatorio** (art. 21.2 párrafo 2 y art. 22.1: procedimiento sencillo y
  gratuito en cada comunicación, con una dirección electrónica válida):

> Recibes este correo porque pediste a {RESPONSABLE} información sobre sus servicios
> cuando solicitaste tu informe de {carrera} el {fecha}. **[Darme de baja]** (un toque,
> sin contraseña) · o escribe «baja» a {CONTACTO}.
> {RESPONSABLE} · {CONTACTO} · [Privacidad]({enlace}) · [Aviso legal]({enlace})

- Cabeceras `List-Unsubscribe` y `List-Unsubscribe-Post` (baja en un clic, RFC 8058),
  que además exigen Gmail y Yahoo a quien envía en volumen **[VERIFICAR umbral]**.

### 3.2 Página de baja (sin pedir nada más)

> **Hecho: ya no recibirás correos comerciales de {RESPONSABLE}.**
> Si tienes un informe pendiente, ese sigue llegando. ¿Te has equivocado?
> **[Volver a apuntarme]** (te pediremos confirmarlo por correo).

Prohibido: pedir el motivo como condición, pedir iniciar sesión, «baja en 10 días».

### 3.3 Lo que el entrenador no puede hacer con la lista

- escribir a quien no marcó «Avisos de Nexo» o a un correo **sin verificar**
  (`correo_verificado_at` NULL: solo la confirmación de §2.1, una vez);
- usar la lista para vender la plataforma a otros entrenadores (eso sería de los titulares,
  con otro consentimiento; `VALIDACION-DATOS.md` §12.3);
- escribir a menores de 18;
- usar el nivel, el objetivo, el peso o cualquier respuesta del informe para elegir a
  quién escribir o qué decirle;
- ceder o vender la lista, o importarla a otra herramienta sin DPA;
- recomendar productos de marca con declaraciones de salud (Reglamento (CE)
  1924/2006) ⚖️.

## 4. Descargo médico y de contenido

Base: brief `docs/investigacion/hidratacion-y-calor-evidencia.md` §10 (qué no decir
nunca, y la regla de dirección: «ante la duda, la app no empuja a beber más») y §3.6-3.7.
⚖️ **AB-04**: si una pauta personalizada de hidratos e hidratación invade funciones
reservadas a los dietistas-nutricionistas (Ley 44/2003, art. 7.2.g **[VERIFICAR
literal]**; intrusismo, Código Penal art. 403). El descargo **ayuda pero no lo resuelve
solo**: lo resuelve que la pauta sea general, citada y sin tratar patologías.

### 4.1 Corto (formulario, correos, pie de cada página del PDF)

> Pauta orientativa general, basada en consensos científicos publicados. **No es consejo
> médico, dietético ni sanitario** y no sustituye a tu médico ni a un dietista-nutricionista.

### 4.2 Portada del PDF (recuadro, antes de cualquier cifra)

> **Antes de usar este informe**
>
> - Es una **pauta orientativa general** para la carrera que elegiste, preparada a partir
>   de consensos científicos publicados (citados al final) y de lo que nos dijiste.
>   **No es consejo médico, dietético ni sanitario**, no es un diagnóstico y no sustituye
>   a tu médico ni a un dietista-nutricionista.
> - **Consulta antes con un profesional sanitario** si tienes una enfermedad del corazón,
>   del riñón, diabetes o tensión alta; si estás embarazada; si tomas medicación (en
>   especial diuréticos o antiinflamatorios); si tienes o has tenido un trastorno de la
>   conducta alimentaria; si alguna vez sufriste un golpe de calor o una hiponatremia; o
>   si tienes alergias o intolerancias (revisa los ingredientes de lo que tomes).
> - **No pruebes nada nuevo el día de la carrera.** Ensaya en tus entrenos lo que vayas a
>   comer y beber.
> - Los datos de la carrera (recorrido, avituallamientos, horarios, cortes y reglas) son
>   de fuentes públicas a fecha de {fecha fuente}. **Manda siempre el reglamento oficial**
>   de la organización: {enlace}. Este informe no está hecho ni avalado por la
>   organización.
> - Parte del texto lo ha redactado una **inteligencia artificial** a partir de cifras
>   calculadas con reglas. Puede contener errores: si algo no te cuadra, no lo sigas y
>   pregunta.

**4-dic-2026 ([`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §14.6).** El último punto queda en
«Puede contener errores: si algo no te cuadra, no lo sigas y pregunta.». Lo de la IA pasa al cierre
del informe, en una línea donde iría la firma (`lineaDeLaAutoria`): «Parte del texto lo redacta una
IA sobre cifras calculadas con reglas.» (sin revisar, la línea entera de §2.4).

### 4.3 Junto a la hidratación (siempre, en el apartado de bebida)

> - Las cifras son **bandas**, no una cantidad exacta para ti: la gente suda muy distinto.
> - **Bebe según la sed** dentro de esa banda. **No bebas por beber** ni intentes reponer
>   todo lo que sudas: beber de más no te protege del calor y puede ser peligroso
>   (hiponatremia).
> - **Si ganas peso durante la carrera, estás bebiendo de más.**
> - Dolor de cabeza fuerte, náuseas o vómitos, confusión o hinchazón de manos: **para y
>   pide ayuda a la asistencia médica de la carrera.**
> - Con calor, sigue las indicaciones y banderas de la organización.

{Si la carrera dura menos de unos 60 minutos: no se da banda de bebida (brief §10(e).1);
en su lugar: «En una prueba de esta duración no hace falta un plan de bebida: bebe si
tienes sed.»}

### 4.4 Frases prohibidas en todo el informe (las vigila el validador, `CHECKLIST.md` H-03)

Las del brief §10(c), entre ellas: un L/h personalizado; mg de sodio por hora
personalizados; «bebe todo lo que puedas» o «adelántate a la sed»; «el sodio te protege
de la hiponatremia»; «los electrolitos previenen los calambres»; «hidratarse previene el
golpe de calor»; un «% de deshidratación»; cualquier mención a **perder peso**, déficit
calórico o restringir comida.

### 4.5 Junto a la calculadora del peso (Nexo y enlace personal; `VALIDACION-PESO.md`)

Encima del campo «Tu peso (kg)», fijo y **sin casilla** (no hay nada que demostrar: el peso no
nos llega; art. 13 por prudencia). Solo a mayores de edad (`adulto === true` o «18 o más»).
Vive en `TEXTOS_DE_LA_CALCULADORA` (`lib/preparacion-carrera/informe.ts`, un sitio):

> **Tu peso no sale de este dispositivo.** La cuenta se hace aquí, con la regla general por
> kilo que aprobó tu entrenador; no se envía, no se guarda y nadie lo ve.

Debajo de la cifra (desde pc-reglas-1.4, la **tabla entera** de su carga comida a comida y el
desayuno del día D, escalada en su navegador), con la regla y su fuente («Regla general por kilo de
tu entrenador: carga, 8–9 g por kilo y día (…); desayuno del día de la carrera, 2–2,5 g por kilo
(…).»), la derivación de `VALIDACION-PLAN-COMIDAS` C12. La misma línea va bajo la **tabla general
por kilos** del A4 (50 · 60 · 70 · 80 · 90 kg; un día de carga y el desayuno):

> Es un reparto orientativo para una persona sana. Si tienes diabetes, una enfermedad digestiva o
> renal, una alergia o intolerancia a algún alimento, o un trastorno de la conducta alimentaria, no
> lo sigas sin hablarlo antes con tu médico o con un dietista-nutricionista.

Solo la carga (R3) y el desayuno del día D (R4); **nunca** sodio, bebida ni cafeína por kilo; ni
kcal, ni peso objetivo, ni «dieta» o «plan nutricional».

### 4.6 Las ideas de tu entrenador: bibliotecas y después de meta (3-dic; `VALIDACION-BIBLIOTECAS.md`)

**Añade a §4.7**, que tiene las líneas fijas del reparto, su derivación (C12) y la atribución de USDA: aquí solo
lo que cambia cuando los ejemplos salen de una biblioteca del entrenador. Solo a mayores de edad
(`REPARTO_SOLO_ADULTOS`); con 14-17 o sin constar adulto, nada de esta sección. La IA no redacta ninguna línea (C6).

**Qué es y qué no es** (LCD 5.1.a y 7.1). Con una biblioteca asignada, la línea de información de §4.7 gana una
frase, la del medio (un sitio: la misma constante, no una segunda línea):

> El reparto de la carga es una guía orientativa con reglas generales que aprueba tu entrenador, a partir de tu
> hora de salida y de lo que nos contaste de tus entrenos. **Los ejemplos son ideas de tu entrenador.** No es una
> consulta de nutrición.

**Atribución** (CB14): la de §4.7, también en la pantalla de la biblioteca del entrenador. Siempre «gramos
aproximados; manda la etiqueta».

{Solo si el equipo decide citar a Pablo (cotitular; los nombres son trabajo del propio equipo (Pablo, cotitular), sin licencia aparte), al pie:
«Nombres en español de los alimentos: {como se acuerde}». **Nunca** con «nutricionista», «dietista» ni
«experto en nutrición». Si no se decide, no se cita a nadie.}

**Después de meta** (R13; texto fijado por A7, 3-dic, tras `docs/investigacion/despues-de-meta-evidencia.md`;
lo pinta `seccionDespuesDeMeta` en `informe.ts`; «primera hora» y «8» salen de `R13.ventana_min` y
`R13.horas_recarga_rapida`; las ideas, solo el nombre del alimento, sin cantidades):

> En la primera hora después de meta, come algo con hidratos y bebe según la sed. Si vuelves a entrenar o a
> competir en menos de 8 horas, que no se te pase; si no, con tus comidas de siempre basta.
> Te dejo dos ideas: {idea 1}; o {idea 2}.

Sin proteína, sin cifras por kilo, sin litros ni «repón el 150 %», sin «recuperación muscular», «previene» ni
«evita» (CB12; C13).

**«Combina tus ideas»** (Nexo, encima del componente; CB10, CB11):

> Lo que elijas aquí no sale de este dispositivo: no se envía ni se guarda.

Si la suma pasa del rango, solo el número («{suma} g; la fila pide {rango} g»), sin «come menos» ni «te sobra».

**La firma de un dietista-nutricionista** (solo con `nutricion_firma_dn_activa = 1` y DU-18 cerrado; hoy **no
sale**):

> Ideas revisadas por {nombre}, dietista-nutricionista colegiado/a n.º {número} ({colegio}), el {fecha}. Son ideas
> generales, no una consulta.

**Palabras** (C9, CB9). **Sí:** «ideas de tu entrenador», «ejemplos», «carga de hidratos», «reparto orientativo».
**Nunca** ante el atleta: «tu dieta», «tu menú», «plan nutricional», «pauta dietética», «consulta», «tu
biblioteca», «nutricionista» (salvo en la derivación y en la línea de firma). En la promoción del servicio,
ninguna promesa de rendimiento con estas ideas ni la firma como reclamo (RD 1907/1996 arts. 4.8, 4.9 y 4.12).

### 4.7 La carga comida a comida (pc-reglas-1.4; `VALIDACION-PLAN-COMIDAS.md`)

Las líneas fijas de la sección «Tu carga de hidratos, comida a comida» viven en
`TEXTOS_DE_LA_CARGA` (`lib/preparacion-carrera/informe.ts`, un sitio; las pinta el código, nunca la
IA): ejemplos (C3), «Come más, no cambies solo unos alimentos por otros» (C2), poca fibra para todos,
«bébelo», la báscula **sin kilos** (no a menores), «nada nuevo» y la derivación de C12, también en el
A4. Las raciones citan «U.S. Department of Agriculture, Agricultural Research Service. FoodData
Central» (C14). En la información del informe:

> El reparto de la carga es una guía orientativa con reglas generales que aprueba tu entrenador, a
> partir de tu hora de salida y de lo que nos contaste de tus entrenos. No es una consulta de
> nutrición.

En el chat, «ajústame la comida a lo que comí» o la alimentación del día a día no se contestan
(C5, `preguntaDeLoQueCome` de Nexo): «Eso háblalo con tu entrenador; para tu alimentación del día a
día, con un dietista-nutricionista».

## 5. Condiciones del plan (enlazadas desde la casilla 1)

*4-dic: «plan», no «informe»; lo que recibe es una página, que puede guardar en PDF; un nombre de
cara al corredor (Nexo) y {MARCA} solo como dato legal (`entrenos-atleta/app/preparar/condiciones`).*

> **Condiciones del plan de carrera**
>
> 1. **Qué es.** Un plan gratuito para una carrera, preparado por {RESPONSABLE} con Nexo, en
>    tu página personal (y en PDF, si lo guardas). No hay que pagar ni crear cuenta.
> 2. **Qué no es.** Una pauta orientativa general: no es consejo médico, dietético ni
>    sanitario, ni un plan de entrenamiento individual (lee el aviso «Antes de usar» del
>    principio del plan).
> 3. **Quién mantiene Nexo.** {TITULARES} ({MARCA}), por encargo del entrenador.
> 4. **Datos de la carrera.** Salen de fuentes públicas a la fecha que indica el plan.
>    Pueden cambiar: manda el reglamento oficial. Los nombres de las carreras y de sus
>    organizaciones son de sus titulares y se usan solo para identificarlas; el plan
>    no está hecho ni avalado por ellas.
> 5. **Inteligencia artificial.** Parte del texto lo redacta una IA a partir de cifras
>    calculadas con reglas; las cifras no las decide la IA.
> 6. **Responsabilidad.** Se prepara con cuidado, pero no se garantiza que sea exacto ni
>    que sirva para tu caso. Nada de esto limita la responsabilidad por dolo o culpa
>    grave ni tus derechos como consumidor (⚖️ TRLGDCU arts. 82-86 **[VERIFICAR si
>    aplican a un servicio gratuito]**).
> 7. **Uso.** Es para tu uso personal. No lo vendas ni lo publiques como tuyo.
> 8. **Ley.** Ley española; si eres consumidor, los juzgados de tu domicilio.

## 6. Añadidos a la política de privacidad (segunda capa)

En `entrenos-atleta/app/privacidad/page.tsx` (el único texto de privacidad del producto).
Hay que **subir `VERSION_PRIVACIDAD` y la fecha** y avisar en la app (política §14).

### 6.1 Apartado nuevo «Preparar la carrera» (antes de «Cambios en esta política»)

Insertarlo como nuevo punto 14 y pasar «Cambios» al 15 **[VERIFICAR referencias
internas a «punto 14»]**. Ancla `#preparar-carrera`.

> **14. Preparar la carrera (página pública y Nexo)**
>
> **Si pides un informe desde la página pública** (sin cuenta, seas o no atleta de
> {RESPONSABLE}):
>
> - *Responsable:* {RESPONSABLE}. Los titulares de la plataforma lo tratan por su
>   encargo (punto 1).
> *(30-nov: sin doble confirmación ni correo obligatorio; `VALIDACION-DATOS.md` §12.)*
>
> - *Qué datos:* la carrera; tu objetivo; tu nivel de entrenamiento reciente y los
>   hidratos que ya tomas en entrenos, en tramos; y qué edad tienes en tramos (18 o más,
>   14-17). Tu correo **solo** si marcas una casilla que lo necesita {(el aviso de que está
>   listo, cuando exista) o} Avisos de Nexo. No te pedimos tu nombre. No te pedimos fecha de nacimiento, sexo,
>   teléfono, dirección ni nada sobre enfermedades o medicación. **No recibimos tu
>   peso.** Si lo escribes en la calculadora del informe, la cuenta se hace en tu
>   dispositivo y no se envía ni se guarda. {La «Versión B» del peso no se usa:
>   `VALIDACION-PESO.md`.}
> - *Para qué y por qué:* preparar tu plan, que tu entrenador lo revise y dártelo en tu
>   **enlace personal** y, salvo que lo quites, actualizarlo 7 días antes con la previsión
>   del tiempo. Es lo que pides (art. 6.1.b del RGPD). Al pedirlo, la petición llega a tu
>   entrenador sin más pasos: no hace falta confirmar nada.
> - *Dónde te alojas (opcional; 1-dic, texto publicado en `privacidad-2026-12-01.1` §14):* si
>   nos dices dónde duermes la noche antes, guardamos **solo un punto aproximado (unos 100 m),
>   nunca la dirección ni el nombre del alojamiento**, para medir los trayectos a pie hasta la
>   salida, la consigna y la meta y ver qué supermercados y farmacias tienes cerca. Si escribes
>   un nombre o una dirección, se busca en el buscador de OpenStreetMap (**Nominatim**, de la
>   Fundación OpenStreetMap) desde nuestro servidor, sin nada tuyo, y lo escrito **no se
>   guarda**; escribe el nombre o la calle y el número, sin piso ni puerta. A OpenStreetMap,
>   para las calles y las tiendas, solo va una zona de más de 2 km de lado. El punto **no va a
>   la IA**, lo ve tu entrenador y **se borra con el informe** (art. 6.1.b del RGPD).
> - *Cómo se calcula:* las cifras (hidratos por hora, bandas de bebida, ritmos y plan de
>   los días previos) salen de **reglas** basadas en consensos científicos publicados.
>   Se adaptan a tu objetivo y tu nivel, lo que el RGPD llama elaborar un perfil, pero
>   **no se toma ninguna decisión automática** que te afecte jurídicamente o de forma
>   parecida: es una recomendación que tú sigues o no.
> - *La inteligencia artificial:* Anthropic (EE. UU.), con su modelo Claude, redacta el texto alrededor de esas
>   cifras. **Solo recibe** la carrera, tus tramos de objetivo y nivel y las cifras ya
>   calculadas; **nunca** tu nombre, tu correo{, tu peso} ni nada que te identifique, y
>   no lo usa para entrenar sus modelos **[VERIFICAR con las condiciones de Anthropic, CHECKLIST DU-14]** (punto 6).
> - *Avisos de Nexo:* solo si marcas su casilla (18 o más), {RESPONSABLE} te avisará por
>   correo de Nexo, su app de entrenamiento, y de sus planes y plazas. Para eso guarda
>   **solo** tu correo y la carrera, aparte y sin lo que respondiste para el plan. **No te
>   mandará nada** hasta que confirmes que el correo es tuyo: el primer correo que recibas
>   será para confirmarlo, y si no lo confirmas en 72 horas lo borramos. Lo retiras desde tu
>   enlace personal o con el enlace de baja de cada correo, y se aplica al momento. Base: tu
>   consentimiento (art. 6.1.a del RGPD y art. 21 de la LSSI).
> - *Cuánto tiempo:* tu petición, tu plan y tus respuestas, hasta 30 días después de la
>   carrera y nunca más de 12 meses. Avisos de Nexo, 12 meses desde que lo aceptaste o
>   hasta que lo retires; si aún no habías confirmado tu correo, se borra con tu petición.
>   Si te das de baja, guardamos una huella cifrada de tu correo (no el correo) para no
>   volver a escribirte. La prueba de lo que aceptaste y cuándo se guarda bloqueada 3
>   años (punto 9).
> - *Tus derechos:* con tu **enlace personal** puedes ver y descargar tus datos, borrarlos,
>   quitar la actualización y retirar Avisos de Nexo; para lo demás, {CONTACTO} (punto 10).
>   Como no tienes cuenta, el enlace es tu llave: solo guardamos una huella, así que si lo
>   pierdes no podemos saber cuál es tu petición (art. 11.2 del RGPD) y se borra sola.
> - *Menores:* con menos de 14 años no se puede pedir desde la página y no se guarda nada.
>   Entre 14 y 17, sí el plan, no Avisos de Nexo.
> - *Proveedores:* los del punto 6 y {protección contra bots} para frenar robots en el
>   formulario. Hoy **no** hay proveedor de correo; cuando lo haya, se añade aquí con su
>   garantía y te lo avisamos antes.
>
> **Si eres atleta de Nexo**, tu entrenador puede prepararte el mismo informe para tus
> carreras con los datos de tu ficha, como parte de tu entrenamiento (punto 2). La
> inteligencia artificial tampoco recibe tu nombre ni tus datos de salud para esto,
> aunque hayas dado el consentimiento de IA. El aviso de la actualización te llega por
> la app. **No** se usa para enviarte publicidad.

### 6.2 Cambios en otros puntos

- **Introducción**, añadir al final: «Si has pedido un informe de carrera desde la
  página pública sin ser atleta, lo que te aplica está en el punto 14.»
- **§1**, la frase «Entrenos no se comercializa: es gratuito y sin ánimo de lucro, nadie
  paga por usarlo y tus datos no se usan para ganar dinero» **deja de ser cierta** si el
  entrenador capta clientes con la página. Propuesta ⚖️ **AB-02**: «Nexo y Entrenos son
  gratuitos para los atletas. Los datos de los atletas de Nexo no se usan para
  publicidad. Tu entrenador solo envía información de sus servicios a quien se lo pide
  expresamente desde la página pública (punto 14).»
- **§5 (IA)**, añadir: «Para el informe de carrera, la IA solo redacta el texto alrededor
  de cifras calculadas con reglas y no recibe tu nombre ni tus datos de salud (punto
  14).»
- **§6 (proveedores)**, añadir el proveedor de correo y el de protección contra bots,
  cuando se elijan, con país y garantía. **1-dic, hecho:** **Nominatim** (Fundación
  OpenStreetMap, Reino Unido): recibe desde nuestros servidores el texto del alojamiento,
  nunca quién eres, y lo trata con su propia política (registros en el Reino Unido y los
  Países Bajos; puede analizar las búsquedas para completar el mapa). La garantía es la
  adecuación del Reino Unido, que ya nombra la frase general del §6.
- **§9 (plazos)**, añadir una línea: «El informe de carrera y lo que pediste para él:
  como se cuenta en el punto 14.»
- **§12 (cookies)**, si la protección contra bots guarda algo en el dispositivo, añadirlo
  a la lista como **técnico de seguridad** (exento, LSSI art. 22.2; AEPD, *Guía sobre el
  uso de las cookies*, 2023) **[VERIFICAR qué guarda el proveedor elegido]**. Si se
  añadiera analítica o píxeles de publicidad en la página, **hace falta banner**: no
  añadirlos.

### 6.3 Aviso legal

Si el abogado confirma que la página es **actividad económica** del entrenador (⚖️
**AB-02**: LSSI art. 10 y anexo a, que incluye servicios no remunerados por el
destinatario), el aviso legal (`/aviso-legal`) debe identificar también a
**{RESPONSABLE}** como prestador: nombre, NIF, domicilio, correo y, si su profesión
está regulada en su comunidad autónoma (leyes autonómicas de profesiones del deporte),
la titulación y el colegio o registro (art. 10.1.d) **[VERIFICAR]**. 🟧 **DU-08**.

## 7. Nexo (atletas con ficha)

- **En la pantalla de la carrera**: «Preparar mi informe» con el descargo corto (§4.1) y
  un enlace al punto 14 de la política. Sin casilla comercial.
- **No se usa (`VALIDACION-PESO.md`, 30-nov):** DU-10 = no, mientras la calculadora en el
  dispositivo (§4.5); `VERSIONES.salud` no cambia y no se vuelve a pedir a nadie. El texto
  de abajo se queda solo por si un día el peso fuera al servidor.
- **Si el dueño decidiera usar el peso** (🟧 **DU-10**), versión nueva del consentimiento de
  salud, `salud-AAAA-MM-DD.1` (se vuelve a pedir a todos al entrar):

> Acepto que mi entrenador trate mis datos de salud (lesiones y su evolución, dolor que
> se reporte, restricciones, peso, ciclo menstrual si lo activo, notas de salud, el
> esfuerzo y las sensaciones anotadas tras entrenar y el pulso de mis actividades cuando
> se use para valorar mi estado) para planificar y adaptar mis entrenos **y preparar mis
> carreras, incluida la comida y la bebida**. Puedo retirarlo cuando quiera desde Ajustes
> › Privacidad o escribiendo a {CONTACTO}; desde entonces no se usarán.

  y la misma ampliación en la versión con tutor. Mientras no, el informe de Nexo usa
  la tabla general por kilos y la calculadora local, como el público.
