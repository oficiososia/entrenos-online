# Rediseño iPhone · dónde va cada efecto

Rediseño Tritones «by Nexo» de la app del entrenador (20-dic-2026). Hay cuatro efectos de movimiento y material, y no van en todas partes: esta tabla dice dónde sí, dónde no y por qué. El código vive en el bloque «MOVIMIENTO Y MATERIAL» de `app/globals.css` y en `components/ui/transicion.tsx` (el `<ViewTransition>` de React; sin él, pinta los hijos tal cual). La cifra animada está en `components/ui/contador.tsx`.

**Reglas comunes**

- Solo se animan `transform`, `scale` y `opacity` (en el iPad no cuesta). El contador cambia el texto del número, que es barato.
- Con `prefers-reduced-motion` no hay escalas ni viajes, y los cambios son instantáneos.
- El material translúcido va al 88–90 % de opacidad: con el peor fondo detrás sigue dando AA (#1c1c1e ≥ 12:1, #66666b ≥ 4,6:1). Si el navegador no tiene `backdrop-filter`, queda el color opaco de siempre.

**Los cuatro efectos**

- **Lupa** es el aumento al pasar el ratón o al enfocar, como el Dock de macOS: el tocado a 1,15 y sus vecinos a 1,07. Con el dedo, 1,05 al pulsar.
- **Desenfoque** es el material translúcido con `backdrop-filter: blur()`.
- **Fundido** es el fundido cruzado de unos 200 ms.
- **Viaje** es el elemento compartido: lo que tocas viaja a su sitio en la pantalla siguiente.

## Pantalla × efecto

| Pantalla / pieza | Lupa | Desenfoque | Fundido | Viaje |
|---|---|---|---|---|
| **Barra lateral** | **Sí**, en el icono de cada fila (la fila entera se saldría de la columna). | No: es una columna fija, no pasa nada por detrás. | — | — |
| **Barrita móvil** (arriba, < 1024 px) | No: solo tiene tres botones. | **Sí** (`material-barra`): el contenido pasa por debajo al desplazar. | — | — |
| **Menús, desplegables, popovers, hojas** (Filtros, cajón móvil) | No. | **Sí** (`material`): son capas sobre la pantalla. | — | — |
| **Fondo de ventanas y hojas** | — | **Sí**, el contenido de detrás va desenfocado (`backdrop-blur-md`, velo negro). | — | — |
| **Biblioteca · chips de tipo** | **Sí**. | No. | **Sí**: cambiar de tipo funde el contenido. | — |
| **Biblioteca · deporte** (segmentado) | No: en un segmentado, la escala movería los bordes. | No. | **Sí**: cambiar de deporte funde el contenido. | — |
| **Biblioteca · avance** (cabecera) | — | No: lleva datos. | No: las cifras **cuentan** (`Contador`). | — |
| **Biblioteca · matriz** zona × objetivo | **No**: es densa y bailaría. | **No**: son datos. | — | **Sí**: la celda viaja a la cabecera de su pantalla. Una celda lleva a una pantalla, y son 40 como mucho. |
| **Filtros** (hoja) · zonas Z1–Z8 | **Sí**. | La hoja, sí (ver arriba). | — | — |
| **Pantalla de la celda · peldaños** | No. | No. | — | **Sí**: al abrir un peldaño, la tarjeta crece hasta su detalle (las cuatro variantes) y las vecinas se recolocan, todo animado. Es una sola tarjeta, de un nivel. |
| **Ventana de meter o editar entreno** | No. | Su fondo, sí. Ella es opaca: se escribe dentro. | **Sí**: al cambiar de pestaña (escribir, IA, transición) y al cambiar disciplina, zona, objetivo o nivel, se funde lo de debajo de «Dónde va». | No. |
| **Temporada · capas** (TSS, CTL/TSB, Zonas) | **Sí**. | No. | — | — |
| **Temporada · mapa** por semanas | **No**: es denso. | **No**: son datos y gráfica. | — | **Sí**: el trozo de bloque de la semana tocada viaja a la semana abierta, y la que se cierra vuelve a su columna. Sin pareja, funde. |
| **Temporada · semana abierta** | No. | No. | **Sí**, de respaldo cuando no hay viaje. | Ver el mapa. |
| **Ficha de grupo · pestañas** | No (segmentado). | No. | **Sí**: la pestaña entra con fundido. | — |
| **Ficha de grupo · lista de atletas** | No: es una lista. | No. | — | **No**: es una lista larga. |
| **Ficha del atleta · pestañas** (rutas, `ConmutadorDeEnlaces`) | No (segmentado). | No. | **Sí**: los enlaces navegan con el tipo `segmento` y el contenido funde. | — |
| **Atletas, Competiciones, Sugerencias** (segmentado de enlaces) | No. | No. | **Sí** (tipo `segmento`). | — |
| **Portada** (`/`) · Empezar, Mi panel | **Sí** (`boton-lupa`): crecen un poco al pasar el ratón y se hunden al pulsar; la flecha se adelanta. | No: la cabecera es opaca. | Entrada escalonada (`aparece`: fundido y subida corta). | — |
| **Acceso** (entrar, registro, recuperar) | **Sí**, en el botón principal (`boton-lupa`). | **Sí**: la tarjeta es `material` sobre el degradado de marca, dentro de su marco translúcido (`panel-bisel`). | **Sí**: entre entrar, registro y recuperar, la tarjeta funde (`<Transicion enter/exit="fundido">`). | — |
| **Inicio · alertas del equipo** | No: el foco ya se ve. | No. | No: las cifras **cuentan**. Desde el 21-dic son píldoras de una línea, no tarjetas. | — |
| **Inicio y Atletas · lista de atletas** | No: es una tabla. | No. | — | **No**: es una lista larga. En la fase 6 estaba puesto y se ha quitado. |
| **Tablas con cabecera fija** (Foto, Reparto, barra de progresión, Mis atletas de Inicio) | No. | **No**: la cabecera iba translúcida sobre filas de datos. Ahora es opaca. | — | — |
| **Avisos flotantes** (toasts, `components/ui/sonner.tsx`) | No: el botón de acción se hunde al pulsar, nada más. | **Sí**: son capas sobre la pantalla (desenfoque bajo `@supports`). | **Sí**: entran y salen deslizando y fundiendo (Sonner). Barra de tiempo de 5 s abajo, que se para con el ratón encima. Con movimiento reducido no hay deslizamiento ni barra. | — |
| **Avisos en línea** (`components/ui/aviso.tsx`: errores de lectura, lesión, mapa…) | No. | **No**: van dentro de la página, opacos. | No. | — |
| **Gráficas** (PMC, carga, zonas) | No. | **No**: el desenfoque resta lectura. | No: los datos cambian sin fundirse. | No. |

## Qué no se fundió, a propósito

- **Un `router.refresh()` o un guardado.** El fundido del contenido general (`FundidoDeRuta`, en `components/layout/app-shell.tsx`) solo se dispara con el tipo de transición `segmento`. No lleva `key`: volver a montarlo tiraría el estado de los layouts de dentro, como el copiloto de Biblioteca.
- **Las cifras que se actualizan.** Cuentan hasta su valor nuevo, en vez de fundirse.

## Lo que no hay

- **ECO / TSS como segmentado en Temporada.** El mockup lo pinta, pero la pantalla no tiene esa función, solo las capas. No se inventa.

## Sin comprobar

- **Las animaciones en un navegador real.** No se han visto: las páginas con sesión leen la base de producción. Hay que mirarlas en Chrome y en Safari del iPad. React avisa de que algunas pueden verse distintas en Safari, y sin View Transitions la app funciona igual, solo que sin animar.
