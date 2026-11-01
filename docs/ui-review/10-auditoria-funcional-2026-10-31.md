# Auditoría funcional de la app del entrenador — 2026-10-31

Seis agentes QA (Sonnet, Playwright, iPad 1366×1024 táctil + vertical) con el
encargo de [`09-prompt-qa-funcional-entrenador.md`](09-prompt-qa-funcional-entrenador.md),
cuenta de ENTRENADOR DE PRUEBA, cero llamadas a IA. Informes completos (con
pasos, capturas y cobertura control a control) en
`.qa-shots/auditoria-2026-10-31/{area}-informe.md` (no versionado).

## Resumen

| Área | P0 | P1 | P2 | P3 |
|---|---|---|---|---|
| Núcleo (navegación, inicio, cuenta) | 0 | 0 | 8 | 11 |
| Atletas | 0 | 0 | 6 | 9 |
| Periodización | 0 | 1 | 2 | 2 |
| Temporada, grupos y carreras | 0 | 0 | 5 | 10 |
| Biblioteca y sesiones | 0 | 0 | 6 | 8 |
| Conocimiento y metodologías | 0 | 0 | 3 | 3 |
| **Total** | **0** | **1** | **30** | **43** |

- «Aplicar» el plan del grupo NO pierde lo hecho (septiembre-octubre de Carla y Luis idénticos antes y después).
- La biblioteca compartida aguanta: 5 intentos de escritura con rol `prueba`, todos bloqueados.
- Sin `pageerror`, sin respuestas de red ≥ 400 inesperadas, sin desbordes horizontales.

## P1

| Id | Ruta | Qué | Causa |
|---|---|---|---|
| periodizacion-01 | `/periodization/comparar` | La tabla sale vacía de horas por disciplina | `lib/periodization/compare-core.ts:100` lee solo `plan_volume_by_discipline`; la Foto usa además `plan_volume_computed_by_discipline` (`fetch-foto-core.ts`). Pantalla apagada por defecto (Ajustes › En reserva). Verificado en código |

## P2

| Id | Qué | Dónde (si se diagnosticó) |
|---|---|---|
| nucleo-01 | Inicio muestra «5 / 1» objetivos | `app/(app)/dashboard/page.tsx:427` cuenta raíces; `:486` cuenta todos. Verificado |
| nucleo-02 | El resumen del inicio mezcla atletas de prueba ocultos | — |
| nucleo-03 | Ctrl K «Nuevo atleta / Nuevo entreno» no hacen nada | `components/layout/command-palette.tsx:208,213` empujan `?new=1` y nadie lo lee. Verificado |
| nucleo-04 / conocimiento-01 | `/knowledge` y subrutas: «Algo fue mal» para rol no coach, sin salida | `knowledge-actions.ts:76` + RLS `fn_is_coach_or_admin` |
| nucleo-05 | «Tu perfil» enseña un mensaje de perfil de ATLETA | — |
| nucleo-06 | Dianas táctiles < 44 px (menú, cabeceras) | — |
| nucleo-07 | Ajustes › Integraciones enseña nombres de variables de entorno | — |
| nucleo-08 | Cinta de riesgo: «sin actividades» cuando es «sin sincronizar» | `components/dashboard/risk-ribbon.tsx:42` |
| atletas | Fecha de nacimiento en 2099 aceptada | — |
| atletas | Salir con cambios sin guardar descarta sin avisar | — |
| atletas | PMC «TSS real» rechaza `50,5` con un mensaje engañoso | — |
| atletas | Tras guardar el TSS la fila no se refresca | — |
| atletas | «Guardar notas» sin confirmación | — |
| atletas | La tarjeta de Lesiones se refresca tarde; ~95 controles < 44 px | — |
| periodizacion-02 | Comparar con ids malos: el fallo se pinta como «no hay datos» | error tragado |
| periodizacion-03 | Dianas pequeñas en Comparar y en el interruptor de reserva | — |
| temporada-01 | Tras Aplicar el toast dice «versión 5» y la pantalla sigue en «v4 · 80 sin aplicar» hasta recargar; ~15 s sin progreso | — |
| temporada-02 | «Volver a lo del grupo» sin toast ni refresco de la fila | — |
| temporada-03 | Dianas de 24 px (Copiar día ×34, Acciones del hueco ≈70), 28 px X de diálogos, 32 px Guardar/Cancelar | — |
| temporada-04 | Pestaña Grupo: unos campos se guardan solos y otros piden Guardar sin indicar «sin guardar»; el borrador del mapa se pierde al recargar | — |
| temporada-05 | Cambiar de mes: >8 s de días vacíos con «Añadir», parece plan vacío | falta esqueleto de carga |
| biblioteca-01 | Sin permiso, dice «Alguno de los valores seleccionados no es válido» | `lib/library/catalog-cell-core.ts:110`: «violates» se mira antes que «rls». Verificado |
| biblioteca-02 | Sin permiso, dice «Falta aplicar la migración …20261016120000…sql» | `catalog-cell-core.ts:345` supone migración cuando el nivel no tiene dueño. Verificado; si la migración está aplicada en prod, sin comprobar |
| biblioteca-03 | Piezas y sesiones propias no se pueden borrar desde ningún sitio | — |
| biblioteca-04 | Dianas < 44 px (Colgar, Las tres, reparto, `/sessions/new`, hoja) | — |
| biblioteca-05 | Gimnasio enseña `GYM_TOPE_POR_HORAS`, rutas `lib/…`, `strength-media` | — |
| biblioteca-06 | `/sessions/new`: el catálogo solo entra arrastrando (con dedo sin verificar; existe «Escribir notación») | — |
| conocimiento-02 | `/metodologias` «Algo fue mal» para rol `prueba` | `methodology-rules-actions.ts:149` |
| conocimiento-03 | `/agentes` dice «0 documentos y 0 fragmentos» cuando la RLS los oculta | `app/(app)/agentes/page.tsx:83` ignora el error |

## P3 (agrupados)

- **404 con HTTP 200** en núcleo, temporada, periodización y biblioteca (ids inventados).
- **`console.error` «uncached data»** de Next en dev en todas las pantallas.
- **Concordancias**: «1 días», «1 cambiadas», «1 participantes»; «(prueba)» duplicado en Apuntar.
- **Contadores que no se refrescan**: afinamiento «+» de la carrera; vista previa de Aplicar «306 entran / 46 cambian» frente a «80» en el botón.
- **Validación floja**: Subida por semana pasa 9999/−5/vacío a 0 en silencio; horas del grupo aceptan 0; «abc» en Horas cierra sin mensaje; pieza acepta 331 caracteres y 9999 min.
- **Jerga**: toast con «RLS» al guardar progresión.
- **Navegación**: tras crear pieza/sesión vuelve a `/library` y no a su pestaña.
- **Varios**: iniciales con emoji rotas (`sidebar-user.tsx:28`); `window.confirm` nativo en Vaciar; `<main>` anidado en `/library/reparto`; hilos del copiloto todos «Nueva conversación»; placeholder del compositor cortado; «Añadir sesión» >2 s sin indicador.

## Patrones transversales (lo que más rinde arreglar)

1. **Dianas táctiles**: aparece en las seis áreas. Un mínimo de 44 px en los componentes base (`Button` size sm/icon, pestañas, X de diálogo) arregla la mayoría de golpe.
2. **Refresco tras escribir**: Aplicar, Volver a lo del grupo, TSS, Lesiones, afinamiento. Falta `router.refresh()`/revalidación tras la acción.
3. **Errores tragados o mal traducidos**: periodizacion-02, conocimiento-03, biblioteca-01/02. La regla de siempre: un fallo no se pinta como vacío.
4. **Jerga técnica en pantalla**: variables de entorno, constantes, rutas de fichero, «RLS», nombre de migración.
5. **404 que devuelve 200**: un solo `notFound()` bien colocado.

## No cubierto

- **Conocimiento casi entero**: el rol `prueba` no entra en `/knowledge` ni `/metodologias`; guardar documentos dispara embeddings (OpenAI). Hace falta probarlo con rol coach sin IA (o con el embedding simulado).
- **Todo lo que llama a IA** (regla del dueño): generar, proponer, alternativas, dictado, copiloto, «Traer ya».
- **Integraciones externas**: sincronizar intervals.icu, «Al reloj», descargas .zwo/CSV/Foto, invitaciones, importación ZIP, subir fotos.
- **Escrituras destructivas no devueltas**: Borrar del hueco, Quitar del grupo, Deshacer versión, Guardar del reparto, Rellenar N1-N3.
- Cerrar sesión y enviar un aviso.

## Lo que quedó en la cuenta de prueba

- Plan del grupo **aplicado** (v5): los cuatro atletas con semanas de noviembre a enero.
- El conflicto sembrado de Luis (lunes · duración) desapareció.
- Tres piezas/sesiones de QA en la biblioteca (no borrables, biblioteca-03).
- Dos hilos vacíos del copiloto.

Para volver al estado sembrado: `scripts/crear-entrenador-de-prueba.ts`.

## Línea base técnica (mismo día)

- `tsc` limpio; 13.106/13.106 tests unitarios en verde; lint con 91 avisos, todos en `scripts/`.
- Supabase (asesores): `fn_alta_resuelta` con `search_path` mutable; extensión `vector` en `public`; OTP > 1 h; protección de contraseñas filtradas apagada; 3 tablas con RLS sin políticas (una es el respaldo `respaldo_20261012500000_limitador`); 68 FK sin índice, 14 `auth_rls_initplan`, 95 políticas permisivas múltiples. Las funciones SECURITY DEFINER revisadas a mano están bien guardadas.

## Arreglos (mismo día, sin commit)

- **P1 y mensajes**: periodizacion-01/02, biblioteca-01/02/05, conocimiento-01/02/03, nucleo-01/02/03/04/05/07/08 y el toast «RLS». Comprobado en pantalla: inicio 5/5, «solo para entrenadores» en `/knowledge` y `/metodologias`, Ctrl K abre «Nuevo atleta».
- **Refresco y formularios**: temporada-01..05 (Aplicar/Volver a lo del grupo cambian al momento; aviso de cambios sin guardar con `lib/use-aviso-sin-guardar.ts`; «Cargando el mes…»), fecha de nacimiento acotada, TSS con coma, notas con toast, Lesiones con refresco, concordancias. «306 vs 80» no era fallo (miden cosas distintas; texto aclarado).
- **biblioteca-03**: «Borrar» en la ficha de pieza propia (`lib/library/piece-delete-core.ts`): nunca lo compartido, nunca lo que usan bloques o entrenos.
- **Dianas táctiles**: la utilidad `touch-target` (`app/globals.css`, desde el 13-oct) ya ampliaba el ÁREA en los componentes base; la auditoría medía la caja con `getBoundingClientRect` y no veía el pseudo-elemento (falso positivo en parte). Añadida a ~75 controles sueltos; `<select>` crudos con altura real en táctil. Para medir: emular `pointer: coarse` (CDP `Emulation.setTouchEmulationEnabled`) y mirar el `::before`.
- **No hecho**: 404 con HTTP 200 (con streaming el estado queda en 200 según la doc de Next instalada; no compensa en una app autenticada).
- `tsc` limpio; 13.161/13.161 tests.
- Sin verificar en vivo: el filtro de atletas de prueba del resumen del inicio contra la BD real (la cuenta de prueba solo tiene atletas de prueba).
