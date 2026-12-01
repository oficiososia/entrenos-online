# Preparar carrera y Competiciones: auditoría de exposición legal (29-nov-2026)

> **Borrador de un agente, 29-nov-2026. No es asesoramiento jurídico.** Contrasta el código
> de las dos apps (`entrenos-online` y `entrenos-atleta`) con [`CHECKLIST.md`](CHECKLIST.md),
> [`TEXTOS.md`](TEXTOS.md), [`REGISTRO.md`](REGISTRO.md), [`EIPD.md`](EIPD.md) y las decisiones
> ya tomadas. Alcance: el motor, el informe, la guía, la D-7, el chat de la carrera, el
> formulario público, el plan de tomas (`docs/specs/preparar-carrera/NUTRICION-TOMAS.md`) y el
> correo de entrega. Ni IA de pago, ni escrituras en producción, ni commit.
> Marcas: ⚖️ abogado · 🟧 dueño · **[VERIFICAR]**.

## 0. El planteamiento del dueño, contra el código

| Lo que hay que defender | ¿Se sostiene hoy? |
|---|---|
| «Seguimos usando los datos del atleta, salud incluida» | En esta función **no hace falta**: el motor **no lee salud**. El peso está apagado (`USAR_PESO_DEL_ATLETA = false`, `lib/preparacion-carrera/modelo.ts:410`). No se leen lesiones, medicación ni enfermedades. Las respuestas son tramos de rendimiento y de práctica de entreno (`modelo.ts:350-366`). La salud solo podía entrar por el **texto libre del chat**: desde hoy, una pregunta de salud no sale (§2, A-2). Si se quiere usar salud (peso para la carga de hidratos, lesiones para el afinamiento), base: art. 9.2.a, con versión nueva del consentimiento `salud` (TEXTOS §7). Cálculo **por reglas y sin pasar por la IA** |
| «Es una herramienta del ENTRENADOR: el código propone, él revisa y valida antes de que llegue nada» | **Sí** para el informe, la guía y el correo. El correo no existe todavía: el canal está fijado a `sin_proveedor` (`motor/servidor.ts:901-903`). `informe_entregar` solo acepta una versión aprobada (`supabase/migrations/20261128160000_motor_unico.sql:1271`). **No** para dos caminos: la **D-7 que sale sola** (A-1) y las **respuestas del chat** (A-2) |
| «Ningún dato se usa para ENTRENAR una IA» | **Anthropic: sí, por contrato.** Condiciones comerciales del 17-jun-2025, §B: «Anthropic may not train models on Customer Content from Services» (leído el 29-nov). El DPA va incorporado por referencia, con cláusulas tipo (módulos 2 y 3). **Falta** confirmar que la clave de la API es de una cuenta comercial (A-4). Nosotros tampoco entrenamos nada: no hay ningún ajuste fino ni recogida de datos para entrenar en ningún repo. **OpenAI** (fuera de esta función salvo «Dónde entrenar»): sin DPA firmado y sin `store: false` (A-4) |

## 1. Mapa de datos (lo que se pide, guarda o envía)

| Dato | Se pide en | Se guarda | Lo usa | Lo ve |
|---|---|---|---|---|
| Correo (formulario público) | `entrenos-atleta/lib/preparacion-carrera/pedir-publico.ts:99` | `peticiones_informe.email` (`20261127100000_preparar_carrera.sql:365`); huellas en `private.*` | envío (sin proveedor) | el entrenador (solo confirmadas, por columnas, `:416-424`). **Nunca la IA** (`CLAVES_PROHIBIDAS_PARA_LA_IA`, `modelo.ts:485-498`; CHECK en la base) |
| IP | cabeceras, `pedir-publico.ts:84-88` | solo HMAC (`private.informes_peticiones.clave`) | límites | nadie; la huella va al anti-bots (BotID) |
| Nombre del atleta | `athletes.first_name/last_name` | no se copia al informe | bandeja y Lanzar (`motor/queries.ts:329-336`) | el entrenador. No la IA (`motor/preparar.ts:55`) |
| Etiqueta de un externo | Lanzar, `components/competiciones/lanzar.tsx:285` (≤ 60) | `informes_carrera.etiqueta` | — | el entrenador. No la IA |
| Fecha de nacimiento → adulto | `athletes.birthdate` | solo el booleano `informes_carrera.adulto` | solo R11, la cafeína (`reglas.ts`) | el entrenador. **La IA veía el motivo «menor»: arreglado hoy** (M-3) |
| Tramo de edad (público) | formulario: 18+ / 14-17 / <14 | `peticiones_informe.tramo_edad`; con menos de 14 no se guarda nada | casilla comercial | nadie con sesión |
| Respuestas (tramos, tiempo objetivo, marca reciente) | formulario de Nexo, formulario público, Lanzar | `informes_carrera.solicitud`, `entradas`, `entradas_ia` y versiones | `reglas.ts`, `plan.ts`, `tomas.ts` | el entrenador, el atleta (su fila) y **Anthropic** (lista blanca `entradasParaLaIA`, `modelo.ts:720-733`), seudonimizadas |
| Cafeína: la quiere / la probó | ídem (nuevo, 29-nov) | en las respuestas | R11 y TM | entrenador, atleta y la IA (solo sí/no) |
| Productos elegidos (catálogo o propio; nombre libre ≤ 40) | formulario de Nexo | `respuestas.productos` | `tomas.ts` | entrenador y atleta. **No** la IA: se quita en `modelo.ts:728` y `tomasParaLaIA` borra nombre y marca |
| Nota y textos del entrenador | revisión (`informe_enmendar`) | `informes_carrera_enmiendas` | — | el atleta, tras aprobar. No la IA |
| Motivo del rechazo | `servidor.ts:930-939` | `rechazo_motivo` | — | el atleta, al momento. **No es un hueco**: lo escribe el propio entrenador |
| Pregunta del chat (texto libre ≤ 500) | Nexo, `chat-turno.ts` | `chat_carrera_mensajes` (se purga a 30 días) | Claude, con los 3 últimos pares | el atleta y **Anthropic**. El entrenador no lo ve (RLS, decisión P5). **Salud: ya no sale** (A-2) |
| Coste y modelo de la IA | — | `versiones.modelo/coste_usd`, `ai_usage` | gasto | el entrenador |

**No se pide en ningún sitio:** peso, enfermedad, medicación, alergias, historial digestivo,
lesiones, sexo, fecha de nacimiento (en el público), pulso ni umbrales (`modelo.ts:341-349`).
Los validadores rechazan cualquier otra clave, en el código y en la base.

**Caminos por los que algo llega a una persona o a la IA SIN que valide el entrenador:**

1. **Cron de la D-7 → Anthropic, todas las mañanas** (`app/api/cron/preparar-carrera/route.ts:59` → `regenerar-d7.ts:237`), incluidos externos y peticiones públicas. Datos minimizados. Es la capa de redacción que el entrenador ya aceptó al aprobar; no es un hueco de datos, pero no tiene tope en dólares (M-4).
2. **D-7 «sale sola» → el atleta + aviso push** (A-1).
3. **Chat de Nexo → Anthropic → el atleta** (A-2).
4. Chat por ficha (público): igual que el 3, **apagado** (`chat_ficha_activo = 0`) y sin código en Nexo todavía.

## 2. Hallazgos por gravedad

### ALTA

**A-1 · La D-7 «sale sola» con prosa nueva de la IA que el entrenador no ha leído.**
- Con `d7_modo = sola_si_no_cambia` y sin cambio material, `regenerar-d7.ts:280-306` aprueba, entrega y avisa por push.
- Una prosa nueva **no cuenta como cambio material** (`motor/ciclo.ts:308-310`). Lo único que la frena es el validador.
- La pantalla **trae marcado** ese modo (`MODO_D7_POR_DEFECTO.personal`, `ciclo.ts:40`; `app/(app)/competiciones/[id]/page.tsx:84,170`), aunque la base tiene `revisar` por defecto.

¿Qué pide el RGPD aquí?
- *Art. 22* probablemente **no aplica**: entregar una pauta actualizada no es una decisión con efectos jurídicos o de importancia similar. ⚖️ Confirmarlo (AB-13).
- Lo que sí rompe es la defensa entera: «el entrenador valida cada salida». En ella se apoyan la respuesta a **AB-04** (dietista-nutricionista: es la pauta *de un entrenador*, revisada por él) y el reparto de papeles (el entrenador es el responsable que decide).
- Una aprobación previa sirve si el entrenador **elige** delegar, no si viene marcada (art. 25.2, privacidad por defecto, por analogía).

**Es decisión de producto (tu decisión n.º 1 del 28-nov): no la he cambiado.** Pregunta P-1 en §6.

**A-2 · El chat mandaba a EE. UU. lo que el atleta escribiera, salud incluida, y contestaba sin entrenador.**
- La pregunta y los 3 últimos pares iban tal cual a Anthropic (`entrenos-atleta/lib/preparacion-carrera/chat-ia.ts:138-160`), sin comprobar ningún consentimiento.
- La respuesta llega al atleta al momento (`chat-turno.ts`). El entrenador no la puede ver (`chat_carrera.sql:86`).
- Problemas: una pregunta de salud (fármacos, lesión, embarazo…) es dato del **art. 9** enviado a un proveedor sin base comprobada (REGISTRO §2.3 dice que a la IA de esta función no va salud). Además, una respuesta de salud sin sanitario ni entrenador es lo que el informe dice no ser (TEXTOS §4).
- **Arreglado hoy (§3):** una puerta de salud. Ni IA ni respuesta: un texto fijo que manda al entrenador. Esos pares tampoco vuelven como historial.
- **Queda:** el resto de respuestas sigue llegando sin revisión. Las cifras solo pueden ser las del informe aprobado (validador `chat-validador.ts:45-65`), así que el riesgo de contenido es bajo. Pregunta P-2 en §6.

**A-3 · El chat no decía que contesta una IA.**
- El Reglamento de IA, art. 50.1, exige informar a quien habla con un sistema de IA, salvo que sea obvio. Aplicable desde el 2-ago-2026 **[VERIFICAR** que el «ómnibus digital» no lo aplazó; ⚖️ AB-09**]**.
- La hoja no tenía ninguna marca (`components/preparacion-carrera/chat-de-la-carrera.tsx`).
- **Arreglado hoy:** «Redactada por IA» bajo cada respuesta de Claude. Las de reglas ya decían «sin IA».
- El PDF ya lo dice (H-07, `informe-impreso.tsx:129-147`).

**A-4 · Contratos y ajustes de los proveedores de IA, sin cerrar.**
- **Anthropic.**
  - Lo que está bien: no entrena con los datos (§B); DPA con cláusulas tipo, sin firma aparte; borra entradas y salidas a los **30 días**.
  - Las excepciones: hasta 2 años lo marcado por la política de uso, y 5 años el feedback.
  - La retención cero, solo **por acuerdo** (privacy.claude.com, act. 1-jul-2026).
  - El código no manda `metadata`, herramientas del servidor ni Files API: no hay retención añadida (`lib/ai/claude.ts`). La prueba nueva lo vigila.
  - **Falta (🟧):** que la cuenta de la clave sea comercial; copia del DPA y de las condiciones con fecha; las cláusulas tipo en el registro y en la política §6; retención cero pedida o descartada por escrito; límite de gasto en la consola.
- **OpenAI** (copiloto, borradores y «Dónde entrenar» de Nexo):
  - Ninguna llamada manda `store: false`. Con la API de Responses, que es la que usa el SDK (`/v1/responses`), las respuestas se guardan por defecto **[VERIFICAR** plazo en su documentación**]**.
  - Sin DPA firmado. El copiloto le manda **salud**, con `ia_salud` (`proveedores.md`).
  - **No lo he cambiado en el código:** con `store: false`, los modelos de razonamiento en bucles de herramientas necesitan el razonamiento cifrado de vuelta, y sin una prueba en vivo (prohibida: «no gastar OpenAI») podría romper el copiloto. Tarea en §5.

**A-5 · La política de privacidad de Nexo no cuenta esta función como manda el art. 13.**
- No tiene el apartado «Preparar la carrera» (TEXTOS §6.1). Faltan los **plazos** de informes, peticiones y chat (art. 13.2.a) y lo de las personas sin cuenta.
- El ancla `#preparar-carrera`, a la que apuntan el formulario, el informe y el correo, no existía. **Arreglado hoy** (ancla en el párrafo de §5).
- El texto cambió el 28-nov (`f137f21`) **sin subir** `VERSION_PRIVACIDAD` (`app/privacidad/page.tsx:82`), contra su propia regla (`:80`).
- Subir la versión obliga a avisar a todos (§14 de la política): 🟧 decisión (P-4); el texto, ⚖️ AB-11.

**A-6 · El plan de tomas agrava AB-04 y choca con H-10.**
- El reparto en tomas es **más personal** que una banda: g por toma, mg de cafeína por producto, sodio por unidad en la ficha.
- Nombra **marcas** (las que elige la persona o da la organización) y compara productos («Da 25 g; el tuyo, 30 g»).
- La propia spec lo reconoce (NUTRICION-TOMAS §9 y §11).
- Lo que está bien: nada de sodio por hora (H-04); la IA no ve marcas ni nombres; sin enlaces de afiliado (C-08); la cafeína solo con sí + sí + adulto y en la segunda mitad.
- Recomendación: P11 de la spec. Solo **atletas de Nexo**, con aprobación de cada informe, y la pública apagada hasta AB-04, AB-08 y H-10.
- **Cuidado:** si A-1 se queda como está, una D-7 con tomas nuevas puede salir sola. Lo frena `ciclo.ts` solo si cambia `cafeina.aplica` o `total_mg` (NUTRICION-TOMAS §8). Proponer en P-1 que **cualquier cambio en las tomas** sea material.

### MEDIA

**M-1 · `proveedores.md` no recogía el uso de la API de Anthropic.** Solo Claude Code y el MCP. **Arreglado hoy**: la fila nueva, con qué recibe, condiciones, DPA, retención y transferencia.

**M-2 · No había prueba de lo que sale por el cable (H-01).**
- `redactar-con-ia.test.ts` usaba un prompt de juguete.
- **Arreglado hoy:** `lib/preparacion-carrera/minimizacion-ia.test.ts` arma un informe de verdad y mira el cuerpo HTTP. Comprueba: ni `@`, ni ids, ni uuids, ni nombre, peso, fecha de nacimiento, lesiones o coordenadas; ni `metadata`, `tools` o `container`; y que no aparece el motivo «menor».

**M-3 · A la IA le llegaba que la persona es menor.**
- `cifrasParaLaIA` dejaba pasar `plan.cafeina.motivo = "menor"`, contra REGISTRO §2.3: «edad: no va nunca».
- **Arreglado hoy** en `motor/redaccion.ts`: el motivo se queda en `null`, también en `tomas.cafeina`.

**M-4 · La D-7 no tiene tope de gasto en dólares ni fila en `ai_usage`.**
- Solo 50 informes por pasada (`regenerar-d7.ts:165`). El coste queda en la versión y en el registro.
- 🟧 Límite de gasto en la consola de Anthropic (F-04). Tarea de código en §5.

**M-5 · Externos: el entrenador mete datos de alguien que no ha visto ningún aviso.**
- Lanzar (`lanzar.tsx:249-330`) guarda las respuestas de un tercero con una etiqueta. Esa persona no recibe información (art. 14) y no queda constancia de nada.
- Con datos mínimos y sin salud, la base sería la petición de esa persona al entrenador (6.1.b). Pero el informe que se le entregue debería llevar el aviso de privacidad con el enlace.
- ⚖️ AB-14 · tarea de producto en §5.

**M-6 · Open-Meteo puede caer al plan gratuito (no comercial) en producción.**
- `lib/meteo/open-meteo.ts:61-80`: sin `OPEN_METEO_API_KEY` llama a la API pública. La D-7 y el clima son uso comercial.
- 🟧 Comprobar la variable en los dos proyectos de Vercel.
- Propuesta de código (§5): en producción, sin clave, no llamar; la D-7 se queda con el clima típico. **Descartada.**
- **Riesgo aceptado por el dueño el 29-nov: plan gratuito no comercial; se cambiará a la clave o a una alternativa (docs/specs/meteo/ALTERNATIVA-OPEN-METEO.md) si hace falta.** Sin clave, las dos apps llaman al gratuito como antes; con clave, a `customer-*`. La atribución CC BY 4.0 sigue.

**M-7 · El plan Hobby de Vercel es de uso no comercial.**
- Captar clientes para el entrenador con la página pública es uso comercial. «Hobby de momento» está apuntado como riesgo asumido (SEGURIDAD-FORMULARIO).
- 🟧 Pasar a Pro antes de encender la página pública (P-3).

### BAJA

- **B-1 · Trazabilidad:** dos huecos.
  - `R1.techo_sin_intestino_gh` cita «brief §9 R1» en lugar de un estudio, con grado `baja` y sin `propuesta`.
  - `duracion.*` no tiene código propio (sale con la traza de R1/R7), y `reparto_triatlon` se usa en `tomas.ts:251` y `estrategia-avituallamientos.ts:128` sin traza.

  Lo vigila la prueba nueva (§4).
- **B-2 · Comentarios viejos:**
  - `lib/ai/model-config.ts:80-81` habla del script `--con-ia`, ya retirado.
  - La cabecera de `redactar-con-ia.ts` decía que tenía un espejo en Nexo, que no existe. Arreglada.
- **B-3 · La casilla de la D-7 del formulario público** (`formulario-publico.tsx:173`) no lleva versión. Es parte del servicio y no un consentimiento, así que vale, pero conviene guardar lo marcado con la petición.
- **B-4 · El atleta lee todas las columnas de su `informes_carrera`** (`20261127100000:639`), incluidas `entradas_ia`, `aprobado_por` y `d7_modo`. Es su propio dato (art. 15), no una fuga. Solo es incoherente con el comentario de `motor/queries.ts:64-71`.

## 3. Lo arreglado hoy, con pruebas

| Repo | Fichero | Qué |
|---|---|---|
| Nexo | `lib/preparacion-carrera/chat-salud.ts` (**nuevo**) + `chat-salud.test.ts` (**nuevo**) | `preguntaDeSalud()`: puerta de salud, amplia a propósito. «Puesto médico», «farmacia» y «centro de salud» siguen contestándose: son logística |
| Nexo | `chat-turno.ts` | una pregunta de salud no llama a Claude: texto fijo `RESPUESTA_DE_SALUD`, `rechazo: "salud"`, sin gasto (prueba en `chat-turno.test.ts`) |
| Nexo | `chat-contexto.ts` | `paresCerrados` no reenvía pares con una pregunta de salud |
| Nexo | `chat-modelo.ts` · `chat-ia.ts` | `RESPUESTA_DE_SALUD`, `mandaAlEntrenador` (pone el botón «Escribir a tu entrenador»), `redactadaPorIa()`; tipo `rechazo` con `"salud"` |
| Nexo | `components/preparacion-carrera/chat-de-la-carrera.tsx` + `.module.css` | «Redactada por IA» bajo cada respuesta de Claude (art. 50.1 RIA). **Sin mirar en el navegador** |
| Nexo | `app/privacidad/page.tsx` | ancla `id="preparar-carrera"`. Sin cambiar el texto, así que no hace falta versión nueva |
| Entrenador | `lib/preparacion-carrera/motor/redaccion.ts` | `cifrasParaLaIA` quita el motivo «menor» (M-3) |
| Entrenador | `lib/preparacion-carrera/minimizacion-ia.test.ts` (**nuevo**) | prueba del cable hacia Anthropic (M-2, M-3) |
| Entrenador | `lib/preparacion-carrera/trazabilidad.test.ts` (**nuevo**) | cada parámetro cita un estudio de la bibliografía de los briefs, con su DOI o PMID, o se declara propuesta o sin evidencia. Es un trinquete (§4) |
| Entrenador | `lib/preparacion-carrera/redactar-con-ia.ts` | solo la cabecera (B-2) |
| Entrenador | `docs/legal/proveedores.md` | fila de Anthropic (M-1) |

Comprobado: `npx tsc --noEmit` pasa en las dos apps. `npx vitest run lib/preparacion-carrera` da 824/824 en la del entrenador y 451/451 en Nexo. `npm run espejo:check` en Nexo, bien.

**Choque con la oleada 2 de nutrición.** Toqué `chat-*.ts` y `chat-de-la-carrera.*` de Nexo **antes** de que se anunciara que esa oleada los edita. La diferencia exacta está guardada en el scratchpad de la sesión (`auditoria-nexo-chat.patch`). Si la oleada 2 la pisa, hay que volver a aplicarla. Lo que la oleada 2 debe mantener en el chat:
1. La puerta de salud, antes de llamar a Claude, también en el futuro chat por ficha.
2. `redactadaPorIa` en la hoja.
3. El filtro del historial.

## 4. Trazabilidad: lo que hay y el registro enchufable

**Lo que ya existe (no se duplica):**
- `reglas.ts` ya tiene el registro de **códigos** (`IDS_DE_REGLA`: R1–R12, H1, H2, AV, TM).
- Ahí están también los **parámetros** (`PARAMETROS_POR_DEFECTO`, cada uno con `valor`, `grado`, `fuente`, `propuesta`, `extrapolado` y `rango_editable`), la **traza** de cada salida (`traza()`: regla, el grado más flojo y las marcas) y la **versión** (`REGLAS_VERSION`).
- La **bibliografía** completa, con DOI o PMID, vive en los briefs: `docs/investigacion/preparar-carrera-evidencia.md` §11 y `hidratacion-y-calor-evidencia.md` §11.
- Lo que faltaba era **el enlace comprobable** entre la `fuente` corta («Jeukendrup 2014; Rowlands 2015») y la referencia. Ahora lo comprueba `trazabilidad.test.ts`, sin un segundo registro.

**4.1 Lo que comprueba la prueba nueva:**
1. Cada bloque de parámetros es un código. La única excepción es `duracion` (B-1).
2. Cada cita «Apellido AAAA» está en el §11 de algún brief, con DOI, PMID o URL. Las siglas (ACSM, DGE, IOC, ISSN, EFSA) van por alias.
3. Un parámetro sin estudio tiene que decirlo: `propuesta`, `extrapolado` o grado `muy_baja`/`ausente`.
4. Lo que hoy falla está en `SIN_RESOLVER_HOY` (solo `R1.techo_sin_intestino_gh`). Uno nuevo rompe la prueba.

**4.2 Lo que queda (con `reglas.ts` ya libre, pero es tu doctrina: no la toco sin ti):**
- `R1.techo_sin_intestino_gh`: o se le pone un estudio, o `propuesta: true`. Cambia la traza del informe: 🟧.
- `duracion`: darle código propio (p. ej. `DU`) y traza en `tomas.ts` y `estrategia-avituallamientos.ts`.

**4.3 Las reglas de Pablo sin tocar el motor (diseño, listo para después de la oleada 2):**
1. **Un tipo, un sitio.** En `reglas.ts`, `IDS_DE_REGLA` y `PARAMETROS_POR_DEFECTO` dejan de ser literales cerrados. Pasan a salir de una lista de **conjuntos de reglas**:
   `interface ConjuntoDeReglas { autor: "brief" | "pablo" | …; version: string; reglas: Record<IdDeRegla, { titulo; parametros: Record<string, Parametro<unknown>>; }> }`.
   Esa lista se declara en `lib/preparacion-carrera/conjuntos-de-reglas.ts` (`CONJUNTOS = [BRIEF, PABLO]`).
   El conjunto de hoy es `BRIEF` y se mueve tal cual. `PARAMETROS_POR_DEFECTO` = la unión.
   Los códigos de Pablo llevan su prefijo (p. ej. `PB1…`) para no pisar R1–R12.
2. **Las funciones puras se enchufan por código.** Cada regla nueva es una función `(entrada, P) => Salida & Traza` en su propio fichero (`reglas-pablo.ts`, espejo idéntico en Nexo). `plan.ts` elige cuál llamar con un parámetro del entrenador: `nutricion.conjunto = "brief" | "pablo"`. Es la misma vía que «cifras vía respuesta o parámetro» (D2), así que no se toca el motor (`motor/*`).
3. **Fuentes:** `Parametro.fuente` sigue siendo texto corto. Las referencias de Pablo van a un §11 de **su** brief (`docs/investigacion/nutricion-pablo-evidencia.md`), que se añade a `BRIEFS` en `trazabilidad.test.ts`. Así queda una bibliografía por autor y ningún registro en código.
4. **Versión:** `REGLAS_VERSION` pasa a ser la de cada conjunto (`brief-1.1`, `pablo-1.0`) y se guarda en `informes_carrera.reglas_version`. El entrenador ve en la revisión qué conjunto y qué versión firmó.
5. **Legal:** las reglas de Pablo heredan H-02, H-03 y H-04. Si es dietista-nutricionista colegiado, **cambia la respuesta a AB-04**: la pauta pasa a estar firmada por un profesional habilitado, y conviene dejarlo en la traza (`autor`) y en el PDF. ⚖️ AB-15.

## 5. Lo que deberían cambiar los ficheros que hoy no podía tocar

- **`motor/ciclo.ts`** (según tu respuesta a P-1):
  - `cambioMaterial` debería contar como material una prosa nueva de la IA y cualquier cambio en `plan.tomas`.
  - Si no, `MODO_D7_POR_DEFECTO.personal = "revisar"`.
- **`regenerar-d7.ts`:**
  - Fila de gasto: una tabla `private.ia_gasto_cron` o un usuario de sistema.
  - Tope en dólares por pasada, leído de `private.informes_parametros`, como el del chat (`max_chat_gasto_usd_dia`).
- ~~**`lib/meteo/open-meteo.ts`:** con `VERCEL_ENV === "production"` y sin clave, `hostOpenMeteo` no debería devolver la API gratuita (M-6).~~ Descartado: riesgo aceptado por el dueño el 29-nov (M-6).
- **OpenAI (`lib/ai/model-config.ts` y el envoltorio `generate-object-guarded.ts`):**
  - `providerOptions: { openai: { store: false } }` en cada llamada.
  - Para los modelos de razonamiento con herramientas, `include: ["reasoning.encrypted_content"]`.
  - Probarlo con grabaciones antes de subirlo.
  - Lo mismo en Nexo, `lib/rutas/interpretar-con-ia.ts`.
- **Oleada 2:**
  - `informe-impreso*.tsx` / `informe-carrera.*`: el aviso de privacidad y el enlace en el informe de un **externo** (M-5).
  - Las tomas, con la línea «cifras del envase a {fecha}» (NUTRICION-TOMAS §9).
  - `lanzar.tsx`: al crear un externo, una casilla del entrenador: «Le he informado del tratamiento (art. 14)». Se guarda con la versión del texto.
- **`lib/ai/model-config.ts:80-81`:** quitar la mención al script retirado (B-2).

## 6. Lo que tiene que firmar, encender o decidir el dueño

**Decisiones (la recomendada primero):**
- **P-1 · La D-7 que sale sola.**
  - Opción recomendada: sale sola **solo con el texto ya aprobado**. Si la IA redacta prosa nueva o cambian las tomas, pasa a revisión, y la pantalla trae marcado `revisar`.
  - Alternativa: se queda como está, pero el entrenador la marca a mano en cada informe, nunca por defecto.
- **P-2 · El chat de Nexo.**
  - Opción recomendada: la puerta de salud (hecha) más el validador de cifras, y el entrenador **puede ver** el hilo de su atleta, con aviso al atleta en la política. Cambia la decisión P5.
  - Alternativa: se queda sin que lo vea el entrenador.
  - Otra alternativa: apagar el chat con IA y dejar solo las respuestas por reglas.
- **P-3 · Encender la página pública «todos a la vez».** No antes de tener cerrado lo siguiente:
  - Vercel Pro (M-7).
  - Resend con DPA, transferencia y dominio (DU-03).
  - Anthropic con cuenta comercial y límite de gasto (A-4).
  - Política §14 publicada y versión nueva (A-5).
  - EIPD y contrato de encargo firmados (DU-07, DU-11).
  - Respuestas a AB-01, AB-02, AB-04, AB-05, AB-11 y AB-12.
  - La puerta de salud y «Redactada por IA» también en el chat por ficha.

  Arranca apagada. Desde la migración 49 (1-dic-2026) el formulario tiene un solo interruptor, en la base y por entrenador (`formularios_publicos.activo`, con su dirección `/preparar/<entrenador>/<carrera>`); el chat por ficha, el suyo (`chat_ficha_activo`).
- **P-4 · La política de privacidad.** Opción recomendada: publicar el §14 de TEXTOS (tras el abogado) con versión `privacidad-AAAA-MM-DD.1` y aviso en la app. Alternativa: solo subir la versión por el cambio del 28-nov.
- **P-5 · El plan de tomas con marcas:** solo para Nexo y con aprobación (P11 de la spec), hasta AB-04 y AB-08.

**Firmar o encender:**
- **Anthropic** (J-09, DU-14):
  - confirmar que la clave es de una cuenta **comercial** (consola de la API, no Claude.ai);
  - guardar en PDF las condiciones comerciales (17-jun-2025) y el DPA (24-feb-2025);
  - pedir o descartar la retención cero;
  - poner el límite de gasto mensual.
- **OpenAI** (J-03): DPA, compartir datos apagado en la organización, pedir retención cero.
- **Supabase y Vercel** (J-01, J-02): aceptar los DPA y guardar copia.
- **Contrato de encargo** (DU-07) con las actividades 11-13 y Anthropic como subencargado de la API.
- **Vercel:** `OPEN_METEO_API_KEY` en los dos proyectos cuando se contrate (M-6, hoy riesgo aceptado); plan Pro antes de la página pública (M-7).
- **Registro y política:** apuntar «cláusulas tipo (DPA de Anthropic, módulos 2 y 3)» como garantía de la transferencia (REGISTRO §3; política §6).

## 7. Preguntas para el abogado

| ID | Pregunta |
|---|---|
| **AB-13** | ¿Queda fuera del **art. 22** una actualización D-7 que se entrega sin revisión humana, si el entrenador la autorizó antes para ese informe? ¿Cambia algo si la autorización viene marcada por defecto? |
| **AB-14** | **Externos:** el entrenador mete las respuestas de una persona sin cuenta y le entrega un PDF. ¿Basta con la base 6.1.b y el aviso del art. 14 dentro del informe, o hace falta algo antes de generar? |
| **AB-15** | **Reglas de otro profesional** (Pablo): si es dietista-nutricionista colegiado y firma su conjunto de reglas, ¿cambia la respuesta a AB-04? ¿Qué tiene que constar (nombre, número de colegiado, en el PDF)? ¿Hay corresponsabilidad o encargo con él? |
| **AB-16** | **Responsable y encargado:** los titulares eligen el proveedor de IA, el modelo, el texto del sistema y las reglas por defecto. ¿Sigue siendo «medios no esenciales» (EDPB 07/2020), o la doctrina por defecto del motor los hace corresponsables? ¿Y si usan informes reales para mejorar el motor, o el modelo de federaciones? |
| **AB-17** | **Plan de tomas:** nombrar marcas que elige la persona o da la organización, y comparar cifras de etiqueta («da 25 g; el tuyo, 30 g»). ¿Es uso descriptivo permitido (Ley 17/2001, art. 37) y queda fuera del Reglamento 1924/2006, porque no somos operador alimentario y no hay declaraciones? |
| **AB-18** | **Chat:** filtrar las preguntas de salud y no contestarlas, ¿es suficiente medida (art. 25 y 32) para mandar el resto del texto libre a EE. UU. sin el consentimiento `ia_salud`? ¿Hay que decirlo en la política? |
| AB-09 (ampliada) | **RIA art. 50.1:** ¿basta «Redactada por IA» en cada respuesta del chat, o hace falta un aviso antes de la primera pregunta? ¿Sigue aplicable desde el 2-ago-2026 tras el «ómnibus digital»? |
| AB-03 (ampliada) | «Cafeína: la quiero / ya la probé», ¿es dato de salud? El diseño lo trata como práctica de entrenamiento |

## Decisiones del dueño (29-nov-2026)

- **P-1:** la D-7 sale sola **solo con el texto ya aprobado**; si la IA redacta prosa nueva o cambian las tomas, pasa a revisión del entrenador.
- **P-2:** el entrenador **puede ver** el hilo del chat de su atleta (puerta de salud + validador de cifras), con aviso en la política de privacidad.
- **P-3:** la página pública se enciende cuando estén cerradas las tres piezas: Vercel Pro, Resend con su contrato y Anthropic con cuenta comercial y límite de gasto.
- **P-4:** se publica la sección «Preparar la carrera» de la política tras el abogado, con versión nueva y aviso en la app.
