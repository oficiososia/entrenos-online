# Preparar la carrera — evaluación de impacto (RGPD art. 35), actualización

> **Borrador, 27-nov-2026. No es asesoramiento jurídico.** Amplía
> [`../evaluacion-de-impacto.md`](../evaluacion-de-impacto.md) (sin firmar) con las
> actividades 11, 12 y 13 de [`REGISTRO.md`](REGISTRO.md). La valoración de cada riesgo
> es una **propuesta**: la hace suya o la corrige, y la firma, **el responsable** (el
> entrenador), con el abogado (⚖️ **AB-12**). Se evalúa **antes** de abrir la página
> (art. 35.1: «antes del tratamiento»).
>
> **Revisión del 29-nov-2026 (validación SIN abogado, decisión del dueño:
> [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md)).** El chat de Nexo ya existe: riesgos nuevos
> **R-21** (salud en su texto libre), **R-23** (el entrenador lo lee, decisión P-2) y **R-24**
> (un menor con la IA). **R-22** («pauta por tomas», `VALIDACION-DATOS.md` §11 cambio 14) es del
> bloque de salud y consumo ([`VALIDACION-SALUD-CONSUMO.md`](VALIDACION-SALUD-CONSUMO.md)) y no se
> añade aquí. R-04 y §5 se ponen al día con Anthropic Ireland, las cláusulas tipo y el art. 50.
>
> **Revisión del 30-nov-2026 ([`VALIDACION-PESO.md`](VALIDACION-PESO.md)).** El peso entra solo
> en el navegador de la persona (calculadora del informe, R3 y R4): R-01 sigue en **nulo**, con
> el peso fuera; riesgo nuevo **R-25** (que el peso escrito salga del dispositivo por error).
>
> **Revisión del 30-nov-2026 (formulario sin correo, [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md)
> §12).** Sin doble confirmación: la petición queda en firme y la persona se lleva el **enlace
> personal** en pantalla; hoy no se manda ningún correo. Cambian §2, §3, R-05, R-06, R-07, R-11 y
> R-13; riesgos nuevos **R-26** (correo de un tercero en «Avisos de Nexo») y **R-27** (peticiones
> falsas directas a la bandeja del entrenador).
>
> **Revisión del 1-dic-2026 («mi hotel», [`VALIDACION-DATOS.md`](VALIDACION-DATOS.md) §13).** La
> persona puede decir dónde duerme la noche antes: solo un punto a ~100 m, nunca el texto, que se
> busca en Nominatim (Fundación OpenStreetMap, Reino Unido). Cambian §2 y §3; riesgo nuevo **R-28**.
>
> **Revisión del 3-dic-2026 (reparto comida a comida y bibliotecas de ideas de hidratos;
> [`VALIDACION-PLAN-COMIDAS.md`](VALIDACION-PLAN-COMIDAS.md) y [`VALIDACION-BIBLIOTECAS.md`](VALIDACION-BIBLIOTECAS.md)).**
> Riesgo nuevo **R-30**. Recoge también el del reparto, que VALIDACION-PLAN-COMIDAS §11.8 llamaba «R-26»: ese
> número ya era el de «Avisos de Nexo». **R-25** amplía su alcance a la tabla escalada y a «Combina tus ideas».
> Sin datos nuevos del atleta: §2 y §3 no cambian.
>
> Marcas: ⚖️ **AB-nn** abogado · 🟧 **DU-nn** dueño o responsable · **[VERIFICAR]**.
> Métodos seguidos: AEPD, *Gestión del riesgo y evaluación de impacto en tratamientos
> de datos personales* (2021) y *Lista de tipos de tratamientos que requieren EIPD*
> (art. 35.4); WP29/EDPB, Directrices WP248 rev.01; AEPD, *Adecuación al RGPD de
> tratamientos que incorporan Inteligencia Artificial* (2020).

## 1. ¿Hace falta?

La AEPD considera que, en general, **dos o más** criterios de su lista obligan a hacerla
(misma regla que WP248). Se valoran dos versiones del formulario: **A**, la recomendada
(sin peso ni historial digestivo), y **B**, con peso y/o historial digestivo.

| Criterio (lista AEPD, art. 35.4; numeración de la versión publicada **[VERIFICAR vigente]**) | A (recomendada) | B (con salud) |
|---|---|---|
| Perfilado o valoración de personas (adaptar una pauta a su nivel y objetivo, art. 4.4) | **Sí** | **Sí** |
| Decisiones automatizadas con efectos jurídicos o similares (art. 22) | No (recomendación que la persona sigue o no) | No |
| Categorías especiales (art. 9.1) o datos que permitan deducirlas | No | **Sí** (peso, síntomas digestivos) |
| Gran escala | Improbable (un entrenador) **[a revisar según volumen]** | Improbable |
| Combinar registros de tratamientos o responsables distintos | No, si no se cruza con Nexo (`REGISTRO.md` actividad 13) | No, con la misma condición |
| Interesados vulnerables (menores de 14) | No (se excluyen), pero el formulario es **público**: puede llegar un menor que mienta | Igual, y más grave con salud |
| Tecnologías nuevas o uso innovador (IA generativa que redacta para el público) | **Sí** | **Sí** |
| Impide ejercer derechos o usar un servicio | No | No |

**Conclusión propuesta:** con **A** se cumplen dos criterios (perfilado + IA): la AEPD
la daría por **necesaria**; con **B**, tres o más: **necesaria sin duda**. Además el
tratamiento lo hace el mismo responsable que ya tiene una EIPD abierta: **actualizarla
cuesta poco**. Se hace en las dos versiones; si el dueño elige B, el riesgo R-01 sube y
la EIPD tiene que firmarse con esa elección.

## 2. Descripción (art. 35.7.a)

```
(30-nov: sustituye al flujo con doble confirmación del 27-nov)
Página pública (sin cuenta, Vercel)
  ├─ formulario: carrera · objetivo · nivel en bandas · hidratos ya probados · cafeína y productos
  │              · [dónde duerme la noche antes, opcional: texto ─► Nominatim ─► solo el punto ~100 m]
  │              · declaración de edad · casilla de condiciones · D-7 (marcada)
  │              · [(a) aviso por correo: solo cuando haya enviador] · [Avisos de Nexo, 18+, aparte]
  ├─ trampa + hora firmada + BotID + límites (IP 3/h·6/día, global 30/h·120/día) ──► función que valida
  ▼
Supabase: petición EN FIRME ─► bandeja del entrenador («Solicitado»)
  └─► pantalla: enlace personal (secreto de 64 hex; en la base, solo su huella)
El entrenador lo prepara ─► motor de REGLAS (cifras con fuente; brief de hidratación §10)
            ─► Anthropic (Claude): solo carrera + bandas + cifras/marcadores (sin identidad ni salud)
            ─► lo revisa y aprueba ─► informe en el enlace personal (imprimir o guardar en PDF)
D-7: cron ─► Open-Meteo (coordenada de la CARRERA) ─► reglas ─► informe nuevo en el enlace
Con el punto del alojamiento: al generar ─► Overpass (caja ≥ 2,4 km, no el punto) ─► trayectos y
            tiendas en el informe; ni a la IA ni a la guía · el texto escrito no se guarda
Avisos de Nexo ─► destinatarios_comerciales (correo, carrera; SIN VERIFICAR) ─► nada comercial
            hasta que confirme (primer correo = confirmación, cuando haya proveedor)
Purga diaria: 30 días tras la carrera (máx. 12 meses) · contacto sin verificar con su petición
            · comerciales verificados a 12 meses o baja
Nexo: misma cadena desde la ficha (6.1.b), aviso por push, sin cruzar con la página pública
Chat de Nexo: pregunta ─► puerta de salud (si es de salud: se guarda «[pregunta de salud]», sin IA)
            ─► tope en la base ─► Anthropic solo si es adulto (si no, reglas) ─► validador ─► respuesta
            ─► su entrenador lo lee desde que el atleta aceptó terminos-2026-11-29.1 · purga a 30 días
```

## 3. Necesidad y proporcionalidad (art. 35.7.b)

| Pregunta | Respuesta |
|---|---|
| ¿Cada dato es necesario? | Tabla de `REGISTRO.md` §2.1. Correo, carrera, objetivo y nivel: sí. Nombre: opcional. **1-dic:** dónde duerme, **opcional** y solo como punto a ~100 m (lo que hace falta para medir un camino a pie), nunca la dirección. **Peso, sexo, fecha de nacimiento e historial digestivo: no** (el peso solo sirve para la carga previa en g/kg, que se puede dar por tramos; el historial digestivo se sustituye por «hidratos ya probados en entreno») |
| ¿Se podría hacer con menos? | Sí, y es la versión A. A la IA no le hace falta saber quién es la persona: recibe la carrera y cifras ya calculadas |
| ¿Base jurídica adecuada? | 6.1.b para el informe; 6.1.a + LSSI 21.1 para los comerciales, separados; 9.2.a solo si B |
| ¿Plazos proporcionados? | ~~72 h sin confirmar~~ (30-nov: ya no hay); 30 días tras la carrera, máx. 12 meses; comerciales 12 meses o baja, y sin verificar, con su petición; prueba bloqueada 3 años ⚖️ **AB-07** |
| ¿Información? | Por capas (LOPDGDD art. 11; AEPD, *Guía para el cumplimiento del deber de informar*; WP260 rev.01): primera capa en el formulario, segunda en la política (`TEXTOS.md` §1 y §5) |
| ¿Derechos sin cuenta? | Enlace personal ~~en cada correo~~ (30-nov: en la pantalla de éxito) para ver, descargar, borrar, quitar la D-7 y retirar Avisos de Nexo, y el correo de contacto para lo demás; respuesta en un mes (art. 12.3). Si pierde el enlace, art. 11.2 (se le dice) |
| ¿Opinión de los interesados (art. 35.9)? | No procede consulta formal; propuesta: probar los textos con 3-5 atletas antes de abrir |
| ¿Transferencias? | **1-dic:** Reino Unido (Nominatim, destinatario, solo el texto del alojamiento sin nada de la persona) con **adecuación** (art. 45, hasta el 27-12-2031). EE. UU. con DPF o cláusulas tipo **[VERIFICAR por proveedor]**. **Anthropic:** Anthropic Ireland, Limited, con envío a Anthropic, PBC por **cláusulas tipo, módulo 3** (no DPF); seudonimizado y sin salud; la evaluación de la transferencia (Recomendaciones CEPD 01/2020) en `VALIDACION-DATOS.md` §4 |

## 4. Riesgos y medidas (art. 35.7.c y d)

Probabilidad y gravedad **antes** de las medidas; residual **con** ellas. Quién: **P**
producto (lo construye un agente) · **D** dueño o responsable · **A** abogado.

| # | Riesgo para las personas | Prob. | Grav. | Medidas | Quién | Residual |
|---|---|---|---|---|---|---|
| **R-01** | **Datos de salud en un formulario público** (peso, síntomas digestivos): se guardan, se filtran o llegan a quien no deben | Media (B) / — (A) | Alta | **A: no pedirlos** (DU-01 cerrado: el peso no se pide ni se recibe; la calculadora del informe cuenta en el dispositivo, `VALIDACION-PESO.md`). Si B: opcionales, casilla explícita aparte, no van a la IA, el entrenador no los ve, se borran con la petición | D (DU-01, DU-02), P | A: **nulo** · B: Bajo-Medio |
| **R-02** | **La pauta hace daño**: hiponatremia por beber de más, molestias digestivas por hidratos que no ha entrenado, empujar a restringir comida a quien tiene un trastorno alimentario | Media | **Alta** | Reglas del brief §10: **bandas, no litros/hora**; **silencio por debajo de ~60 min**; **nunca** «bebe todo lo que puedas» ni «adelántate a la sed»; nada de mg de sodio personalizados; aviso de que **ganar peso** en carrera es señal de alarma; empezar por lo que ya tolera en entreno; descargo visible en formulario, correo y PDF (`TEXTOS.md` §4) y a quién consultar; nunca hablar de perder peso ni de déficit calórico | P, D (revisa el entrenador) | Medio → **Bajo** |
| **R-03** | **La IA inventa** cifras, reglas de la carrera o consejos prohibidos | Media | Alta | La IA **no escribe cifras**: se ponen por plantilla después; validador que rechaza el texto si trae números, unidades (L/h, mg) o frases de la lista prohibida del brief §10(c), y entonces se usa un texto fijo sin IA; la IA solo resume datos de la carrera que se le pasan, con la **fecha y el enlace** al reglamento oficial; el entrenador aprueba las plantillas y una muestra antes de abrir | P, D | Medio → **Bajo** |
| **R-04** | **El proveedor de IA (Anthropic) retiene o reutiliza** lo que recibe | Baja | Media (A) / Alta (B) | No recibe identidad ni salud (`REGISTRO.md` §2.3); por sus condiciones comerciales (17-6-2025, §B) **no entrena** con ello y **lo borra a los 30 días** (salvo lo marcado por abuso); cuenta comercial con Anthropic Ireland y DPA (cláusulas tipo, módulo 3); valorar retención cero | D (DU-14, cambio 15 de `VALIDACION-DATOS.md`), P | **Bajo** |
| **R-05** | **El informe llega a otra persona**: alguien escribe un correo ajeno o se equivoca al teclear; acoso por correo a un tercero | ~~Media~~ **Baja** (30-nov) | Media | ~~Doble confirmación antes de generar nada…~~ **30-nov:** no se manda ningún correo: el informe solo se ve en el enlace personal, que se lleva quien pidió. El aviso de (a), si llega a existir, sin el enlace ni datos del informe | P | **Bajo** |
| **R-06** | **Robots**: altas masivas, correo basura a terceros, gasto en la IA que tumba el servicio | Alta | Media | Protección contra bots (BotID), campo trampa, hora firmada, límites por IP (huella, /64) y por correo, tope diario de informes y de gasto en la IA (Anthropic, límite en su consola), alerta si se alcanza. **30-nov:** sin confirmación, topes más bajos (IP 3/h y 6/día; global 30/h y 120/día) y error genérico al bot; sin correo, no hay correo basura a terceros | P, D (DU-09) | **Bajo** |
| **R-07** | **Comerciales sin consentimiento válido**: casilla premarcada, atada al informe o sin prueba | Media | Media | Casilla aparte, desmarcada, el informe llega igual; texto con versión y fecha guardados; ~~doble confirmación~~ **30-nov: nada comercial sin `correo_verificado_at`** (primer correo = confirmación); solo 18+ (la base rechaza 14-17); nada promocional en los correos del servicio | P | **Bajo** |
| **R-08** | **No poder darse de baja** o que se le siga escribiendo | Media | Media | Enlace de baja en **cada** correo comercial y dirección de contacto (LSSI 22.1); baja **en un toque** y cabecera de baja en un clic; se aplica **al momento**; lista de exclusión con huella | P | **Bajo** |
| **R-09** | **Menores**: un menor de 14 da datos sin su tutor, o un menor recibe publicidad | Baja | Alta | Declaración de edad obligatoria y sin opción por defecto; menos de 14: no se puede pedir (mensaje para que lo pida su madre, padre o tutor desde Nexo con su entrenador); 14-17: informe sí, comerciales no ⚖️ **AB-05** | P, A | **Bajo** |
| **R-10** | **Filtración de la lista de peticiones** (correos + carrera + nivel) | Baja | Media | Escritura solo por función del servidor que valida; RLS sin lectura pública; PDF privado; acceso del entrenador con sesión; nada en los logs | P | **Bajo** |
| **R-11** | **El enlace al PDF se reenvía o se filtra** (**30-nov:** el **enlace personal**, que es portador: quien lo tenga ve el informe y puede borrarlo todo) | Media | Baja (A) / Media (B) | Enlace aleatorio largo y se puede pedir otro desde el enlace personal; el PDF no lleva el correo. **30-nov:** secreto de 64 hex, solo su huella en la base; `Referrer-Policy: no-referrer` en `/preparar/*` y fuera de los registros (S-09, S-10); nunca va en un correo; el motivo de rechazo del entrenador, corto y sin salud | P | **Bajo** |
| **R-12** | **Guardar más de lo necesario** | Media | Media | Purga diaria con los plazos de `REGISTRO.md`; solo carreras de los próximos 11 meses (la D-7 siempre cae dentro); una prueba de purga antes de abrir | P | **Bajo** |
| **R-13** | **Sin cuenta no hay cómo ejercer derechos** (**30-nov:** y si pierde el enlace, no se le puede identificar) | Media | Media | Enlace personal ~~en cada correo~~ (30-nov: en la pantalla de éxito, con «Copiar enlace») para ver y descargar en JSON, borrar, quitar la D-7 y retirar Avisos de Nexo + correo de contacto; la identidad se acredita por tener el enlace (art. 12.6); sin él, se le dice que no se puede identificar su petición y que se borra sola (art. 11.2), y la pantalla de éxito lo avisa antes; respuesta en un mes | P, D (quién atiende) | **Bajo** |
| **R-14** | **Datos personales en registros técnicos** (Vercel, Supabase) | Media | Baja | No registrar el cuerpo de las peticiones ni el texto de la IA; IP truncada o con huella; plazo de los registros del plan de Vercel **[VERIFICAR]** | P | **Bajo** |
| **R-15** | **Uso para otro fin** (desviación de finalidad): segmentar la publicidad por nivel, objetivo o salud | Media | Media | La lista comercial guarda **solo** correo, nombre de pila y carrera; prohibido cruzarla con la petición o con Nexo; dicho en la política | P, D | **Bajo** |
| **R-16** | **Información de la carrera equivocada** (avituallamientos o cortes cambian) y la persona se fía | Media | Media | Fecha y enlace de la fuente en el PDF; «manda el reglamento oficial»; la D-7 vuelve a leer la fuente y avisa si cambió; datos de agregadores marcados como tales (`docs/specs/preparar-carrera/datos/LEEME.md`) | P | **Bajo** |
| **R-17** | **Atletas de Nexo**: el informe usa su peso con un consentimiento que no nombra la carrera | Alta (hoy) | Media | 🟧 **DU-10**: versión nueva del texto de salud o no usar el peso; la IA nunca ve su salud | D, P | Bajo tras decidir |
| **R-18** | **Avisos que dejan ver algo** (correo o push D-7 en una pantalla bloqueada) | Baja | Baja | Texto genérico («Tu informe de {carrera} está actualizado»), sin cifras | P | **Bajo** |
| **R-19** | **Reclamación de un organizador** por usar su marca, mapas o reglamento | Baja | Media | Nombre de la carrera solo para identificarla; sin logos ni mapas copiados; resumen propio con enlace a la fuente; «no afiliado a la organización» ⚖️ **AB-08** | P, A | **Bajo** |
| **R-20** | **Pauta que el ordenamiento reserva a un profesional sanitario** (dietista-nutricionista) | Baja | Media | Pauta **general** basada en consensos publicados y citados, sin diagnóstico ni tratamiento de patologías, con el descargo; nada para personas con enfermedad ⚖️ **AB-04**. **3-dic:** valorado sin abogado para el reparto y las bibliotecas (`VALIDACION-PLAN-COMIDAS.md` §10; `VALIDACION-BIBLIOTECAS.md` §12); su riesgo de contenido vive en R-30 | A | Por valorar (propuesta: **Bajo**) |
| **R-21** | **Salud en el texto libre del chat**: el atleta escribe una lesión, un fármaco o un síntoma y sale a Anthropic sin base del art. 9, o se guarda y lo lee su entrenador | Media | Media | Aviso fijo encima del chat, **antes** de la primera pregunta: «No escribas aquí nada de tu salud»; **puerta de salud** amplia (`chat-salud.ts`) evaluada **antes de guardar**: ni va a la IA ni se contesta, y se guarda «[pregunta de salud]» en lugar del texto (`chat-turno.ts`); esos pares no vuelven a la IA como historial; manda a «Mensajes» con su entrenador. Lo que la puerta no reconoce sí sale (seudonimizado, sin identidad): se acepta | P | **Bajo-Medio** |
| **R-23** | **El entrenador lee el chat** y el atleta escribió creyendo que solo lo leía la IA (lealtad, art. 5.1.a; art. 13.3) | Media (sin medidas) | Media | Solo los mensajes **posteriores** a que ESE atleta acepte la política nueva (`terminos-2026-11-29.1`; Nexo se la pide al entrar con la novedad dicha): RLS de la migración 20261129130000; línea fija «Tu entrenador puede leer esta conversación»; política §14; la pregunta de salud llega sin texto; sin avisos por mensaje | P | **Bajo** |
| **R-24** | **Un menor habla con la IA del chat** (condiciones de Anthropic: menor < 18, con salvaguardas propias) | Media (hoy, antes del cambio) | Media | IA **solo con `adulto === true`** (fecha de su ficha o, sin ella, el `adulto` del informe; sin saberlo, no); si no, respuestas por reglas, y el aviso de arriba lo dice | P | **Bajo** |
| **R-25** | **El peso escrito en la calculadora sale del dispositivo por error** (un formulario, la analítica, un informe de errores, la URL o el almacenamiento del navegador) | Baja | Media | El cálculo es puro y en el navegador (`cargaConMiPeso`, `calculadora-de-carga.tsx`); el campo **fuera de todo `<form>`**, **sin `name`** y con `autocomplete="off"`; estado solo en memoria; no se precarga de `body_weight_kg`; **test** que escribe 70 y espía `fetch`, XHR, `sendBeacon`, WebSocket, `localStorage`, `sessionStorage`, cookies, IndexedDB, el envío de formularios y la URL (`calculadora-de-carga.test.tsx`); el chat no calcula con un peso escrito (puerta de salud); **nada de analítica** en la app del atleta (`@vercel/analytics` solo está en la del entrenador); solo a mayores de edad. **3-dic:** el mismo cuidado y el mismo test cubren la **tabla de la carga escalada** con el peso (`VALIDACION-PLAN-COMIDAS.md` C8) y, cuando exista, **«Combina tus ideas»** y su filtro «oculta lo que no tomas», que dejaría deducir una dieta o una alergia (`VALIDACION-BIBLIOTECAS.md` CB10 y CB11): solo en memoria, ni `localStorage` | P | **Bajo** |
| **R-26** | **Correo de un tercero en «Avisos de Nexo»** (30-nov, sin verificar al pedir): se guarda el correo de alguien que no lo pidió y, si se le escribe, recibe publicidad que no autorizó (LSSI 21.1; RGPD 7.1) | Media | Baja | **Nada comercial sin `correo_verificado_at`**; el primer correo es una confirmación neutra, una vez, y sin respuesta en 72 h se borra; el contacto sin verificar **se borra con su petición** (o a los 12 meses); solo correo y carrera, aparte del informe; solo 18+ (`VALIDACION-DATOS.md` §12.3) | P | **Bajo** |
| **R-27** | **Peticiones falsas directas a la bandeja del entrenador** (30-nov, sin confirmación): lo inundan o gastan su tiempo y el tope de IA | Media | Baja | Topes más bajos (IP 3/h y 6/día; global 30/h y 120/día; correo 3/día), BotID, trampa y hora firmada; la IA solo cuando el entrenador lo prepara; error genérico al bot | P | **Bajo** |
| **R-28** | **Dónde duerme la persona** (1-dic, «mi hotel»): para quien corre en su ciudad, el punto es casi **su casa**; que se filtre, que lo vea quien no debe, o que el texto escrito (con piso, puerta o algo de salud, como un hospital) llegue a un tercero | Baja | Media | **Opcional** y plegado; se guarda **solo** el punto con 3 decimales (la base rechaza más precisión o cualquier campo más, `private.hotel_valido`); el texto **ni se guarda ni se registra**; a **Nominatim** va solo el texto, desde nuestro servidor, sin nada de la persona, y **solo cuando pulsa «Buscar»** (nunca al teclear; con trampa, hora firmada, BotID y tope por huella de IP; 1-dic tarde, `VALIDACION-DATOS.md` §13.8); vuelven puntos ya redondeados; el mapa para ajustarlo es nuestro (sin teselas de terceros); **al enviar viaja solo el punto**; la etiqueta pide «sin piso ni puerta»; a Overpass, una caja de ≥ 2,4 km; **no va a la IA**, ni a la guía, ni al chat, ni a la página de animadores; lo ve solo su entrenador; se borra con el informe; nombrado en la primera capa y en la política (§6 y §14) | P | **Bajo** |
| **R-29** | **Plan entregado sin revisión humana** (2-dic, migración 52, «Generar y entregar al recibir», apagado por defecto): una pauta que el entrenador no ha visto llega a la persona y la sigue | Media (encendido) | Alta | Solo **petición pública de un adulto** que **vio el aviso** antes de pedir (casilla `pc-cond-auto-…`; la base lo exige); cifras **solo** por reglas; cada texto de la IA pasa su validador o va por reglas; la **validación entera** de aprobar o no se entrega (queda en borrador); D-7 encima en `revisar`; «Este plan se ha generado automáticamente y tu entrenador aún no lo ha revisado» en lugar de su firma, arriba del plan y en el PDF; en «Por revisar» del entrenador; **tope diario** (10); el entrenador lo apaga al momento (`VALIDACION-DATOS.md` §14) | P, D (encenderlo solo para probar) | **Bajo-Medio** |
| **R-30** | **Una biblioteca de ideas de hidratos, o el reparto comida a comida, se percibe como un menú o una dieta**, o la sigue alguien con una patología no declarada (3-dic): el entrenador escribe un plato completo, kcal o proteína; la persona cree que es una pauta individual o una consulta; la línea de después de meta se lee como protocolo de recuperación; una firma de dietista que ya no describe lo que firmó | Baja | Media | **Las medidas X1–X11** del plan (`PLAN-INTEGRACION-PABLO.md` §0.2; lo de Pablo es trabajo del propio equipo (Pablo, cotitular), sin licencia aparte; las licencias de las fuentes externas, BEDCA incluida, se mantienen) y **CB1–CB16** de `VALIDACION-BIBLIOTECAS.md`: el modelo sin campos de otros nutrientes; una ración = una fuente de hidratos; momentos cerrados; validador en el borde con frases prohibidas y sin marcas; aprobación del entrenador; asignación **solo por defecto y por informe**, nunca por atleta; copia congelada en la versión; cifras por código (la biblioteca solo cambia los ejemplos); «ideas de tu entrenador», nunca «tu dieta» ni «tu menú»; derivación (C12) junto a la tabla; «Combina tus ideas» y su filtro solo en memoria; R13 sin proteína, sin g/kg y sin cantidades de bebida; menores sin ideas ni reparto (`REPARTO_SOLO_ADULTOS`); interruptor de la firma a 0 (DU-18), y la firma se borra al editar. Del reparto: C1–C5, C10 y C12 de `VALIDACION-PLAN-COMIDAS.md` | P, D (aprueba cada biblioteca) | **Bajo** |

## 5. La IA, en concreto (AEPD, *Adecuación al RGPD de tratamientos que incorporan IA*)

| Pregunta | Respuesta |
|---|---|
| ¿Para qué se usa? | Solo redactar: no decide cifras ni a quién se ofrece nada |
| ¿Qué datos ve? | `REGISTRO.md` §2.3: ninguno identificativo ni de salud |
| ¿Se entrena con ellos? | No por nuestra parte; Anthropic tampoco: sus condiciones comerciales (17-6-2025, §B) lo excluyen, y borra a los 30 días |
| ¿Puede equivocarse? | Sí: por eso no escribe cifras y hay validador con texto de reserva (R-03) |
| ¿Se dice que hay IA? | Sí. **Riesgo limitado** (RIA art. 50; ni art. 5 ni anexo III; AB-09 cerrado en `VALIDACION-DATOS.md` §7): el art. 50 aplica desde el 2-8-2026 y la prórroga del 50.2 no nos alcanza. **Chat:** aviso **antes** de la primera pregunta (50.1 y 50.5), «Redactada por IA» bajo cada respuesta y marca legible por máquina (50.2): `data-ai-generated="true"` en cada bloque de la IA y `generado_por_ia` en la fila guardada (columna generada: asistente con modelo y sin rechazo). **Informe:** aviso en el propio informe; los metadatos de IA del PDF y del HTML (`VALIDACION-DATOS.md` §11, cambio 9) siguen **pendientes**. Alfabetización (art. 4, «apoyar»): hoja para el entrenador **pendiente** **[VERIFICAR formato con el código de buenas prácticas de marcado de la Comisión cuando sea firme]** |

## 6. Consulta previa (art. 36)

No hace falta si, con las medidas, **ningún riesgo residual queda alto**. En la versión A
ninguno lo queda; en la B, R-01 queda bajo-medio. Si el responsable no aplica las medidas
de R-02 o R-03, el riesgo residual sería alto y habría que reconsiderar abrir la página.

## 7. Conclusión

Con la **versión A** y las medidas de [`CHECKLIST.md`](CHECKLIST.md), el riesgo residual
es **aceptable**. Lo que más pesa no es la protección de datos sino **el contenido**
(R-02, R-03): una pauta de hidratación equivocada puede hacer daño, y el propio brief
recoge una advertencia publicada dirigida exactamente a lo que haría una app (§3.6).
Antes de abrir: firmar DPA y contrato (`../PENDIENTE-DUENO.md` §7), decidir DU-01 a DU-05,
y que el entrenador revise plantillas y descargo.

Firma del responsable: _________________ Fecha: __________

Versión elegida: ☐ A (sin datos de salud) ☐ B (con peso y/o historial digestivo)

### Añadido del 3-dic-2026 (migración 55; VALIDACION-DATOS §16)

- **R-29** (contenido sin revisar con la entrega automática): baja a **bajo**. El plan se valida al
  momento pero sale a su hora (120 min por defecto): el entrenador lo ve en «Por revisar» con la
  hora y puede detenerlo o editarlo antes. El interruptor general no cambia el riesgo por petición
  (el apagado de cada entrenador manda; menores, nunca).
- **R-30 (nuevo) · El enlace personal en un correo mal escrito.** Probabilidad baja (lo escribe la
  persona, que ve a qué correo va y puede quitarlo durante la espera), impacto bajo-medio (quien lo
  reciba ve la carrera, el plan y puede borrar la petición; sin salud ni peso). Medidas: solo 18+,
  un solo correo, sin cifras en el cuerpo, correo y enlace cifrados en la base y borrados al enviar,
  3 al día por correo. **Residual: bajo.**

