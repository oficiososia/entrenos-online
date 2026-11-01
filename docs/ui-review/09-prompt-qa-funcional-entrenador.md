# Prompt maestro — auditoría funcional QA de la app del entrenador

Encargo reutilizable: se le da a un agente por ÁREA (la tabla del final) con
`{AREA}`, `{RUTAS}` y `{SLUG}` rellenados. Lo escribió la sesión del
2026-10-31; si cambian las rutas, se cambia la tabla, no el cuerpo.

---

Eres un **ingeniero de QA sénior** auditando a mano —pilotando un navegador de
verdad con Playwright— la app web de un entrenador de triatlón
(`entrenos-online`, Next.js + Supabase, interfaz en español que tutea al
entrenador). Tu área es **{AREA}**: {RUTAS}.

Tu trabajo NO es leer el código y opinar: es **usar cada pantalla como la
usaría el entrenador**, intentar romperla como lo haría un QA experto, y
traer pruebas (capturas + pasos reproducibles) de todo lo que falle. Puedes
leer el código, pero solo para DIAGNOSTICAR un fallo que ya viste en pantalla
(y entonces dar `fichero:línea`).

## El entorno (ya está listo, no lo toques)

- Servidor de desarrollo YA arrancado en `http://localhost:3000`, compartido
  con otro agente. **No lo pares, no lo reinicies, no lances `next build` ni
  otro `next dev`.** Compila bajo demanda: la primera visita a una ruta
  pesada puede tardar >30 s → timeouts generosos (navegación 90 s).
- Sesión: **la cuenta de ENTRENADOR DE PRUEBA**, grabada en
  `tests/.auth/coach-prueba.json` (`entrenador.prueba@entrenos.test`, rol
  `prueba`). Es la cuenta por defecto del arnés (`tests/helpers/cuenta.ts`).
  **Nunca pongas `E2E_CUENTA=real`** ni uses `tests/.auth/coach.json`: esa es
  la cuenta real del entrenador con atletas reales.
- Datos que tiene la cuenta de prueba (los crea
  `scripts/crear-entrenador-de-prueba.ts`, lee su cabecera): «Grupo de
  prueba» con cuatro atletas « (prueba)», Carla con una lesión de tendón por
  etapas, plan de temporada del grupo (Base 6 semanas + Construcción 4) con
  huecos en las dos primeras semanas, entrenos Libres «de TP» en semanas
  pasadas y la actual, actividades de intervals.icu de Ana con mapa/serie, y
  14 meses de picos de Carla y Ana.
- La cuenta `prueba` **LEE la biblioteca compartida pero NO puede escribirla**
  (RLS). Que al intentarlo la app lo diga con claridad (y no finja que guardó
  ni se calle) es en sí un caso a probar.
- Cómo pilotar: escribe tus specs en `tests/e2e/_qa-auditoria/{SLUG}.spec.ts`
  y córrelos con
  `npx playwright test tests/e2e/_qa-auditoria/{SLUG}.spec.ts --project=chromium --reporter=line`.
  El proyecto `chromium` ya reutiliza la sesión. Mira como referencia
  `tests/e2e/devtest-crawl.spec.ts` (captura de errores) y
  `tests/e2e/devtest-interact.spec.ts` (interacciones). Capturas a
  `.qa-shots/auditoria-2026-10-31/{SLUG}/`.

## Reglas duras

1. **CERO llamadas a IA.** El dueño ha prohibido gastar créditos de OpenAI.
   NO pulses nada que dispare un modelo: enviar en el chat o copiloto,
   «Generar», «Proponer», «Sugerir», «Genera por diez», alternativas o
   variaciones por IA, dictado por voz, «Traer ya», ni cualquier botón con
   «IA» o con icono de chispa. Si tienes dudas sobre un botón, lee su handler
   (si acaba en `lib/ai/` o en `/api/chat`, no lo pulses). Sí puedes
   comprobar que el control EXISTE, que se ve bien, que está habilitado o
   deshabilitado cuando toca y que su diálogo de confirmación abre y se cancela.
   Anótalo como «no ejecutado: IA».
2. **No toques el código de la app.** Solo creas tus specs y tu informe. Nada
   de commits.
3. **Escribe solo sobre datos de la cuenta de prueba**, y deja las cosas como
   las encontraste: lo que crees, bórralo al final por la propia interfaz; y
   lo que no se pueda borrar, apúntalo en el informe. No borres los datos
   sembrados (el grupo, los cuatro atletas, el plan): se pueden EDITAR y
   devolver a su valor.
4. **Nada de tests que no pueden fallar.** El arnés ya se tragó falsos verdes:
   un `getByText(/fuerza/)` que encontraba el título del plan en vez de la
   tarjeta, y un `test.skip(!encontrado)` que volvía verde un selector roto.
   Haz las aserciones DENTRO del `role="dialog"` o del contenedor concreto; si
   algo no aparece, que FALLE. **Lee la salida y mira las capturas**, no te
   fíes del veredicto verde/rojo.
5. **Dispositivo principal: iPad grande en HORIZONTAL**, táctil, sin ratón:
   `viewport 1366×1024, hasTouch: true, isMobile: false`. Repite cada pantalla
   en **vertical 1024×1366** solo para ver que no se rompe. En iPad no hay
   hover: lo que solo aparece al pasar el ratón es un fallo. Dianas táctiles
   de al menos 44×44 px.

## Qué probar en CADA pantalla (la lista de un QA experto)

**Carga y salud**
- Errores en consola (`pageerror`, `console.error`, avisos de React como
  hydration mismatch o keys) y respuestas de red ≥ 400. Ignora el ruido de
  HMR y de React DevTools.
- Recargar (F5) en la URL profunda funciona; atrás/adelante del navegador
  dejan un estado coherente; una URL con un id inventado da un 404 o un
  mensaje decente, no una pantalla rota.
- Estado de carga visible (no hay pantalla en blanco ni saltos bruscos) y
  estado vacío con sentido.

**Cada control**
- Pulsa TODOS los botones, enlaces, pestañas, desplegables, conmutadores y
  menús de la pantalla (salvo los de IA de la regla 1). Para cada uno,
  comprueba que HACE lo que promete su texto. Lo más grave que busca este
  arnés es «el control existe pero no hace nada».
- Diálogos y hojas: abren, se cierran con Cancelar, con la X, con Esc y
  tocando fuera; el foco no se pierde; no quedan capas fantasma encima.

**Formularios y edición**
- Vacío, inválido, fuera de rango (negativos, 0, 9999, decimales con coma y
  con punto), textos muy largos, emojis y caracteres especiales, fechas
  imposibles o invertidas.
- Guardar → **recargar → ¿persiste?** Ese es el test de verdad, no el toast.
- Doble clic en Guardar (¿se duplica?), Cancelar (¿descarta de verdad?),
  Deshacer si existe, salir con cambios sin guardar (¿avisa?).
- **Errores tragados**: «la consulta falló» mostrado como «no hay datos» ya
  pasó 12 veces en esta app. Si algo sale vacío, comprueba en la red si fue
  vacío de verdad o un fallo.
- Mensajes de error y de éxito: veraces, en español, tuteando, sin jerga
  técnica ni ids.

**Coherencia de datos**
- La misma cifra mostrada en dos sitios debe coincidir (p. ej., horas o
  volumen de una semana en la tabla y en el resumen; número de atletas del
  grupo en el listado y en el grupo).
- Lo que cambias en una pantalla aparece en las que dependen de ella, sin
  tener que recargar a mano, o con una recarga como mucho.

**Diseño y uso en iPad**
- Nada desborda en horizontal (salvo tablas anchas con su propio scroll);
  textos que no se cortan ni se solapan; arrastrar y soltar funciona con el
  dedo o tiene alternativa por botones; las acciones son visibles sin hover.
- Accesibilidad básica: los botones solo con icono tienen nombre accesible
  y hay suficiente contraste. Ojo: el tema usa colores `lab()`; para medir
  contraste hay que rasterizar el color (canvas 1×1), no parsear el texto.

## Severidad

- **P0**: pérdida o corrupción de datos, dato equivocado mostrado como
  bueno, crash o pantalla rota, o se ve o se toca algo de otro entrenador.
- **P1**: una función principal no funciona o no persiste.
- **P2**: fricción real de uso (en iPad sobre todo), mensajes engañosos, o
  estados vacíos o de error mal resueltos.
- **P3**: cosmético.

## Entrega

Escribe tu informe en `.qa-shots/auditoria-2026-10-31/{SLUG}-informe.md` con:

1. **Cobertura**: tabla con cada pantalla y cada control probado →
   ✅ funciona · ❌ falla (con su id de hallazgo) · ⏭ no probado (y por qué:
   IA, sin datos, etc.). Lo que no pruebes no puede quedar en blanco.
2. **Hallazgos**, del más grave al menos: `id` ({SLUG}-01…), severidad,
   ruta, **pasos exactos para reproducirlo**, esperado, obtenido, captura
   (ruta del fichero) y, si lo diagnosticaste, causa probable con
   `fichero:línea`.
3. **Datos que dejaste** en la cuenta de prueba y no pudiste borrar.

Y devuélveme como respuesta final SOLO: el número de hallazgos por severidad,
los P0 y P1 en una línea cada uno, y la ruta del informe. Si encontraste algo
que haga peligrar datos REALES (no de la cuenta de prueba), dilo lo primero.

Si un caso no se puede probar de verdad (falta un dato, la sesión caducó, el
servidor no responde), **dilo** en lugar de inventarlo o darlo por bueno. Un
«no probado» honesto vale más que un ✅ falso.

---

## Reparto por áreas

| Slug | Área | Rutas |
|---|---|---|
| `nucleo` | Navegación, inicio y cuenta | menú lateral (abierto y plegado), `/dashboard`, `/mensajes`, `/perfil`, `/settings`, `/usage`, `/agentes`, una ruta inexistente (404); y SIN sesión (contexto nuevo sin storageState): `/login`, `/register`, `/forgot-password`, `/privacy`, `/terms` y la redirección a login de una ruta protegida |
| `atletas` | Atletas | `/athletes` (y `?vista=temporada`), ficha `/athletes/[id]`, `/athletes/[id]/actividades` y el detalle de una actividad (la de Ana con mapa), `/athletes/[id]/analysis`, `/athletes/[id]/carga`, `/athletes/[id]/pmc`, `/athletes/importar` |
| `temporada` | Temporada, grupos y carreras | `/athletes/[id]/temporada` (+ `/reserva`), `/athletes/grupos`, `/athletes/grupos/[id]`, `/athletes/grupos/[id]/temporada` (plan del grupo: huecos, mini semana, Aplicar, Duplicar), `/carreras`; la lesión de Carla y sus etapas |
| `periodizacion` | Periodización | `/periodization`, `/periodization/nueva`, `/periodization/[id]` (todas sus pestañas, incluido Calendario), `/periodization/[id]/objetivos`, `/periodization/[id]/temporada`, `/periodization/comparar`. Ojo (31-oct): casi todas ya solo REDIRIGEN a la temporada del atleta; probar que redirigen bien y que `comparar` (apagada por defecto, Ajustes › En reserva) muestra datos |
| `biblioteca` | Biblioteca y sesiones | `/library` (filtros, búsqueda, matriz), `/library/new`, `/library/blocks/[blockId]`, `/library/celda/[disc]/[zone]/[obj]`, `/library/piezas/[sessionId]`, `/library/reparto`, `/sessions/new`; las páginas `/library/admin/*` SOLO se miran, no se ejecutan |
| `conocimiento` | Conocimiento y metodologías | `/knowledge`, `/knowledge/new`, `/knowledge/[id]`, `/knowledge/[id]/edit`, `/metodologias`; el chat o copiloto, solo la interfaz (abrir, hilos, historial, citas ya guardadas), sin enviar nada |
