# Etiquetas del catálogo — auditoría

> [!NOTE]
> **Repasado el 2026-08-24: sus cinco defectos siguen todos vivos.** Ningún commit ha tocado
> `workout_tags` ni sus asignaciones desde que se escribió. El D1 (la etiqueta `continuo`
> invertida) está además confirmado por una segunda vía independiente, en
> `_auditoria-hechos.md`.
>
> **Una corrección de su cierre:** remite a `PROPUESTA_NO_APLICADA_titulos_por_familia.sql`
> «para todo esto», y esa migración es **solo de títulos**. **No existe ninguna migración de
> etiquetas, ni aplicada ni propuesta.** Si vas a arreglar los defectos de aquí, hay que
> escribirla.

**Fecha:** 2026-08-17 · **Estado:** AUDITORÍA. Cero escrituras en la base de datos.
**Fuente:** consultas de solo lectura al proyecto `nlxoxzvtykvjuzbwkubs`.

---

## 1. Qué hay

`workout_tags` (21 etiquetas, 4 dimensiones) + `workout_tag_assignments` (1075 asignaciones).

| Dimensión | Etiquetas | Asignaciones | Bloques | Códigos |
|---|---:|---:|---:|---|
| `fisiologico` | 8 | 499 | 302 | aerobico_bajo, tempo, umbral, vo2max, alta_intensidad, neuromuscular, recuperacion, mantenimiento |
| `estructura` | 4 | 271 | 261 | continuo, intervalos_series, progresivo, long |
| `enfoque` | 4 | 145 | 145 | capacidad_lactato, fuerza_resistencia, resistencia_especifica, velocidad_maxima |
| `contexto` | 5 | 160 | 134 | brick, cuesta, llano, piscina, drill_tecnica |

**Las 1075 asignaciones tienen `source = 'auto'`. Ninguna es del entrenador.**
Nadie ha revisado nunca esto a mano: es salida de máquina al 100%.

Cobertura: **302 de 502 bloques etiquetados; 200 sin ninguna etiqueta.**

---

## 2. DEFECTOS — contradicen el dato del propio bloque

### D1. `continuo` está exactamente invertido — 11 + 104 bloques

Los 11 bloques etiquetados `continuo` son **todos series**, sin excepción:

| Bloque | Coordenada | Notación real |
|---|---|---|
| 2 | carrera Z3 activar | `27x300Z3 r=10"Z1` |
| 3 | carrera Z3 activar | `22x400Z3 r=15"Z1 +200Z3` |
| 4–9 | carrera Z3 activar | `22x500` … `23x900Z3 r=30"Z1` |
| 17–19 | carrera Z3 mantenimiento | `16x500` / `18x500` / `20x500 Z3 r=20"Z1` |

Y al revés: **104 bloques cuya notación dice literalmente `continuo`**
(`85' continuo Z1`, `4800m continuo Z1`, `270' continuo Z2`…) **no tienen ninguna etiqueta, y
ninguno está etiquetado `continuo`.**

Causa probable: el etiquetador miró la *densidad* (esos 11 tienen recuperaciones de 10-30", casi
sin pausa) en vez de la forma. La intención es defendible; la etiqueta, no. Un bloque de 27x300
no es continuo, y uno que pone «continuo» en su propia notación sí lo es.
**Defecto: 115 bloques mal resueltos en la dimensión `estructura`.**

### D2. Diez bloques son `cuesta` **y** `llano` a la vez, y su notación dice «en llano»

Familia entera *Mantenimiento · Ciclismo Z6*, bloques **165 a 174**:

```
etiquetas contexto: cuesta + llano
notación:           5x(60"PZ6/20"; 40"PZ6/20"; 20"PZ6/20" r'=5') en llano
```

`cuesta` y `llano` son terrenos mutuamente excluyentes. Aquí conviven, y la que sobra
contradice el texto del propio bloque. **Defecto: 10 bloques.**

### D3. La dimensión `fisiologico` está haciendo de espejo del objetivo

197 bloques llevan **dos** etiquetas fisiológicas. Nunca son dos fisiologías: siempre es
«la de la zona» + «la del objetivo».

| Pareja | Bloques |
|---|---:|
| alta_intensidad + mantenimiento | 60 |
| alta_intensidad + recuperacion | 30 |
| neuromuscular + mantenimiento | 24 |
| vo2max + mantenimiento | 21 |
| vo2max + recuperacion | 20 |
| umbral + mantenimiento / + recuperacion | 11 + 11 |
| tempo + mantenimiento / + recuperacion | 10 + 10 |

La correlación con `objective_id` es **perfecta, 1 a 1**:

```
etiqueta 'mantenimiento' → objetivo 'mantenimiento'        126 / 126
etiqueta 'recuperacion'  → objetivo 'desarrollo_activar'    71 /  71
```

No aportan información: `objective_id` ya es una columna. Y producen lecturas absurdas —
**30 bloques dicen a la vez `alta_intensidad` y `recuperacion`**, entre ellos series de Z6.
**Defecto: 197 asignaciones redundantes, 30 de ellas contradictorias en la cara.**

### D4. `aerobico_bajo` existe, no se usa, y sus 100 bloques están desnudos

`aerobico_bajo` tiene **0 usos**. Mientras tanto **Z1 y Z2 no tienen ni una sola etiqueta en
ninguna de las tres disciplinas** (100 bloques: carrera 20+20, ciclismo 10+20, natación 20+10).
La etiqueta que les corresponde está definida y sin estrenar. **Defecto por omisión.**

### D5. Los 200 bloques sin etiqueta no están repartidos al azar

| Disciplina | Zonas sin etiquetar | Bloques |
|---|---|---:|
| carrera | Z1, Z2 (todos) + parte de Z4, Z5, Z6, Z7 | 100 |
| ciclismo | Z1, Z2, Z3 (todos) | 40 |
| natación | Z1, Z2, Z3, Z4 (todos) | 60 |

Ciclismo y natación tienen la **base aeróbica entera sin etiquetar**, y natación además todo el
umbral (Z4). El etiquetador se quedó a medias por zonas, no por bloques sueltos.

---

## 3. VARIACIÓN — otra forma de etiquetar, igualmente válida

Esto **no** lo toco: es criterio, no error.

- **`enfoque` es casi función de la zona** (Z3/Z4 → `resistencia_especifica`, Z8 →
  `velocidad_maxima`). Es derivable, pero no es falso: una etiqueta redundante sigue siendo
  correcta, y sirve para filtrar sin conocer el modelo de zonas.
- **`fuerza_resistencia` acompaña a `cuesta` en los 30 casos** (30/30). Redundante con el
  contexto, pero cierto: la cuesta *es* fuerza-resistencia. Es la única división de `enfoque`
  que no sale de la zona (Z6 se parte en 53 `capacidad_lactato` vs 30 `fuerza_resistencia`), o
  sea la que más información aporta de las cuatro.
- **`piscina` en los 102 bloques de natación.** Trivialmente cierta y derivable de
  `discipline_id`. Redundante, no incorrecta — y si algún día hay aguas abiertas, deja de serlo.
- **`brick` (0 usos)** no es huérfana por error: no hay bloques multideporte en el catálogo. La
  categoría está reservada, correctamente vacía.
- **`long` (0 usos)** es discutible: existen las familias *Carrera largo*, *Ciclismo largo* y
  *Natación largo continuo* (30 bloques) que la merecerían. Pero «largo» ya vive en el nombre
  de familia y en `objective_id = desarrollo_progresion`. **Lo dejo como variación, no defecto:
  es decisión suya si quiere la etiqueta o le basta el nombre.**
- **`drill_tecnica` en 6 bloques de natación** cuya notación no menciona técnica. No lo llamo
  defecto sin verlos: puede venir del material o del estilo en `structure`, que no he abierto.

---

## 4. Duplicados semánticos

No hay dos etiquetas para exactamente lo mismo **dentro de una dimensión**. Los solapamientos
son *entre* dimensiones:

| Solapamiento | Veredicto |
|---|---|
| `alta_intensidad` (fisio) ↔ `capacidad_lactato` (enfoque) | Variación: una es el sistema, la otra la cualidad |
| `vo2max` (fisio) ↔ `capacidad_lactato` (enfoque) | Variación, misma lógica |
| `cuesta` (contexto) ↔ `fuerza_resistencia` (enfoque) | Variación: correlación 30/30, pero causal |
| `mantenimiento` / `recuperacion` (fisio) ↔ `objective_id` | **Defecto (D3)**: no es solape, es copia |

---

## 5. Resumen

| | Bloques afectados |
|---|---:|
| **Defectos** | |
| D1 · `continuo` invertido | 11 mal puestos + 104 sin poner |
| D2 · `cuesta` + `llano` sobre notación «en llano» | 10 |
| D3 · `fisiologico` copiando el objetivo | 197 (30 contradictorias) |
| D4 · `aerobico_bajo` sin usar, Z1/Z2 desnudas | 100 |
| D5 · sin ninguna etiqueta | 200 |
| **Variación (no tocar)** | |
| `enfoque` derivable de la zona | 145 |
| `piscina` derivable de la disciplina | 102 |
| `brick`, `long` sin usos | 0 |

**Recomendación de orden:** D2 (10 bloques, arreglo trivial y evidente) → D1 (invertir la regla
de `continuo` y pasarla por los 104) → D4 (etiquetar Z1/Z2 con `aerobico_bajo`) → D3 (decisión
de diseño: o se borra el espejo del objetivo, o se acepta como atajo de filtrado; **esto es
doctrina, lo decide él**) → D5.

Ninguna de estas correcciones se ha aplicado. Todo está en
`supabase/migrations/PROPUESTA_NO_APLICADA_titulos_por_familia.sql` (títulos) — las etiquetas
esperan a que él diga qué hacer con D3, porque de eso depende si se borran 197 asignaciones o no.
