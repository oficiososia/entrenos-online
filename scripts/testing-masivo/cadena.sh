#!/bin/bash
# Cadena SERIE (una sola identidad: el refresh-token rota y no admite dos procesos a la vez).
# Uso: bash cadena.sh "<nav1> <nav2>" <sesion.json>
cd "$(dirname "$0")"
S=${2:-out/sesion-viva-gonzalo.json}
for N in $1; do
  for P in p4-despistado p5-multitarea p1-impaciente p2-metro; do
    node $P.mjs $N $S > out/${P%%-*}-$N.log 2>&1
  done
done
echo CADENA-FIN > out/cadena.fin
