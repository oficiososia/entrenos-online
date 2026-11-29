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
Página pública (sin cuenta, Vercel)
  ├─ formulario: correo · [nombre de pila] · carrera · objetivo · nivel en bandas
  │              · hidratos ya probados en entreno · declaración de edad
  │              · casilla de condiciones · [casilla de salud si B] · casilla comercial (aparte)
  ├─ protección contra bots + límites ──► función del servidor que valida
  ▼
Supabase: petición «sin confirmar» (se borra a las 72 h si no se confirma)
  ▼  correo de confirmación (proveedor de correo)
Confirmada ─► motor de REGLAS (cifras con fuente; brief de hidratación §10)
            ─► Anthropic (Claude): solo carrera + bandas + cifras/marcadores (sin identidad ni salud)
            ─► PDF en almacenamiento privado ─► correo con enlace que caduca
D-7: cron ─► Open-Meteo (coordenada de la CARRERA) ─► reglas ─► Anthropic ─► PDF nuevo ─► aviso
Casilla comercial confirmada ─► lista del entrenador (correo, nombre, carrera) ─► correos con baja en un toque
Purga diaria: 72 h sin confirmar · 30 días tras la carrera (máx. 12 meses) · comerciales a 12 meses o baja
Nexo: misma cadena desde la ficha (6.1.b), aviso por push, sin cruzar con la página pública
Chat de Nexo: pregunta ─► puerta de salud (si es de salud: se guarda «[pregunta de salud]», sin IA)
            ─► tope en la base ─► Anthropic solo si es adulto (si no, reglas) ─► validador ─► respuesta
            ─► su entrenador lo lee desde que el atleta aceptó terminos-2026-11-29.1 · purga a 30 días
```

## 3. Necesidad y proporcionalidad (art. 35.7.b)

| Pregunta | Respuesta |
|---|---|
| ¿Cada dato es necesario? | Tabla de `REGISTRO.md` §2.1. Correo, carrera, objetivo y nivel: sí. Nombre: opcional. **Peso, sexo, fecha de nacimiento e historial digestivo: no** (el peso solo sirve para la carga previa en g/kg, que se puede dar por tramos; el historial digestivo se sustituye por «hidratos ya probados en entreno») |
| ¿Se podría hacer con menos? | Sí, y es la versión A. A la IA no le hace falta saber quién es la persona: recibe la carrera y cifras ya calculadas |
| ¿Base jurídica adecuada? | 6.1.b para el informe; 6.1.a + LSSI 21.1 para los comerciales, separados; 9.2.a solo si B |
| ¿Plazos proporcionados? | 72 h sin confirmar; 30 días tras la carrera, máx. 12 meses; comerciales 12 meses o baja; prueba bloqueada 3 años ⚖️ **AB-07** |
| ¿Información? | Por capas (LOPDGDD art. 11; AEPD, *Guía para el cumplimiento del deber de informar*; WP260 rev.01): primera capa en el formulario, segunda en la política (`TEXTOS.md` §1 y §5) |
| ¿Derechos sin cuenta? | Enlace personal en cada correo (ver, descargar, borrar, darse de baja) y el correo de contacto; respuesta en un mes (art. 12.3) |
| ¿Opinión de los interesados (art. 35.9)? | No procede consulta formal; propuesta: probar los textos con 3-5 atletas antes de abrir |
| ¿Transferencias? | EE. UU. con DPF o cláusulas tipo **[VERIFICAR por proveedor]**. **Anthropic:** Anthropic Ireland, Limited, con envío a Anthropic, PBC por **cláusulas tipo, módulo 3** (no DPF); seudonimizado y sin salud; la evaluación de la transferencia (Recomendaciones CEPD 01/2020) en `VALIDACION-DATOS.md` §4 |

## 4. Riesgos y medidas (art. 35.7.c y d)

Probabilidad y gravedad **antes** de las medidas; residual **con** ellas. Quién: **P**
producto (lo construye un agente) · **D** dueño o responsable · **A** abogado.

| # | Riesgo para las personas | Prob. | Grav. | Medidas | Quién | Residual |
|---|---|---|---|---|---|---|
| **R-01** | **Datos de salud en un formulario público** (peso, síntomas digestivos): se guardan, se filtran o llegan a quien no deben | Media (B) / — (A) | Alta | **A: no pedirlos.** Si B: opcionales, casilla explícita aparte, no van a la IA, el entrenador no los ve, se borran con la petición | D (DU-01, DU-02), P | A: **nulo** · B: Bajo-Medio |
| **R-02** | **La pauta hace daño**: hiponatremia por beber de más, molestias digestivas por hidratos que no ha entrenado, empujar a restringir comida a quien tiene un trastorno alimentario | Media | **Alta** | Reglas del brief §10: **bandas, no litros/hora**; **silencio por debajo de ~60 min**; **nunca** «bebe todo lo que puedas» ni «adelántate a la sed»; nada de mg de sodio personalizados; aviso de que **ganar peso** en carrera es señal de alarma; empezar por lo que ya tolera en entreno; descargo visible en formulario, correo y PDF (`TEXTOS.md` §4) y a quién consultar; nunca hablar de perder peso ni de déficit calórico | P, D (revisa el entrenador) | Medio → **Bajo** |
| **R-03** | **La IA inventa** cifras, reglas de la carrera o consejos prohibidos | Media | Alta | La IA **no escribe cifras**: se ponen por plantilla después; validador que rechaza el texto si trae números, unidades (L/h, mg) o frases de la lista prohibida del brief §10(c), y entonces se usa un texto fijo sin IA; la IA solo resume datos de la carrera que se le pasan, con la **fecha y el enlace** al reglamento oficial; el entrenador aprueba las plantillas y una muestra antes de abrir | P, D | Medio → **Bajo** |
| **R-04** | **El proveedor de IA (Anthropic) retiene o reutiliza** lo que recibe | Baja | Media (A) / Alta (B) | No recibe identidad ni salud (`REGISTRO.md` §2.3); por sus condiciones comerciales (17-6-2025, §B) **no entrena** con ello y **lo borra a los 30 días** (salvo lo marcado por abuso); cuenta comercial con Anthropic Ireland y DPA (cláusulas tipo, módulo 3); valorar retención cero | D (DU-14, cambio 15 de `VALIDACION-DATOS.md`), P | **Bajo** |
| **R-05** | **El informe llega a otra persona**: alguien escribe un correo ajeno o se equivoca al teclear; acoso por correo a un tercero | Media | Media | **Doble confirmación** antes de generar nada; el correo de confirmación no dice nada del contenido; enlace con caducidad; si no se confirma, borrado en 72 h | P | **Bajo** |
| **R-06** | **Robots**: altas masivas, correo basura a terceros, gasto en la IA que tumba el servicio | Alta | Media | Protección contra bots, campo trampa, límites por IP (con huella) y por correo, tope diario de informes y de gasto en OpenAI (límite de presupuesto en su panel), alerta si se alcanza | P, D (DU-09) | **Bajo** |
| **R-07** | **Comerciales sin consentimiento válido**: casilla premarcada, atada al informe o sin prueba | Media | Media | Casilla aparte, desmarcada, el informe llega igual; texto con versión y fecha guardados; doble confirmación; solo 18+; nada promocional en los correos del servicio | P | **Bajo** |
| **R-08** | **No poder darse de baja** o que se le siga escribiendo | Media | Media | Enlace de baja en **cada** correo comercial y dirección de contacto (LSSI 22.1); baja **en un toque** y cabecera de baja en un clic; se aplica **al momento**; lista de exclusión con huella | P | **Bajo** |
| **R-09** | **Menores**: un menor de 14 da datos sin su tutor, o un menor recibe publicidad | Baja | Alta | Declaración de edad obligatoria y sin opción por defecto; menos de 14: no se puede pedir (mensaje para que lo pida su madre, padre o tutor desde Nexo con su entrenador); 14-17: informe sí, comerciales no ⚖️ **AB-05** | P, A | **Bajo** |
| **R-10** | **Filtración de la lista de peticiones** (correos + carrera + nivel) | Baja | Media | Escritura solo por función del servidor que valida; RLS sin lectura pública; PDF privado; acceso del entrenador con sesión; nada en los logs | P | **Bajo** |
| **R-11** | **El enlace al PDF se reenvía o se filtra** | Media | Baja (A) / Media (B) | Enlace aleatorio largo, caduca (p. ej. 7 días) y se puede pedir otro desde el enlace personal; el PDF no lleva el correo; en B, el peso no se imprime (solo la fila de la tabla) | P | **Bajo** |
| **R-12** | **Guardar más de lo necesario** | Media | Media | Purga diaria con los plazos de `REGISTRO.md`; solo carreras de los próximos 11 meses (la D-7 siempre cae dentro); una prueba de purga antes de abrir | P | **Bajo** |
| **R-13** | **Sin cuenta no hay cómo ejercer derechos** | Media | Media | Enlace personal en cada correo (ver y descargar en JSON, borrar, baja) + correo de contacto; la identidad se acredita por controlar el correo (art. 12.6); respuesta en un mes | P, D (quién atiende) | **Bajo** |
| **R-14** | **Datos personales en registros técnicos** (Vercel, Supabase) | Media | Baja | No registrar el cuerpo de las peticiones ni el texto de la IA; IP truncada o con huella; plazo de los registros del plan de Vercel **[VERIFICAR]** | P | **Bajo** |
| **R-15** | **Uso para otro fin** (desviación de finalidad): segmentar la publicidad por nivel, objetivo o salud | Media | Media | La lista comercial guarda **solo** correo, nombre de pila y carrera; prohibido cruzarla con la petición o con Nexo; dicho en la política | P, D | **Bajo** |
| **R-16** | **Información de la carrera equivocada** (avituallamientos o cortes cambian) y la persona se fía | Media | Media | Fecha y enlace de la fuente en el PDF; «manda el reglamento oficial»; la D-7 vuelve a leer la fuente y avisa si cambió; datos de agregadores marcados como tales (`docs/specs/preparar-carrera/datos/LEEME.md`) | P | **Bajo** |
| **R-17** | **Atletas de Nexo**: el informe usa su peso con un consentimiento que no nombra la carrera | Alta (hoy) | Media | 🟧 **DU-10**: versión nueva del texto de salud o no usar el peso; la IA nunca ve su salud | D, P | Bajo tras decidir |
| **R-18** | **Avisos que dejan ver algo** (correo o push D-7 en una pantalla bloqueada) | Baja | Baja | Texto genérico («Tu informe de {carrera} está actualizado»), sin cifras | P | **Bajo** |
| **R-19** | **Reclamación de un organizador** por usar su marca, mapas o reglamento | Baja | Media | Nombre de la carrera solo para identificarla; sin logos ni mapas copiados; resumen propio con enlace a la fuente; «no afiliado a la organización» ⚖️ **AB-08** | P, A | **Bajo** |
| **R-20** | **Pauta que el ordenamiento reserva a un profesional sanitario** (dietista-nutricionista) | Baja | Media | Pauta **general** basada en consensos publicados y citados, sin diagnóstico ni tratamiento de patologías, con el descargo; nada para personas con enfermedad ⚖️ **AB-04** | A | Por valorar |
| **R-21** | **Salud en el texto libre del chat**: el atleta escribe una lesión, un fármaco o un síntoma y sale a Anthropic sin base del art. 9, o se guarda y lo lee su entrenador | Media | Media | Aviso fijo encima del chat, **antes** de la primera pregunta: «No escribas aquí nada de tu salud»; **puerta de salud** amplia (`chat-salud.ts`) evaluada **antes de guardar**: ni va a la IA ni se contesta, y se guarda «[pregunta de salud]» en lugar del texto (`chat-turno.ts`); esos pares no vuelven a la IA como historial; manda a «Mensajes» con su entrenador. Lo que la puerta no reconoce sí sale (seudonimizado, sin identidad): se acepta | P | **Bajo-Medio** |
| **R-23** | **El entrenador lee el chat** y el atleta escribió creyendo que solo lo leía la IA (lealtad, art. 5.1.a; art. 13.3) | Media (sin medidas) | Media | Solo los mensajes **posteriores** a que ESE atleta acepte la política nueva (`terminos-2026-11-29.1`; Nexo se la pide al entrar con la novedad dicha): RLS de la migración 20261129130000; línea fija «Tu entrenador puede leer esta conversación»; política §14; la pregunta de salud llega sin texto; sin avisos por mensaje | P | **Bajo** |
| **R-24** | **Un menor habla con la IA del chat** (condiciones de Anthropic: menor < 18, con salvaguardas propias) | Media (hoy, antes del cambio) | Media | IA **solo con `adulto === true`** (fecha de su ficha o, sin ella, el `adulto` del informe; sin saberlo, no); si no, respuestas por reglas, y el aviso de arriba lo dice | P | **Bajo** |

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
