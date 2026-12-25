# Chạy bên trong WSL. Tìm Claude Code rồi chạy nó với tham số Nah Center đưa sang.
mapfile -d '' -t args < <(printf %s "$NAH_ARGS" | base64 -d)
unset NAH_ARGS NAH_SH
find_all() {
  type -aP claude 2>/dev/null
  ls -d "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" 2>/dev/null
  # extension Claude Code trong VS Code (WSL) mang sẵn một bản
  find "$HOME"/.vscode-server*/extensions/anthropic.claude-code-* -maxdepth 4 -type f -name claude -perm -u+x 2>/dev/null
}
best() {
  local p v
  # bỏ bản của Windows lọt vào qua PATH (/mnt/c/...)
  find_all | grep -v '^/mnt/' | sort -u | while IFS= read -r p; do
    v=$(timeout 15 "$p" --version 2>/dev/null </dev/null | grep -oE '^[0-9]+\.[0-9]+\.[0-9]+' | head -1)
    [ -n "$v" ] && printf '%s\t%s\n' "$v" "$p"
  done | sort -V | tail -1
}
login_path() {     # nvm, volta... chỉ thêm PATH trong shell tương tác
  local P
  P=$("${SHELL:-bash}" -ic 'printf "\n__P__%s\n" "$PATH"' 2>/dev/null </dev/null | sed -n 's/^__P__//p' | tail -1)
  [ -n "$P" ] && export PATH="$P"
}
if [ "${args[0]}" = "--nah-probe" ]; then
  b=$(best); [ -z "$b" ] && login_path && b=$(best)
  printf '\n__NAH__%s\t%s\t%s\n' "$HOME" "${b#*$'\t'}" "${b%%$'\t'*}"
  exit 0
fi
bin=$NAH_BIN; unset NAH_BIN
if [ ! -x "$bin" ] || head -c 60 "$bin" | grep -aq '^#!.*node'; then login_path; fi
if [ ! -x "$bin" ]; then b=$(best); bin=${b#*$'\t'}; fi
[ -x "$bin" ] || { echo "Không tìm thấy Claude Code trong WSL." >&2; exit 127; }
exec "$bin" "${args[@]}"
