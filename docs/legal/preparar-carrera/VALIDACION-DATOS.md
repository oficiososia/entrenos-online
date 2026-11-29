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
| **AB-16** papeles | Entrenador = **responsable**; titulares = **encargados**; Anthropic, Supabase, Vercel y Resend = subencargados. **Sin corresponsabilidad** | Contrato art. 28 aceptado al darse de alta (§3.3) y prohibido el uso propio |
| **AB-18** EE. UU. | **Cláusulas tipo** (módulo 3), no DPF | Nombrar a Anthropic Ireland y a Anthropic, PBC; la garantía y cómo pedir copia, en la política |
| **Art. 9 / AB-03** | Tramos, cafeína y productos: **no son salud**. Peso: **sí** (se queda apagado). Chat: salud posible | Puerta de salud: **no guardar el texto**; filtro dietético en el nombre libre |
| **Menores** | 14 = edad del consentimiento (LOPDGDD 7); el informe va por 6.1.b | **Sin chat con IA por debajo de 18**; externos ≥ 14; comerciales ≥ 18 |
| **RIA / AB-09** | **Riesgo limitado**. Sin alto riesgo (anexo III) | Aviso **antes** de la primera pregunta, marca legible por máquina (50.2) y alfabetización |
| **LSSI** | Entrega y D-7 = **servicio**, no comercial. Cookies de Nexo exentas (22.2) | Correos sin una sola línea promocional; BotID en el §12 de la política antes de encender la pública |
| **P-2** chat visible | Base **6.1.b** (mismo responsable); exige **informar antes** | Solo los mensajes **posteriores** al aviso; línea fija en la hoja del chat |
| **P-4** política | Redactada en §10 | Versión nueva, aviso en la app y aceptación del dueño |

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
> {pública} **Desde la página pública:** lo de TEXTOS §6.1 (doble confirmación, 72 h sin confirmar, correo de entrega y de 7 días antes, comerciales solo con su casilla y desde 18).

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
