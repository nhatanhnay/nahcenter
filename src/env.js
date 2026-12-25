// Terminal dùng để gõ nah và Claude Code để lại vài biến; giữ lại sẽ làm tiến trình con tưởng đang chạy bên trong chúng
module.exports = function cleanEnv() {
  const env = { ...process.env };
  for (const k of Object.keys(env)) if (/^(WARP_|ELECTRON_|NAH_HOST)|^(CLAUDECODE|CLAUDE_PID|TERM_PROGRAM_VERSION|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|CHILD_SESSION|SSE_PORT|EXECPATH))$/.test(k)) delete env[k];
  return env;
};
