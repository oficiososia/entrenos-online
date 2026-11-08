# QA Nexo móvil, segunda pasada — 8 nov 2026

Local (localhost:3000, repo `entrenos-atleta`), atleta de prueba Carla, **móvil 390x844** salvo indicación. Complementa `QA-nexo-2026-11-08.md` (no repito lo de allí). Capturas en `docs/qa/capturas/m2-*.png`. **[V]** verificado en pantalla; **[S]** sospecha/lectura de código.
Dev con Chromium emulado; el indicador «Compiling / 1 Insight» de Next tapa la barra de pestañas en las capturas (solo dev, no es fallo).

## Lo que escribí en la cuenta de prueba (y si lo deshice)
| Escritura | Estado |
|---|---|
| Sesión mar 3 nov, Carrera: nota de 6000 caracteres, luego RPE 4, «Normal» y nota «Prueba QA (ignorar)» | **NO deshecho: la app no permite borrar RPE/sensación/nota** (ver N-05). Residuo visible al coach. |
| Zonas: propuesta **FTP 5 W y ritmo umbral 0:10 /km** pendiente de revisión del coach | **NO deshecho**: el atleta no puede retirarla (N-02). El coach de prueba debe rechazarla. |
| Zonas: FC umbral 250 y FC máx. 90 | Deshecho (vaciados, como estaban). |
| Objetivo «QA2 prueba» (fecha 15-ene-2025) | Deshecho (eliminado). |
| Sitios del tiempo: «Tu ubicación» (GPS simulado) y «Vigo» | Deshecho (quitados, queda solo Alcobendas). |
| Saltar y Reabrir en mar 3 nov (Ciclismo) | Deshecho (vuelve a «Sin datos»). |

No toqué producción ni usé IA. No pulsé Descargar mis datos, Borrar cuenta, Enviar al reloj ni envié mensajes al coach.

## Hallazgos (P1 importante/datos incoherentes o sin salida · P2 molesto · P3 pulido)

| ID | Sev | Pantalla | Pasos | Esperado vs real | Captura |
|---|---|---|---|---|---|
| N-01 | **P1** [V] | Calendario, día, Hoy, Grupo | Lun 2 nov: natación 2100 m «Hecho». Comparar Calendario/Día/Hoy con Grupo/Actividades | La sesión dura ≈50 min (Grupo: «Natación · 50 min · lun 2 nov», «Horas 0,8 h»). Real: la tarjeta dice **«≈2 min según el plan»**, la semana **0:00 de 7:22, 0 %**, Actividades «Esta semana, 0 actividades» y el mes «0:00 de 55:45». Tres fuentes dicen cosas distintas de la misma sesión: la duración del plan es errónea (2 min) y lo hecho no suma al volumen semanal/mensual. Explica M-02 del informe previo | `m2-dia-2026-11-02.png`, `m2-mes.png` |
| N-02 | **P1** [V] | Zonas y umbrales | Escribir FTP 5 o ritmo 0:10, Guardar | Esperado: rechazo por rango plausible. Real: se acepta y queda «Pendiente de que tu entrenador lo revise: FTP 5 W (0,08 W/kg) · ritmo umbral 0:10 /km». Sin validación de rango (HTML solo `min=0`); **no hay forma de retirar la propuesta** (reenviar los valores actuales no la sustituye). FC umbral 250 con FC máx. 90 también se guarda (umbral > máxima, sin aviso) | `m2-zonas-pendiente.png`, `m2-zonas-ftp5.png` |
| N-03 | **P1** [V; causa S] | Grupo, insignias | Grupo > «Próximas» | «Primeros 1 km nadando · **Aún sin 1 km**» con Carla nadando 1600 y 2000 m en el propio feed; «Aún no tienes ninguna». Contradice los datos (probable: las insignias las otorga el cron, que no corre en local; si en producción pasa igual, el atleta ve metas cumplidas como pendientes) | `m2-insignia-detalle.png`, `m2-insignias-2.png` |
| N-04 | P2 [V] | Grupo, «Metas de noviembre · día 8 de 30» | Mirar la tarjeta | Esperado: objetivo y avance. Real: solo «En marcha» en total/natación/bici/carrera, sin cifra meta ni barra; «Tu parte: 0,8 h» pero «Natación · Tu parte: 0 km» (inconsistente con 2100 m/50 min). Ranking «Mejora» pone en 1.º a −75 % (negativo) | `m2-grupo-a.png` |
| N-05 | P2 [V] | Día > «¿Cómo te ha ido?» | Guardar con nota de 6000 caracteres | Esperado: límite de longitud. Real: **sin `maxlength`**, guarda 6000 («Guardado»). Además no se puede borrar RPE/sensación/nota ya guardados (vaciar da «Añade RPE, sensación o una nota»). Bien: guardar vacío avisa; RPE/sensación/dolor son radiogrupos accesibles; lo guardado se ve tras recargar («4 · Moderado», Normal) | `m2-fb-vacio.png`, `m2-fb-larga.png`, `m2-fb-guardado.png` |
| N-06 | P2 [V] | Sesión por dentro (día) | «Ver la sesión» en carrera/ciclismo/natación | Esperado: zona traducida a **su** ritmo/vatios (ya tiene tabla de zonas). Real: «Tirada larga 1h15 Z2», «ciclismo Z2 suave» sin ritmo ni potencia ni mapa/gráfica; natación repite «2100 m» tres veces (cabecera, paso, total) y «Pull 2100 m / Palas 2100 m» | `m2-dia-2026-11-02.png`, `m2-dia-2026-11-03.png` |
| N-07 | P2 [V] | Día | Saltar una sesión | Esperado: confirmación o «Deshacer» (Marcar hecho sí lo tiene). Real: salta sin aviso; sigue mostrando «Marcar hecho» junto a «Reabrir» y el formulario de RPE. Reabrir funciona | `m2-saltado.png` |
| N-08 | P2 [V] | Horizontal 844x390 | Hoy/día/grupo/coach | La barra de 5 pestañas + botón N ocupa ~100 de 390 px (25 %) y tapa contenido; Hoy deja poco más de una tarjeta. Sin desbordes (scrollWidth 844) | `m2-land-hoy.png`, `m2-land-dia.png` |
| N-09 | P2 [S] | Teclado abierto (viewport 390x430 simulado) | Foco en nota del día / mensaje del coach | La nota queda visible y el input del chat usa 16 px (sin zoom iOS), pero con barra inferior fija y cabecera quedan ~130 px de mensajes en el chat. Comprobar en iPhone real | `m2-teclado-dia.png`, `m2-teclado-coach.png` |
| N-10 | P2 [V] | Tiempo > Tus sitios | Buscar «V» + Enter; añadir y quitar | «V» responde «Ningún municipio con ese nombre» (debería pedir 2+ letras); el error previo («Ese sitio ya lo tienes guardado») sigue escrito mientras tecleas otro. Quitar es inmediato, sin deshacer. El GPS guarda «Tu ubicación» (sin nombre de localidad). Búsqueda, alta, límite «2 de 5», principal/subir/bajar/quitar y comparar 3 sitios funcionan | `m2-tiempo-busca.png`, `m2-tiempo-comparar-3.png` |
| N-11 | P3 [V] | Tiempo, comparar | Comparar sitios | Cada hora muestra «18 35» (viento+racha) sin unidad ni leyenda; «Llueve 18–19» con 8 % / 0,2 mm exagera [S]. Fechas pasadas o a +30 días (`/tiempo/2026-11-01`, `/2026-12-30`, `/xx`) redirigen en silencio a hoy | `m2-tiempo-comparar-3.png` |
| N-12 | P3 [V] | Calendario mes | Mes de noviembre | Rayas de colores bajo algunos días (verde, gris, roja) sin explicación; «Total 55:45» ≠ suma de disciplinas (10:33+25:44+13:29 = 49:46, con «≥»). `ym` inválido cae a noviembre sin aviso. Mes vacío: «Sin entrenos en enero» correcto | `m2-mes.png` |
| N-13 | P3 [V] | Objetivos | Alta de carrera | Funciona (nombre y fecha obligatorios; mensajes nativos en **inglés**: «Please fill out this field»). Acepta fecha pasada (va a «Pasadas»); prioridad **A «Carrera objetivo» preseleccionada** sin elegirla; la pantalla dice «Ninguna carrera apuntada.» con una pasada listada. Eliminar pide confirmación | `m2-objetivo-form.png`, `m2-objetivo-pasado.png`, `m2-objetivo-eliminar-confirm.png` |
| N-14 | P3 [V] | Dónde entrenar | Abrir desde la tarjeta de Hoy | `?en=interior&tipo=pista-atletismo` abre la pestaña Interior pero no marca «Pistas»; las pestañas no tienen rol `tab`; `en=zzz` cae al estado por defecto. Sin geolocalización no vi resultados (no probado) | `m2-de-interior.png` |
| N-15 | P3 [V] | Accesibilidad (axe) | Todas las rutas | Sin fallos de contraste. Sí: falta `<main>` en todas; carrusel de rankings del Grupo con scroll **no enfocable por teclado** (serious); lista `ol` del chat inválida (serious); `aria-label` prohibido en los puntos de «baja 1 en 7 días» de Hoy (serious); botones de día de Disponibilidad con nombre «L, M, X…» sin día completo | — |
| N-16 | P3 [V] | Modo oscuro / movimiento | `colorScheme: dark`; `reducedMotion: reduce` | **No existe tema oscuro** (fondo claro siempre; legible, no respeta el sistema). `prefers-reduced-motion` se respeta (animaciones del cielo pasan de 4 a 1) | `m2-dark-hoy.png` |
| N-17 | P3 [V] | Integraciones, Borrar cuenta | Abrir | Asistente de 4 pasos correcto, «Sin conectar» claro. Borrar cuenta: botón deshabilitado hasta escribir; **«borrar» en minúsculas lo habilita** aunque pide «BORRAR». «Descargar mis datos» enlaza `/api/mis-datos` (no lo pulsé) | `m2-borrar-habilitado.png` |

## Verificado correcto
- Detalle de día: estados vacíos coherentes; Saltar/Reabrir revierten bien.
- Analítica «Tiempo en zonas» **ya explica por qué falta** («llegan solo con el resumen… Conectar mi reloj»): mejora respecto a M-03 previo.
- Chat con el entrenador (solo UI): input 16 px, cámara/micro 48 px, audios 44 px, sin errores.
- Previsión por horas junto al entreno («mejor de 17 a 18» + consejo por temperatura), comparar sitios, atribución Open-Meteo.
- Grupo: insignias con hoja de detalle y progreso («3 de 4 semanas»); sin errores de consola ni respuestas ≥400 en lo recorrido.
- Rotación: sin desbordes horizontales en 6 pantallas.

## No probado
Producción; Garmin/intervals.icu reales; «Enviar al reloj»; Descargar/Borrar (solo pantalla); envío de mensajes al coach; resultados de Dónde entrenar; pull-to-refresh táctil real; teclado virtual real (solo viewport reducido); Safari/WebKit.
