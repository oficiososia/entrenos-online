# design-sync — notas de este repo

## Qué es este repo (importa para el conversor)

**NO es una librería de componentes: es una app de Next.js privada.** Sin `main`,
sin `exports`, sin `dist/`; el único script de build es `next build`. El
conversor de la forma `package` está pensado para librerías publicables, así que
aquí trabaja sobre el código fuente de `components/ui/` (23 componentes).

- **No hay Storybook** ni ficheros `*.stories.*` en todo el repo → `shape: package`.
- **Tailwind v4** con los tokens en `app/globals.css` (`@theme inline`), no en un
  `tailwind.config`.
- **Base UI 1.5**, NO Radix — cambia el vocabulario de estados de los componentes.
- `next/font` inyecta `--font-geist-sans` en runtime: **no está en el CSS**, así
  que cualquier previsualización tiene que declarar la familia aparte.
- Los componentes de dominio (`components/library/`, los `gym-*`) NO son sistema
  de diseño: son la app. Solo entra `components/ui/`.
- **`components/domain/` es una TERCERA zona a excluir**, y no estaba en el
  encargo original. Contiene justo lo que `MASTER.md` llama «custom»:
  `discipline-badge`, `zone-badge`, `level-badge`, `workout-card`,
  `athlete-avatar`, `agent-avatar`, `zone-split-bar`, `zone-tokens`. Son
  vocabulario de triatlón, no del sistema. `components/` tiene 22 carpetas en
  total; solo `ui/` es el sistema de diseño.
- **`components/ui/` verificado: exactamente 23 ficheros**, y coinciden uno a uno
  con la lista del encargo. No hay `combobox.tsx` ni `form.tsx`.

## Ya existe un documento de sistema de diseño escrito a mano

`design-system/entrenos-online/MASTER.md` (**trackeado en git**, ~12 secciones:
identidad, paleta, tipografía, espaciado, interacción, a11y, anti-patterns,
checklist). Es la mejor materia prima que hay para una cabecera de convenciones
— pero **NO se puede copiar tal cual**, porque tiene partes caducadas. Cotejado
contra el código el 2026-08-29:

| Afirmación de MASTER.md | Realidad |
|---|---|
| `--brand` alias de `--primary`; `bg-brand`/`text-brand` rinden | **CIERTO**. Es `--color-brand: var(--primary)` en `@theme inline` (`app/globals.css:137`). Ojo al nombre: el token es `--color-brand`, buscar `--brand` a secas NO lo encuentra |
| Colores de zona Z1→Z8 | **CIERTO**. `--zone-z1..z8` expuestos como `--color-zone-z1..z8` (`globals.css:145-152`) |
| Z8 = `#E11D48` | **A MEDIAS**: `#E11D48` en claro, `#F43F5E` en oscuro. MASTER.md solo documenta uno |
| «Añadir en Fase 0: … `combobox`, `form`» | **FALSO HOY**: ninguno de los dos existe en `components/ui/` |
| «Ya instalados: `button`, `card`, `input`, `label`» | **CADUCADO**: hay 23 |
| Custom en `components/domain/`: `MicrocycleGrid`, `ChatMessage` | **NO EXISTEN**. Los otros 5 que lista sí |

**La lección para la cabecera de convenciones:** `MASTER.md` es descriptivo *y*
aspiracional mezclados, sin marcar cuál es cuál. Si se autora la cabecera desde
él sin cotejar, se le nombran al agente de diseño `combobox`, `form`,
`MicrocycleGrid` y `ChatMessage` — cuatro cosas que no resuelven. Cotejar
**token a token contra `app/globals.css` y componente a componente contra
`ls components/ui/`** antes de escribir nada.

## Historial

- **2026-08-29** — Primera sincronización con el skill. El proyecto de destino
  («Entrenos online», `ff4b94cc…`) ya contenía 14 ficheros HTML estáticos subidos
  a mano el 2026-08-28 por otra vía; él decidió sobreescribirlos con esta
  sincronización de verdad. Ruta ATÓMICA (proyecto no vacío).
- **2026-08-29 — intento por agente: BLOQUEADO, nada subido.** El skill
  `design-sync` está marcado `disable-model-invocation`: **solo lo puede lanzar
  Miguel escribiendo `/design-sync`**, ningún agente puede invocarlo ni
  reproducir su guion por otra vía. El proyecto de destino sigue con sus 14 HTML
  intactos. **No se llegó a probar si el conversor traga** — eso solo se sabrá
  cuando él lo lance. La preparación (pin, exclusiones, cotejo de MASTER.md)
  queda hecha en este fichero.
