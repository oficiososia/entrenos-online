# Sistema de diseño · Entrenos online

Paquete para Claude Design del sistema de diseño real de esta app: **23 componentes**
de `components/ui/` y los tokens de `app/globals.css`, en tema claro y oscuro.

La regla con la que está hecho, y de la que cuelga todo lo demás:

> **Las previsualizaciones usan los tokens y las clases REALES de la app, no un mock que se les parece.**

Ni un color, ni un radio, ni un tamaño está escrito a ojo. Si un botón se ve distinto aquí y
en `/library`, uno de los dos está mal — y eso es información, no un fallo del paquete.

---

## El árbol

```
.design-system/
├── foundations/
│   ├── color.html        tokens con su valor real y para qué se usa cada uno
│   ├── type.html          las tres familias declaradas y la escala medida
│   ├── layout.html        radios, alturas de control, armazón, elevación, foco
│   ├── icons.html         el contrato de tamaño y los 11 iconos que usa ui/
│   └── image.html         los dos únicos sitios donde el sistema toca la imagen
├── components/
│   ├── buttons.html       Button · Badge · Avatar
│   ├── cards.html         Card · Separator · Skeleton
│   ├── dialog.html        Dialog · AlertDialog · Sheet · Popover · Tooltip · Sonner
│   ├── forms.html         Input · Textarea · Label · Select · Switch · Slider · InputGroup
│   ├── navigation.html    Tabs · DropdownMenu · Command
│   └── table.html         Table
├── theme.json             tokens en JSON, claro y oscuro — generado
├── styles.css             CSS compilado por el Tailwind de la app — generado
├── readme.md              esto
└── _build/                el generador (ver «Cómo se generó»)
```

Los 23 componentes están repartidos en seis ficheros por familia, no en 23 sueltos.
Cada previsualización lleva en su **primera línea** el marcador que la indexa:
`<!-- @dsCard group="Foundations" -->` o `group="Components"`.

---

## De dónde sale cada cosa

| Qué | De dónde | Cómo |
|---|---|---|
| Valores de color | `app/globals.css` · `:root` (176-280) y `.dark` (298-387) | El generador **parsea los dos bloques**; los valores impresos en las fichas se leen del fichero, no los transcribo |
| Registro de colores | `app/globals.css` · `@theme inline` (102-174) | Es lo que hace existir `bg-primary`; el CSS compilado sale de aquí |
| Escala de radios | `app/globals.css:167-173` sobre `--radius: 0.625rem` (212) | Los siete factores, tal cual |
| Armazón | `app/globals.css:222-224` | `--sidebar-width: 240px`, `--header-height: 56px` |
| Familias tipográficas | `app/globals.css:105-107` + `app/layout.tsx:10-25` | Geist 400/500/600/700 y Geist Mono 400/500/600 |
| Escala y pesos usados | Recuento sobre `components/ui/*.tsx` | Contados, no elegidos: 4 tamaños y 1 peso |
| Variantes `cva` | `button.tsx`, `badge.tsx`, `input-group.tsx`, `tabs.tsx` | Tablas transcritas **una vez** y comprobadas contra el código (ver abajo) |
| Clases de los demás componentes | Su `.tsx`, copiadas literalmente | 19 de los 23 no usan `cva`: sus clases van a pelo en el HTML |
| Geometría de los iconos | `node_modules/lucide-react@1.16.0` | El generador **lee el `__iconNode`** del paquete instalado y emite el SVG |
| CSS de cada ficha | `@tailwindcss/node@4.3.0` compilando `app/globals.css` | Con los candidatos de clase de esa ficha concreta |

### La comprobación que respalda lo anterior

`_build/verify.mjs` lee `components/ui/*.tsx` y comprueba que las **22 cadenas `cva`**
transcritas en el generador aparecen *literalmente* en el código. Si alguien toca una
variante y no se regenera el paquete, esto falla:

```
node .design-system/_build/verify.mjs
→ ✓ 22/22 cadenas cva coinciden literalmente con components/ui/
```

---

## Cómo se generó

Las fichas no se escribieron a mano como HTML final: se componen desde
`_build/parts/*.html` con un armazón común, y **el CSS lo compila el Tailwind del propio
repo** sobre `app/globals.css`. Cada fichero lleva incrustado sólo el CSS que sus clases
necesitan, así que se abre suelto en un navegador y se ve como se ve en la app.

```bash
node .design-system/_build/build.mjs     # regenera las 11 fichas + styles.css + theme.json
node .design-system/_build/verify.mjs    # comprueba las tablas cva contra el código
```

El generador hace además dos cosas que evitan mentir sin querer:

- **`<ds-both>` duplica el marcado** para pintar claro y oscuro. Los dos paneles son el
  mismo HTML por construcción; si pudieran divergir, comparar temas no probaría nada.
- **`<ds-tokens>` falla si un token no existe.** Así se descubrió que `--brand` no tiene
  valor propio (ver más abajo).

`_build/` no lleva marcador `@dsCard` y no es una tarjeta. Va incluido para que todo lo de
arriba sea comprobable; si estorba al subir, se puede excluir del `write_files` sin que las
fichas se resientan.

---

## Qué NO está

- **Los componentes de dominio.** Este paquete cubre `components/ui/` y nada más. Quedan
  fuera los otros **21 directorios** de
  `components/`: `athletes/`, `auth/`, `chat/`, `dashboard/`, `domain/`, `empty-states/`,
  `export/`, `intervals/`, `layout/`, `library/`, `messages/`, `periodization/`,
  `profile/`, `providers/`, `publish/`, `sessions/`, `settings/`, `strava/`, `usage/`,
  `voice/`, `workouts/`. Son el siguiente pase, no un olvido.
  **Ojo:** `components/strength/` no existe. Lo de fuerza vive en `library/` con prefijo
  `gym-` (`gym-catalog-view`, `gym-coverage-grid`, `gym-exercise-sheet`,
  `gym-session-preview`); conviene saberlo antes de planear ese segundo pase.
- **Los estados que necesitan un ratón.** `hover`, `focus-visible` y `active` existen en el
  CSS incrustado, pero una ficha estática no los dispara. Donde hacía falta enseñarlos
  (botón con foco, campo con foco) están **forzados con las clases equivalentes**, y la
  ficha lo dice en cada caso.
- **Las animaciones de entrada y salida.** Las clases de `tw-animate-css`
  (`data-open:animate-in`, `data-closed:animate-out`…) están en el CSS, pero las capas se
  pintan abiertas y estáticas.
- **El comportamiento.** No hay React ni JavaScript: los desplegables se muestran abiertos,
  las pestañas con una activa fija, el menú desplegado.

---

## Qué no he podido extraer, y por qué

1. **No he podido leer «Classical».** La herramienta `DesignSync` **no está disponible en
   esta sesión** — no aparece entre las herramientas cargables, y buscarla devuelve
   Figma/Canva/Vercel, nada de Claude Design. Así que **no he verificado el formato contra
   la plantilla**: la estructura de ficheros, los nombres y los valores de
   `@dsCard group="…"` siguen la especificación del encargo, no lo que Classical hace de
   verdad. **Es lo primero que conviene contrastar antes de subir.** En concreto:
   - si los grupos de Classical no son `Foundations`/`Components`, hay que cambiar esa
     primera línea en las 11 fichas (es un `sed`, o `meta.json` + regenerar);
   - si Classical usa fragmentos en vez de documentos HTML completos, hay que quitar el
     armazón `<html><head>` del generador.
2. **`--font-geist-sans` no está en el CSS.** Lo inyecta `next/font/google` en runtime
   (`app/layout.tsx:10-25`), así que en un HTML suelto `--font-sans` se quedaría sin
   resolver. Las fichas lo redeclaran apuntando a **las mismas familias y pesos** y cargan
   Geist desde Google Fonts. Está marcado con un comentario en cada fichero y en
   `styles.css`: es lo único del paquete que no sale de `globals.css`.
3. **Las imágenes de `image.html` son marcadores de posición** en gris, dibujados como SVG
   embebido. No hay activos de imagen en `components/ui/`, así que no había nada real que
   enseñar; hacía falta *algo* para que se vieran las reglas de recorte y redondeo.
4. **`styles.css` contiene las 512 clases que usan estas fichas**, no todas las que usa la
   app. Los tokens sí están enteros (salen del `:root`/`.dark` completos), pero las
   utilidades son las de este paquete.

---

## Lo que el sistema dice de sí mismo

Cosas que aparecieron al medirlo y que no estaban en el encargo. No las he arreglado —
son decisiones de diseño, no erratas.

- **No es shadcn sobre Radix, es sobre Base UI** (`@base-ui/react` 1.5). Los estados se
  leen con `data-open` / `data-checked` / `data-active`, y las variantes de tamaño viajan
  como `data-size`. Quien venga esperando el shadcn de siempre se va a equivocar.
- **Sólo 4 de los 23 ficheros usan `cva`**: `button`, `badge`, `input-group` y `tabs`. Los
  otros 19 resuelven sus estados con atributos y selectores.
- **Una sola utilidad de peso en toda la capa `ui/`**: `font-medium`, quince veces. Ni
  negrita ni semi-negrita en ninguna parte. La jerarquía la hace el color y el tamaño.
- **La app carga cuatro pesos de Geist y usa dos.** Los 600 y 700 se descargan sin que
  ningún componente del sistema los pida.
- **Cuatro tamaños de texto, y uno aparece una sola vez**: `text-sm` (33), `text-xs` (9),
  `text-base` (6) y `text-[0.8rem]` (1, sólo el botón `sm`).
- **`--radius-2xl` y `--radius-3xl` están registrados y no los usa nadie** en `ui/`.
- **`--color-brand` no tiene valor propio.** No está en `:root` ni en `.dark`: sólo existe
  como `--color-brand: var(--primary)` (`globals.css:137`). El comentario del código dice
  que darle un tono propio sigue siendo una decisión pendiente.
- **`InputGroupButton` no usa los radios del botón.** Va con
  `calc(var(--radius)-3px)` mientras el botón usa `min(var(--radius-md),10px)`. Es la única
  incoherencia de radio del sistema.
- **`Command` resalta con `data-selected:bg-muted`; `DropdownMenu` con `bg-accent`.** Dos
  formas de decir «esta fila es la que está señalada» en dos componentes que se usan casi
  igual.
- **`Table` conserva `data-[state=selected]`**, escrito a la manera de Radix, en un sistema
  que ya usa las variantes propias del proyecto. Es lo que queda del componente original
  sin traducir.
- **`--zone-z8` es el único token de zona que cambia entre temas** (`#E11D48` → `#F43F5E`).
  Los otros siete y las seis fases valen igual en claro y en oscuro.
- **La lupa del buscador se escribe después del campo y sale a la izquierda**, porque el
  complemento toma `align="inline-start"` por defecto y esa variante empieza por
  `order-first`. Leer el marcado no basta para saber dónde acaba una pieza.

---

## Sobre `.gitignore`

**No lo he tocado, a propósito.** `.design-system/` es material generado *y comprobable*,
como `docs/biblioteca/INVENTARIO.md`, que sí está versionado y tiene su `--check`. Si
quieres que se versione, no hay nada que hacer; si prefieres que no, añade
`.design-system/` a mano. Es una decisión tuya, no del generador.
