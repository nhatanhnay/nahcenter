# Nah Center

[Tiếng Việt](README.vi.md)

One window for the Claude Code sessions and terminals of all your projects, on Windows and inside WSL.

![Four projects in the left column, one session open](docs/main.png)

> **Unofficial project.** Nah Center is not made, endorsed or supported by Anthropic. It runs Claude Code, unmodified, through the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), and you use your own account or API key.
>
> **The interface is in Vietnamese only for now.** An English interface is a welcome contribution.

## What it does

- **Many projects, one pane.** Projects sit in the left column with a ring that shows which one is running, finished or waiting for you. Only one session or terminal is on screen at a time.
- **Windows and WSL side by side.** A WSL project runs Claude Code inside WSL, with the sign-in, settings, CLAUDE.md and history that live there.
- **Activity panel.** RAM and CPU of the session, a map of its agents (what each one is doing, for how long, and what its commands use) and the files Claude made. Stop a single agent without stopping the rest.
- **Machine at a glance.** CPU, disk and GPU charts (GPU needs an NVIDIA driver), the app's RAM, and RAM, swap and `/tmp` of WSL while a WSL project is running.
- **Model, effort and Ultracode** next to the prompt box, changeable while Claude is working.
- **Click to preview.** File paths, images, video, PDF, HTML and Markdown that Claude mentions open in a tab beside the conversation. Colour codes get a swatch.
- **Picks up after a usage limit.** If a session stops halfway because the limit ran out, it continues by itself when the limit resets.
- **Remote Control** on for every session, so you can follow along from claude.ai/code or the Claude app.
- Also: rewind, permission modes, session history (including sessions started in VS Code), Windows notifications, an editor for instruction files (with a button that has Claude write CLAUDE.md for you), web tabs, RAM per project.

![The activity panel: RAM, CPU, three agents running, and the files Claude made](docs/agents.png)

## Requirements

- Windows 10 (1809 or later) or Windows 11. macOS and Linux desktops are not supported yet.
- [Node.js](https://nodejs.org) 22.12 or later (check with `node -v`)
- [Git](https://git-scm.com/downloads/win)
- One of: a Claude plan that includes Claude Code, or an API key from the [Claude Console](https://platform.claude.com)
- For WSL projects: WSL with Claude Code installed in it

## Install

In PowerShell:

```powershell
git clone https://github.com/nhatanhnay/nahcenter
cd nahcenter
npm install
npm link
```

`npm install` downloads a few hundred MB, because it brings its own copy of Claude Code for Windows projects. The first `nah` also downloads Electron, so give it a minute.

Then:

```powershell
nah
```

Any terminal works for this command. After the first run you can also open the app from the Start Menu (**Nah Center**) or pin it to the taskbar, with no terminal at all.

## Sign in

Nah Center has no sign-in of its own. It uses whatever Claude Code is already signed in with, so **if you already use `claude` or the VS Code extension on this machine, there is nothing to do.**

Windows and WSL keep separate sign-ins. Sign in once in each place where you have projects.

### Windows projects

1. Open a Windows project in Nah Center (**Thêm project** adds a folder).
2. Click **Cài đặt** (Settings, bottom left), then **Đổi tài khoản…** (Change account).
3. A terminal tab opens with Claude Code's own `auth login` command already typed. Press Enter.
4. Finish in the browser. If the terminal asks for a code, paste the one from the browser.
5. Nah Center notices the new sign-in within a few seconds and shows your email in **Cài đặt**.

If you have Claude Code installed on Windows, running `claude auth login` in any terminal does the same thing.

### WSL projects

1. Install Claude Code in WSL if it is not there yet:

   ```bash
   curl -fsSL https://claude.ai/install.sh | bash
   ```

   The copy that comes with the Claude Code extension for VS Code works too.
2. Sign in there:

   ```bash
   claude auth login
   ```

   Or open a WSL project in Nah Center and use **Cài đặt** → **Đổi tài khoản…** as above.

### With an API key

Put the key in Claude Code's settings file. On Windows that is `%USERPROFILE%\.claude\settings.json`, in WSL it is `~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_API_KEY": "sk-ant-..."
  }
}
```

If the file already has content, add the `env` part to it. **Cài đặt** then shows "Đang dùng API key". This file is plain text, so keep it out of any repo. Remote Control and the usage bars need a Claude account and stay off with an API key.

### Changing accounts

Use **Cài đặt** → **Đổi tài khoản…** again. Open sessions reconnect with the new account and keep their conversation. The browser signs in with whichever account it is currently on, so switch accounts at claude.ai first. The change also applies to `claude` and the VS Code extension in the same place, because they share the sign-in.

## Accounts and Anthropic's terms

- Your password and tokens never pass through Nah Center. Claude Code does the signing in, in its own terminal and your browser, and keeps the credentials itself.
- Use your own account or key, one per person. Your use falls under Anthropic's terms, not under this project's licence.
- Anthropic's [legal page](https://code.claude.com/docs/en/legal-and-compliance) asks developers who build products on the Agent SDK to use API keys. If you want to build a product or service from this code, read that page first. If you are unsure about using a subscription with Nah Center, use an API key.

## Using it

```
nah                 open the window
nah .               add the current folder to the open window
nah ../web ../api   add several folders at once
nah --ram           compare the RAM used by VS Code and Nah Center
```

For a chat that has nothing to do with a project, pick **Chat thường, không cần project** in the same menu as **Thêm project**. It runs in a `nah-chat` folder in your home folder.

To use `nah .` from inside WSL, open WSL in the nahcenter folder (`/mnt/c/...`) and run this once:

```bash
mkdir -p ~/.local/bin && ln -sf "$PWD/bin/nah-wsl.sh" ~/.local/bin/nah
```

New sessions start in Auto mode, as in Claude Code, where another model reviews most steps for you. If you would rather approve each step, choose **Hỏi trước** (Ask first) under "Phiên mới bắt đầu ở chế độ" in **Cài đặt**.

| Key | Action |
|---|---|
| Ctrl+1 … Ctrl+9 | Go to a project by number |
| Ctrl+Shift+J | Go to the next project that needs you |
| Ctrl+Tab | Next tab in the project |
| Ctrl+Shift+T / W | New tab / close tab |
| Ctrl+Shift+H | Past Claude sessions, searchable by name |
| Ctrl+Shift+E | Instruction files |
| Ctrl+Shift+A | Activity panel |
| Ctrl+Shift+O | Add a project |
| Ctrl+Shift+B | Collapse the left column |
| Shift+Tab | Change permission mode |
| Enter / Shift+Enter | Send / new line |
| Esc | Stop Claude |
| Ctrl+wheel | Text size |

Rings in the left column: solid yellow needs you, spinning blue is running, green has finished and is unread, grey has nothing new.

## Updates

The app checks this repo when it starts and every 30 minutes. When `main` has a new commit, it downloads it and shows a button at the bottom left. The update is applied when you click that button or the next time you open the app. If an update needs new packages, it asks first. Closing the app also stops Claude Code, so if a session is still working when you click, you can choose to wait: the app updates by itself once every session has finished.

This means that you run whatever is on `main`. To decide for yourself, turn off **Tự cập nhật từ GitHub** in **Cài đặt**, and update with `git pull` when you want to. If you have changed files in the folder, the app does not overwrite them.

## What leaves your machine

- Claude Code sends your conversations to Anthropic, as it does everywhere else.
- Remote Control is on by default. While it is on, session content is also stored on Anthropic's servers to sync between devices. Turn it off per session or for good in **Cài đặt**.
- Nah Center itself contacts only GitHub, for updates, plus whatever pages you open in its web tabs. It has no analytics and no server.

## Troubleshooting

| Problem | Try |
|---|---|
| `nah` is not recognized | Open a new terminal. If it still fails, run `npm link` again in the nahcenter folder. |
| "running scripts is disabled on this system" | PowerShell is blocking npm's scripts. Type `nah.cmd` (and `npm.cmd`) instead, or allow scripts for your user with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| npm 12 says install scripts for `node-pty` were blocked | Safe to ignore on Windows. The files it needs come prebuilt. |
| "chưa đăng nhập" (not signed in) in a session | Sign in for the place that project lives in, Windows or WSL, then send your message again. |
| WSL project cannot find Claude Code | Install it inside WSL with the command above, then open a new session. |
| Remote Control icon is yellow | It could not connect, or the session uses an API key. The rest of the session still works. |

To remove Nah Center: close it, run `npm rm -g nahcenter`, then delete the nahcenter folder, `%APPDATA%\nahcenter` and the "Nah Center" shortcut in the Start Menu. Your Claude Code sessions and settings are kept in `.claude` and are not touched.

## Status

A personal project, built for one person's daily work and shared as it is. Automated checks run on Linux with a simulated WSL, so problems on real Windows machines are possible. If something breaks, open an issue with what you did, your Windows version and the output of `node -v`. Please remove any project names or keys from screenshots first.

Pull requests are welcome. The code is plain JavaScript without a build step: `src/main.js` is the Electron main process, `src/claude.js` talks to the Agent SDK, `src/wsl.js` handles WSL, and the other files in `src/` are the interface.

## Licence

[MIT](LICENSE). It covers the code in this repo. Claude Code and the Claude Agent SDK are installed from npm and stay under Anthropic's own terms.
