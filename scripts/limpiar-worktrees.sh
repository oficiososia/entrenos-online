#!/usr/bin/env bash
# Limpia las carpetas de trabajo (git worktree) que dejan los agentes al
# terminar, en el repo que se le pase (por defecto, el actual).
#
#   bash scripts/limpiar-worktrees.sh [ruta-del-repo] [--seco] [--sin-espera]
#
# --sin-espera: no respeta lo tocado en las últimas 3 h (para las carpetas de
# MIS agentes recién juntadas; las de otras sesiones, sin esta opción).
#
# Solo quita una carpeta si su rama YA está juntada en la rama actual del repo
# y no tiene cambios sin commitear; las demás las enumera y no las toca.
#
# Por qué no basta `git worktree remove --force` (pasó el 23-ago-2026): las
# carpetas de los agentes llevan `node_modules` como ENLACE (junction de
# Windows) al del repo principal, y borrarlas sin quitar antes el enlace vació
# el `node_modules` principal. Aquí el enlace se quita con `rmdir` sin `/s`,
# que borra la junction y FALLA si fuera una carpeta real; y antes de cada
# borrado se comprueba que el `node_modules` principal sigue entero.
set -u

repo="${1:-.}"
seco=0
sin_espera=0
for a in "$@"; do [ "$a" = "--sin-espera" ] && sin_espera=1; done
[ "${2:-}" = "--seco" ] || [ "${1:-}" = "--seco" ] && seco=1
[ "${1:-}" = "--seco" ] && repo="."

cd "$repo" || exit 1
principal="$(git rev-parse --show-toplevel)"
cd "$principal" || exit 1
actual="$(git rev-parse --abbrev-ref HEAD)"
antes=$(ls node_modules 2>/dev/null | wc -l)
echo "Repo: $principal (rama $actual) · node_modules: $antes"

git worktree list --porcelain | awk '/^worktree /{wt=substr($0,10)} /^branch /{print wt "\t" substr($0,8)}' |
while IFS=$'\t' read -r wt ref; do
  rama="${ref#refs/heads/}"
  [ "$(cd "$wt" && pwd -W 2>/dev/null || echo "$wt")" = "$(pwd -W 2>/dev/null || pwd)" ] && continue
  [ "$wt" = "$principal" ] && continue
  if [ ! -d "$wt" ]; then echo "  · $rama: la carpeta ya no existe (se limpia con prune)"; continue; fi
  if [ "$(git -C "$wt" status --porcelain --untracked-files=no | wc -l)" != "0" ]; then
    echo "  · SE QUEDA $wt ($rama): tiene cambios sin commitear"; continue
  fi
  if ! git merge-base --is-ancestor "$rama" HEAD; then
    echo "  · SE QUEDA $wt ($rama): su trabajo no está juntado en $actual"; continue
  fi
  # Una sesión puede seguir viva en una carpeta ya juntada: si se ha tocado algo
  # en las últimas 3 horas, se respeta.
  if [ "$sin_espera" = 0 ] && [ -n "$(find "$wt" -maxdepth 3 -path "$wt/node_modules" -prune -o -path "$wt/.next" -prune -o -type f -mmin -180 -print -quit 2>/dev/null)" ]; then
    echo "  · SE QUEDA $wt ($rama): tocada en las últimas 3 horas"; continue
  fi
  if [ "$seco" = 1 ]; then echo "  · se quitaría $wt ($rama)"; continue; fi
  if [ -e "$wt/node_modules" ]; then
    # SIEMPRE se intenta primero `rmdir` SIN /s: si es un enlace, se va el
    # enlace y nada más; si es una carpeta real con contenido, falla sin tocar
    # nada (y entonces es una instalación propia, que se va con la carpeta).
    # NO decidir con `fsutil reparsepoint query` antes: el 29-oct esa consulta
    # falló con una junction, la tomó por carpeta real y `worktree remove`
    # borró 12 paquetes del node_modules principal a través del enlace.
    cmd //c rmdir "$(cygpath -w "$wt/node_modules")" >/dev/null 2>&1
    # Segundo seguro, independiente del primero: si sigue ahí y apunta al
    # principal (enlace, o el mismo directorio), NO se borra nada.
    if [ -L "$wt/node_modules" ] || [ "$wt/node_modules" -ef "$principal/node_modules" ]; then
      echo "  · SE QUEDA $wt: su node_modules apunta al principal y no se pudo soltar"; continue
    fi
  fi
  if [ "$(ls node_modules 2>/dev/null | wc -l)" != "$antes" ]; then
    echo "  ¡ALERTA! el node_modules principal ha cambiado: paro"; exit 1
  fi
  git worktree remove --force "$wt" && git branch -d "$rama" >/dev/null 2>&1
  echo "  · quitada $wt ($rama)"
done
git worktree prune
echo "node_modules al final: $(ls node_modules 2>/dev/null | wc -l)"
