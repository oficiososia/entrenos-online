# La IA pasa de OpenAI a Claude: qué cambia en lo legal (14-dic-2026)

> Validado **sin abogado** (norma del dueño: cada duda se cierra con la ley vigente; si
> no se cierra, la opción conservadora). Ramas `legal-claude` de las dos apps. Nada en
> producción ni en la base.

## 1. Qué cambió en el código (ramas de integración)

| App | Antes | Desde el 14-dic-2026 |
|---|---|---|
| Entrenador | Copiloto, borradores, generadores: OpenAI | **Anthropic** (Claude Opus/Sonnet/Haiku 5.5; `lib/ai/model-config.ts`, `docs/ARQUITECTURA-copiloto.md` §8) |
| Entrenador | Embeddings del RAG y voz: OpenAI | **Siguen en OpenAI** (`lib/knowledge/embedder.ts`, `lib/ai/voice.ts`) |
| Nexo | Buscador libre de «Dónde entrenar»: OpenAI | **Anthropic** (`entrenos-atleta/lib/ai/modelos.ts`). Nexo ya no llama a OpenAI |
| Nexo | Preparar carrera y su chat | Anthropic (sin cambios) |

Qué le llega aún a OpenAI: el **audio** que dicta el entrenador (Whisper; antes pasa por la
pasarela de IA de Vercel), los **documentos de metodología** al indexarlos y el **texto de
cada búsqueda** en ella. Ese texto lo redacta el copiloto (`search_knowledge`) o es fijo en
los generadores; no lleva nombre ni ids, pero si el copiloto vio salud (con `ia_salud`)
puede llevar algo («tendinopatía», «rodilla»). Por eso OpenAI **sigue siendo encargado**
de datos que pueden ser de salud, aunque marginal.

## 2. Censo de los textos que nombran a OpenAI o describen la IA

| Sitio | Estado | Qué se hizo |
|---|---|---|
| `entrenos-atleta/app/privacidad/page.tsx` (la ÚNICA política de las dos apps; `/privacy` del entrenador redirige aquí) — punto 5 | Decía que «lo demás» (copiloto, borradores) lo hacía OpenAI | Cambiado: Claude hace copiloto, borradores y Dónde entrenar (no entrena, borra a los 30 días); OpenAI solo dictado y búsqueda en la metodología |
| Misma política — punto 6 (proveedores) | OpenAI: copiloto, borradores, dictado, Dónde entrenar | Cambiado: Anthropic con todas sus tareas; OpenAI con dos. Versión `privacidad-2026-12-04.1` → **`privacidad-2026-12-14.1`** (y su test) |
| `lib/consentimientos/textos.ts` (ESPEJO idéntico en las dos apps) — `ia_salud` | «(de OpenAI y Anthropic, con servidores en EE. UU.)» | **Texto y versión SIN cambiar** (sigue siendo verdad, §4). Solo un comentario que explica por qué no se quita a OpenAI |
| `lib/consentimientos/encargo.ts` (contrato con el entrenador, cláusula 6) | Nombra Anthropic (Ireland y PBC) y OpenAI | Sin cambios: los dos siguen siendo subencargados |
| `lib/preparacion-carrera/pintar-aviso-del-externo.ts`, `marca-de-ia.ts`, `informacionCompletaDelFormulario` (textos.ts) | Ya decían Anthropic | Sin cambios |
| `entrenos-atleta/app/terminos/page.tsx` | Habla de «el asistente de IA» sin proveedor | Sin cambios |
| `docs/legal/proveedores.md` | OpenAI con todo; Anthropic solo Preparar carrera, MCP y mantenimiento | Cambiadas las dos filas |
| `docs/legal/registro-de-actividades.md` | Act. 2, 3 y 6 con OpenAI; act. 3 decía que la salud iba a la IA con un consentimiento «que no nombra la IA» (ya no es así desde el 10-nov) | Cambiadas |
| `docs/legal/consentimientos.md` | Borrador Garmin-IA «(de OpenAI)» | «(Claude, de Anthropic)» y nota del 14-dic bajo el texto de `ia_salud` |
| `docs/legal/evaluacion-de-impacto.md` | Riesgo «el proveedor de IA reutiliza o retiene salud» con OpenAI | Cambiado a Anthropic + lo residual de OpenAI |
| `entrenos-atleta/docs/PENDIENTES.md` | «Lo legal, por decidir» | Apunta aquí |
| `docs/legal/README.md`, `contrato-encargo.md`, `brechas.md`, `PENDIENTE-*.md`, auditorías | Nombran a OpenAI como subencargado o en pendientes | Sin cambios: siguen siendo verdad o son historia fechada |

Fuera de lo legal (no tocado): `lib/errores.ts` del entrenador sigue diciendo al
usuario «es la cuenta de OpenAI que hay detrás» cuando se acaba el crédito; ahora sería la
de Anthropic.

## 3. Lo validado contra fuentes oficiales (leído el 14-dic-2026)

| Punto | Lo que dice | Fuente |
|---|---|---|
| Entidad contratante en el EEE | «Anthropic» es **Anthropic Ireland, Limited** si el cliente reside en el EEE (también Suiza y Reino Unido) | Condiciones comerciales, vigentes desde el 17-jun-2025: <https://www.anthropic.com/legal/commercial-terms> |
| DPA | Va **incorporado por referencia** en las condiciones comerciales (§C); el DPA dice que forma parte de ellas; las cláusulas tipo «se consideran firmadas». No dice si hace falta firma aparte | <https://www.anthropic.com/legal/commercial-terms>, <https://www.anthropic.com/legal/data-processing-addendum> (en vigor 24-feb-2025) |
| Entrenar modelos | «Anthropic may not train models on Customer Content from Services» (§B) | Condiciones comerciales |
| Transferencias | **Cláusulas contractuales tipo**, Decisión (UE) 2021/914, módulo 2 (responsable-encargado) o 3 (encargado-encargado; el nuestro: los titulares son encargados del entrenador). El DPA **no menciona el Marco de Privacidad UE-EE. UU.** | DPA, §A.8 e §I.1 |
| Subencargados de Anthropic | Lista en <https://www.anthropic.com/subprocessors> | DPA, anexo 4 |
| Retención de la API | Borra entradas y salidas **a los 30 días**; más si se usa un servicio con retención propia (Files API), si hay acuerdo de retención cero, o lo marcado por su política de uso (hasta **2 años**; puntuaciones de seguridad hasta 7) | <https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data> (fecha en la página: 1-jul-2026) |
| Política de privacidad propia de Anthropic | Responsable para usuarios del EEE: Anthropic Ireland, Limited; transferencias por cláusulas tipo (art. 46), sin mencionar el Marco | <https://www.anthropic.com/legal/privacy> |
| Cambios en la información (art. 13) | Los cambios «sustanciales» se comunican por un medio dedicado (correo, aviso en la web o la app); siempre: cambio de finalidad, de responsable o de cómo ejercer derechos. Si el cambio es «fundamental» (p. ej. **ampliar las categorías de destinatarios** o una transferencia nueva) o, sin serlo, relevante para el interesado, avisar **con antelación** y de forma explícita | Grupo del Art. 29, Directrices de transparencia WP260 rev.01, §§ 29-30 (asumidas por el CEPD): <https://ec.europa.eu/newsroom/article29/items/622227> |
| Consentimiento | Elementos mínimos para que sea informado: identidad del responsable, finalidad, datos, derecho a retirarlo, decisiones automatizadas y, si la transferencia se basa en el art. 49.1.a, sus riesgos. Los encargados concretos no están en esa lista | CEPD, Directrices 05/2020, §64 (ya citadas en `docs/auditoria-2026-12/04-legal.md`) |

## 4. Lo que no he podido confirmar

- **Marco de Privacidad (DPF) de Anthropic, PBC**: la lista de <https://www.dataprivacyframework.gov/list> se carga con JavaScript y no se puede leer; ni el DPA ni su política lo mencionan. **No consta.** Los textos no afirman el DPF para Anthropic: dicen cláusulas tipo, que sí constan.
- **Que la clave de la API de Anthropic esté en una cuenta de organización con condiciones comerciales** (no de consumidor) y con domicilio de facturación en el EEE (para que contrate Anthropic Ireland). Mirar en la consola de Anthropic. Ya estaba en la auditoría (`04-legal.md`, pendiente 4).
- **OpenAI**: DPA sin firmar ni confirmado, región sin confirmar, y su DPF sin comprobar en la fuente oficial (la auditoría usa una fuente secundaria). No cambia con esta migración, pero ahora OpenAI recibe mucho menos.
- La política dice de OpenAI «según sus condiciones no usa esos datos para entrenar»: frase que ya estaba; no la he vuelto a comprobar en la web de OpenAI.

## 5. Las decisiones legales

### 5.1 ¿Hay que volver a pedir el consentimiento `ia_salud`? **No.**

1. **El texto sigue siendo verdad.** Nombra «OpenAI y Anthropic, con servidores en EE. UU.».
   Anthropic ya era destinatario consentido, y OpenAI aún puede recibir texto derivado de la
   salud (las búsquedas en la metodología). No hay finalidad nueva, ni datos nuevos, ni
   destinatario nuevo: el que lee la salud pasa a ser uno de los dos que ya estaban nombrados.
2. **Lo que hace válido un consentimiento** (RGPD arts. 4.11, 7 y 9.2.a; CEPD 05/2020 §64)
   no cambia: mismo responsable (el entrenador), misma finalidad, mismos datos, mismo derecho
   a retirarlo, misma garantía de transferencia (art. 46, no 49.1.a).
3. **Si se cambiara el texto** (p. ej. para quitar a OpenAI), sería otra versión, y el código
   NO la vuelve a pedir: `ia_salud` es opcional (`OBLIGATORIOS` = términos y salud) y
   `iaPuedeVerSalud` no mira la versión; solo Ajustes › Privacidad marcaría «texto anterior».
   Quien dijo «sí» a la versión con los dos proveedores cubre de sobra una con uno solo.

Si el dueño quiere quitar a OpenAI del texto, está preparado así (`lib/consentimientos/
textos.ts` de las dos apps, en el mismo paso, y `VERSIONES.ia_salud` a
`ia-salud-2026-12-14.1`): «…que usa mi entrenador (de Anthropic, con servidores en EE. UU.)…».
**No lo recomiendo** mientras OpenAI haga las búsquedas: dejaría de ser verdad que solo
Anthropic recibe algo derivado de la salud. Para quitarlo de verdad, antes habría que
sacar la salud de la consulta del RAG o pasar los embeddings a otro proveedor.

### 5.2 ¿Basta con cambiar la política o hay que avisar en la app? **Decide el dueño.**

- **Lo que la ley exige** (art. 13.3: solo para un fin nuevo, y aquí no lo hay): actualizar la
  política. Hecho (`privacidad-2026-12-14.1`, sin subir `VERSIONES.terminos`, como el 2, 3 y 4-dic).
- **Lo que no se cierra con la ley**: WP260 §29-30 pide avisar por un medio dedicado de los
  cambios «sustanciales» y, con antelación, de los que sin ser fundamentales «pueden ser
  relevantes» para el interesado. Aquí **no se amplían** los destinatarios (se reducen: OpenAI
  recibe menos), pero cambia **quién lee la salud** de los 3 atletas con `ia_salud` en «sí»
  (`04-legal.md`). Y la propia política promete en el punto 5: «Si cambia lo que hace la
  inteligencia artificial con tus datos… se te avisa dentro de la app», y en el 15: «Si cambia
  algo importante se avisa dentro de la app».
- **Opción conservadora (mi recomendación)**: avisar en la app **antes** de que Claude llegue
  a producción. El único medio que existe hoy es subir `VERSIONES.terminos` a
  `terminos-2026-12-14.1` con su `NOVEDAD_DE_LA_VERSION`, que obliga a volver a aceptar los
  términos al entrar (más de lo que pide la ley, pero cumple la promesa del punto 15).
  Propuesta de novedad: «Hemos cambiado la política de privacidad (14-dic-2026): el asistente de
  inteligencia artificial de tu entrenador y el buscador de Dónde entrenar pasan a usar Claude,
  de Anthropic, que ya trataba tus datos en Preparar la carrera. OpenAI solo pasa a texto lo que
  tu entrenador dicta y busca en su biblioteca de metodología. No usamos tus datos para nada
  nuevo.» Si se hace, el test `app/privacidad/page.test.tsx` que fija `terminos-2026-12-01.1`
  hay que actualizarlo.
- **Opción mínima**: solo la política. Legal según el art. 13.3, pero deja sin cumplir la
  promesa de los puntos 5 y 15 de la propia política.

### 5.3 El contrato de encargo con el entrenador (art. 28.2)

No hay subencargado nuevo: la cláusula 6 de `encargo.ts` ya nombra a Anthropic (Ireland y
PBC) y a OpenAI. Cambia qué tarea hace cada uno, no quién; no hace falta el aviso de 15
días ni subir `VERSION_ENCARGO`. Es prudente decírselo al entrenador (hoy, el propio Borja).

## 6. Pendientes del dueño (antes de producción)

1. Decidir 5.2 (aviso en la app o solo la política).
2. Confirmar en la consola de Anthropic: cuenta de organización, condiciones comerciales,
   facturación en el EEE; guardar con fecha copia de las condiciones y del DPA.
3. OpenAI: firmar o confirmar su DPA (sigue recibiendo audio y búsquedas), comprobar su
   garantía de transferencia en la fuente oficial.
4. Quitar `OPENAI_API_KEY` del proyecto de Vercel de Nexo cuando esto llegue a producción.
5. Opcional: pedir retención cero a Anthropic (30 días por defecto).
