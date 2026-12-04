#!/bin/sh
# Mata lo que escuche en los puertos de la bateria (3401 Nexo, 3402 mock).
for p in 3401 3402 3403 3404; do
  for pid in $(netstat -ano | grep "LISTENING" | grep ":$p " | awk '{print $5}' | sort -u); do
    MSYS_NO_PATHCONV=1 taskkill /PID $pid /T /F >/dev/null 2>&1 && echo "mate $pid ($p)"
  done
done
