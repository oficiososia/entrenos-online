# Revisión — bloques NO procedentes del Excel (ids 307-365)

> **ARCHIVADO el 2026-08-21 — no lo uses como referencia.**
>
> Este formulario pedía una decisión sobre 58 bloques (ids 307-365), y la decisión se
> tomó **al revés de lo que aquí se recomienda**: la migración
> `supabase/migrations/20260620140000_delete_non_excel_blocks.sql` borró los 51
> mono-disciplina para dejar el catálogo 100 % Excel del entrenador. Los 7 bricks
> (359-365) sí se remodelaron como sesiones
> (`20260617160000_remodel_bricks_to_sessions.sql`).
>
> La tabla de 58 filas de abajo describe, por tanto, filas de la base de datos que ya
> no existen. Se conserva por el razonamiento, no por el estado.


> 58 bloques con formato verboso (frase larga) que **no salen de tu matriz Excel**
> — parecen añadidos por IA / en lote. Todos tienen `structure_status = parsed`
> y metadatos completos (disciplina/zona/objetivo/nivel/duración), así que la IA
> los puede emparejar. El problema es de **coherencia de catálogo** y, en 7 casos,
> de **modelado** (bricks multi-disciplina metidos en ciclismo).
>
> **Marca tu decisión** en la última columna: `CONSERVAR` · `ARREGLAR` · `BORRAR`.
> Recomendación pre-rellena; cámbiala libremente.
>
> 🔶 = brick (multi-disciplina) → ya decidido **REMODELAR como sesión**.

Leyenda de tipo: `recovery` (Z1 suave) · `drills` (técnica) · `aeróbico`/`rodaje`/`long` (base Z2) · `tempo` (Z3) · `brick`.

---

## 🏊 Natación (17)

| ID | Zona | Objetivo | Nivel | Dur | Vol | Tipo | Descripción | Decisión |
|----|------|----------|-------|-----|-----|------|-------------|----------|
| 341 | Z1 | Activar y recuperar | 3 | 30' | 800m | recovery | Recovery natación Z1 800m N3 — técnica y soltar, todo muy suave | CONSERVAR |
| 342 | Z1 | Activar y recuperar | 4 | 40' | 1200m | recovery | Recovery natación Z1 1200m N4 — warmup + técnica suelta + cooldown | CONSERVAR |
| 343 | Z1 | Activar y recuperar | 5 | 50' | 1500m | recovery | Recovery natación Z1 1500m N5 — soltar piernas y brazos, técnica limpia | CONSERVAR |
| 356 | Z1 | Habilidad de mantener | 3 | 20' | 900m | drills | Drills natación básicos Z1 900m N3 — warmup 200m + 5×50m catch up/fist + 300m cooldown | CONSERVAR |
| 357 | Z1 | Habilidad de mantener | 4 | 25' | 1100m | drills | Drills natación Z1 1100m N4 — warmup 300m + 7×50m drills variados + 400m cooldown | CONSERVAR |
| 350 | Z2 | Habilidad de mantener | 2 | 20' | 1000m | drills | Drills técnica 1000m N2 — warmup 200m + 8×50m catch up/fist + 400m Z2 + 200m Z1 | CONSERVAR |
| 351 | Z2 | Habilidad de mantener | 3 | 25' | 1200m | drills | Drills técnica 1200m N3 — warmup 200m + 8×50m catch up/single arm + 600m Z2 + 200m Z1 | CONSERVAR |
| 352 | Z2 | Habilidad de mantener | 4 | 30' | 1400m | drills | Drills técnica 1400m N4 — warmup 200m + 10×50m 3-6-3/fist + 800m Z2 + 200m Z1 | CONSERVAR |
| 353 | Z2 | Habilidad de mantener | 5 | 35' | 1600m | drills | Drills técnica 1600m N5 — warmup 200m + 10×50m single arm/DPS + 1000m Z2 + 200m Z1 | CONSERVAR |
| 354 | Z2 | Habilidad de mantener | 6 | 40' | 1800m | drills | Drills técnica 1800m N6 — warmup 200m + 12×50m completo + 1200m Z2 + 200m Z1 | CONSERVAR |
| 355 | Z2 | Habilidad de mantener | 7 | 45' | 2000m | drills | Drills técnica avanzado 2000m N7 — warmup 400m + 10×50m + 800m Z2 + 400m progresivo + 200m Z1 | CONSERVAR |
| 344 | Z2 | Mantenimiento | 3 | 40' | 1500m | aeróbico | Natación aeróbica Z2 1500m N3 — warmup 200m + drills 200m + 900m Z2 + 200m cooldown | CONSERVAR |
| 345 | Z2 | Mantenimiento | 4 | 50' | 2000m | aeróbico | Natación aeróbica Z2 2000m N4 — warmup 300m + drills 200m + 1300m Z2 + 200m cooldown | CONSERVAR |
| 346 | Z2 | Mantenimiento | 5 | 60' | 2500m | aeróbico | Natación aeróbica Z2 2500m N5 — warmup 400m + drills 200m + 1700m Z2 + 200m cooldown | CONSERVAR |
| 347 | Z2 | Mantenimiento | 6 | 70' | 3000m | aeróbico | Natación aeróbica Z2 3000m N6 — warmup 400m + drills 200m + 2200m Z2 + 200m cooldown | CONSERVAR |
| 348 | Z2 | Progresión a máximo volumen | 5 | 80' | 3500m | long | Long swim Z2 3500m N5 — warmup 400m + drills 200m + 2700m Z2 + 200m cooldown | CONSERVAR |
| 349 | Z2 | Progresión a máximo volumen | 6 | 90' | 4000m | long | Long swim Z2 4000m N6 — warmup 400m + drills 200m + 3200m Z2 + 200m cooldown, máximo fondo | CONSERVAR |

## 🚴 Ciclismo (24 — incluye 7 bricks 🔶)

| ID | Zona | Objetivo | Nivel | Dur | Tipo | Descripción | Decisión |
|----|------|----------|-------|-----|------|-------------|----------|
| 307 | Z1 | Activar y recuperar | 3 | 30' | recovery | Recovery Z1 bici 30' — cadencia alta 95-105 rpm, FC ≤ 65% FCmax | CONSERVAR |
| 308 | Z1 | Activar y recuperar | 4 | 40' | recovery | Recovery Z1 bici 40' — pedalada fluida, soltar piernas | CONSERVAR |
| 309 | Z1 | Activar y recuperar | 5 | 45' | recovery | Recovery Z1 bici 45' — rodaje suave completo | CONSERVAR |
| 310 | Z1 | Activar y recuperar | 6 | 60' | recovery | Recovery Z1 bici 60' — rodaje largo de recuperación | CONSERVAR |
| 311 | Z2 | Mantenimiento | 3 | 60' | rodaje | Rodaje base Z2 60' N3 — warmup 10 Z1 + 45 Z2 + 5 Z1 | CONSERVAR |
| 312 | Z2 | Mantenimiento | 4 | 75' | rodaje | Rodaje base Z2 75' N4 — warmup 10 Z1 + 60 Z2 + 5 Z1 | CONSERVAR |
| 313 | Z2 | Mantenimiento | 5 | 90' | rodaje | Rodaje base Z2 90' N5 — warmup 10 Z1 + 75 Z2 + 5 Z1 | CONSERVAR |
| 314 | Z2 | Mantenimiento | 6 | 90' | rodaje | Rodaje base Z2 90' N6 — warmup 10 Z1 + 75 Z2 + 5 Z1, trabajo de cadencia | CONSERVAR |
| 315 | Z2 | Progresión a máximo volumen | 4 | 120' | long | Long ride Z2 120' N4 — warmup 15 Z1 + 100 Z2 + 5 Z1 | CONSERVAR |
| 316 | Z2 | Progresión a máximo volumen | 5 | 150' | long | Long ride Z2 150' N5 — warmup 15 Z1 + 130 Z2 + 5 Z1 | CONSERVAR |
| 317 | Z2 | Progresión a máximo volumen | 6 | 180' | long | Long ride Z2 180' N6 — warmup 15 Z1 + 155 Z2 + 10 Z1 | CONSERVAR |
| 318 | Z2 | Progresión a máximo volumen | 7 | 210' | long | Long ride Z2 210' N7 — warmup 15 Z1 + 185 Z2 + 10 Z1 | CONSERVAR |
| **362** | Z2 | Progresión a máximo volumen | 3 | 75' | 🔶 brick | Brick Z2 iniciación 75' N3 — bici 60 Z2 + transición + carrera 15 Z2 | **REMODELAR** |
| **359** | Z2 | Mantenimiento | 8 | 75' | 🔶 brick | Brick Z2 aeróbico 75' N8 — bici 60 Z2 + transición + carrera 15 Z2 | **REMODELAR** |
| **360** | Z2 | Mantenimiento | 9 | 95' | 🔶 brick | Brick Z2 aeróbico 95' N9 — bici 75 Z2 + transición + carrera 20 Z2 | **REMODELAR** |
| **361** | Z2 | Mantenimiento | 10 | 115' | 🔶 brick | Brick Z2 largo 115' N10 — bici 90 Z2 + transición + carrera 25 Z2 | **REMODELAR** |
| 323 | Z3 | Desarrollo | 3 | 55' | tempo | Tempo Z3 bici 2×15' N3 — warmup 10 Z1 + 2×15 Z3 (r5') + 5 Z1 | CONSERVAR |
| 319 | Z3 | Desarrollo | 4 | 70' | tempo | Tempo Z3 bici 2×20' N4 — warmup 10 Z1 + 2×20 Z3 (r5') + 5 Z1 | CONSERVAR |
| 320 | Z3 | Desarrollo | 5 | 85' | tempo | Tempo Z3 bici 3×15' N5 — warmup 10 Z1 + 3×15 Z3 (r5') + 6 Z1 | CONSERVAR |
| 321 | Z3 | Desarrollo | 6 | 75' | tempo | Tempo Z3 bici 1×40' N6 — warmup 10 Z1 + 40 Z3 sostenido + 10 Z1 | CONSERVAR |
| 322 | Z3 | Desarrollo | 7 | 110' | tempo | Tempo Z3 bici 2×30' N7 — warmup 15 Z1 + 2×30 Z3 (r8') + 7 Z1 | CONSERVAR |
| **363** | Z3 | Desarrollo | 8 | 95' | 🔶 brick | Brick tempo N8 — bici 75' (10 Z1 + 2×20 Z3 + Z1) + transición + carrera 20' Z2 | **REMODELAR** |
| **364** | Z3 | Desarrollo | 9 | 115' | 🔶 brick | Brick tempo N9 — bici 90' (10 Z1 + 2×20 Z3 + Z1) + transición + carrera 25' Z2-Z3 | **REMODELAR** |
| **365** | Z3 | Desarrollo | 10 | 130' | 🔶 brick | Brick tempo intenso N10 — bici 90' (3×15 Z3) + transición + carrera 30' Z3 | **REMODELAR** |

## 🏃 Carrera (17)

| ID | Zona | Objetivo | Nivel | Dur | Tipo | Descripción | Decisión |
|----|------|----------|-------|-----|------|-------------|----------|
| 324 | Z1 | Activar y recuperar | 3 | 30' | recovery | Recovery jogging Z1 30' N3 — ritmo conversacional, FC ≤ 65% | CONSERVAR |
| 325 | Z1 | Activar y recuperar | 4 | 35' | recovery | Recovery jogging Z1 35' N4 — trote suave, recuperación activa | CONSERVAR |
| 326 | Z1 | Activar y recuperar | 5 | 40' | recovery | Recovery jogging Z1 40' N5 — trote regenerativo completo | CONSERVAR |
| 327 | Z1 | Activar y recuperar | 6 | 45' | recovery | Recovery jogging Z1 45' N6 — trote suave, recuperación / transición | CONSERVAR |
| 334 | Z2 | Mantenimiento | 2 | 30' | rodaje | Rodaje base Z2 30' N2 — warmup 5 Z1 + 20 Z2 + 5 Z1 | CONSERVAR |
| 328 | Z2 | Mantenimiento | 3 | 40' | rodaje | Rodaje base Z2 40' N3 — warmup 5 Z1 + 30 Z2 + 5 Z1 | CONSERVAR |
| 329 | Z2 | Mantenimiento | 4 | 50' | rodaje | Rodaje base Z2 50' N4 — warmup 5 Z1 + 40 Z2 + 5 Z1 | CONSERVAR |
| 330 | Z2 | Mantenimiento | 5 | 60' | rodaje | Rodaje base Z2 60' N5 — warmup 8 Z1 + 47 Z2 + 5 Z1 | CONSERVAR |
| 331 | Z2 | Mantenimiento | 6 | 75' | rodaje | Rodaje base Z2 75' N6 — warmup 8 Z1 + 62 Z2 + 5 Z1 | CONSERVAR |
| 332 | Z2 | Mantenimiento | 7 | 90' | rodaje | Rodaje base Z2 90' N7 — warmup 10 Z1 + 75 Z2 + 5 Z1 | CONSERVAR |
| 333 | Z2 | Mantenimiento | 8 | 75' | rodaje | Rodaje base Z2 75' N8 — warmup 8 Z1 + 62 Z2 + 5 Z1 | CONSERVAR |
| 335 | Z2 | Mantenimiento | 9 | 90' | rodaje | Rodaje base Z2 90' N9 — warmup 10 Z1 + 75 Z2 + 5 Z1 | CONSERVAR |
| 336 | Z2 | Progresión a máximo volumen | 3 | 90' | long | Long run Z2 90' N3 — warmup 10 Z1 + 75 Z2 + 5 Z1 | CONSERVAR |
| 337 | Z2 | Progresión a máximo volumen | 4 | 105' | long | Long run Z2 105' N4 — warmup 10 Z1 + 90 Z2 + 5 Z1 | CONSERVAR |
| 338 | Z2 | Progresión a máximo volumen | 5 | 120' | long | Long run Z2 120' N5 — warmup 10 Z1 + 105 Z2 + 5 Z1 | CONSERVAR |
| 339 | Z2 | Progresión a máximo volumen | 6 | 135' | long | Long run Z2 135' N6 — warmup 10 Z1 + 120 Z2 + 5 Z1 | CONSERVAR |
| 340 | Z2 | Progresión a máximo volumen | 7 | 150' | long | Long run Z2 150' N7 — warmup 10 Z1 + 135 Z2 + 5 Z1 | CONSERVAR |

---

## Resumen y observaciones

- **51 bloques mono-disciplina** (recovery / drills / rodaje / long / tempo): conceptualmente **válidos y útiles**. Cubren huecos que tu Excel no tenía explícitos (rodajes base, tiradas largas, recuperación, técnica de natación). Recomiendo **CONSERVAR**.
  - *Pega menor:* muchos embeben "warmup + principal + cooldown" en la descripción → son medio-sesiones. No rompen nada (la IA los empareja por zona/objetivo/nivel/duración), pero si quieres pureza, el calentamiento/vuelta deberían ser bloques aparte. Opción **ARREGLAR** si lo prefieres.
- **7 bricks** (359-365): multi-disciplina mal modelados → **REMODELAR como sesiones** de N bloques (bici + transición + carrera), reutilizando bloques de bici/carrera que ya existen. Ya decidido.
- Todos tienen metadatos completos y `parsed`, así que ninguno está "mudo" en el catálogo.

**Cómo seguir:** edita la columna *Decisión* (CONSERVAR / ARREGLAR / BORRAR) en los que quieras cambiar y me lo devuelves; por defecto conservo los 51 y remodelo los 7 bricks.
