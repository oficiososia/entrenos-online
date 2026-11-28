# Encargo 6: «El tiempo» con estilo de app del tiempo (Nexo)

> Continuación de los encargos 1-5 (último commit del tiempo en
> `entrenos-atleta`: 297ff10). Repo: `C:\Users\migue\Desktop\entrenos-atleta`.
> ENCARGO-3 y ENCARGO-5 siguen vigentes salvo lo que cambia aquí.
> Vive en `app/(app)/tiempo/[fecha]/`, `app/(app)/tiempo/comparar/[fecha]/`,
> `components/meteo/` y `lib/meteo/`. Next.js 16: leer `AGENTS.md` y
> `node_modules/next/dist/docs/`.

## Qué quiere

Que la vista «El tiempo» parezca una app del tiempo profesional y limpia.

## Sus decisiones (2-nov; se cumplen)

1. **Estructura «estilo app del tiempo» en el móvil**, de arriba abajo:
   - **Cabecera grande**: el sitio, la temperatura de ahora (enorme), el
     estado en palabras («Despejado», «Lluvia débil»…) y Máx/Mín. Selector de
     sitios **discreto** (el nombre del sitio con un chevron que abre la
     lista + buscar), no una fila de fichas.
   - **Si hay sesión al aire libre ese día**: una ficha arriba con la sesión y
     su mejor hora («Rodaje largo · mejor de 11 a 13»).
   - **Las próximas horas en una TIRA HORIZONTAL** que se desliza (hora,
     icono, temperatura y % de lluvia solo cuando llueve; amanecer/atardecer
     insertados como en las apps del tiempo). **Sustituye** a la tabla
     vertical de horas: se retira en el mismo paso (con `git grep`).
   - **Los 7 días en LISTA VERTICAL**: día, icono, % de lluvia si hay,
     mínima, una barra de rango mín→máx relativa a la semana, máxima. Tocar un
     día cambia la vista a ese día (estado en cliente, sin recargar).
   - Al final, **fichas de detalle en rejilla de 2**: viento (dirección y
     rachas), lluvia (mm del día y cuándo), sol (amanecer/atardecer) y calor
     SOLO cuando hay calor.
2. **Lo técnico en segundo plano, EXPLICADO EN CRISTIANO.** Ejemplo literal:
   «hoy puedes ir más lento: en lugar de a 5:00, a 5:08, por la temperatura a
   estas horas». Nada de «WBGT» ni curvas para el atleta: el consejo práctico.
   **UN CONCEPTO, UN SITIO**: el ajuste de ritmo por calor ya existe
   (`components/hoy/ajuste-calor.ts`, `ajuste-calor-actions.ts`,
   `lib/meteo/ajuste-ritmo.ts`, `PARAMETROS_AJUSTE_CALOR_POR_DEFECTO`): se
   reutiliza con sus parámetros, sin otra regla ni otros umbrales. Sin ritmo
   objetivo, la frase sin cifras. **«Comparar»** pasa a ser un botón discreto
   que abre su pantalla, rehecha con el mismo estilo (en el móvil, sitios en
   columnas sigue valiendo; que se lea limpio).
3. **Aspecto: FONDO SEGÚN EL CIELO** — degradado que cambia con el estado
   (despejado, nubes, lluvia, tormenta, niebla) y día/noche, con tarjetas
   translúcidas encima. Contraste AA en todos los fondos (medido). Funciona
   con el claro y el oscuro del sistema (el cielo puede mandar, pero la barra
   de navegación de Nexo y el texto siguen legibles). `prefers-reduced-motion`
   si algo se anima.
4. **Iconos del tiempo** limpios y coherentes (los de la app o SVG propios;
   nada de emojis).

### Corrección del usuario (2-nov, durante el encargo)

«No me gusta nada la sobriedad de nuestro sistema.» Para ESTA pantalla no se
ciñe al aspecto sobrio de Nexo: vistosa y viva como una buena app del tiempo —
cielos con degradados ricos por estado y hora (amanecer, día, atardecer,
noche), tipografía grande y ligera para la temperatura, tarjetas translúcidas
con desenfoque (con alternativa sólida si el navegador no lo soporta), iconos
con color, la barra de rango de los días con degradado de frío a calor. De
Nexo se mantiene solo lo funcional (navegación inferior legible, fuentes si
encajan) y el contraste AA. El resto de la app no cambia.

## Reglas

Sin dependencias nuevas, sin pago, sin IA, máximo 7 días, sin pedir el GPS al
abrir, coordenadas nunca en la URL, Open-Meteo solo desde el servidor
(proveedor aislado en `prevision-del-dia.ts`: vendrá AEMET). Prohibido
`tabular-nums`. Tutea. Sin textos explicativos de relleno (el consejo de ritmo
NO es relleno: es el dato). Accesible (`role="img"` con descripción en lo
gráfico, `aria-label` en iconos, la tira y la lista navegables con teclado).
No tocar `package-lock.json`, privacidad, ajustes, `lib/rgpd` ni lo del grupo
social (otras sesiones trabajan en el mismo checkout). Sin commit ni push.

## Método obligatorio: bucle de rondas

Con Playwright y `tests/.auth/atleta-prueba.json` (Carla, Alcobendas; con
sesiones esta semana): abrir `/tiempo/<hoy>`, deslizar la tira, tocar días,
cambiar de sitio, buscar uno, abrir Comparar, a 390×844, 1024×1366, 1366×1024
y 1440×900, en claro y oscuro, y con un sitio con lluvia (Santiago de
Compostela). Cada ronda: lista de defectos y mejoras comparándolo con una
buena app del tiempo, arreglar, repetir. Mínimo 3 rondas; se para cuando una
ronda entera no encuentra nada. Capturas por ronda en
`.qa-shots/tiempo6-ronda-N/`. Carla queda al final solo con Alcobendas como
principal. `tsc` y `npm test` limpios.

## Informe

Corto: qué cambió por ronda, ficheros, qué se retiró (`git grep`), rutas de
las capturas finales a 390 px, lo no comprobado.
