# Auditoría de cumplimiento legal y de privacidad — 10-nov-2026

> **Qué es esto.** Una revisión TÉCNICA de solo lectura de las dos apps (Nexo,
> `entrenos-atleta`; app del entrenador, `entrenos-online`), de la base de producción
> (`nlxoxzvtykvjuzbwkubs`, solo consultas de metadatos y recuentos) y de `docs/legal/`.
> **No es asesoramiento jurídico.** Lo marcado ⚖️ lo tiene que validar un abogado
> (RGPD/LOPDGDD, LSSI, consumo y marcas). Lo marcado **[VERIFICAR]** no se ha podido
> comprobar desde aquí (paneles de terceros, Vercel, registros de marca).
>
> **Punto de partida.** La auditoría legal del 1-nov (`README.md`,
> `PENDIENTE-responsable.md` y el resto de `docs/legal/`) sigue siendo la base. Esto
> NO la repite: comprueba qué sigue abierto y qué ha cambiado desde entonces (sección
> social del grupo con metas e insignias, «Mandar una mejora», marcas precalculadas,
> chat con push, previsión, Dónde entrenar).
>
> **Leído:** `app/privacidad/page.tsx` y `app/terminos/page.tsx` de Nexo **en la copia
> de trabajo** (tienen cambios sin commit del pulido del 9-nov; el contenido legal es el
> mismo que el de `HEAD` salvo maquetación), `lib/legal/titular.ts`,
> `lib/altas/cuestionario.ts`, `lib/rgpd/*`, `lib/push/*`, `lib/grupo-social/*`,
> claves de `localStorage`/cookies de las dos apps, `vercel.json` de las dos, los
> informes de `docs/qa/` y la web `OficiosOsIA/site/legal.html`. Consultas a la base en
> el anexo C.

---

## 1. Resumen ejecutivo

**Escala real (10-nov):** 7 atletas reales, 6 con cuenta, **0 menores de 18**, 6 con
datos de salud registrados, 5 con algo compartido en el grupo, 147 mensajes del
copiloto guardados desde el 26-may. Servicio **gratuito, sin pagos** (ni Stripe ni
similar en el código). Responsable: el entrenador; encargados: los dos co-titulares
(OficiosOsIA).

| Área | Semáforo | En una línea |
|---|---|---|
| RGPD · bases jurídicas y datos de salud | 🔴 **Incumple** | La salud llega a OpenAI con un consentimiento que no nombra la IA, obligatorio para darse de alta y sin retirada en la app; 1 atleta con datos de salud sin prueba de consentimiento |
| RGPD · encargados, transferencias, art. 28/30/35 | 🔴 **Incumple** | Contrato de encargo, DPA de Supabase/Vercel/OpenAI/Anthropic, registro y EIPD: todo en borrador sin firmar; la política afirma que el contrato «rige» |
| RGPD · información (arts. 12-14) | 🟠 **Riesgo** | Política buena y casi al día, pero sin «Mandar una mejora», metas/récords, lista de almacenamiento incompleta, una frase falsa sobre la prueba del consentimiento, y **ningún enlace a ella dentro de las apps** |
| RGPD · derechos de extremo a extremo | 🟠 **Riesgo** | Borrar en cascada funciona (comprobado en el esquema), pero la descarga omite streams/GPS/vueltas y otras 8 tablas; el copiloto conserva datos del atleta borrado |
| RGPD · conservación y purga | 🟡 **Riesgo bajo** | Plazos definidos y cron programado; sin evidencia aún de una pasada útil; ficheros que el cron no puede borrar (decisión §5 abierta) |
| RGPD · privacidad desde el diseño (grupo) | 🟢 **Cumple** | Opt-in con 3 interruptores apagados, menores de 16 fuera, mínimo de 3 para cifras, versión del consentimiento y retirada igual de fácil |
| RGPD · menores | 🟢/🟡 **Cumple con matiz** | Flujo de tutor < 14 en el alta; hueco: fichas creadas a mano sin fecha de nacimiento cuentan como adultas |
| LSSI · aviso legal (art. 10) | 🟠 **Riesgo** ⚖️ | Ni las apps ni la web tienen NIF/domicilio (la web, con corchetes); puede no aplicar sin actividad económica |
| LSSI · cookies y almacenamiento (art. 22.2) | 🟢 **Cumple** | Todo es técnico o pedido por el usuario: no hace falta banner. La lista de la política está incompleta |
| LSSI · comunicaciones / push | 🟢 **Cumple** | Avisos de servicio, opt-in del sistema; no hay comunicaciones comerciales |
| Licencias de terceros | 🟡 **Riesgo bajo** | Strava fuera (tablas borradas); Open-Meteo depende de una clave en Vercel sin verificar; atribuciones de IGN y del censo de Madrid no visibles; User-Agent sin contacto real |
| Accesibilidad | 🟡 **No obligatoria hoy** ⚖️ | Probablemente no aplica la Ley 11/2023 ni el RD 1112/2018; frente a WCAG 2.1 AA, fallos medidos el 8-9 nov parcialmente corregidos y sin re-medir |
| Consumo y contratos | 🟢 **Cumple** ⚖️ | Gratis y sin datos como contraprestación; términos razonables. Falta aceptación expresa de los términos |
| Propiedad intelectual | 🟡 **Riesgo bajo** | Términos dicen que los planes son del entrenador; no hay acuerdo escrito titulares↔entrenador sobre el software y su corpus |
| Marca «Nexo» | 🟠 **Riesgo** ⚖️ | Sin búsqueda ni registro; choca con una marca conocida de software financiero (Nexo) |
| Seguridad (art. 32) | 🟠 **Riesgo** | RLS en todas las tablas y buckets privados; pero tokens de intervals.icu en claro, sin cabeceras de seguridad, sin protección de contraseñas filtradas, redirección abierta M4 aún abierta, copias **[VERIFICAR]** |

### Los 5 riesgos más graves

1. **R-01 · Salud en la IA sin base válida** (arts. 9.2.a, 7.3, 7.4): lesiones, peso y
   ciclo menstrual van a OpenAI por `get_athlete_profile`; el consentimiento no nombra
   la IA, es condición del alta y no se retira en la app. Decisión aplazada desde el 1-nov.
2. **R-02 · Sin contratos art. 28 ni DPA aceptados**, con transferencias a EE. UU.
   (Supabase Inc., Vercel, OpenAI, Anthropic) sin garantía documentada (arts. 28.3,
   28.4, 44-46) — y la política dice que el contrato «rige».
3. **R-03 · Un atleta real con datos de salud sin prueba de consentimiento** (y otro
   sin prueba en total): las fichas creadas a mano no pasan por el consentimiento
   (arts. 7.1 y 9.2.a).
4. **R-05/R-06 · Derechos incompletos**: la descarga no lleva las series de la
   actividad (pulso, potencia, GPS, vueltas) ni otras tablas; borrar al atleta deja su
   perfil de salud copiado en las conversaciones del copiloto (arts. 15, 17, 20).
5. **R-08 · La información no está a mano**: ni Nexo ni la app del entrenador enlazan
   la política o los términos (ni en el acceso ni en Ajustes); los términos no se
   aceptan en ningún sitio (arts. 12.1 y 13).

---

## 2. Hechos comprobados hoy (base de los hallazgos)

| Hecho | Cómo |
|---|---|
| RLS activada en todas las tablas de `public`; 8 sin políticas (`grupo_aplausos`, `grupo_comentarios`, `grupo_metas_del_mes`, `grupo_tablon`, `grupo_avisos_enviados`, `intervals_icu_connections`, `respaldo_20261012500000_limitador`…) que solo se tocan por funciones `SECURITY DEFINER` | Consulta C-1 |
| **Todas** las tablas con datos del atleta cuelgan de `athletes` con `ON DELETE CASCADE`, incluidas las nuevas: `athlete_picos`, `activity_sparklines`, `nexo_sugerencias`, `grupo_insignias`, `grupo_aplausos`, `grupo_comentarios`, `grupo_consentimientos_historial`, `grupo_social_ajustes`, `grupo_avisos_enviados`, `actividad_clima`, `push_subscriptions`, `athlete_weather_places`, `sugerencias_decisiones` | C-2 |
| `rgpd_borrar_atleta` → `private.rgpd_borrar_atleta_interno`: encola ficheros de `chat-adjuntos` y `athlete-photos`, borra invitaciones/altas propias **(incluida la prueba del consentimiento)**, borra la ficha y el usuario de `auth.users` salvo cuentas mixtas | C-3 |
| No quedan tablas `strava_*` en la base | C-1 |
| Buckets: `chat-adjuntos`, `grupo-adjuntos`, `athlete-photos` privados; `strength-media` público (fotos de ejercicios de dominio público, sin datos personales) | `list_storage_buckets` |
| 2 atletas reales sin prueba de consentimiento de salud; 1 de ellos con datos de salud | C-5 |
| 0 menores; 1 atleta real sin fecha de nacimiento | C-4 |
| La cola de ficheros por borrar está vacía; ninguna alta vaciada todavía (no había ninguna vencida) | C-6 |
| Crons en `entrenos-online/vercel.json`: `/api/cron/rgpd` 03:30 UTC, `/api/cron/grupo` 06:00, `/api/cron/intervals` 05:00; funciones en `dub1` en las dos apps | ficheros |
| Asesor de seguridad de Supabase: 30 funciones `SECURITY DEFINER` ejecutables por `anon` (20 protegidas por secreto compartido, 10 del alta por código y triggers), 117 por `authenticated`, protección de contraseñas filtradas **desactivada**, OTP > 1 h, `fn_alta_resuelta` sin `search_path` | `get_advisors` + C-7 |

---

## 3. Hallazgos

Tipo: **C** = se arregla en código · **T** = texto legal · **D** = decisión del
responsable o de los titulares. Gravedad: Crítica / Alta / Media / Baja.

### 3.1 RGPD y LOPDGDD

| ID | Grav. | Hallazgo | Evidencia | Norma | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| **R-01** | **Crítica** | Datos de salud (lesiones, restricciones, peso, ciclo menstrual) llegan a OpenAI; el consentimiento «solo para planificar los entrenos» no nombra la IA; es **obligatorio** para enviar el alta (`z.literal(true)`); no se puede retirar en la app | `entrenos-online/lib/ai/tools.ts` (`get_athlete_profile`), `lib/ai/messages/draft.ts`; `entrenos-atleta/lib/altas/cuestionario.ts:80-88` (texto) y `:394` (obligatorio); `PENDIENTE-responsable.md` §4 | RGPD 4.11, 7.3, 7.4, 9.2.a, 13.1.c-e; EDPB Directrices 05/2020 | Elegir YA una de las dos salidas de §4: **(a)** consentimiento de IA aparte, opcional, desmarcado, retirable en Ajustes (borrador en anexo A.3); o **(b)** quitar salud de `get_athlete_profile`/`draft.ts` (dejar «tiene una restricción activa: mírala tú»). En ambos casos: casilla de salud retirable desde Ajustes. Recomendación técnica: **(b) ya**, (a) si el entrenador lo quiere de verdad | D → C + T |
| **R-02** | **Alta** | Sin contrato de encargo firmado; DPA de Supabase, Vercel, OpenAI y Anthropic sin aceptar; garantía de transferencia a EE. UU. (DPF o SCC) sin documentar por proveedor. La política §1 dice que la relación «se rige por un contrato de encargo» y §6 describe garantías no comprobadas | `contrato-encargo.md` (sin firmar), `proveedores.md` (todo ❌/[VERIFICAR]) | RGPD 5.1.a, 28.3, 28.4, 44-46, 13.1.f | Firmar el contrato; aceptar los 4 DPA y guardar PDF fechado; comprobar en dataprivacyframework.gov cada empresa y apuntarlo; pedir en OpenAI **retención cero** o, como mínimo, confirmar que la API no entrena | D |
| **R-03** | **Alta** | 2 de 7 atletas reales no tienen prueba de consentimiento de salud; 1 de ellos tiene datos de salud. Las fichas creadas a mano por el entrenador (`createAthlete`) no piden consentimiento | Consulta C-5; `app/(app)/athletes/actions.ts` (createAthlete) | RGPD 5.2, 7.1, 9.2.a | Código: tabla única `consentimientos` (diseñada en `specs/apis-integracion/garmin/diseno.md` §3) y pantalla en Nexo que pida el consentimiento al primer acceso a quien no lo tenga; mientras no lo dé, ocultar/no usar sus campos de salud. Inmediato: pedírselo por escrito a ese atleta | C + D |
| **R-04** | Media | El consentimiento enumera «lesiones, peso, ciclo menstrual y notas de salud», pero se tratan además partes de dolor 0-10 (`injury_reports.dolor`), etapas y ajustes por lesión, y pulso/variabilidad de actividades usados para inferir estado | `injury_reports`, `injury_stages`, `injury_adjustments`; texto en `cuestionario.ts:80-88` | RGPD 4.11 («específica, informada»), 9.1 | Ampliar la lista del texto (anexo A.3) y subir `CONSENTIMIENTO_VERSION` | T + C |
| **R-05** | Media | «Descargar mis datos» no incluye: `intervals_activity_details` (series de pulso, potencia, ritmo, **GPS**, vueltas), `trainingpeaks_detalle`, `trainingpeaks_mmp`, `athlete_picos`, `activity_sparklines`, `athlete_family_progress`, `group_slot_overrides`, `sugerencias_decisiones`, `corpus_identidad`; los ficheros (foto, fotos y audios del chat) salen solo como ruta | `entrenos-atleta/lib/rgpd/mis-datos.ts:62-140` (lista de secciones; grep sin resultados para esas tablas) | RGPD 15.3, 20.1; WP29 WP242 (datos «observados» del dispositivo entran en la portabilidad) | Añadir las secciones (por páginas, como las demás); para ficheros, un ZIP o enlaces firmados de 24 h en el JSON. Si alguna tabla es solo cálculo interno (`activity_sparklines`), decirlo en el fichero en vez de callarla | C |
| **R-06** | Media | Supresión incompleta: (1) las conversaciones del copiloto (`ai_messages.content` y `tool_calls`) guardan el perfil con salud del atleta y **no se borran** al borrarlo (cuelgan del usuario del entrenador); 147 mensajes desde mayo, sin plazo. (2) La política §9 dice que al borrar la cuenta se guarda «la prueba del consentimiento», pero la función la **borra** (`delete from altas_pendientes`). (3) Ficheros que la purga nocturna no puede quitar (decisión §5 abierta). (4) Nombres de atletas en registros de Vercel | C-3; `ai_messages` (C-4); `PENDIENTE-responsable.md` §5; `entrenos-online/lib/grupos/plan-del-grupo-escritura.ts:1056,1060,1392` | RGPD 5.1.c, 5.1.e, 13.2.a, 17.1 | (1) Plazo para el copiloto (p. ej. 90 días) en la purga + borrar al borrar al atleta los mensajes cuyo `tool_calls` lo citen, o no persistir los resultados de herramientas; (2) decidir si se guarda la prueba (recomendado: sí, 3-5 años, solo versión/fecha, por art. 5.2) y alinear función y texto; (3) decidir §5; (4) registrar ids, no nombres | D + C + T |
| **R-07** | Media | La política (fecha «1 de noviembre») no cuenta: **«Mandar una mejora»** (`nexo_sugerencias`: texto libre, pantalla y **user-agent**; quién lo lee: el entrenador en `/sugerencias`, y los titulares para mejorar la app); las insignias **«Meta del mes», «Récord del grupo», «Mes récord»** y de desnivel; las **marcas precalculadas** (`athlete_picos`); que la app del atleta y «Entrenos» son lo mismo (la app se llama **Nexo**) | `lib/sugerencias/*`, `app/(app)/ajustes/mejora/actions.ts:31`; `lib/grupo-social/insignias.ts:31-35`; privacidad §2, §8, §12 | RGPD 12.1, 13.1.c, 13.3 | Añadir los párrafos del anexo A.1; poner fecha nueva y avisar en la app (lo promete §14) | T |
| **R-08** | Media | No hay enlace a la política ni a los términos dentro de las apps: ni en el acceso (`app/(auth)/login`), ni en Ajustes de Nexo, ni en la app del entrenador (solo en el alta y en Ajustes del grupo). Los términos no se aceptan en ningún sitio (no hay casilla) | grep de `privacidad`/`terminos` en las dos apps: solo `components/altas/cuestionario-de-alta.tsx:555` y `components/grupo-social/ajustes-del-grupo.tsx` | RGPD 12.1 («de fácil acceso»), 13.1; Garmin FRM-0952 §5.3 | Fila «Privacidad y términos» en Ajustes de Nexo y en el menú del entrenador; enlace en el pie del login; casilla de términos en el alta (texto en `consentimientos.md`) con versión | C |
| **R-09** | Media | Registro de actividades (art. 30) y EIPD (art. 35) en borrador, sin firmar y desfasados: no recogen el grupo social (base: **consentimiento 6.1.a**, no 6.1.b), las metas/insignias, «Mandar una mejora», los avisos push del grupo ni las marcas precalculadas | `registro-de-actividades.md` (actividades 1-8), `evaluacion-de-impacto.md` | RGPD 30.1, 30.5, 35.1, 35.4 (lista AEPD) | Añadir las actividades 9 (grupo social) y 10 (sugerencias) del anexo A.6; actualizar la EIPD y firmarla. La EIPD **sí procede** (categorías especiales + IA + geolocalización + posibles menores) aunque sean 7 atletas ⚖️ | T + D |
| R-10 | Baja | Menores: las reglas del grupo tratan como adulto a quien no tiene fecha de nacimiento (`grupo_es_menor` devuelve `false` con `null`); hay 1 atleta real sin fecha. Una ficha creada a mano esquiva el flujo del tutor < 14 | `supabase/migrations/20261101160000_grupo_social.sql:487-498`; C-4 | RGPD 8, 25; LOPDGDD 7 | Fecha de nacimiento obligatoria al crear ficha; sin fecha, tratar como menor en el grupo (fallar cerrado) | C |
| R-11 | Baja | El aviso push de un mensaje o comentario enseña su texto en la pantalla de bloqueo (puede llevar datos de salud) | `lib/push/payload.ts` (`PUSH_BODY_MAX = 140`) | RGPD 25.2, 32 | Opción en Ajustes «Ocultar el texto en los avisos» (por defecto: mostrar, ya informado en §7) | C |
| R-12 | Baja | Acceso de los titulares a datos reales de producción con asistentes de IA (Claude Code + MCP de Supabase) para desarrollar | Declarado en la política §5-6; esta misma auditoría | RGPD 5.1.c, 25, 28.3.b, 32.4 | Trabajar con atletas `is_test` o con una rama de la base; dejar constancia de cada acceso a datos reales; consultas de metadatos/recuentos por defecto | D |
| R-13 | Baja ⚖️ | «Mandar una mejora» la usan los titulares para mejorar su producto: si es un fin propio, dejan de ser solo encargados para ese dato | `nexo_sugerencias` | RGPD 28.10 | Que el contrato de encargo lo recoja como instrucción del responsable, o tratarlo como tratamiento propio con su propia base (interés legítimo) y decirlo en la política | D + T |
| R-14 | Baja | Brechas: procedimiento bien hecho, pero sin teléfonos de contacto y sin `brechas-registro.md` creado | `brechas.md` | RGPD 33.5 | Rellenar contactos; crear el registro vacío | D |
| R-15 | — | DPO: no obligatorio (no hay gran escala ni es actividad del art. 34 LOPDGDD) | `registro-de-actividades.md` | RGPD 37.1; LOPDGDD 34 | Dejar la decisión firmada en el registro ⚖️ | D |
| R-16 | — ✅ | **Cumple**: grupo social con privacidad desde el diseño — 3 interruptores separados y apagados, nada de salud/pulso/GPS/hora exacta al grupo, menores de 16 fuera, mínimo de 3 para enseñar cifras de la meta, versión del consentimiento con historial y retirada en dos sitios; borrado en cascada de todo lo social | privacidad §8; `lib/grupo-social/parametros.ts:186` (`edadMinima: 16`), `metas-mes.ts:191`; C-2 | RGPD 6.1.a, 7.3, 25 | Mantener. Matiz: con duración y distancia se deduce el ritmo (ya se avisa) | — |

### 3.2 LSSI-CE

| ID | Grav. | Hallazgo | Evidencia | Norma | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| **L-01** | Media ⚖️ | Ninguna app tiene aviso legal con NIF y domicilio; la web de OficiosOsIA tiene la plantilla con corchetes. Si el servicio no es «actividad económica» para los titulares, el art. 10 podría no aplicar; si algún día se cobra o se publica en tiendas, aplica seguro | `OficiosOsIA/site/legal.html` (corchetes); `lib/legal/titular.ts` (sin NIF a propósito) | LSSI art. 10 y anexo a) | Que el abogado decida. Mínimo recomendado: página `/aviso-legal` en Nexo con nombres, correo y NIF/domicilio (anexo A.5), y rellenar la web | D + T |
| L-02 | Baja | Cookies y almacenamiento: todo es técnico o pedido por el usuario → **exento, no hace falta banner**. Pero §12 de la política dice «lista completa» y faltan: `nexo.grupo.metas-celebradas`, `entrenos:hoy-visitas:v1`, `entrenos:insignia-vista:<id>`, la clave de `sessionStorage` de `app/(app)/error.tsx`, `alta:<código>:enviada`; y en la app del entrenador no se enumeran las claves (`SHOW_LADDERS_KEY`, `VOICE_PROVIDER_STORAGE_KEY`, `OPEN_KEY`, `CLAVE_PEGADO_PARA_IMPORTAR`, `VOICE_PREFILL_STORAGE_KEY`…) | grep en `components/grupo-social/metas-del-mes.tsx:56`, `components/hoy/avisos.ts:61`, `components/hoy/insignia-reciente.tsx:25`, `lib/altas/borrador-local.ts:52` | LSSI 22.2; Guía de cookies AEPD (2023) | Completar la lista (anexo A.4) o decir «entre otras, estas» | T |
| L-03 | Baja | El borrador del alta (`alta:<código>`) guarda en `localStorage` el cuestionario, **con lesiones y peso**, en el dispositivo; en un móvil compartido (el de un padre) queda allí | `lib/altas/borrador-local.ts:3-10` | RGPD 5.1.f, 32 | Borrarlo al enviar (comprobar que se hace) y a los 7 días; decirlo en la política | C |
| L-04 | — ✅ | Push: avisos de servicio, permiso del sistema, se desactivan en Ajustes; no hay comunicaciones comerciales | privacidad §7 | LSSI 21-22 | No usar push para novedades/promoción sin consentimiento aparte | — |
| L-05 | — ✅ | Analítica de Vercel (solo app del entrenador) sin cookies; fuentes servidas desde el propio dominio (`next/font/local` y `next/font/google` autoalojada en el build: el navegador no llama a Google) | `entrenos-online/app/layout.tsx:2-5` | LSSI 22.2; RGPD 44 | — | — |

### 3.3 Licencias y términos de terceros

| ID | Grav. | Hallazgo | Evidencia | Norma / cláusula | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| T-01 | — ✅ | **Strava fuera del producto** desde el 24-oct: sin tablas `strava_*`, sin llamadas a su API; queda el script de revocación | C-1; `entrenos-online/scripts/revocar-strava.ts` | Strava API Policy §5.3 (IA), §6.2 (caché 7 días) | **[VERIFICAR]** que se ejecutó la desautorización (`/oauth/deauthorize`) de los tokens antiguos y borrar la app en el panel de Strava. Quitar menciones a Strava en comentarios cuando se toquen | D |
| T-02 | Media | Open-Meteo: con `OPEN_METEO_API_KEY` se usa el plan de pago; **sin ella, la API pública es de uso no comercial**. No he podido listar las variables de Vercel (los repos no están enlazados al CLI) | `lib/meteo/open-meteo.ts:19-62`; `PENDIENTE-responsable.md` §2 | Términos de Open-Meteo (free = non-commercial); atribución CC BY 4.0 (sí visible: `components/meteo/pie-del-tiempo.tsx`) | Comprobar en Vercel que la clave está en las dos apps; si no, ponerla. Hoy el servicio es gratuito y sin lucro, así que el riesgo es bajo ⚖️ | D |
| T-03 | Baja | OSM/Overpass/BRouter/IGN: el User-Agent dice «contacto vía github» sin URL ni correo | `lib/overpass.ts:35`; `lib/meteo/*.ts`; `lib/rutas/*` | Política de uso de Overpass/OSMF (UA identificable con contacto) | `entrenos-atleta/0.1 (+https://…; oficiososia@gmail.com)` en una constante única | C |
| T-04 | Baja | Atribuciones: OSM ✅ en mapas y en Dónde entrenar (ODbL); **IGN** (desnivel, CC BY 4.0 «© Instituto Geográfico Nacional») y **censo municipal de Madrid** (condiciones de reutilización: citar la fuente) no se ven en la UI | grep sin resultados en `app/(app)/donde-entrenar`, `components/rutas`; `lib/instalaciones/municipal.ts` | Licencia CC BY 4.0 del IGN; Ley 37/2007 y condiciones de datos.madrid.es | Pie «Datos: © OpenStreetMap (ODbL) · Ayuntamiento de Madrid · © IGN (CC BY 4.0)» en Dónde entrenar | C |
| T-05 | Baja | intervals.icu: la app de OAuth sigue sin alta propia; hay vía de credencial del entrenador (`resolveIcuCredential`). Garmin prohíbe redistribuir sus datos por API (§5.2(o)) e icu anunció que podría bloquearlos | `entrenos-online/lib/intervals/credentials.ts`; memoria `project_reloj_sin_intermediario` | Condiciones de intervals.icu **[VERIFICAR]**; acuerdo Garmin | Terminar el alta OAuth (la política ya está publicada para eso); no usar la clave del entrenador para atletas que no la hayan autorizado | D |
| T-06 | Baja | TrainingPeaks: **no hay scraping** (cero llamadas a `trainingpeaks.com`); el entrenador importa sus propios ficheros exportados. Riesgo solo si importa planes comprados a otros autores en el marketplace de TP | `entrenos-online/lib/importacion-tp/*` | Términos de TP (contenido de terceros) | Instrucción al entrenador: importar solo lo suyo | D |
| T-07 | Baja | ExerciseDB (AscendAPI): GIF enlazados con licencia de **uso personal**; la plataforma la operan terceros para el entrenador | `entrenos-online/lib/strength/exercisedb.ts` (cabecera) | Licencia AscendAPI | Mantener la mención; quitarlo si se comercializa (ya anotado). Fotos de `strength-media`: free-exercise-db, The Unlicense ✅ | D |
| T-08 | — ✅ | Fuentes (Schibsted Grotesk y Geist, OFL), iconos (lucide, ISC), mapas (Leaflet, BSD-2), `web-push` (MPL-2.0): licencias permisivas; Garmin aún no conectado (textos preparados: §15.10 IA y §5.3) | `package.json` de las dos apps | Licencias OSS | Incluir un `/licencias` con los avisos si se publica en tiendas | — |

### 3.4 Accesibilidad

| ID | Grav. | Hallazgo | Evidencia | Norma | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| A-01 | — ⚖️ | **Probablemente no es obligatoria hoy.** El RD 1112/2018 es solo para el sector público. La Ley 11/2023 (transpone el Acta Europea de Accesibilidad, Directiva 2019/882, aplicable desde el 28-jun-2025) cubre servicios concretos (comercio electrónico, banca, transporte, comunicaciones, libros electrónicos, audiovisual) y **excluye a las microempresas que prestan servicios**; una app gratuita de entrenamiento no encaja | — | RD 1112/2018 art. 2; Ley 11/2023; Dir. 2019/882 arts. 2 y 4.5 | Que lo confirme el abogado. Si algún día se vende (comercio electrónico), revisar | D |
| A-02 | Media | Estado frente a WCAG 2.1 AA (QA 8-9 nov): contraste del verde de éxito **2,21:1** (1.4.3), letra en px que no escalaba (1.4.4), sin enlace de salto (2.4.1), 9 paradas sin anillo de foco (2.4.7), carrusel de rankings no enfocable por teclado (2.1.1), sin `<main>` (1.3.1). Commits posteriores (`e4319b0` tamaños en rem, `8250295` accesibilidad, `<MarcoLegal>` con `main`) corrigen parte, **sin re-medir** | `docs/qa/QA-masivo-personas-2026-11-09.md` X-01, X-06, X-07, §2.6; `QA-nexo-movil-2-2026-11-08.md` N-15 | WCAG 2.1 AA / EN 301 549 (buena práctica) | Re-pasar axe en las 17 rutas y el barrido de teclado; arreglar lo que quede; lector de pantalla real y `forced-colors` sin probar | C |

### 3.5 Consumo, contratos y propiedad intelectual

| ID | Grav. | Hallazgo | Evidencia | Norma | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| C-01 | — ✅ ⚖️ | **No hay pago ni suscripción** (ningún proveedor de pagos en el código); los datos se usan solo para prestar el servicio, así que probablemente no aplica el régimen de contenidos digitales «pagados con datos». Los términos ya limitan la responsabilidad sin excluir dolo ni culpa grave y respetan el fuero del consumidor | grep `stripe|paypal|checkout` vacío; términos §10 y §13 | TRLGDCU arts. 59.4, 86; Dir. 2019/770 art. 3.1 | Si se cobra: términos nuevos, información precontractual, desistimiento (art. 97 y 103.m TRLGDCU) | D |
| C-02 | Baja | Los términos no se aceptan expresamente (ver R-08) | `consentimientos.md` («❌ Falta») | CC art. 1262; LSSI 27 | Casilla con versión | C |
| C-03 | Baja | Propiedad intelectual: los términos (§5) dicen que planes y biblioteca son del entrenador y la app de los titulares, pero **no hay acuerdo escrito titulares↔entrenador** sobre el software, el corpus del entrenador (sus 2 años de TrainingPeaks, su metodología) y lo que genera la IA (sin autor humano puede no tener protección). Los comentarios y fotos del grupo no tienen licencia de uso para mostrarse | términos §5 y §9 | TRLPI arts. 5, 10, 17, 96; CC | Cláusula de PI en el contrato de encargo (anexo A.7); en términos §9, licencia limitada para mostrar lo que el atleta publica en su grupo | T + D |

### 3.6 Marca

| ID | Grav. | Hallazgo | Evidencia | Norma | Arreglo | Tipo |
|---|---|---|---|---|---|---|
| **M-01** | Media ⚖️ | «Nexo» no está registrada por los titulares y existe una marca muy conocida «Nexo» (plataforma de préstamos con criptoactivos, nexo.com) con presencia en software (clase 9) y finanzas (36). Hay además muchas marcas «NEXO» en España. Riesgo de oposición o reclamación al publicar en tiendas o registrar; también de confusión (marca renombrada, art. 8 LM). «OficiosOsIA» tampoco está registrada | `entrenos-atleta/docs/PENDIENTES.md:48`; memoria `project_app_atleta_nexo` | Ley 17/2001 de Marcas arts. 6, 8, 34; RMUE 2017/1001 art. 8 | Búsqueda en TMview/OEPM en clases 9, 41, 42 y 44 **antes** de tiendas o de imprimir nada; si choca, nombre compuesto distintivo («Nexo Tri», etc.) o cambio. **[VERIFICAR]**: no he consultado los registros | D |

### 3.7 Seguridad (art. 32)

| ID | Grav. | Hallazgo | Evidencia | Arreglo | Tipo |
|---|---|---|---|---|---|
| **S-01** | Media | Tokens de intervals.icu **en claro** (`intervals_icu_connections.access_token`), protegidos solo por RLS sin políticas + funciones definer | C-4 (columnas) | Cifrar con Supabase Vault / `pgsodium` y descifrar solo en la función que llama a icu | C |
| **S-02** | Media | Protección de contraseñas filtradas (HaveIBeenPwned) **desactivada**; caducidad del OTP por correo > 1 h | asesor de Supabase | Activarla en Auth; OTP ≤ 1 h (los enlaces de alta tienen su propio código) | D (panel) |
| **S-03** | Media | Pendientes de la auditoría del 31-oct: **M4** redirección abierta sigue abierta (`destinoSeguro` no normaliza tabuladores: `/\t/evil.com`); **M5** sin cabeceras de seguridad (CSP, `frame-ancestors`, nosniff, Referrer-Policy) en ninguna app; M1-M3 sin confirmar | `entrenos-atleta/lib/supabase/enlace-de-correo.ts:34-37`; sin `headers()` en `next.config.*`/`proxy.ts`; `docs/specs/seguridad-oct-2026/AUDITORIA.md` | M4: `new URL(next, origen)` y comparar origen; M5: bloque `headers()`; revisar M1-M3 | C |
| S-04 | Baja | 117 funciones `SECURITY DEFINER` ejecutables por `authenticated` y 30 por `anon`; las 20 de cron dependen de un secreto compartido (guardado con hash); los triggers (`fn_carrera_despues`, `fn_participacion_*`) no necesitan `EXECUTE` | C-7 | `REVOKE EXECUTE … FROM anon, authenticated` en triggers y en lo que solo llame el servidor; rotar el secreto del cron cada X meses; `search_path` en `fn_alta_resuelta` | C |
| S-05 | **[VERIFICAR]** | Copias de seguridad: depende del plan de Supabase de la organización (el plan gratuito no da copias descargables ni PITR) | — | Confirmar plan; si no hay copias, `pg_dump` cifrado semanal fuera de Supabase con acceso restringido, y anotarlo en el registro | D |
| S-06 | Baja | Región: se da por buena `eu-west-1` (Irlanda) y funciones en `dub1`; el `PENDIENTE` §2 la tenía sin comprobar y el MCP no expone la región | — | Confirmar en el panel y cerrar el punto; aun así Supabase Inc. y Vercel Inc. son de EE. UU. (acceso remoto = transferencia ⚖️) | D |
| S-07 | — ✅ | Lo que está bien: RLS en todas las tablas; buckets con datos privados y URLs firmadas de 1 h; sin clave de servicio en Vercel (test `no-service-role-in-runtime`); cron con `Bearer` comparado de forma segura; alta pública cerrada; payload push cifrado | — | — | — |

---

## 4. Separación por tipo de arreglo

**Código (C)** — se puede encargar a un agente:
R-01(b) quitar salud de la IA · R-03 tabla `consentimientos` + pedirlo a quien falte ·
R-04 versión nueva del texto · R-05 completar la descarga · R-06(1,4) plazo del
copiloto y logs sin nombres · R-08 enlaces y casilla de términos · R-10 fecha
obligatoria y fallar cerrado · R-11 ocultar texto del aviso · L-03 borrar el borrador
del alta · T-03 User-Agent · T-04 atribuciones · A-02 re-medir accesibilidad ·
S-01 cifrar tokens · S-03 M4/M5 · S-04 revocar `EXECUTE`.

**Texto legal (T)** — borradores en el anexo A:
política (R-06(2), R-07, L-02, A.1-A.4), consentimiento de salud v2 y de IA (A.3),
aviso legal (A.5), registro y EIPD (A.6), PI en el contrato y en términos (A.7).

**Decisión del responsable o de los titulares (D):**
R-01 (salida a o b) · R-02 firmas y DPA · R-06 conservar o no la prueba del
consentimiento, plazo del copiloto, ficheros del cron (§5) · R-09 firmar EIPD y
registro · R-12 acceso a datos reales · R-13 papel en las sugerencias · R-14 contactos ·
L-01 aviso legal · T-01 revocar Strava · T-02 clave de Open-Meteo · T-05 alta icu ·
M-01 marca · S-02 Auth · S-05 copias · S-06 región.

---

## 5. Antes de compartir con los atletas — lo imprescindible

Por orden. Sin los cuatro primeros, compartir la app con más atletas **amplía un
incumplimiento que hoy afecta a 7**.

1. ☐ **Decidir R-01** y aplicarlo: lo más rápido y seguro es sacar lesiones, peso y
   ciclo del copiloto y de los borradores (salida b). Hacer retirable el consentimiento
   de salud desde Ajustes.
2. ☐ **Consentimiento a quien no lo tiene** (R-03): pedírselo por escrito ya al atleta
   con datos de salud sin prueba; y que la app lo pida a toda ficha sin él.
3. ☐ **Firmar el contrato de encargo y aceptar los 4 DPA** (R-02); apuntar DPF/SCC de
   cada proveedor. Hasta entonces, quitar de la política la frase «se rige por un
   contrato».
4. ☐ **Enlace a Privacidad y Términos** en el acceso y en Ajustes de las dos apps, y
   casilla de términos en el alta (R-08).
5. ☐ **Política al día** (R-07, R-06(2), L-02): sugerencias, metas y récords, marcas
   precalculadas, lista de almacenamiento, qué se guarda al borrar; fecha nueva y aviso
   en la app.
6. ☐ **Activar la protección de contraseñas filtradas** y cerrar la redirección abierta
   M4 (S-02, S-03).
7. ☐ Confirmar `OPEN_METEO_API_KEY` en Vercel (T-02) y la región de Supabase (S-06).
8. ☐ Búsqueda de marca «Nexo» **antes** de publicar en tiendas o hacer material (M-01).
9. ☐ Que un abogado revise política, términos, contrato, aviso legal y EIPD (sección 6).

Puede esperar unas semanas sin bloquear: descarga completa (R-05), plazo del copiloto
(R-06), registro/EIPD firmados (R-09), cifrar tokens (S-01), cabeceras (S-03),
accesibilidad (A-02), atribuciones (T-03, T-04).

---

## 6. Qué debe validar un abogado ⚖️

1. Si el entrenador (persona física, ¿actividad profesional?) es responsable y los
   titulares encargados, o si hay corresponsabilidad (art. 26) en algo (cuentas de
   entrenador, sugerencias, mejora del producto).
2. Si la EIPD es obligatoria con 7 atletas y si basta con la propuesta de
   `evaluacion-de-impacto.md`.
3. Validez del consentimiento de salud como condición del alta en una relación de
   entrenamiento (art. 7.4) frente a otras bases del art. 9.2 (no hay ninguna obvia;
   9.2.h no aplica a un entrenador).
4. Si aplica el art. 10 LSSI a un servicio gratuito y sin lucro operado por personas
   físicas (L-01).
5. Si el acceso remoto de Supabase Inc./Vercel Inc. a datos alojados en Irlanda es
   transferencia y con qué garantía.
6. Accesibilidad (A-01) y consumo (C-01): confirmar que no aplican hoy.
7. Marca «Nexo» (M-01): búsqueda y estrategia.
8. Textos del anexo A antes de publicarlos.

---

## Anexo A — Borradores de texto

> Borradores para que el abogado los revise. Usan las variables de
> `lib/legal/titular.ts`; no llevan NIF porque la política no lo exige (art. 13.1.a).

### A.1 Política de privacidad — párrafos nuevos o cambiados

**Introducción (añadir tras el primer párrafo):**
> La aplicación del atleta se llama **Nexo**; la plataforma completa, con la app de tu
> entrenador, se llama **Entrenos**. Esta política vale para las dos.

**§2, nuevo `Dato`: «Mejoras y fallos que nos mandas»**
> *Qué:* lo que escribes en «Mandar una mejora» (Ajustes o la pantalla de error): el
> tipo (idea o fallo), tu texto, la pantalla desde la que lo mandas y el modelo de
> navegador y sistema de tu dispositivo.
> *Para qué:* arreglar fallos y mejorar la app. Lo leen tu entrenador y los titulares
> de la plataforma. Es voluntario. Se borra con tu cuenta [y, en todo caso, a los 12
> meses — decisión pendiente].

**§2, `Dato` «Entrenamiento y actividad» — añadir al final del detalle:**
> … Con eso se calculan y se guardan tus **mejores marcas** (por ejemplo, tu mejor
> potencia de 5 minutos o tu ritmo más rápido en 5 km) y pequeños gráficos de cada
> actividad, para que la app cargue rápido. Se recalculan si cambian tus actividades y
> se borran con ellas.

**§8, sustituir la frase sobre insignias por:**
> Tus insignias salen solo de lo planificado y lo hecho y de tus propias marcas
> (distancias, desnivel, «Mes récord»). Dos insignias dependen del grupo: «Meta del
> mes», si el grupo alcanza la meta común, y «Récord del grupo», si el grupo supera su
> mejor mes; ninguna de las dos enseña cifras de nadie. Las insignias **no usan tus
> lesiones ni tu salud**.

**§9, sustituir el último punto por (según lo que decida el responsable, R-06):**
> *Opción «se guarda la prueba»:* Si borras tu cuenta (o tu entrenador elimina tu
> ficha), se borra todo lo tuyo a la vez: tu ficha, tu acceso, tu foto, los adjuntos del
> chat y tus datos del alta. Solo se conserva, bloqueada, la prueba de tus
> consentimientos (qué texto aceptaste y cuándo) durante [3] años, para poder demostrar
> que se trataron con tu permiso.
>
> *Opción «no se guarda nada»:* … se borra todo lo tuyo a la vez, incluida la prueba de
> tus consentimientos.

**§9, añadir:**
> **Las conversaciones del copiloto** en las que tu entrenador consultó tus datos: se
> borran a los [90] días y, en cualquier caso, cuando se borra tu ficha.

**§1, mientras no esté firmado el contrato (R-02):**
> … por encargo de tu entrenador y según sus instrucciones (artículo 28 del RGPD).

### A.2 Términos de uso — añadidos

**§9 (grupo), añadir:**
> Lo que publicas en tu grupo (comentarios y, si se permiten, fotos) sigue siendo tuyo.
> Al publicarlo, permites que se muestre a tu entrenador y a los atletas de tu grupo
> dentro de la plataforma mientras no lo borres, y para nada más.

**§1, añadir:** «La aplicación del atleta se llama Nexo.»

### A.3 Consentimientos

**Salud, versión nueva (`salud-AAAA-MM-DD.1`), retirable en Ajustes:**
> Acepto que mi entrenador, {RESPONSABLE}, trate mis datos de salud —lesiones y su
> evolución, dolor que reporte, restricciones, peso, ciclo menstrual si lo activo y
> notas de salud— para planificar y adaptar mis entrenos. Puedo retirarlo cuando
> quiera desde Ajustes › Privacidad o escribiendo a {CONTACTO}; desde entonces no se
> usarán.
>
> (Con tutor: «Como su madre, padre o tutor, acepto que … sus datos de salud …».)

**Solo si el responsable elige la salida (a) de R-01 — aparte, desmarcado, NO
obligatorio:**
> ☐ Permito que el asistente de inteligencia artificial que usa mi entrenador (de
> OpenAI, en EE. UU.) lea también mis datos de salud (lesiones, restricciones, peso y
> ciclo) para ayudarle a preparar mis sesiones. No se usan para entrenar ningún modelo.
> Si no lo permito, la app funciona igual y el asistente no los verá. Lo puedo cambiar
> cuando quiera desde Ajustes.

**Términos y política (alta):**
> ☐ He leído y acepto los [términos de uso] y la [política de privacidad] de Entrenos.

### A.4 Política, §12 — lista de almacenamiento completa

Añadir a «Almacenamiento local del navegador»:
> - **nexo.grupo.metas-celebradas**: las metas del grupo cuya celebración ya viste.
> - **entrenos:hoy-visitas:v1**: cuántas veces has abierto «Hoy», para no repetir avisos.
> - **entrenos:insignia-vista:…**: las insignias nuevas que ya viste.
> - Una marca de tiempo en el almacenamiento de la sesión cuando una pantalla falla,
>   para no reintentar en bucle.
> - **alta:…:enviada**: que ya enviaste el cuestionario del alta. El borrador del
>   cuestionario (**alta:…**) incluye lo que rellenas sobre tu salud y se borra al
>   enviarlo.

Y para la app del entrenador: «preferencias de pantalla (paneles abiertos, mostrar
progresiones, proveedor de dictado) y borradores temporales de texto pegado o dictado».

### A.5 Aviso legal (página `/aviso-legal` en Nexo; enlazada desde la política)

> **Aviso legal.** Entrenos (y su app del atleta, Nexo) es un servicio gratuito y sin
> ánimo de lucro prestado por {TITULAR 1} (NIF […]) y {TITULAR 2} (NIF […]), personas
> físicas que actúan con la marca {OficiosOsIA}, con domicilio en […]. Contacto:
> {CONTACTO}. Se presta por encargo del entrenador {RESPONSABLE}, responsable de los
> datos de sus atletas. Uso de la plataforma: [términos de uso]. Datos personales:
> [política de privacidad].

### A.6 Registro de actividades — actividades nuevas (registro A)

| Actividad | Finalidad | Base | Datos | Destinatarios | Conservación |
|---|---|---|---|---|---|
| 9. Grupo de entrenamiento | Compartir entrenos, insignias, rankings, aplausos, comentarios y metas comunes con el grupo | **Consentimiento** (6.1.a), por interruptor, versionado; menores de 16 excluidos | Nombre e inicial, título/deporte/duración/distancia/día/franja de cada entreno compartido; insignias; puestos; aplausos y comentarios; historial de consentimientos | Atletas del mismo grupo y entrenador; servicio push | Mientras sea atleta del entrenador; con la cuenta |
| 10. Mejoras y fallos | Arreglar y mejorar la app | Relación de uso (6.1.b) o interés legítimo (6.1.f) ⚖️ | Tipo, texto, pantalla, user-agent | Entrenador; titulares | Con la cuenta [y 12 meses máx.] |

Y en la actividad 1: «marcas calculadas (`athlete_picos`) y miniaturas de actividad
(`activity_sparklines`), derivadas, se borran con la actividad».

### A.7 Contrato de encargo — cláusula de propiedad intelectual (nueva §5 bis)

> **Propiedad intelectual.** El software de la plataforma, su código y sus marcas son de
> el ENCARGADO. Los planes, sesiones, biblioteca, metodología y el histórico importado
> por el RESPONSABLE son del RESPONSABLE, que concede al ENCARGADO una licencia no
> exclusiva, gratuita y limitada a prestar el servicio; el ENCARGADO no los usará para
> otro fin ni para entrenar modelos. Al terminar, se devuelven conforme a la cláusula 3.

---

## Anexo B — Lo que ya estaba bien hecho (para no deshacerlo)

- Un solo texto de privacidad y términos para las dos apps (`/privacy` y `/terms` del
  entrenador redirigen); quién es quién en un solo sitio (`lib/legal/titular.ts`).
- Política clara, en segunda persona, con «nunca se comparte» explícito y la verdad
  sobre lo que recibe la IA (§5).
- Borrado completo en un solo paso, en cascada sobre todas las tablas, incluidas las
  nuevas; descarga en la app con exclusión de claves.
- Purga diaria con secreto, fechas de corte protegidas y cola de ficheros.
- Strava retirado limpiamente al ver su §5.3.
- Grupo social con privacidad desde el diseño (R-16).
- Ubicación: nunca se pide al abrir una pantalla; a 2 decimales; no viaja en la URL;
  Overpass recibe una casilla de ~111 m, no el portal.

## Anexo C — Consultas a la base (solo metadatos y recuentos)

| ID | Consulta (resumen) | Resultado |
|---|---|---|
| C-1 | `pg_class` + `pg_policies` de `public`: RLS y nº de políticas por tabla | Todas con RLS; 8 sin políticas; ninguna `strava_*` |
| C-2 | `pg_constraint` (FK) hacia `athletes`, `auth.users`, `athlete_groups` | Cascada en todas las tablas con datos del atleta; `athletes.user_id → auth.users` SET NULL |
| C-3 | `pg_get_functiondef` de `rgpd_borrar_atleta`, `private.rgpd_borrar_atleta_interno`, `rgpd_purga`, `rgpd_mis_consentimientos`, `borrar_datos_alta` | Ver §2; el borrado elimina `altas_pendientes` |
| C-4 | Recuentos en `athletes`, `ai_messages`, `nexo_sugerencias`, `grupo_social_ajustes`; columnas de 15 tablas | 7 reales, 0 < 14, 0 < 18, 1 sin fecha; 147 mensajes del copiloto desde 2026-05-26; 0 sugerencias; 5 con algo compartido; `access_token` en claro |
| C-5 | Atletas reales sin alta con `consentimiento_salud` y con datos de salud | 2 sin prueba; 1 con datos de salud sin prueba |
| C-6 | `altas_pendientes` vencidas con datos; `private.rgpd_ficheros_por_borrar` | 0 y 0 |
| C-7 | Funciones `SECURITY DEFINER` con `EXECUTE` para `anon` y si llaman a `assert_webhook_secret` | 30; 20 con secreto |
| — | `storage.objects` por bucket (recuento) | `chat-adjuntos` 5, `grupo-adjuntos` 1, `strength-media` 36, `athlete-photos` 0 |
