#!/bin/sh
# Để gõ được "nah ." ngay trong WSL. Cài một lần, đứng ở folder nahcenter:
#   mkdir -p ~/.local/bin && ln -sf "$PWD/bin/nah-wsl.sh" ~/.local/bin/nah
app=$(dirname "$(dirname "$(readlink -f "$0")")")
exe="$app/node_modules/electron/dist/Nah Center.exe"
[ -f "$exe" ] || exe="$app/node_modules/electron/dist/electron.exe"
[ -f "$exe" ] || exe="$app/../../Nah Center.exe"      # bản cài bằng file cài đặt
[ -f "$exe" ] || { echo "Chưa cài xong Nah Center. Mở PowerShell ở folder nahcenter, chạy: npm install rồi npm start" >&2; exit 1; }
start=$PWD; n=$#
while [ "$n" -gt 0 ]; do
  d=$(cd "$start" && cd "$1" 2>/dev/null && pwd) || { echo "Không tìm thấy folder: $1" >&2; exit 1; }
  set -- "$@" "--folder=$(wslpath -w "$d")"; shift; n=$((n-1))
done
win=$(wslpath -w "$app")
cd "$app" && nohup "$exe" "$win" "$@" >/dev/null 2>&1 &
