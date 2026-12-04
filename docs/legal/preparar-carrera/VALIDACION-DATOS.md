# Preparar la carrera: validación legal sin abogado, bloque de DATOS (29-nov-2026)

> **Decisión del dueño (29-nov):** no hay abogado. Cada punto abierto se cierra aquí leyendo la norma **vigente** en su fuente primaria. Si la norma no lo zanja, se elige la opción **más conservadora** y se apunta el riesgo que queda. Este documento **sustituye**, para los puntos de abajo, al «⚖️ abogado» de [`CHECKLIST.md`](CHECKLIST.md) §0 y [`AUDITORIA-2026-11.md`](AUDITORIA-2026-11.md) §7. No se ha tocado código (otros agentes lo están editando): §11 lista los cambios, fichero a fichero. Hay una sola cita literal por fuente; el resto es paráfrasis.

## Fuentes leídas hoy (versión y fecha)

| Fuente | Versión | Cómo |
|---|---|---|
| RGPD, Reglamento (UE) 2016/679 | DO L 119, 4-5-2016, con su corrección (DO L 127, 23-5-2018). **Sin reformas en vigor**: la parte RGPD del «ómnibus digital» (COM(2025) 837, 2025/0360(COD)) sigue en trílogo (posición del Consejo, oct-2026) | texto conocido; estado, en el Observatorio Legislativo del PE y en IAPP |
| LOPDGDD, LO 3/2018 (BOE-A-2018-16673) | consolidada, **última actualización 27-12-2025** | BOE, leído: arts. 7, 9, 11, 33, 72-74 |
| LSSI, Ley 34/2002 (BOE-A-2002-13758) | consolidada, **última actualización 23-01-2025** | BOE, leído: arts. 21, 22.2, anexo a) y f) |
| Reglamento de IA (UE) 2024/1689, cambiado por el **Reglamento (UE) 2026/1744** («ómnibus de IA», de 8-7-2026; DO 24-7-2026; en vigor desde el 27-7-2026) | EUR-Lex **no respondió al agente**: las fechas del 2026/1744 salen de fuentes secundarias concordantes (nicfab.eu y otras). **[VERIFICAR en el DO: ELI `reg/2026/1744`]** | arts. 3.3, 4, 6, 50 y anexo III, del texto de 2024 |
| GT29, *Annex: health data in apps and devices* | 5-2-2015 | PDF de la Comisión, leído |
| AEPD, nota técnica sobre apps de actividad física, bienestar y salud | 17-9-2019 | PDF leído: no fija ningún criterio de «dato de salud» |
| CEPD: Directrices 07/2020 (responsable/encargado, v2.0, 7-7-2021) · WP251 rev.01 (art. 22) · WP260 rev.01 (transparencia) · Recomendaciones 01/2020 v2.0 (transferencias) · Directrices 2/2023 (art. 5.3 ePrivacy, v2, 7-10-2024) | las indicadas | de memoria, sin releer hoy |
| TJUE: C-184/20 *OT* (1-8-2022) · C-21/23 *Lindenapotheke* (4-10-2024) · C-634/21 *SCHUFA* (7-12-2023) · TG T-553/23 *Latombe* (3-9-2025; **recurrido**: C-703/25 P, pendiente) | — | sentencias conocidas; la casación, en el DO C/2025/6610 |
| Anthropic: Condiciones comerciales | **17-6-2025** | leídas: §B (no entrena), §C (DPA), D.3; con clientes del EEE contrata **Anthropic Ireland, Limited** |
| Anthropic: DPA | **24-2-2025** | leído: cláusulas tipo 2021/914, **módulos 2 y 3**; **no** cita el Marco de Privacidad (DPF) |
| Anthropic: Política de uso | **12-11-2026** | leída: menores (pautas aparte) y «recomendaciones de alto riesgo» (el bienestar general queda fuera) |
| Lista del DPF | — | **no accesible** al agente. Una fuente secundaria (sonomos.ai, 18-11-2026) dice que ni Anthropic ni OpenAI figuran. **[VERIFICAR en dataprivacyframework.gov/list]** |

## 0. Los veredictos, en una tabla

| Punto | Veredicto | Lo conservador que se elige |
|---|---|---|
| **AB-13** art. 22 y la D-7 | **No aplica el art. 22**: no es una decisión con efectos jurídicos ni parecidos | La D-7 sale sola **sin llamar a la IA**: reutiliza el texto aprobado. Por defecto, `revisar` |
| **AB-14** externos | **6.1.b**, solo a petición de la persona; información del **art. 13**, no del 14 | Aviso al pedírselo, más el aviso **dentro del PDF**. Nada de menores de 14. Purga ya cubierta |
| **AB-16** papeles | Entrenador = **responsable**; titulares = **encargados**; Anthropic, Supabase y Vercel = subencargados; Resend lo será **cuando se active** (hoy no recibe nada, §12.7). **Sin corresponsabilidad** | Contrato art. 28 aceptado al darse de alta (§3.3) y prohibido el uso propio |
| **AB-18** EE. UU. | **Cláusulas tipo** (módulo 3), no DPF | Nombrar a Anthropic Ireland y a Anthropic, PBC; la garantía y cómo pedir copia, en la política |
| **Art. 9 / AB-03** | Tramos, cafeína y productos: **no son salud**. Peso: **sí** (se queda apagado). Chat: salud posible | Puerta de salud: **no guardar el texto**; filtro dietético en el nombre libre |
| **Menores** | 14 = edad del consentimiento (LOPDGDD 7); el informe va por 6.1.b | **Sin chat con IA por debajo de 18**; externos ≥ 14; comerciales ≥ 18 |
| **RIA / AB-09** | **Riesgo limitado**. Sin alto riesgo (anexo III) | Aviso **antes** de la primera pregunta, marca legible por máquina (50.2) y alfabetización |
| **LSSI** | Entrega y D-7 = **servicio**, no comercial. Cookies de Nexo exentas (22.2) | Correos sin una sola línea promocional; BotID en el §12 de la política antes de encender la pública |
| **P-2** chat visible | Base **6.1.b** (mismo responsable); exige **informar antes** | Solo los mensajes **posteriores** al aviso; línea fija en la hoja del chat |
| **P-4** política | Redactada en §10 | Versión nueva, aviso en la app y aceptación del dueño |
| **Formulario sin correo** (§12, 30-nov) | **Sin doble confirmación: lícito** para el informe (ninguna norma la exige; sin correo no hay entrega equivocada). **(a) «Avísame por correo»: NO** mientras no se envíe correo (5.1.c). **(b) «Avisos de Nexo» sin verificar: lícito guardarlo, NO enviar** hasta verificar (7.1) | (a) solo se **muestra** cuando haya enviador. (b) primer correo = petición de confirmación; sin verificar no sale nada comercial y el contacto muere con su petición. Resend, hoy **sin uso** |
| **«Mi hotel»** (§13, 1-dic) | **Lícito** con 6.1.b, opcional, informado antes de escribir. Nominatim (Fundación OpenStreetMap, Reino Unido) es **destinatario** con sus propios fines, no encargado; transferencia con **adecuación** (art. 45) | Solo el punto a ~100 m, nunca el texto; «sin piso ni puerta»; no va a la IA; se busca solo si la petición sigue; nombrarlo en la primera capa y en la política; versión nueva de la política y de `terminos` |
| **«Generar y entregar al recibir»** (§14, 2-dic) | **Lícito** con 6.1.b; **no** es art. 22 (pauta, no decisión) | Apagado por defecto; solo 18+ que **vio el aviso** antes de pedir (casilla propia); validación entera o no se entrega; sin la firma del entrenador, con la línea «sin revisar»; D-7 en `revisar`; tope diario; política `privacidad-2026-12-02.1` sin volver a pedir `terminos` |

## 1. AB-13 · Art. 22 y la D-7 que sale sola

**Pregunta.** ¿Una D-7 entregada sin que la revise nadie es una «decisión basada únicamente en
el tratamiento automatizado»? ¿Cambia algo que el modo venga marcado?

**Norma.** RGPD art. 22.1: hace falta una **decisión** solo automatizada con **efectos jurídicos
o que afecte de forma similar y significativa**. Considerando 71 y WP251 rev.01: «similar» es
afectar de forma importante a las circunstancias o elecciones de la persona (crédito, empleo,
servicios esenciales). TJUE C-634/21 *SCHUFA*: hay «decisión» cuando **un tercero** decide con
el resultado de forma determinante. LOPDGDD art. 11.2: hay que **informar del perfilado**.

**Veredicto. No aplica.** La D-7 es una pauta que la persona sigue o no: nadie decide nada sobre
ella con ese texto, ni le da o quita un derecho o un acceso. Es perfilado (art. 4.4), ya
informado (TEXTOS §1.1, fila «Perfil»). Que el modo venga marcado no cambia el art. 22; pesa en
**la defensa del producto** («pauta de un entrenador, revisada por él»: AB-04 y la Política de
uso de Anthropic) y en la privacidad por defecto (art. 25.2, por analogía).

**Lo conservador** (P-1 llevada al extremo seguro): (1) una D-7 que sale sola **no llama a la
IA**: copia la prosa aprobada, así que no llega texto sin revisar, no hay transferencia diaria a
EE. UU. y no se gasta; (2) si hay que redactar, pasa a revisión; (3) por defecto `revisar`, y
«sola si no cambia» se marca a mano.

**Riesgo que queda.** Bajo: solo llega sin revisar el cambio de clima (típico → previsión, con las
mismas bandas), que es lo que el entrenador delegó.

**Hoy se incumple P-1:** una prosa nueva **no** es material (`motor/ciclo.ts`,
`CAMBIOS_MATERIALES`), el cron vuelve a redactar con la IA (`regenerar-d7.ts`, paso 3) y
`MODO_D7_POR_DEFECTO.personal = "sola_si_no_cambia"` (`ciclo.ts:40`). Las tomas ya son material.

## 2. AB-14 · Personas externas sin cuenta

**Pregunta.** El entrenador mete las respuestas de alguien sin cuenta (una etiqueta de 60
caracteres como mucho, mayor de edad sí/no, los tramos, el tiempo objetivo, la cafeína y los
productos) y le pasa un PDF por WhatsApp sin guardar su correo. ¿Con qué base, qué información
y cuánto tiempo?

**Norma.** RGPD art. 6.1.b (a petición del interesado; un servicio gratuito vale). Art. 13: los
datos se recogen **del propio interesado**, que se los cuenta al entrenador, y se informa **al
recogerlos** (el art. 14 es para datos que llegan de otro sitio). Art. 5.1.e (plazo). LOPDGDD
art. 11 (capas); arts. 72.1.h y 74.a (no informar es infracción, muy grave o leve).

**Veredicto.**
- **Base: 6.1.b, solo si la persona se lo pide.** Por iniciativa del entrenador, para captar a alguien, sería interés legítimo (6.1.f) con oposición: ese uso **no se permite**.
- **Información (art. 13), en dos capas:** al pedírselo, un texto corto que el entrenador copia en su mensaje; y dentro del PDF, un recuadro con responsable, finalidad, base, quién más lo trata (la IA, sin identidad), plazo, derechos y contacto, con la **URL absoluta** de la política.
- **Plazo:** el de los atletas (30 días tras la carrera, 12 meses como mucho); `preparar_carrera_purgar` ya cubre `externo` (migración `20261128170000`).
- **El PDF sin correo** es lo mínimo (5.1.c) y **se mantiene**. La copia en el iPad o el WhatsApp del entrenador es **suya**: la borra al entregar. La etiqueta ya rechaza correo, teléfono y enlaces (`rechazosDelTextoCorto`).
- **Derechos:** por {CONTACTO}, con un **código corto del informe** impreso en el PDF.

**Lo conservador.** Externo **solo con 14 o más** (por debajo, lo pide su madre, padre o tutor,
§6), y casilla obligatoria del entrenador al lanzar, con versión: «Me lo ha pedido y le he dado
la información de privacidad».

**Riesgo que queda.** Bajo. Lo dicho de palabra no deja rastro; el rastro es esa casilla.

**Hoy se incumple:** el PDF del externo (`informe-carrera.tsx` → `informe-html.ts`) **no lleva información de protección de datos**, y Lanzar no pide nada.

## 3. AB-16 · Responsable y encargado; el contrato del art. 28

**Pregunta.** Los titulares eligen el proveedor de IA, el modelo, el sistema, las reglas por
defecto y los plazos. ¿Siguen siendo encargados? ¿Hay corresponsabilidad?

**Norma.** RGPD arts. 4.7, 4.8, 26, 28.1-28.4, 28.9 (contrato electrónico válido) y 28.10.
LOPDGDD art. 33.2 (quien usa los datos para fines propios pasa a responsable) y art. 73.k
(tratar sin contrato escrito es **infracción grave**). Directrices CEPD 07/2020: los medios
**esenciales** (qué datos, cuánto tiempo, a quién) son del responsable; el encargado puede
ofrecer un **servicio estandarizado** que el responsable conoce y acepta; la corresponsabilidad
exige decidir **juntos** fines y medios (TJUE C-210/16 y C-40/17).

**Veredicto.** El **entrenador es responsable**: decide entrenar y preparar a sus atletas,
atender a los externos que se lo piden y captar clientes en la pública. Los titulares son
**encargados**: un servicio estándar que él acepta y configura (modo D-7, parámetros, aprobación
de cada informe). Reglas por defecto y catálogos **no son datos personales**. **No hay art. 26**
mientras los titulares **no** usen datos reales para fines propios (mejorar el motor con
informes reales, estadística para enseñar la plataforma, el modelo de federaciones): para eso
serían responsables (28.10; LOPDGDD 33.2).

**Lo conservador.** El contrato se acepta **al darse de alta** (casilla sin marcar, texto con
versión, prueba guardada); vale también para el de papel pendiente. Mejorar el motor solo con
datos **sintéticos** o informes **anonimizados** exportados por el entrenador, por escrito.

**Riesgo que queda.** Bajo con el contrato. **Hoy está sin firmar** (`../contrato-encargo.md`):
infracción grave del art. 73.k, lo más serio de todo el bloque.

### 3.3 Cláusulas del art. 28 para el alta del entrenador (borrador)

> **Encargo del tratamiento** (`encargo-AAAA-MM-DD.1`). Al marcar la casilla, tú (el **Responsable**) encargas a {TITULARES} ({MARCA}) (el **Encargado**) el tratamiento de los datos de tus atletas y de las personas que te pidan un informe de carrera, con estas condiciones (art. 28 del RGPD):
> 1. **Objeto y duración.** Dar el servicio de la plataforma (planificación, seguimiento, mensajes, Preparar la carrera, la página pública si la activas) mientras tengas cuenta.
> 2. **Datos e interesados.** Los descritos en la política de privacidad: tus atletas (también los de salud que consientan), los externos y quienes usen tu página pública.
> 3. **Instrucciones.** El Encargado trata los datos **solo** para darte el servicio, según este texto y lo que configures. Si una instrucción le parece ilegal, te avisa. No los usa para fines propios, no los vende ni los cede, y **ni él ni sus proveedores entrenan modelos de IA** con ellos.
> 4. **Confidencialidad** de todas las personas autorizadas.
> 5. **Seguridad** del art. 32: cifrado en tránsito, acceso por fila, mínimo privilegio, IA sin identidad ni salud en Preparar la carrera, y registros técnicos sin contenido.
> 6. **Subencargados.** Autorizas los de la lista publicada {enlace a proveedores}: Supabase, Vercel, Anthropic (Anthropic Ireland y Anthropic, PBC), OpenAI, Resend cuando se active, los servicios push y, sin datos personales, los de mapas y tiempo. Cada cambio se avisa con **15 días**, y puedes oponerte y darte de baja. Cada uno queda obligado con las mismas garantías.
> 7. **Transferencias** fuera del EEE solo con garantía del capítulo V (cláusulas tipo o Marco de Privacidad), apuntada por proveedor.
> 8. **Derechos.** Te ayuda a atenderlos. La plataforma da descarga y borrado. Lo que le llegue a él, te lo pasa en 5 días.
> 9. **Brechas.** Te avisa en **menos de 48 h** con lo necesario para la AEPD (72 h). También te ayuda con la EIPD y la consulta previa (arts. 33-36).
> 10. **Fin.** Al cerrar tu cuenta eliges que te devuelva (exportación) o que borre los datos en 30 días. Solo se queda bloqueado lo que exija la ley (LOPDGDD art. 33.3 y 33.4).
> 11. **Auditoría.** Te da la información para demostrar que cumple y te deja revisarlo.
> 12. **Tú, como Responsable:** tienes base para lo que metes, informas a tus atletas y a los externos (la política de la plataforma vale como tuya) y no metes datos que no hagan falta.
>
> ☐ Acepto el encargo del tratamiento en estas condiciones.

## 4. AB-18 · La transferencia a EE. UU. por el chat de Nexo

**Pregunta.** La pregunta del atleta y los pares anteriores van a Anthropic. ¿Con qué garantía,
y qué se le dice al atleta? ¿Hay OpenAI en el chat?

**Norma.** RGPD arts. 44-46; art. 46.2.c (cláusulas tipo, Decisión (UE) 2021/914). Decisión
(UE) 2023/1795 (DPF): solo cubre a las empresas **adheridas**; sigue en vigor (el TG desestimó
*Latombe*; casación C-703/25 P pendiente). Art. 13.1.f: decir que se transfiere, la garantía y
cómo pedir copia. Anthropic: con clientes del EEE contrata **Anthropic Ireland, Limited**
(condiciones comerciales); su DPA usa cláusulas tipo, módulos 2 y 3, **sin DPF**.

**Veredicto.** La garantía son las **cláusulas tipo**: el subencargado contratado está en
Irlanda y el envío a **Anthropic, PBC** (EE. UU.) va con el **módulo 3** (de encargado a
encargado). **No** se dice «DPF» para Anthropic: su DPA no lo invoca y no consta adherida. La
evaluación de la transferencia (Recomendaciones CEPD 01/2020) es corta: las garantías de la
Orden Ejecutiva 14086 valen sea cual sea el mecanismo, el envío va seudonimizado y sin salud, y
Anthropic lo borra **a los 30 días** (salvo lo marcado por abuso). **En el chat no hay OpenAI**:
solo está en el copiloto y en «Dónde entrenar», fuera de este bloque.

**Qué se le dice al atleta** (§10): quién recibe (Anthropic Ireland, que usa a Anthropic, PBC en
EE. UU.), qué recibe y qué no, la garantía y cómo pedir copia, que no entrena con ello
(condiciones §B) y que lo borra a los 30 días.

**Lo conservador.** El dueño comprueba que la clave es de una **cuenta comercial de la Consola**
de cliente del EEE (factura de Anthropic Ireland), guarda en PDF condiciones y DPA con su fecha,
y pide o descarta por escrito la retención cero.

**Riesgo que queda.** Bajo-medio: el texto libre puede llevar lo que la puerta no caza (§5);
*Latombe* no afecta, porque la garantía no es el DPF.

**Hoy:** la política dice «Anthropic (EE. UU.)» sin garantía concreta, REGISTRO §3 sigue en
**[VERIFICAR]** y la cuenta comercial está sin confirmar (J-09).

## 5. Art. 9 · ¿Qué de lo nuestro es dato de salud? (y AB-03)

**Norma.** RGPD art. 4.15 y considerando 35 (salud física o mental, también lo que se
**deduce**); art. 9.1 y 9.2.a (consentimiento **explícito**). TJUE C-184/20: basta con que el
dato **pueda revelar** indirectamente una categoría especial; C-21/23: los pedidos de
medicamentos de farmacia sin receta son salud. GT29 (2015), tres criterios: dato médico por
naturaleza; dato en bruto que, solo o combinado, permite concluir sobre la salud; o una
conclusión sobre la salud, acierte o no («When conclusions are drawn about someone's health,
regardless of their reliability, these conclusions are to be treated as health data»). La nota
de la AEPD (2019) **no fija criterio propio**: solo los llama datos «próximos» a la salud.

| Dato | ¿Salud? | Por qué |
|---|---|---|
| Tramos (volumen, sesión larga, experiencia, objetivo, marca reciente) | **No** | Rendimiento. No se saca ninguna conclusión de salud (criterio 2 del GT29) |
| Hidratos ya tomados en entreno | **No** | Práctica de entreno, no un síntoma. **No** se pregunta por molestias |
| Cafeína «la quiero» / «ya la he probado» (AB-03 ampliada) | **No** | Es elección y práctica. No se pregunta **por qué** no la quiere: preguntar por palpitaciones o fármacos **sí** sería salud |
| Productos elegidos (catálogo) | **No** | Son alimentos o complementos, no medicamentos: C-21/23 no se extiende |
| Nombre libre del producto (≤ 40) | **Puede serlo** | «Gel sin gluten» deja deducir celiaquía. Una dieta por convicción («vegano») podría ser creencia (art. 9.1) |
| `adulto` (booleano) | No | Es la edad, un dato ordinario |
| **Peso** (AB-03) | **Sí** | Combinado con la edad, el sexo y el tiempo, sí permite concluir (GT29). Sigue **apagado** (`USAR_PESO_DEL_ATLETA = false`). Para usarlo, la versión nueva del consentimiento `salud` (TEXTOS §7) |
| Lesiones | Sí | El motor no las lee. Así sigue |
| Texto libre del chat | **Puede serlo** | La puerta de salud (`chat-salud.ts`) lo corta antes de la IA. Pero el texto literal **se guarda** (`preguntarAlChat` va antes de la puerta, `chat-turno.ts:48`) |

**Veredicto.** Lo que el motor usa **no es dato de salud**: no hace falta el 9.2.a (base 6.1.b).
AB-03 se cierra: peso **sí** es salud; cafeína **no**.

**Lo conservador.** (1) Lo que corta la puerta **no se guarda**: queda «[pregunta de salud]» y el
atleta va a «Mensajes», que ya tiene base (y `salud` si lo dio). (2) Aviso fijo sobre el campo
del chat: «No escribas aquí lesiones, medicación ni nada de tu salud: para eso, escribe a tu
entrenador». (3) El nombre libre del producto rechaza términos de salud y dieta («gluten»,
«celiac», «lactosa», «diabet», «alerg», «intoleran», «vegan», «sin azúcar»): el nombre queda en
null y la cifra sigue.

**Riesgo que queda.** Bajo-medio en el chat: lo que la puerta no reconoce sale a Anthropic sin
base del art. 9. Se acepta y va a la EIPD como riesgo nuevo, R-21.

## 6. Menores (LOPDGDD art. 7)

**Norma.** LOPDGDD art. 7.1: el consentimiento propio, desde los 14; por debajo, «solo será
lícito si consta el del titular de la patria potestad o tutela» (art. 7.2). RGPD art. 8 y
considerando 71. Código Civil art. 1263.1 (Ley 8/2021, **sin releer hoy**): el menor contrata lo
de la vida corriente propio de su edad. Política de uso de Anthropic (12-11-2026): menor es
quien tiene **menos de 18**, y quien le deja hablar con Claude sigue sus pautas (verificar la
edad, moderar, avisar de la IA, texto de sistema de seguridad infantil).

**Veredicto.** El informe va por 6.1.b: un informe gratuito es «vida corriente» con 14-17. El
art. 7 rige los **consentimientos** (`salud`, `ia_salud`, comerciales). Con menos de 14: en Nexo,
por su tutor, como en el alta; en la pública y como externo, **no**. Cafeína nunca con menos de
18 (R11, `adulto !== false`): ya está.

**Lo conservador.** **Chat con IA solo con `adulto === true`**; el resto, respuestas por reglas
(las que dicen «sin IA»): así no hacen falta las salvaguardas de menores de Anthropic y se
cumplen sus condiciones. Comerciales solo desde 18 (más que la ley, a propósito).

**Riesgo que queda.** Bajo: la edad declarada en la pública no se comprueba; se acepta (art.
8.2, «esfuerzos razonables»).

**Hoy:** el chat de Nexo habla con Claude **sin mirar la edad**. Eso incumple las condiciones de Anthropic, no la ley.

## 7. Reglamento de IA (AB-09) · Nivel de riesgo, art. 50 y fechas

**Norma.** RIA art. 3.3: es **proveedor** quien desarrolla un sistema y lo pone en servicio con
su nombre, gratis o no (aquí, los titulares); Anthropic es proveedor del modelo de uso general y
el entrenador, **responsable del despliegue**. Art. 4 (con el 2026/1744): de «garantizar» a
**«apoyar»** la alfabetización, desde el 27-7-2026. Art. 6 y anexo III (biometría,
infraestructuras, educación, empleo, servicios esenciales, policía, migración, justicia): el
deporte y la nutrición **no** están; el anexo I solo si fuera producto sanitario (Reglamento
(UE) 2017/745, finalidad médica), y no lo es. Art. 50.1 (avisar de que es una IA), 50.2 (texto
sintético **marcado de forma legible por máquina**, en lo técnicamente posible) y 50.5 (aviso
**a más tardar en la primera interacción**). **Fechas:** el art. 50, desde el **2-8-2026**; la
prórroga del 50.2 hasta el **2-12-2026** es solo para sistemas comercializados **antes** del
2-8-2026 (el nuestro, 28-11-2026: **ya aplica**); el anexo III, desde el 2-12-2027.

**Veredicto. Riesgo limitado** (art. 50): ni prohibido (art. 5) ni alto riesgo. Para la Política
de uso de Anthropic tampoco es «recomendación de alto riesgo»: el bienestar general queda fuera.

**Obligaciones.** (1) Chat: aviso **antes de la primera pregunta**, además del «Redactada por IA»
bajo cada respuesta. (2) Marca legible por máquina: en el PDF, metadatos XMP o `meta` (IPTC
`digitalSourceType = trainedAlgorithmicMedia`, `ai_generated=parcial`); en el HTML del informe y
del chat, `data-ai-generated="true"` en cada bloque de la IA **[VERIFICAR con el código de
buenas prácticas de marcado de la Comisión cuando sea firme]**. (3) Alfabetización (art. 4): una
hoja para el entrenador (qué hace la IA, que las cifras no, que puede equivocarse, como pide
Anthropic en D.3, y que él revisa).

**Riesgo que queda.** Bajo. El marcado del texto no tiene todavía una norma técnica cerrada.

**Hoy falta:** el aviso previo en el chat y la marca legible por máquina.

## 8. LSSI · Correo de entrega, correo D-7 y cookies

**Norma.** LSSI anexo f): comunicación comercial es la dirigida a **promocionar**, directa o
indirectamente, la imagen o los servicios de un profesional; anexo a): también los servicios
**no remunerados** que sean actividad económica. Art. 21.1 (lo promocional, con autorización
expresa). Art. 22.2 (cookies con consentimiento, salvo las técnicas o las necesarias para un
servicio **expresamente solicitado**). Directrices CEPD 2/2023: el art. 5.3 de ePrivacy cubre
también leer señales del dispositivo.

**Veredicto.** Entrega, D-7 y push son **el servicio pedido**, no comerciales, si **no llevan nada
promocional** (ni plazas, ni «contrata», ni enlaces a sus servicios; firma neutra): con una sola
línea promocional serían comerciales y necesitarían la casilla 2. **Cookies de Nexo** (sesión,
ubicación 30 min, preferencias locales): técnicas o pedidas, **exentas**, ya en el §12 de la política; Preparar
la carrera no añade ninguna. **Pública:** BotID lee señales del navegador; es seguridad del
servicio pedido (exenta), pero **hay que nombrarla** en el §12 de la política antes de encenderla (F-06).

**Lo conservador.** Prueba que falle si un correo del servicio dice «plaza», «oferta»,
«descuento» o «contrata», o enlaza a algo que no sea el informe, la gestión o la privacidad (en la
línea del C-08 de `correo-html.test.ts`). Sin analítica con cookies en la pública.

**Riesgo que queda.** Bajo. Hoy no sale ningún correo (`sin_proveedor`).

## 9. El entrenador puede leer el chat de su atleta (P-2)

**Norma.** RGPD arts. 5.1.a (lealtad y transparencia), 6.1.b, 13.1.c y 13.1.e, y 13.3 (si
cambia el uso, informar **antes**).

**Veredicto.** El entrenador **es el responsable**: leer el hilo no es cesión. Base, la de la
relación de entrenamiento (6.1.b): el chat prepara su carrera y él corrige lo que la IA no sepa.
Pero exige **informar antes de leer**: con el diseño P5 el atleta pudo escribir creyendo que
solo lo leía la IA.

**Lo conservador.** (1) Solo los mensajes **posteriores** a la versión nueva de la política
(P-4); los anteriores siguen siendo del atleta y caducan a los 30 días. (2) Línea fija en el
chat: «Tu entrenador puede leer esta conversación». (3) Lo que corta la puerta, como «[pregunta
de salud]», sin el texto (§5). (4) Sin avisos por cada mensaje: lo lee cuando entra.

**Riesgo que queda.** Bajo.

**Hoy:** el RLS no deja leer al entrenador (`20261128120000_chat_carrera.sql:86`). Bien: **no se enciende** antes que el texto.

## 10. P-4 · La sección «Preparar la carrera» de la política (texto para publicar)

Va en `entrenos-atleta/app/privacidad/page.tsx`, como apartado propio antes de «Cambios en esta
política», con el ancla `#preparar-carrera` que ya existe, `VERSION_PRIVACIDAD` nueva
(`privacidad-2026-12-AA.1`), `ACTUALIZADA` y aviso en la app. Lo marcado {pública} **espera** a
que se encienda la página pública. **Se publica solo con los cambios 1, 6, 7, 8 y 9 de §11 ya
hechos**: si no, diría cosas que no son ciertas (art. 5.1.a).

> **Preparar la carrera**
>
> **Qué es.** Tu entrenador, {RESPONSABLE}, puede prepararte un informe para una carrera: cuánto comer y beber, el plan de los días previos, los ritmos y lo que da la organización. Lo revisa y lo aprueba él antes de que te llegue.
>
> **Qué datos usa.** La carrera y tus respuestas en tramos: objetivo, tiempo objetivo, una marca reciente, volumen y sesión larga, los hidratos que ya tomas en entrenos, si quieres cafeína y si ya la has probado, y los geles o barritas que eliges. También si eres mayor de edad (no tu fecha). **No** usa tu peso, tus lesiones ni otros datos de salud. **Por qué:** es parte de tu entrenamiento o se lo pides tú (art. 6.1.b del RGPD).
>
> **Cómo se calcula.** Con reglas basadas en estudios publicados, adaptadas a tus respuestas. Eso es un perfil, pero no se toma ninguna decisión automática que te afecte: es una pauta que sigues o no.
>
> **La inteligencia artificial.** El texto alrededor de las cifras y las respuestas del chat «Pregúntale a tu carrera» los redacta **Claude**, de **Anthropic Ireland, Limited** (Irlanda), que se apoya en **Anthropic, PBC** (EE. UU.). Recibe la carrera, tus tramos, las cifras ya calculadas y, en el chat, lo que preguntas y tus últimas preguntas; **nunca** tu nombre, tu correo, tu edad, tu peso ni el nombre de tus productos. Según su contrato, **no entrena sus modelos con ello** y lo borra a los 30 días. La transferencia a EE. UU. va con las **cláusulas contractuales tipo** de la Comisión Europea: pide una copia en {CONTACTO}. Lo que redacta la IA va marcado y puede equivocarse: si algo no te cuadra, pregunta a tu entrenador.
>
> **El chat.** Solo con 18 años o más; si no, te contestan reglas fijas, sin IA. **No escribas ahí nada de tu salud**: si lo haces, no se envía a la IA ni se guarda, y te mandamos a hablar con tu entrenador. **Tu entrenador puede leer tus conversaciones** del chat desde {fecha de esta versión}.
>
> **7 días antes** se rehace con la previsión del tiempo. Si solo cambia el tiempo, te llega sola, con el texto que tu entrenador ya aprobó; si cambia algo más, la revisa él antes. Te avisamos en la app, sin cifras.
>
> **Sin cuenta.** Si se lo pides a tu entrenador sin ser atleta de Nexo, él apunta tus respuestas con una etiqueta (sin tu correo ni tu teléfono) y te da el informe en PDF. Solo desde los 14 años; con menos, que lo pida tu madre, padre o tutor.
>
> **Cuánto tiempo.** El informe y tus respuestas, hasta 30 días después de la carrera y nunca más de 12 meses; el chat, 30 días desde cada mensaje; antes, si se borra el informe o tu cuenta.
>
> **Tus derechos.** Los del punto 10. Con cuenta, «Descargar mis datos» ya trae tus informes y el chat; sin cuenta, escribe a {CONTACTO} con el código de tu PDF.
>
> {pública} **Desde la página pública:** lo de TEXTOS §6.1 (enlace personal en pantalla, sin correo obligatorio; «Avisos de Nexo» solo con su casilla, desde 18 y sin enviar nada hasta confirmar el correo). *Antes del 30-nov decía «doble confirmación, 72 h sin confirmar, correo de entrega y de 7 días antes»: sustituido por §12.*

Además: §9 (plazos), una línea que mande aquí; §6, la fila de Anthropic con la entidad irlandesa
y las cláusulas tipo; §12, al encender la pública, BotID como técnica de seguridad.

## 11. Cambios concretos (fichero y qué cambiar). Ninguno hecho aquí

| # | Fichero | Cambio | Punto |
|---|---|---|---|
| 1 | `lib/preparacion-carrera/regenerar-d7.ts` | Si el modo es `sola_si_no_cambia`, armar la D-7 **sin redactor**: copiar las secciones de prosa de lo entregado. La IA solo cuando vaya a revisión | §1 |
| 2 | `lib/preparacion-carrera/motor/ciclo.ts` | `MODO_D7_POR_DEFECTO.personal = "revisar"`. Una sección de origen `ia` con texto distinto del aprobado cuenta como material (`prosa_nueva` en `CAMBIOS_MATERIALES`) | §1 |
| 3 | `components/competiciones/lanzar.tsx` + `lib/preparacion-carrera/motor/servidor.ts` | Externo: tramo de edad (18+, 14-17, <14 bloquea) en vez de Sí/No; casilla obligatoria «Me lo ha pedido y le he dado la información de privacidad», con versión, guardada en el expediente. Texto para copiar en WhatsApp | §2, §6 |
| 4 | `components/preparacion-carrera/informe-carrera.tsx` (+ espejo en Nexo) e `informe-impreso.tsx` | Recuadro de privacidad en la portada del PDF personal: responsable, finalidad, base, IA sin identidad, plazo, derechos, {CONTACTO}, **URL absoluta** de `/privacidad#preparar-carrera` y el **código corto** del informe. Quitar «con Nexo» en lo que reciba un externo (DU-13) | §2 |
| 5 | `docs/legal/contrato-encargo.md` + alta del entrenador | Las cláusulas de §3.3 como texto con versión en `lib/consentimientos/textos.ts`, aceptadas al darse de alta. Firmar el de papel ya | §3 |
| 6 | `entrenos-atleta/lib/preparacion-carrera/chat-turno.ts` / `chat-queries.ts` | Evaluar `preguntaDeSalud` **antes** de `preguntarAlChat` y guardar «[pregunta de salud]» en lugar del texto | §5, §9 |
| 7 | `entrenos-atleta/components/preparacion-carrera/chat-de-la-carrera.tsx` | Encima del campo: «Te contesta una IA (Claude) con las cifras de tu informe; puede equivocarse. No escribas aquí nada de tu salud.» y, tras P-2, «Tu entrenador puede leer esta conversación». `data-ai-generated` en cada respuesta de la IA | §5, §7, §9 |
| 8 | `entrenos-atleta/lib/preparacion-carrera/chat-turno.ts` | Sin `adulto === true`, nada de Claude: solo las respuestas por reglas | §6 |
| 9 | `lib/preparacion-carrera/informe-html.ts` + `guia-html.ts` | Metadatos de IA en el PDF y el HTML (`digitalSourceType`, `ai_generated`) cuando haya secciones de origen `ia` | §7 |
| 10 | `lib/preparacion-carrera/productos.ts` (+ el SQL `private.productos_elegidos_validos`, en paridad) | Términos de salud y dieta en el nombre libre: el nombre se queda en null | §5 |
| 11 | `lib/preparacion-carrera/correo-html.test.ts` | Prueba de que ningún correo del servicio lleva palabras ni enlaces promocionales | §8 |
| 12 | `supabase/migrations/…_chat_carrera_entrenador.sql` (**después** de publicar la política) | Política de lectura para el entrenador con `created_at >= fecha de la versión de la política` | §9 |
| 13 | `entrenos-atleta/app/privacidad/page.tsx` | Sección de §10; §6 con Anthropic Ireland y PBC y las cláusulas tipo; §9 con los plazos; versión nueva y aviso | §4, §10 |
| 14 | `REGISTRO.md` §3 y §2.1 · `EIPD.md` · `CHECKLIST.md` | Anthropic: cláusulas tipo, módulo 3, entidad irlandesa (quitar los [VERIFICAR]); §2.1: cafeína y productos «no salud»; EIPD: R-21 «salud en el texto libre del chat» y R-22 «pauta por tomas»; CHECKLIST: AB-03, AB-09, AB-13, AB-14, AB-16 y AB-18 **cerrados aquí** | todos |
| 15 | Dueño (panel) | Cuenta **comercial** de la Consola de Anthropic (factura de Anthropic Ireland), PDF de las condiciones y el DPA, retención cero pedida o descartada, límite de gasto | §4 |

**Lo que rompemos hoy (en lo que ya funciona):** (1) tratamos datos **sin contrato de encargo
firmado** (LOPDGDD 73.k, grave); (2) la política de Nexo **no cuenta** los plazos de informes y
chat (art. 13.2.a) ni subió de versión tras el 28-nov; (3) el chat **no avisa antes** de la
primera pregunta (RIA 50.1 y 50.5) y nada va marcado por máquina (50.2); (4) el chat habla con
Claude **con menores** (condiciones de Anthropic); (5) las preguntas de salud se **guardan** en
texto; (6) la D-7 puede salir con **prosa de la IA sin revisar**, contra P-1; (7) el PDF del
externo **no informa** (art. 13; LOPDGDD 74.a); (8) Anthropic: cuenta comercial y garantía de la
transferencia **sin confirmar ni apuntar**.

## 12. El formulario sin correo (30-nov-2026)

**Decisión del dueño (30-nov):** «directamente en pantalla, todo ahí, fácil, sencillo». Hoy **no
se manda ningún correo**. Al pulsar «Pedir mi informe» la petición queda **pedida en firme**, su
expediente sale en la bandeja de Competiciones del entrenador como «Solicitado» y la persona ve
en pantalla su **enlace personal** (`/preparar/mis-datos/<secreto de 64 hex>`, «Copiar enlace»,
«Guárdalo: es tu acceso»). En la base solo queda la **huella** del secreto. Con el enlace ve el
estado (pendiente, listo o rechazado con el motivo corto del entrenador), el informe cuando él lo
aprueba y lo entrega (canal «en su enlace»), la calculadora del peso (solo mayores de edad; el
peso no sale del navegador, `VALIDACION-PESO.md`), imprimir o guardar en PDF y sus derechos: ver,
descargar (JSON), quitar la D-7, retirar «Avisos de Nexo» y borrar todo. Lo demás (rectificar,
oponerse, limitar), escribiendo a {CONTACTO}. La RPC de confirmación se retira (devuelve
`retirada`) y el plazo de 72 h sin confirmar desaparece: no se guarda nada sin confirmar.

El correo es **opcional** y solo se guarda si se marca una casilla que lo necesita: **(a)**
«Avísame por correo cuando esté listo» (opción del servicio, 6.1.b, en `peticiones_informe.email`;
sin ella, un relleno interno no enrutable `p<32 hex>@sin-correo.invalid`); **(b)** «Avisos de
Nexo» (comercial, 6.1.a y LSSI 21; solo 18+; versión `pc-nexo-borrador-2026-11-30.1`, tipo
`comunicaciones_entrenador`; el contacto va **aparte**, en `destinatarios_comerciales`, con
correo y carrera, y la petición solo guarda el puntero interno `comercial_id`;
`correo_verificado_at` queda en NULL). Responsable y encargados, **sin cambios** (§3).

### Fuentes leídas hoy (30-nov)

| Fuente | Versión | Cómo |
|---|---|---|
| LSSI, Ley 34/2002 (BOE-A-2002-13758) | consolidada, **última actualización 23-01-2025** (la misma de §8) | BOE, leído: arts. 20.1, 21.1, 21.2, 22.1, 38.3.c, 38.4.d, 45 y anexo f) |
| LOPDGDD, LO 3/2018 (BOE-A-2018-16673) | consolidada, **última actualización 27-12-2025** | BOE, leído: arts. 6.1-6.3, 7.1-7.2, 11.1-11.2 y 32.1-32.2 |
| RGPD, Reglamento (UE) 2016/679 | texto del DO en el BOE (DOUE-L-2016-80807); **sin reformas en vigor** (el ómnibus sigue en trílogo, como en la cabecera) | BOE, leído: arts. 5.1.c, 5.1.e y 7.1 y considerando 42. Arts. 11.2, 12.2, 12.6, 17 y 25.2, del texto conocido, **sin releer hoy** |
| CEPD, Directrices 05/2020 sobre el consentimiento | **v1.1, 4-5-2020** (versión inglesa, copia de la autoridad rumana) | PDF leído: §§ 104-111 («Demonstrate consent») |
| AEPD, resoluciones sobre comerciales sin consentimiento | — | Solo los extractos de un buscador (p. ej. E/06761/2016: art. 38.4.d por falta de consentimiento; PS/00574/2023: el responsable aporta pruebas de las bajas). **No** se ha encontrado ninguna que exija la doble confirmación |

### 12.1 Sin doble confirmación: ¿se puede?

**Norma.** Ni el RGPD ni la LSSI ni la LOPDGDD **exigen** la doble confirmación. El informe va por
**6.1.b** (lo pide la persona): no es un consentimiento y no hay nada que demostrar del art. 7.
RGPD 5.1.d, 5.1.f y 32 (que nada llegue a quien no debe). Art. 12.2 (facilitar los derechos) y
12.6 (dudas razonables sobre la identidad); art. 11.2 (si el responsable **no puede** identificar
al interesado, se lo dice y los arts. 15 a 20 no aplican salvo que el interesado aporte más datos).

**Veredicto. Lícito, y mejor que antes en dos puntos.** La doble confirmación del CHECKLIST §B
se puso por tres razones: probar lo comercial, no mandar el informe a un extraño y la entrega del
correo. Sin correo, la segunda desaparece (el informe solo lo ve quien tiene el enlace, que es
quien lo pidió: R-05 baja), la tercera también, y la primera se traslada a (b) (§12.3). Además se
guarda menos: ni correo obligatorio ni filas sin confirmar.

**El enlace personal como llave.** Quien tiene el enlace es, a efectos del art. 12.6, quien pidió:
basta para ver, descargar, borrar y retirar. Como solo se guarda la huella, **nadie puede
recuperarlo**: si lo pierde, el responsable no puede saber cuál es su petición y entra el art.
11.2. Eso no es ilegal, pero **hay que decirlo** en la pantalla de éxito (5.1.a y 12.1): que no se
puede recuperar y que, sin él, todo se borra solo a los 30 días de la carrera.

**Lo conservador.** (1) La frase de «si lo pierdes» en la pantalla de éxito (TEXTOS §1.3). (2) El
secreto fuera de los registros y `Referrer-Policy: no-referrer` en `/preparar/*`
(SEGURIDAD-FORMULARIO S-09 y S-10). (3) El motivo del rechazo que escribe el entrenador, **corto y
sin salud** (lo lee quien tenga el enlace).

**Riesgo que queda.** Bajo: el enlace es un portador (quien lo reciba reenviado lo ve todo y puede
borrar). Va a la EIPD en R-11 y R-13.

### 12.2 (a) «Avísame por correo cuando esté listo»

**Norma.** RGPD 5.1.b (fines determinados), **5.1.c** (datos «limitados a lo necesario en
relación con los fines»), 5.1.e (no más tiempo del necesario), 5.1.a (lealtad) y 25.2 (por
defecto, solo los datos necesarios para cada fin).

**Veredicto. NO, tal como está hoy.** La base 6.1.b vale y el plazo (con la petición) también, pero
el fin **no se cumple**: hoy no se manda ningún correo y no hay fecha para que se mande. Guardar el
correo «para cuando se activen los avisos» es guardarlo para un fin que el servicio no presta, y
puede no prestar nunca durante la vida de la petición: no es necesario (5.1.c). El texto honesto
(«hoy no se manda») no lo arregla: pedirlo no convierte en necesario un dato que no lo es. Y una
casilla que dice «avísame» y no avisa invita al error (5.1.a).

**Lo conservador (la alternativa).** La casilla (a) **no se muestra** mientras no haya enviador de
correo (la misma condición que hoy devuelve `sin_proveedor`). Cuando lo haya, **OK con estas
condiciones**: (1) el correo solo para ese aviso y borrado con la petición (30 días tras la
carrera, 12 meses como mucho); (2) el aviso **sin el enlace personal ni nada del informe** (si el
correo era de otro, que no lo abra): «Tu informe de {carrera} está listo: ábrelo con tu enlace
personal»; (3) nada promocional (§8); (4) el enviador descarta cualquier `@sin-correo.invalid`.
Hasta entonces, el aviso es el propio enlace. **Si el dueño prefiere mostrarla ya**, el riesgo
práctico es bajo (un correo, nada sensible, borrado con la petición), pero es incumplimiento del
5.1.c y aquí no se valida.

**El relleno `p<32 hex>@sin-correo.invalid`.** No es dato personal (no dice nada de nadie; `.invalid`
es un dominio reservado que no entrega). Condición: la descarga (JSON), la pantalla del enlace y la
bandeja del entrenador dicen «sin correo», no el relleno (5.1.d).

**El caso del correo repetido.** Si ese correo ya tiene una petición de esa carrera con ese
entrenador, la nueva se guarda **sin** correo y la pantalla no lo dice (S-03, enumeración): **OK**,
es menos dato. Cuando haya enviador, esa persona no recibirá aviso de la segunda: se acepta (el
aviso está en su enlace).

**El entrenador no necesita ver ese correo** (art. 25.2): en la bandeja, «aviso por correo: sí/no».

### 12.3 (b) «Avisos de Nexo», sin verificar el correo

**Norma.** LSSI art. 21.1: prohíbe los comerciales por correo «que previamente no hubieran sido
solicitadas o expresamente autorizadas por los destinatarios». Art. 22.1 (retirada sencilla y
gratuita, con una dirección electrónica válida en cada correo). Art. 38.3.c (envío masivo o
insistente sin el art. 21: grave), 38.4.d (leve) y 45 (prescriben a los dos años las graves y a los
seis meses las leves). RGPD 4.11, 7.1 (el responsable debe poder demostrar que el interesado
consintió), 7.2, 7.3, 7.4 y considerando 42. LOPDGDD 6.2 y 6.3. CEPD 05/2020 §§ 104-108: la carga
de la prueba es del responsable, el RGPD no dice cómo («The GDPR does not prescribe exactly how
this must be done», § 107), y vale guardar la sesión, el texto mostrado y el flujo, sin recoger más
de lo necesario (§ 106 y § 108).

**Veredicto. OK con condiciones.**
- **Recoger la casilla sin verificar el correo: lícito.** La ley española no pide doble
  confirmación. La casilla aparte, sin marcar, con el mismo peso, solo 18+, que no condiciona el
  informe, con su texto literal y su versión guardados por petición, es un consentimiento válido
  de **quien la marcó** (4.11, 7.2, 7.4; LOPDGDD 6.3; LSSI 21.1, «expresamente autorizadas»).
- **Pero no prueba lo que hay que probar.** El art. 7.1 pide demostrar que consintió **el
  interesado**, que para un correo es **quien lo controla**. Si alguien escribe el correo de otro,
  la prueba guardada demuestra que *alguien* marcó la casilla, no que el dueño del correo quiera
  publicidad; y mandarle un comercial sería un envío no autorizado (LSSI 21.1 y 38.4.d).
- **Regla obligatoria (la conservadora): sin correo verificado, no sale nada comercial.**
  `correo_verificado_at` en NULL = nada comercial. El **primer** correo que se mande a un contacto,
  cuando haya proveedor, es **una petición de confirmación**, sin una línea promocional (si la
  llevara sería comercial, anexo f), una sola vez. Si no confirma en **72 h**, el contacto se
  borra (sin huella en la lista de exclusión: no es una baja). Esto cierra a la vez la prueba del
  7.1 y el riesgo del correo de un tercero.
- **El contacto sin verificar muere con su petición.** Mientras no está verificado, la única forma
  de retirarlo sin escribir es el enlace personal (`comercial_id`). Si la petición se borra (30 días
  tras la carrera, o «Borrar todo») y el contacto sigue, quedaría el correo de alguien, quizá un
  tercero, sin forma sencilla de quitarlo (7.3; LSSI 22.1). Por eso: **contacto sin verificar, se
  borra con su petición** (o a los 12 meses, lo que llegue antes). Verificado, sigue sus 12 meses o
  hasta la baja, y entonces cada correo lleva su enlace de baja.
- **Aparte del informe.** Solo correo y carrera; ni respuestas ni nivel (5.1.b y 5.1.c; C-06);
  `comercial_id` no lo ve el entrenador. **OK.**
- **El texto.** Informado y específico: quién (el entrenador), por qué medio (correo), de qué (Nexo,
  sus planes y plazas), que el plan llega igual y cómo retirarlo. **Dos condiciones:** (1) los
  correos los manda **el entrenador**, de **sus** servicios: si los titulares usaran la lista para
  vender la plataforma a otros entrenadores, serían responsables de eso (art. 28.10; §3) y haría
  falta otro consentimiento; (2) «Nexo» en la página pública sigue pendiente de la búsqueda de
  marca (DU-13): si cambia el nombre, cambia el texto y la versión.
- **Retirada.** Desde el enlace personal («Darme de baja de los avisos de Nexo», texto guardado),
  con el enlace de baja de cada correo y escribiendo a {CONTACTO}: **OK** (7.3; LSSI 22.1). La baja
  pone la huella del correo en la lista de exclusión (C-04).
- **Prueba bloqueada.** La fila de `consentimientos` (texto literal, versión, fecha) y, cuando la
  haya, la fecha de verificación, **bloqueadas 3 años** tras el borrado (LOPDGDD 32; los 2 años de
  la LSSI 45 quedan dentro).

**Riesgo que queda.** Bajo: hasta que haya proveedor, en la base puede haber correos de terceros
escritos por otros, sin que se les mande nada y borrados con la petición. Va a la EIPD como R-26.

### 12.4 Menores (sin cambios)

LOPDGDD 7.1: el tratamiento de los datos de un menor solo puede fundarse en su consentimiento
«cuando sea mayor de catorce años». Con menos de 14, **no se guarda nada** (ni correo); de 14 a 17,
informe sí (6.1.b, §6) y **sin** la casilla (b) (la base la rechaza); (a), cuando exista, sí (es
servicio). Comerciales solo 18+, más que la ley, a propósito. **OK.**

### 12.5 Contra el abuso, sin confirmación

**Norma.** RGPD 32 (seguridad y disponibilidad) y 5.1.c (la IP, con huella y lo justo).

**Veredicto. OK.** Sin confirmación, una petición falsa entra directa en la bandeja del entrenador,
así que los topes bajan (S-01): por IP **3 por hora y 6 al día** (antes 5 y 10); global **30 por
hora y 120 al día** (antes 100 y 300); por correo **3 al día, solo si hay correo**. IP con huella
HMAC y agrupada por /64; trampa, hora firmada y BotID siguen. Un bot detectado recibe un **error
genérico** (ya no hay pantalla de «enviado» que fingir): es más honesto (5.1.a), pero el error debe
dar {CONTACTO} por si es una persona. El contador por correo usa una huella, no el correo en claro.

**Riesgo que queda.** Bajo: una bandeja con peticiones falsas (molestia, sin datos de nadie). R-27.

### 12.6 La primera capa (TEXTOS §1.1)

LOPDGDD 11.2 pide como mínimo responsable, finalidad, derechos y, si hay perfiles, decirlo. Las
filas nuevas (responsable y contacto; para qué; por qué; quién más; perfil; cuánto tiempo; tus
derechos; más información) lo cumplen. **OK**, con un ajuste: lo de (a) solo cuando la casilla
exista (§12.2). Texto en TEXTOS §1.1.

### 12.7 Resend en la lista de subencargados

Hoy **no recibe ningún dato**: no es subencargado en acto. **No se nombra** en la primera capa ni
en «Quién más» de la política (nombrar a quien no trata datos también es inexacto, 5.1.a); se queda
en el contrato (§3.3, «Resend cuando se active») y en REGISTRO §3 marcado «sin uso hoy». Antes del
primer correo: su DPA, la transferencia a EE. UU. apuntada (J-04), **aviso con 15 días** a los
entrenadores (cláusula 6 de §3.3) y versión nueva de la política.

### 12.8 Lo que tiene que cambiar el código para que esto sea lícito

| # | Dónde | Cambio |
|---|---|---|
| 1 | Formulario público (Nexo) | La casilla (a) **no se pinta** mientras no haya enviador de correo (la misma condición que `sin_proveedor`); sin (a) ni (b), no se pide el correo |
| 2 | Purga (`preparar_carrera_purgar`) | Un `destinatarios_comerciales` con `correo_verificado_at` NULL se borra **con su petición** («Borrar todo» o 30 días tras la carrera) o a los 12 meses, lo que antes |
| 3 | Futuro enviador | Nada comercial a un contacto sin `correo_verificado_at`; el primer correo es la confirmación (sin promoción, una vez); sin confirmar en 72 h, borrado sin huella de exclusión. Descartar `@sin-correo.invalid`. El aviso de (a) sin enlace personal ni datos del informe |
| 4 | Pantalla de éxito | La frase «no podemos recuperarlo; sin él, se borra solo a los 30 días de la carrera» (TEXTOS §1.3) |
| 5 | Descarga JSON, enlace y bandeja | «sin correo» en vez del relleno; la bandeja del entrenador **sin** el correo de (a) (solo sí/no) y sin `comercial_id` |
| 6 | Error de bot | Genérico, con {CONTACTO} |
| 7 | `lib/consentimientos/textos.ts` | Versión `pc-nexo-borrador-2026-11-30.1` con el texto literal de TEXTOS §1.2; el de la retirada, «Darme de baja de los avisos de Nexo» |
| 8 | Política de Nexo (`privacidad`, apartado 14) | La parte {pública} de §10 con este flujo y versión nueva, **antes** de encender la página |

## 13. «Mi hotel» en el formulario público y en el editor del entrenador (1-dic-2026)

**Decisión del dueño (1-dic):** encender «dónde duermes la noche antes» en la página pública
(`HOTEL_EN_EL_FORMULARIO_PUBLICO = true`) y dejar el del entrenador (`EditorDelHotel`, que ya
estaba en uso). Lo que hace el código, comprobado leyéndolo: guarda `respuestas.hotel = {lat, lon}`
con **3 decimales** (≈ 111 m de latitud, ≈ 85 m de longitud en España), **nunca** el texto, la
dirección ni el nombre (`validarHotel` y `private.hotel_valido`, migración 46, **ya en la base**:
comprobado el 1-dic con un `select`); el texto, si no es un punto o un enlace de mapa, se busca en
**Nominatim** desde nuestro servidor **solo al pulsar «Buscar»** (desde la tarde del 1-dic, §13.8),
acotado a ~15 km de la salida, sin caché y sin registrarlo (`hotel/geocodificar.ts`), una búsqueda
por segundo (`conUnaPorSegundo`); al enviar la petición viaja **solo el punto** (§13.8); a **Overpass** va
una caja de al menos 2,4 km de lado redondeada hacia fuera a 0,01° (`cajaDelHotel`), no el punto;
el punto **no va a la IA** (`entradasParaLaIA` lo quita; `hotel/en-el-motor.test.ts`) ni a la guía
en PDF ni al chat; se borra con el informe (las respuestas y las enmiendas, `on delete cascade`).

### Fuentes leídas hoy (1-dic)

| Fuente | Versión | Qué dice, para esto |
|---|---|---|
| OSMF, *Nominatim Usage Policy* (operations.osmfoundation.org/policies/nominatim) | sin fecha en la página | Máx. 1 petición/s; User-Agent o Referer que identifique la aplicación; **prohibido autocompletar**; a las apps les pide un proxy con caché; el uso queda sujeto a la política de privacidad de la OSMF; «Please do not submit personal data or other confidential material to any of our services.» |
| OSMF, *Privacy Policy* (osmfoundation.org/wiki/Privacy_Policy) | última edición 25-1-2026 (rev. 14237) | Registra el uso de sus servicios y APIs (IP, navegador, hora, lo pedido); **puede analizar las búsquedas de Nominatim** para encontrar direcciones y códigos postales que faltan; los datos que no son de teselas, en el **Reino Unido y los Países Bajos**, copias en la UE; base, su **interés legítimo** (6.1.f). **No fija plazo** para los registros de Nominatim (los 180 días que da son de su analítica web) |
| OSMF, *Incorporation* | — | *Company limited by guarantee*, registrada en Inglaterra y Gales, n.º 05912761 |
| Comisión Europea, nota IP/25/3059 | 19-12-2025 | Renueva las decisiones de adecuación del Reino Unido (RGPD y Directiva policial) **hasta el 27-12-2031** |
| RGPD arts. 4.1, 4.9, 5.1.a/c/e, 6.1.b, 13.1.e-f, 25, 28, 44-45; cdo. 26 · LOPDGDD art. 11 · TJUE C-413/23 P, *EDPS c. SRB* (4-9-2025) | las de la cabecera | texto conocido; la sentencia, con el **[VERIFICAR alcance]** de REGISTRO §2.3 |

### 13.1 Qué dato es y por qué podemos

**Norma.** RGPD 4.1 (la localización es dato personal), 9.1, 6.1.b.

**Veredicto. OK.** El punto, unido a una petición, es **dato personal de localización**; no es
categoría especial (9.1). Para quien corre en su ciudad puede ser casi **su casa**: se trata con
prudencia aunque no sea categoría especial. Base: **6.1.b**, lo pide la persona para su plan
(trayectos a pie, tiendas abiertas), igual que el resto de las respuestas; es **opcional** y el
plan sale igual sin él. Para los atletas de Nexo lo escribe su entrenador con lo que el atleta le
cuenta: misma base (actividad 13).

### 13.2 Minimización y protección por defecto

**Norma.** RGPD 5.1.c y 25.2.

**Veredicto. OK.** Plegado y vacío por defecto; solo el punto redondeado; el texto **ni se guarda
ni se registra**; a Overpass, una zona y no el punto; ni IA, ni guía, ni chat. ~~Lo escrito solo
sale a Nominatim si la petición puede seguir (casilla de las condiciones)~~ **— sustituido la tarde
del 1-dic por la búsqueda interactiva (§13.8):** lo escrito sale **solo al pulsar «Buscar»**, antes
de la casilla final, y al pedir ya no se busca nada (`pedir-publico.ts` rechaza un texto en el
campo). La etiqueta del campo pide **«sin piso ni puerta»** (también el editor del entrenador):
basta la calle y el número para medir el camino.

### 13.3 CHECKLIST A-01 («ningún campo de texto libre») y REGISTRO §2.1 («dirección»)

La razón de A-01 es que el texto libre **atrae salud y acaba en la IA**. Este campo: (i) tiene una
finalidad estrecha (un sitio), (ii) **no se guarda**, (iii) **no va a la IA**, (iv) tiene 200
caracteres, (v) solo se convierte en un punto si Nominatim lo encuentra a ~15 km de la carrera y la
persona toca su sitio; si no, error y nada guardado. Desde §13.8 el texto **no tiene `name`**: no
viaja con la petición, solo en el POST de «Buscar». «Dirección» en la lista de «no preguntar nunca» es la dirección postal
como dato de **contacto o identidad**; aquí no se guarda dirección alguna. **OK**, con una
excepción escrita y acotada en A-01 (y su comprobación en **A-10**) y la fila nueva en REGISTRO §2.1.

### 13.4 Nominatim: quién es y qué recibe

**Norma.** RGPD 4.9, 28, 13.1.e-f, 44-45; cdo. 26.

**Veredicto. OK, nombrándolo.** No hay contrato con la OSMF y ella decide sus fines (analiza las
búsquedas, guarda registros por interés legítimo): **no es encargado** (art. 28), es
**destinatario** (4.9) que trata lo que recibe como responsable. Recibe el **texto**, la IP de
**nuestro** servidor y nuestro User-Agent; ni nombre, ni la IP de la persona, ni fecha, ni carrera
(solo una caja de ~30 km de lado). Para ella, sin medios para reidentificar, probablemente **no es
dato personal** (cdo. 26; C-413/23 P), pero **por prudencia se informa como destinatario**, con su
país (13.1.e-f): **Reino Unido**, con **decisión de adecuación** vigente hasta el 27-12-2031 (art.
45; IP/25/3059); los Países Bajos son UE. Su política pide no mandarle datos personales: se manda
solo el texto y se pide «sin piso ni puerta». Antes de este cambio el editor del entrenador **ya**
buscaba en Nominatim sin que la política lo nombrara: este paso lo cierra. El enlace «↗» del
editor abre el punto en openstreetmap.org desde el navegador del entrenador: consulta suya, sin
nadie detrás.

### 13.5 La primera capa (TEXTOS §1.1) y la política

LOPDGDD 11.2 no exige los destinatarios en la primera capa, pero la fila «Quién más los trata»
decía «Nadie los recibe para sus propios fines», que **dejaría de ser cierto** (5.1.a) con la
búsqueda: se corrige (con «mi hotel» encendido) y se añade a «Para qué». La línea junto a «Buscar»
informa **en el momento** (WP260 rev.01, información por capas; §13.8). Política de Nexo:
**`privacidad-2026-12-01.1`**, punto 14 («Dónde te alojas») y punto 6 (Nominatim).

### 13.6 Versión nueva y aviso

**Norma.** RGPD 12.1 y 13 (informar al recoger); la propia política, punto 15 («si cambia algo
importante se avisa dentro de la app»).

**Veredicto. Versión nueva de `terminos`.** Un dato y un destinatario nuevos son «algo importante»:
**`terminos-2026-12-01.1`**, con su novedad (`NOVEDAD_DE_LA_VERSION`); Nexo la pide al entrar. La
RLS del chat compara `>= 'terminos-2026-11-29.1'`: la nueva no cambia quién puede leer el chat. La
casilla `informe_carrera` pasa a **`pc-condiciones-borrador-2026-12-01.1`** sin cambiar su texto:
dice «He leído la información básica», que ahora es otra, y la prueba tiene que señalar cuál vio
(5.2 y 7.1). **No hace falta migración**: las versiones son constantes de
`lib/consentimientos/textos.ts` y la base solo comprueba su forma (`consentimientos_version_forma`).

### 13.7 Lo que queda

- **Caché** (no es ley): la política de uso de Nominatim pide a las apps caché; aquí **no se
  guarda a propósito** (lo escrito no se conserva) y el volumen es mínimo. Si Nominatim lo pidiera,
  un caché de **solo** texto → punto, sin petición asociada y con plazo corto. 🟧
- Los topes de la base (IP 3/h) van con la petición, no con «Buscar». Desde §13.8 «Buscar» tiene
  su propio tope **por huella de IP** (10 cada 10 min), pero **en memoria de cada instancia**: en
  Vercel no es un tope global (lo completan BotID, trampa, hora firmada y una por segundo). Si se
  ve abuso, el tope a la base (una RPC con migración). Bajo.
- Si alguien escribe la dirección de su casa, la OSMF recibe una calle y un número **sin nadie
  detrás**, y nosotros guardamos un punto a ~100 m de su casa durante el plazo del informe. R-28
  de la EIPD. **Bajo.**

### 13.8 La búsqueda INTERACTIVA, antes de la casilla final (1-dic, tarde)

**Decisión del dueño (1-dic):** que buscar el alojamiento sea interactivo. **Lo que hace el código**
(leído y probado): (1) un botón **«Buscar»** (o Intro) llama a una acción del servidor
(`buscarHotelPublico`, `buscar-hotel-publico.ts` de Nexo) con la **misma barrera** que pedir el plan
(campo trampa, hora firmada, BotID en Vercel) y un **tope por huella de IP** (nunca la IP en claro);
el servidor pregunta a Nominatim **una vez por pulsación** (nunca al teclear: su política prohíbe
autocompletar), en la fila de 1/s, y devuelve hasta **cinco sitios** con un nombre corto (nombre ·
calle y número · pueblo, datos públicos de OSM), el punto **ya redondeado** y la distancia a la
salida; (2) la persona toca el suyo: la lista y lo escrito **se borran de la pantalla**; (3) lo
confirma y lo ajusta en un **mapa dibujado con la base propia de la carrera** (`mapa_base`, el SVG
de la guía): **sin teselas de terceros**, el navegador no pide nada a nadie al pintarlo ni al mover
el punto; (4) al enviar viaja **solo el punto** en un campo oculto («lat,lon», 3 decimales); el
campo de texto no tiene `name`, y el servidor, al pedir, **ya no busca nada**: un texto o más
decimales en ese campo se rechazan (`hotelDelCampo`, con tests). Pegar un punto o un enlace de
Google Maps u OpenStreetMap se lee **en el navegador** (`leerPuntoEscrito`), sin llamar a nadie.
Junto al botón, en el momento: «Se busca en OpenStreetMap desde nuestro servidor, sin nada tuyo;
no guardo lo que escribas.» El editor del entrenador usa el mismo mapa (`MapaDelHotel`).

**El cambio que importa:** antes, lo escrito salía a Nominatim **solo** con la casilla de las
condiciones marcada (§13.2); ahora sale **antes**, cuando la persona pulsa «Buscar». ¿Se sostiene?

| Norma | Veredicto | Por qué |
|---|---|---|
| **6.1.b** (licitud) | **OK** | Cubre también las **medidas precontractuales «a petición del interesado»**: pulsar «Buscar» es una petición expresa e inequívoca de que le encontremos su alojamiento para el plan que va a pedir. No se busca nada que no pida (ni al teclear, ni al abrir el plegable, ni al enviar). Si abandona, no queda nada. No hace falta el consentimiento (6.1.a) ni esperar a la casilla: la casilla final prueba que leyó la información, no es la base. |
| **5.1.c** (minimización) | **OK** | A Nominatim, solo el texto (sin la IP de la persona, sin fecha, sin carrera más que una caja de ~30 km); de vuelta, solo puntos redondeados y nombres públicos; lo escrito y la lista **no se guardan ni se registran** y la pantalla los olvida al elegir; a la base, solo el punto. Respecto a antes, se **reduce** lo que viaja al enviar (ya no va el texto). |
| **13** (informar al recoger) | **OK** | La línea junto a «Buscar» informa **en el momento** de la búsqueda (qué, a quién —OpenStreetMap— y que no se guarda); la primera capa entera está en la misma página antes del botón final (Nominatim con su país y su adecuación en «Quién más los trata», TEXTOS §1.1) y la política lo detalla (§6 y §14 de `privacidad-2026-12-01.1`). Información por capas (WP260 rev.01). |
| **25** (protección desde el diseño) | **OK** | Búsqueda solo con el botón; el servidor hace de proxy (la IP de la persona no llega a OSM); el mapa, con nuestros datos (sin teselas de terceros); el punto, redondeado en el servidor antes de salir; por defecto, vacío y plegado; el campo de texto, fuera del envío. |

**Conclusión: se sostiene.** No cambia el dato ni el destinatario ya informados, solo el momento
(antes de la casilla, a petición expresa): **no hace falta versión nueva** de la política ni de la
casilla; la primera capa no cambia de texto. Nada que rechazar.

**Lo que queda:** el tope por IP es por instancia (§13.7); los nombres de los sitios que devuelve
Nominatim se pintan como texto (React los escapa), no como HTML.

### 13.9 Los enlaces a Google Maps de los sitios del informe (2-dic): una línea de transparencia, sin versión nueva

**Qué hay.** Desde el 1-dic los sitios PÚBLICOS del informe, de la guía y de Nexo (salida, meta,
consigna, cajones, dorsal, feria y lo del entorno de OpenStreetMap) llevan un enlace «Mapa» o
«Cómo llegar» a Google Maps (`lib/preparacion-carrera/enlace-al-mapa.ts`). En la URL solo van las
coordenadas del sitio (5 decimales) o la dirección que publica la organización; «Cómo llegar» va
**sin origen** (el móvil pone el suyo). El hotel de la persona **nunca** va en una URL, ni como
origen ni como sitio. El PDF no pide nada a Google: son enlaces que solo se abren al pulsarlos.

**La línea** (decisión del dueño, 2-dic; `ENLACES_A_GOOGLE_MAPS`, `lib/consentimientos/textos.ts`,
ESPEJO): «Los sitios del informe llevan un enlace a Google Maps. Solo se abre si lo pulsas: tu
navegador va entonces a Google, que trata tus datos con su propia política. En el enlace solo va el
sitio (público), nunca tu hotel ni datos de tu informe; el PDF no se conecta a Google por sí solo.»
Va en la primera capa del formulario público («Quién más los trata», TEXTOS §1.1) y en la política
de Nexo («Preparar la carrera», junto a «Dónde te alojas»).

| Norma | Veredicto | Por qué |
|---|---|---|
| **5.1.a** (transparencia) | **OK** | Sin la línea, «Nadie los recibe para sus propios fines» es exacto respecto a NUESTROS datos, pero la persona podría creer que abrir el enlace es seguir dentro del servicio. La línea dice quién trata qué cuando lo pulsa (Google, con su política) y qué NO viaja (su hotel, su informe). |
| **13.1.e** (destinatarios) | **No aplica: no hay destinatario nuevo** | Destinatario es a quien el responsable **comunica** datos (art. 4.9). Nosotros no enviamos nada a Google: la URL lleva un dato público (el sitio) y la petición la hace el navegador de la persona cuando ella lo decide, como cualquier enlace externo. Lo que Google recoja entonces (su IP, sus cookies) lo trata Google como responsable propio, por una acción de la persona, no por una comunicación nuestra. |
| **13.3** (nuevo fin) | **No aplica** | No hay tratamiento nuevo ni fin nuevo: los datos del informe siguen igual y con los mismos destinatarios. |
| **5.1.c y 25** | **OK** (ya lo era) | Solo sitios públicos, coordenadas a ~1 m, sin origen ni nada nuestro en la URL (`enlace-al-mapa.ts`; prueba: `lib/consentimientos/casillas-publicas.test.ts`). |

**Sin versión nueva** (ni `terminos-2026-12-01.1` / `privacidad-2026-12-01.1` ni
`pc-condiciones-borrador-2026-12-01.1`): la línea **informa mejor** de lo que ya pasa, no cambia
ningún dato, fin ni destinatario de los que ya se aceptaron. Volver a pedir la aceptación (como el
1-dic con «dónde te alojas» y Nominatim, §13.6) solo se justifica con un cambio que la persona tenga
que conocer ANTES de que se use (art. 13.3 y la promesa del punto 15 de la política); aquí no hay
uso nuevo de sus datos. Lo conservador sería subir la versión, pero exigir otra aceptación a todos
por una aclaración que no les pide decidir nada iría contra la claridad (art. 12.1: información
concisa) y no añade garantía. Pruebas: `app/privacidad/page.test.tsx` (Nexo: la línea, junto a
«Dónde te alojas», y la versión sin tocar) y `casillas-publicas.test.ts` (la línea y lo que promete,
contra el código).

## 14. «Generar y entregar al recibir» (2-dic-2026, migración 52)

**La decisión del dueño.** Un interruptor por entrenador, **apagado por defecto**: encendido, la
petición del formulario público se genera con la IA y se **entrega en el enlace personal sin que
el entrenador la revise**, para que él pueda probar el flujo sin esperar. Lo enciende y lo apaga
él en Competiciones («Entregar el plan nada más recibir la petición, sin revisarlo yo»).

### Fuentes leídas hoy (2-dic)

RGPD arts. 5.1.a, 5.1.d, 5.2, 7.1, 12.1, 13.1.c y 13.2.f, 22 y 25 (el texto de §0, sin reformas en
vigor); considerando 71 y WP251 rev.01 (§1); LOPDGDD arts. 7 y 11 (§0); RIA art. 50.1, 50.2 y 50.4
(texto de 2024; las fechas del 2026/1744 como en §7, **[VERIFICAR en el DO]** sigue abierto);
Política de uso de Anthropic (12-11-2026: menores, §6). Una cita: RGPD 22.1, «una decisión basada
únicamente en el tratamiento automatizado».

### 14.1 Veredictos

| Norma | Veredicto | Por qué y lo conservador que se elige |
|---|---|---|
| **22** (decisión solo automatizada) | **No aplica** | Lo mismo que la D-7 (§1): el plan es una **pauta** que la persona sigue o no; nadie decide con él nada sobre ella, ni le da o quita un derecho, un servicio o un acceso (C-634/21 *SCHUFA*: «decisión» es la que otro toma con el resultado). Que nadie revise el texto no lo convierte en decisión. Aun así se da lo que pediría el 22.3: **intervención humana** (el entrenador lo tiene en «Por revisar» y puede mandar otra versión al mismo enlace), **expresar su punto de vista** (el contacto del enlace) e información previa (13.2.f, aunque aquí no sea obligatoria). |
| **5.1.a y 13.1.c** (lealtad, transparencia) | **Obliga a cambiar la primera capa y la política** | La primera capa y la política (punto 14) decían «tu entrenador lo revisa antes de dártelo»: con el interruptor encendido sería falso. Encendido, la página enseña la **variante** de «Para qué» (TEXTOS §1.1) que lo dice **antes** de pedir, y la política lo explica (§14.4). La firma en primera persona («Lo he revisado y aprobado yo…») **no** puede salir: en su lugar, **una sola línea en el cierre, donde iba la firma** (`lineaDeLaAutoria`, `lib/preparacion-carrera/modelo.ts`, ESPEJO): «Plan generado automáticamente a partir de tus respuestas; parte del texto lo redacta una IA sobre cifras calculadas con reglas. {entrenador} puede revisarlo y mandarte una versión nueva a esta misma página.» En el enlace, en el PDF y en el A4 del entrenador. **Arriba del plan y antes de las cifras, nada de esto** (decisión del dueño, 4-dic: §14.6). |
| **5.2 y 7.1** (poder demostrarlo) | **Versión propia de la casilla** | La casilla dice «He leído la información básica»; con el interruptor encendido esa información es otra. Mismo texto, versión **`pc-cond-auto-borrador-2026-12-02.1`** (`VERSION_CASILLA_CONDICIONES_AUTO`), y la base **solo** entrega sin revisar si la casilla de la petición es esa variante (`private.informe_auto_motivo` → `sin_aviso`): nadie recibe un plan sin revisar sin que se le haya dicho antes. La variante sale de **lo que se le enseñó** (campo oculto de la página), no del interruptor en el momento de enviar. |
| **6.1.b** (base) | **Sin cambios** | Sigue siendo preparar y dar el plan que pide; dárselo antes no es un fin nuevo (13.3 no aplica). |
| **5.1.d y 25** (exactitud, protección por defecto) | **OK con las salvaguardas** | El riesgo es el **contenido** (EIPD R-02, R-03), ahora sin la red del entrenador. Por eso: las **cifras** salen siempre de las reglas (la IA no escribe cifras); cada sección de la IA pasa su **validador** o se queda con el texto de las reglas (`aplicarRedaccion`); encima, la **validación entera** de aprobar (`validacionFinal`): si algo no pasa, **no se entrega** y queda en borrador para él; lo entregado así deja la D-7 en **`revisar`** (nada más sale solo encima de algo que nadie ha revisado). Apagado por defecto (25.2). |
| **Menores** (LOPDGDD 7; §6; Anthropic) | **Solo 18 o más** | Se extiende la decisión de §6 («IA solo con `adulto === true`»): con 14-17 la petición **espera al entrenador** como siempre (la base lo mira al abrir y al entregar: `menor`). Con menos de 14 no se puede pedir. |
| **RIA 50.1 y 50.2** | **Igual que antes; el 50.2 sigue pendiente** | El informe dice que parte del texto lo redacta una IA en la línea del cierre (`lineaDeLaAutoria`; hasta el 4-dic, en la tira «Antes de usar»: §14.6), y el formulario lo dice antes de pedir. La marca legible por máquina del PDF/HTML (§7; cambio 9 de §11) **sigue pendiente**, como antes de esto. El **50.4** (texto publicado para informar al público de asuntos de interés público) **no aplica**: es un plan personal. |
| **Gasto y abuso** (EIPD R-06, R-27) | **Tope diario** | `max_entregas_automaticas_dia` (10 por entrenador y día UTC, parámetro de la base), contado **al abrir** (también las que fallan) en un contador que no baja si la persona borra su petición; pasado, la petición espera. Encima, los topes de siempre del formulario (IP, global) y BotID. |

### 14.2 Cómo se dispara (sin servicios de pago ni variables nuevas)

Nexo, al guardar la petición, avisa a la app del entrenador **después de responder** (`after`) con
un `POST /api/preparar-carrera/al-recibir` **firmado** (HMAC con una clave derivada del secreto
`preparar_carrera` que ya tienen las dos apps; la firma ata el expediente y la hora, 5 min). Solo
viaja el id del expediente. La base decide (`informe_auto_abrir`); la app del entrenador genera,
valida y entrega con el secreto, sin sesión (`informe_auto_entregar`). Si el aviso no llega o algo
falla, la petición queda en su bandeja con el motivo, como hoy: **nunca se pierde**. El historial
dice que lo hizo el **sistema** (`por` null, motivo `entrega_automatica`) y la bandeja lo pone en
«Por revisar» como «Entregado automáticamente · sin revisar».

### 14.3 Lo que no se permite

Nada se rechaza: con lo de arriba, la decisión es lícita. Lo que **no** se permite, a propósito:
(1) que llegue sin revisar a quien no vio el aviso (la casilla de siempre) o a un menor; (2) que la
firma del entrenador diga que lo revisó; (3) que la D-7 encima salga sola; (4) que un atleta de
Nexo o un externo lo reciban así (solo la petición pública).

### 14.4 ¿Versión nueva?

- **Política de privacidad de Nexo: sí, `privacidad-2026-12-02.1`** (punto 14, «Entrega
  automática»): el texto cambia, y lo de antes («lo revisa y lo aprueba él antes de que te llegue»)
  ya no siempre es cierto (5.1.a).
- **`terminos` (lo que Nexo vuelve a pedir al entrar): no.** A quien tiene cuenta no le cambia
  nada (la entrega automática es solo del formulario público): no hay uso nuevo de sus datos (13.3),
  y pedirle otra aceptación por algo que no le afecta iría contra la claridad (12.1), como en §13.9.
- **Casilla de las condiciones: sí, solo en la variante** (`pc-cond-auto-borrador-2026-12-02.1`),
  por 5.2 y 7.1 (§14.1). La de siempre no cambia.

### 14.5 Lo que queda

- El riesgo del contenido sin revisión (EIPD **R-29**) queda **bajo-medio**: aceptable para lo que
  es, que el entrenador pruebe el flujo. Lo conservador: encenderlo para probar y **apagarlo** antes
  de repartir el enlace a gente de verdad, o mirar «Por revisar» a diario mientras esté encendido.
- La marca de IA legible por máquina en el PDF (§7), pendiente como antes.

### 14.6 Nota del 4-dic-2026: los avisos de la IA y de «sin revisar», al cierre

**La decisión del dueño.** Nada de la IA ni de la revisión arriba del plan: ni en la tira «Antes de
usar» (web y PDF), ni en la banda «Listo» del enlace (dice «Entregado el {fecha}»), ni en la espera
(«Aparecerá aquí en unos minutos», sin mencionar la revisión). En su lugar, **una sola línea
discreta y en positivo en el cierre**, donde iría la firma: `lineaDeLaAutoria` (`modelo.ts`, ESPEJO;
la pintan `informe-impreso.tsx` y el A4 `informe-carrera.tsx`). Sin revisar, ocupa el sitio de la
firma y dice las dos cosas (automático e IA) y que el entrenador puede mandar otra versión a la
misma página; revisado y con IA, solo «Parte del texto lo redacta una IA sobre cifras calculadas
con reglas.», junto a su firma. La firma en primera persona sigue sin salir si nadie lo revisó
(§14.3 (2)). «Antes de usar» conserva el descargo médico entero (TEXTOS §4.2) y «Puede contener
errores: si algo no te cuadra, no lo sigas y pregunta».

**Por qué sigue siendo lícito:**
- **13.1.c** (informar al recoger los datos): lo que hace falta saber para decidir se dice **antes
  de pedir**. La primera capa del formulario y la casilla `pc-cond-auto-borrador-2026-12-02.1`
  avisan de que el plan puede llegar sin revisar y de la IA; no cambian (§14.1, 5.2 y 7.1).
- **5.1.a** (lealtad): el plan sigue diciendo la verdad, en una línea legible del propio plan, y
  nunca insinúa que él lo revisó (sin su firma; «Entregado», no «lo ha revisado»).
- **RIA 50.2** (marca legible por máquina): igual que antes, pendiente (§7). El 50.1 (avisar de que
  se habla con una IA) es del chat, que sigue avisando al empezar (`chat-modelo.ts`, sin cambios).

Sin versión nueva: no cambia la casilla, ni la política, ni lo que se pide (13.3 no aplica).

### 14.7 Decisión del dueño, 4-dic-2026: ninguna afirmación sobre la revisión (sustituye a lo de §14.1 y §14.6 que diga lo contrario)

**La decisión.** Ningún texto que ve el corredor habla de la revisión del entrenador, **ni para decir
que la hay ni que no**: ni la venta (portada del formulario, imágenes, guía y su gancho), ni la página
del enlace («Pedido», «Cómo va», la espera, «Listo»), ni las dos capas de información, ni la política
de Nexo (punto 14), ni el cierre del plan. La venta dice lo que es: «Soy {entrenador}: te lo preparo
con tus datos, para tu carrera» (`PROMESA_DEL_PLAN`, `lib/preparacion-carrera/compartir/textos.ts`,
un sitio). La línea del cierre (`lineaDeLaAutoria`, ESPEJO) queda en «Plan generado automáticamente a
partir de tus respuestas; parte del texto lo redacta una IA sobre cifras calculadas con reglas.». La
firma en primera persona («Lo he revisado y aprobado yo…») **sigue sin salir** cuando no lo ha revisado:
esa sí lo afirmaría (§14.3 (2)). Lo de la IA y el descargo («pauta orientativa, no consejo médico»)
siguen a la vista donde estaban. El validador del texto rechaza que la IA afirme o niegue la revisión
(`afirma_revision`, `frases-prohibidas.ts`, ESPEJO).

**Por qué se sostiene.**
- **5.1.a (lealtad)**: no hay ninguna afirmación sobre la revisión, así que no hay nada engañoso que
  corregir. Lo que sí se afirma es verdad: cómo se hace (reglas y una IA) y cuándo llega.
- **13.1.c y RIA 50**: la generación automática y con IA queda informada (la completa: «Las cifras
  salen de reglas… y parte del texto lo redacta una inteligencia artificial. Si tienes 18 años o más,
  te llega en unos minutos»; el cierre del plan; el chat, al empezar).
- **22**: sigue sin aplicar (§14.1): una pauta, sin efectos jurídicos. La intervención humana existe
  (el entrenador tiene los entregados en «Por revisar» y puede mandar otra versión).
- **La casilla** `pc-cond-auto-*` sigue siendo la misma **variante** (la base solo entrega sola con
  ella, `private.informe_auto_motivo`); su texto visible solo dice «He leído la información…».

**El riesgo, dicho.** Hasta el 3-dic, §14.1 exigía decir **antes de pedir** que con 18 o más el plan
podía llegar sin revisar. Ahora esa información **no se da** en ninguna capa: es la decisión del
dueño, que asume que callar sobre la revisión no es engañoso porque nada la promete. Lo conservador,
si un día se discute: una frase sobria y sin destacar solo en la información completa («Con la
entrega inmediata, el plan te llega al momento y tu entrenador puede revisarlo después»), que se
añade sin tocar la primera capa (subiría la versión de la casilla). **Condición para que esto sea
lícito y no solo cómodo:** que ningún texto vuelva a prometer la revisión (lo vigila el validador para
la IA y `git grep -i revis` en los textos públicos) y que el entrenador mire de verdad «Por revisar».

## 15. La primera capa del formulario, corta, y la completa en su página (3-dic-2026)

**Qué cambia (decisión del dueño, 3-dic: la tabla entera antes del botón afeaba el formulario).**
Antes del botón, a la vista y sin plegar, va una **capa corta**; la tabla de §1.1 de siempre pasa
**palabra por palabra** a `/preparar/{entrenador}/privacidad` (con su interruptor, como el
formulario), que el enlace «Información completa sobre tus datos» abre en **otra pestaña**. Textos:
`informacionBasicaDelFormulario` e `informacionCompletaDelFormulario` (`lib/consentimientos/textos.ts`,
ESPEJO); las frases comunes salen de una función cada una. TEXTOS §1.1; CHECKLIST A-02.

**Normas.** RGPD 12.1 (forma concisa, transparente, inteligible y de fácil acceso) y 13 (en el
momento en que se obtienen); **LOPDGDD 11.1** (se puede cumplir el 13 dando la información básica «e
indicándole una dirección electrónica u otro medio que permita acceder de forma sencilla e inmediata
a la restante información») y **11.2** (la básica lleva, al menos, la identidad del responsable, la
finalidad y la posibilidad de ejercer los derechos de los arts. 15 a 22; y, si hay perfiles, decirlo);
WP260 rev.01 §§ 35-38 (enfoque por capas: la primera, con la finalidad, la identidad del responsable
y los derechos, y con lo que más impacto tiene o **sorprendería**); AEPD, *Guía para el cumplimiento
del deber de informar* (la tabla de información básica).

| Norma | Veredicto | Por qué |
|---|---|---|
| **LOPDGDD 11.2** (mínimo de la primera capa) | **OK** | Responsable y contacto; para qué (el plan y «Avisos de Nexo»); el perfil («Las cifras se adaptan a tu objetivo y a tu nivel. No se toma ninguna decisión automática que te afecte»: el 22 no aplica, §14.1); los derechos, con su nombre (acceder, corregir, borrar, limitar, oponerse, portabilidad) y dónde ejercerlos, y la AEPD. |
| **LOPDGDD 11.1 y RGPD 12.1** (acceso sencillo e inmediato) | **OK** | Un toque, en el mismo medio y antes del botón; la frase de delante dice qué hay detrás (por qué podemos, quién más, cuánto tiempo). Otra pestaña: el formulario se queda como estaba (nada que rellenar otra vez, que disuadiría de leerlo). |
| **RGPD 5.1.a y WP260 §38** (lo que sorprendería) | **OK, a la vista** | Se queda delante: «La IA nunca recibe tu nombre, tu correo ni dónde te alojas» (la IA es lo que más preguntan; CHECKLIST A-02 lo pedía en §1.1) y, con la entrega automática encendida, la variante **entera** de «Para qué» en negrita (que llega **sin que él lo haya revisado**; §14.1 exige decirlo **antes** de pedir). |
| **Destinatarios y base en la primera capa** (la guía de la AEPD los pone en su tabla) | **OK en la completa** | La LOPDGDD 11.2 (posterior a la guía) no los exige en la básica; §13.5 ya lo dijo de Nominatim, que además se informa **en el momento** junto a «Buscar» (§13.8). Sin la frase «Nadie los recibe para sus propios fines» en la corta, no queda nada inexacto (5.1.a). Google Maps (§13.9) es transparencia, sin destinatario: va en la completa. |
| **RGPD 5.2 y 7.1** (poder demostrar qué vio) | **Versión nueva de la casilla** | La casilla dice «He leído la información básica…»; lo que tiene a la vista ya no es la tabla, es la capa corta. Como el 1-dic y el 2-dic: **mismo texto, versión nueva**, `pc-condiciones-borrador-2026-12-03.1` y, con la entrega automática, `pc-cond-auto-borrador-2026-12-03.1` (sigue empezando por `pc-cond-auto-`, lo único que mira la base, migración 52: nada que migrar). «Avisos de Nexo» no sube: su casilla se explica sola (quién, qué, que es aparte y cómo retirarlo). |
| **13.3 y la política** | **Sin cambios** | No hay dato, fin ni destinatario nuevos: la política (`privacidad-2026-12-02.1`) y `terminos` no suben. |

**Conclusión: se sostiene.** Lo que queda: que el abogado mire la capa corta con el resto (⚖️ AB-11);
la versión de las casillas sigue diciendo «borrador».

## 16. Interruptor general, entrega con retraso y aviso «ya está listo» por correo (3-dic-2026, migración 55)

**Las decisiones del dueño (3-dic).** El enlace público se comparte en una historia de Instagram y
la gente lo abre en el navegador de la app y pierde la página. (1) Un **interruptor general** del
dueño enciende «Generar y entregar al recibir» (§14) para todos los entrenadores; cada uno puede
apagar el suyo y **su apagado manda**; los menores siempre esperan. (2) El plan se genera y se
valida al momento, pero se **entrega con retraso** (`retraso_entrega_automatica_min`, 120 por
defecto, 0–1440): mientras, el entrenador lo ve en «Por revisar» («Se entrega a las HH:MM»), puede
**detenerlo** o editarlo y aprobarlo ya. La entrega es **perezosa** y la decide la base cuando
alguien mira (el enlace, la bandeja, el barrido). (3) En el enlace, tres recordatorios que **no
guardan nada**: un .ics hecho en el navegador, «Envíatelo por WhatsApp» (`wa.me` sin número) y,
dentro de Instagram/Facebook/TikTok, «Ábrelo en Safari/Chrome». (4) Un **correo opcional** solo
para avisar «Tu plan está listo» con su enlace, por Resend, **apagado** mientras no estén
`RESEND_API_KEY` y `CORREO_REMITENTE`.

### Fuentes leídas hoy (3-dic)

RGPD arts. 5.1.a, 5.1.b, 5.1.c, 5.1.e, 5.1.f, 6.1.b, 7.1, 12.1, 13, 25, 28.3.a, 32 (texto del DO en
el BOE, DOUE-L-2016-80807, **sin reformas en vigor**: el ómnibus sigue en trílogo, como en §0);
LOPDGDD arts. 7 y 11 (consolidada, última actualización 27-12-2025, como en §12); LSSI arts. 20, 21
y anexo f) (consolidada, última actualización 23-01-2025, como en §8 y §12). Una cita: LSSI anexo f),
la comunicación comercial es la «destinada a la promoción, directa o indirecta, de la imagen o de los
bienes o servicios de una empresa».

### 16.1 Veredictos

| Norma | Veredicto | Por qué y lo conservador que se elige |
|---|---|---|
| **28.3.a** (el encargado, solo con instrucciones del responsable) — el **interruptor general** | **OK con condiciones** | El responsable de cada formulario es su entrenador (§3); la plataforma es encargada. Un valor **por defecto** que él ve («general» junto a su interruptor) y cambia cuando quiera es una configuración suya (cláusula 3 del encargo: «según este texto y lo que configures»), no un fin propio de la plataforma. Condiciones: (1) **su apagado manda**, también si apaga lo que venía del general (la base apunta la hora siempre: `entrega_al_recibir_activa`); (2) **avisar a cada entrenador antes de encender el general** (o al darle de alta), como pide la cláusula 3 por lealtad; hoy hay **un** formulario (Borja) y ya lo tenía encendido por su elección: encender el general no cambia nada para nadie hoy; (3) los menores, nunca (§14). |
| **5.1.a y 13** (la primera capa) — el **retraso** | **Obliga a cambiar el texto y la versión** | «Te llega en unos minutos» deja de ser cierto. Con retraso, la variante de «Para qué» dice que llega «**a la hora que te decimos al pedirlo**, sin que él lo haya revisado; hasta esa hora puede revisarlo o pararlo». Texto **genérico a propósito**: el número exacto de minutos no entra en el texto (lo enseña su enlace al pedir), así un cambio del parámetro no cambia lo que se informó. Versión **`pc-cond-auto-borrador-2026-12-03.2`** (`versionDeLaCasillaDeCondiciones`), que la base sigue aceptando (`pc-cond-auto-%`). La política sube a **`privacidad-2026-12-03.1`** (punto 14); `terminos` **no** (§14.4). |
| **22** (decisión automatizada) | **No aplica** (como §14.1) | El retraso añade intervención humana posible **antes** de que llegue. |
| **5.1.c y 25** (minimización) — los **recordatorios** | **OK** | El .ics se hace en el navegador (sin servidor), WhatsApp recibe solo lo que la persona decide mandar (sin número nuestro), la detección de la app lee el agente de usuario **en su navegador** y no se registra: **ningún dato nuevo**, ni cookies, ni analítica. No sube ninguna versión (§13.9: transparencia sin destinatario nuestro). |
| **6.1.b** (base) — el **correo del aviso** | **OK** | Lo pide la persona como parte del servicio («avísame cuando esté listo»). Opcional y con casilla propia. |
| **5.1.c y 5.1.e** (lo justo, lo justo el tiempo) — el correo | **OK, mejor que §12.2** | Se guarda **solo** para ese aviso, **aparte** de la petición (`private.informes_avisos_listo`; `peticiones_informe.email` queda con el relleno: el `p_aviso_por_correo` de la 41 se deja de usar) y se **borra al enviarlo**, al quitarlo desde el enlace, al verlo ella ya listo, a los tres fallos o con la petición (cascada), lo que llegue antes. El tope de 3 al día por correo (S-06) también cuenta aquí. |
| **5.1.f y 32** (seguridad) — **el enlace dentro del correo** | **OK con condiciones; cambia §12.2(2)** | §12.2 pidió el aviso **sin** el enlace personal, por si el correo era de otro. El dueño lo pide **con** el enlace, y sin él el aviso no sirve para lo que se quiere (recuperar la página perdida en Instagram). Se acepta porque el riesgo queda **bajo** con: (1) **solo 18+** (la base devuelve `menor`; el formulario no enseña la casilla a 14-17); (2) el correo lo **escribe la propia persona** y su enlace le **enseña a qué correo va** («Te aviso en a•••@gmail.com · Quitar») durante la espera; (3) **un solo** correo, sin cifras del plan ni datos de salud, asunto sin la carrera; (4) correo **y** enlace **cifrados** (AES-256-GCM, clave derivada del secreto que solo tienen los servidores): la base sigue sin ver la ficha en claro (§12.1); (5) el tope por correo. Lo que **no** se acepta: mandarlo a menores, mandarlo más de una vez o guardarlo después. |
| **LSSI 20 y 21** | **No aplica el 21** | Es un aviso del servicio que la persona pide, sin promoción (anexo f): **no es comercial**. Sin ofertas, sin «Avisos de Nexo», sin enlaces a otros servicios. El remitente identificado (LSSI 20, buena práctica): `CORREO_REMITENTE` con nombre y el pie con el entrenador y la política. |
| **13 y 28** (Resend) | **OK al activarlo, no antes** | Resend pasa a recibir datos (correo y enlace) **solo** con las dos variables puestas: hasta entonces no se nombra (§12.7). Al activarlo: su DPA, la base de la transferencia a EE. UU. (DPF o cláusulas tipo **[VERIFICAR]**), el aviso de **15 días** a los entrenadores (cláusula 6 del encargo; ya está en su lista «cuando se active»), y la primera capa y la política lo nombran **solas** (abajo). |

### 16.2 La versión sube sola cuando el campo se enseña (el mecanismo)

Un solo interruptor de verdad: `enviadorDelEntorno().real` (`correo.ts`, ESPEJO), que es `true`
**solo** con `RESEND_API_KEY` y `CORREO_REMITENTE` válidas. De él cuelga todo lo visible, en los
dos sentidos: (1) el formulario enseña la casilla «Avísame por correo…» (y solo a 18+); (2) la capa
corta y la completa añaden la frase del correo, Resend en «Quién más» y el plazo en «Cuánto
tiempo»; (3) la casilla de las condiciones se guarda con **`-c`** al final de su versión
(`versionDeLaCasillaDeCondiciones`: p. ej. `pc-cond-auto-borrador-2026-12-03.2-c`), porque la
información básica que dice haber leído es otra (5.2, 7.1); (4) la política añade su párrafo y a
Resend en el punto 6, y su versión lleva **`-c`** (`privacidad-2026-12-03.1-c`). **Sin las
variables no cambia ni una coma ni una versión**; el día que el dueño las pone (y redespliega), todo
sube a la vez, sin tocar código. Probado: `lib/preparacion-carrera/aviso-listo.test.ts`,
`components/preparacion-carrera/recordatorios-del-plan.test.tsx`, `app/privacidad/page.test.tsx`
(Nexo).

### 16.3 Lo que queda

- **R-29** (contenido sin revisar) baja de **bajo-medio** a **bajo** con el retraso (el entrenador
  puede pararlo antes); con el general encendido para gente de verdad, mirar «Por revisar» a diario
  sigue siendo lo conservador. **R-30** nuevo (el enlace en un correo mal escrito): **bajo**, con las
  condiciones de §16.1.
- La marca de IA legible por máquina en el PDF (§7), pendiente como antes.

### 16.4 Para activar el correo (el dueño, en este orden)

1. Dominio propio con SPF, DKIM y DMARC en Resend (cuenta gratuita: 3.000 correos/mes, 100/día).
2. DPA de Resend aceptado y guardado; la transferencia apuntada en REGISTRO §3 (J-04).
3. Aviso a los entrenadores con 15 días (cláusula 6 del encargo).
4. En **las dos** apps de Vercel: `RESEND_API_KEY` y `CORREO_REMITENTE` («Nombre <avisos@dominio>»);
   redesplegar. Desde ese despliegue, el campo se ve y las versiones llevan `-c`.
5. En Supabase (SQL Editor): los dos secretos en Vault (`preparar_carrera_firma` = el mismo valor
   que `PREPARAR_CARRERA_DB_SECRET`; `preparar_carrera_url` = la dirección de la app del
   entrenador) y después `docs/entregables/aplicar-en-supabase/55b-programador-aviso-listo.sql`
   (instala pg_cron y pg_net y programa el barrido cada 5 minutos, gratis; sin él, el aviso solo
   sale con el cron diario de las 5:15 UTC).

## 17. Los hidratos de entreno y la sesión larga pasan a usarse (4-dic-2026, pc-reglas-1.5)

**Qué cambia.** Ningún dato nuevo. Dos respuestas que ya se guardaban pasan a mover el plan:

- `hidratos_entreno_g_h` (en tramos): la banda de hidratos del día de la carrera no pasa de lo
  que ya toma + un escalón (R1), y el plan dice cuántas semanas entrenarlo para subir y si da
  tiempo (R2). Antes ya decidía la banda de la prueba larga (29-nov) y el nivel de la carga (3-dic).
- `sesion_larga_min` (en tramos; **la página pública no la pregunta**, solo el entrenador al
  lanzar): un aviso de una línea si su tope no llega al 60 % del tiempo previsto, con la
  sugerencia de salir en la mitad lenta de su rango (R8). No mueve ninguna cifra.

**Fuentes leídas hoy (4-dic).** RGPD arts. 5.1.b, 5.1.c, 9.1, 13.1.c y 25; considerando 35; GT29
(2015), anexo sobre datos de salud de apps (los tres criterios, §5 de este documento); el código
(`lib/preparacion-carrera/reglas.ts` R1, R2 y R8; `components/preparacion-carrera/preguntas-del-informe.tsx`
y `lib/preparacion-carrera/formulario.ts` de Nexo, lo que pregunta la página).

| Norma | Veredicto | Por qué |
|---|---|---|
| **5.1.b** (limitación de la finalidad) | **OK** | Misma finalidad para la que se pidió: preparar el plan. La pregunta pública ya decía «Con esto decido cuánto puedes tomar en carrera» |
| **5.1.c** (minimización) | **OK para los dos; un pendiente con `volumen_semanal_h`** | Las dos respuestas se usan ahora para una cifra o un aviso concretos (REGISTRO §2.1 lo dice dato a dato). `volumen_semanal_h` sigue **sin entrar en ninguna cifra** (`R3.nivel_exigir_volumen` apagado, 3-dic): solo lo ve el entrenador al revisar. Lo conservador: o se enciende (decisión de doctrina), o se deja de guardar en el informe |
| **9.1 y GT29** (¿salud?) | **No** | Son prácticas de entreno en tramos, no síntomas. Los textos nuevos hablan de rendimiento («como mucho 45 g/h», «sal en la mitad lenta de tu rango»): no concluyen nada sobre la salud (criterio 3) ni preguntan por molestias. Lo comprueba `motor/redaccion.test.ts` (sin «síntoma», «molestia», «médico», «riesgo», «lesión») y el validador de frases prohibidas |
| **13.1.c** (información de la finalidad) | **OK, sin versión nueva** | La primera capa («Las cifras se adaptan a tu objetivo y a tu nivel») y la política de Nexo §14 («Qué datos usa… volumen y sesión larga, los hidratos que ya tomas en entrenos… Por qué: es parte de tu entrenamiento») ya lo cubren. Ningún texto publicado dice para qué sirve cada respuesta por separado, así que no hay ninguna frase que corregir |
| **22** (decisión automatizada) | **No aplica** | Una pauta de entrenamiento que el entrenador revisa; nada con efectos jurídicos (§1, §14.1) |

**Lo que queda (🟧 DU).** (1) `volumen_semanal_h`: encender `nivel_exigir_volumen` o dejar de
guardarlo. (2) Opcional, en la próxima versión de la política (§14 de Nexo), una frase de
transparencia: «Los hidratos que ya tomas en entrenos marcan lo más que te proponemos el día de
la carrera; tu sesión más larga, si tu entrenador la apunta, sirve para avisarte si se queda corta
para tu objetivo». No es obligatoria (13.1.c pide la finalidad, no el uso de cada campo).

## 18. La primera capa en una línea y los textos definitivos (4-dic-2026)

**Las decisiones del dueño (4-dic).** (1) El recuadro «Información básica sobre protección de datos»
del formulario era demasiado grande: **una línea** junto a la casilla, como hace todo el mundo, y lo
demás en la información completa que ya se enlazaba. (2) Los textos legales públicos de «Preparar
carrera» quedan **definitivos** a fecha de hoy (sin abogado: `feedback_sin_abogado_validar_ley`), sin la
marca «Texto en borrador.» y con versiones nuevas sin «borrador». (3) Lo que recibe se llama **plan**; el
corredor ve un nombre, **Nexo**, y {MARCA} solo como dato legal.

**Por qué: información por capas, art. 11 LOPDGDD; WP260 rev.01 §35-38.** La línea lleva lo que el
11.2 pide en la primera capa: **responsable** («Responsable: {RESPONSABLE}»), **finalidad** («Para
preparar tu plan») y **cómo ejercer los derechos** («Tus derechos y todo lo demás, en [Información sobre
tus datos]», un toque, en otra pestaña: el 11.1, «acceder de forma sencilla e inmediata»). El perfil
(11.2 *in fine*) no hace falta en la primera capa: no hay elaboración de perfiles con efectos (§14.1;
«No se toma ninguna decisión automática que te afecte», en la completa). Lo que «sorprendería» (WP260
§38) sigue cubierto: la IA y que nunca recibe su identidad, en la completa y en el cierre del plan.
Riesgo asumido por el dueño: la frase «La IA nunca recibe tu nombre…», que §15 dejaba a la vista,
pasa a la segunda capa.

| Norma | Veredicto | Por qué |
|---|---|---|
| **LOPDGDD 11.1-11.2** | **OK** | Responsable, finalidad y derechos, con enlace directo a la completa |
| **RGPD 12.1** (conciso, de fácil acceso) | **OK** | Una línea; el enlace, junto a la casilla que dice haberla leído |
| **RGPD 5.2 y 7.1** (poder demostrar qué vio) | **Versiones nuevas** | `pc-condiciones-2026-12-04.1`, `pc-cond-auto-2026-12-04.1`, `pc-cond-auto-2026-12-04.2` (con retraso) y `-c` con el campo del correo; `pc-nexo-2026-12-04.1`. La casilla de las condiciones cambia además su texto («…la información sobre protección de datos y las condiciones del plan. Entiendo que el plan es…»). Las versiones con «borrador» **no se reescriben**: son la prueba de lo que aceptó cada uno |
| **La base** | **Sin migración** | `informe_publico_pedir` solo exige `^[a-z0-9.-]{1,40}$`; `private.informe_auto_motivo`, el prefijo `pc-cond-auto-`; ninguna función compara una versión exacta. Probado en PGlite con las nuevas (`motor/al-recibir-*-de-punta-a-punta.test.tsx`, 13 en verde) |
| **13.3 y la política** | **`privacidad-2026-12-04.1`** | El punto 14 cambia (sin nada de la revisión, «plan»); `terminos` no se vuelve a pedir (a quien tiene cuenta no le cambia ningún uso) |

