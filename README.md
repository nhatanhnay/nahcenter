# Nah Center

[Tiếng Việt](README.vi.md)

One window for the Claude Code, ChatGPT and Gemini sessions and the terminals of all your projects, on Windows and inside WSL.

![Four projects in the left column, one session open](docs/main-en.png)

> **Unofficial project.** Nah Center is not made, endorsed or supported by Anthropic, OpenAI or Google. It runs Claude Code, unmodified, through the [Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk/overview), ChatGPT through OpenAI's own [Codex](https://github.com/openai/codex), and Gemini through Google's own [Antigravity CLI](https://antigravity.google/docs/cli/acp/), all unmodified. You use your own accounts or API keys.
>
> The interface comes in English and Vietnamese. It follows your Windows language and can be changed in **Settings**.

## What it does

- **Many projects, one pane.** Projects sit in the left column with a ring that shows which one is running, finished or waiting for you. Only one session or terminal is on screen at a time.
- **ChatGPT and Gemini next to Claude.** Click **+** and pick one for a new tab. They run on the ChatGPT and Google AI plans you already have, in the same chat view, with the same history, permission prompts, activity panel and usage bars.
- **Claude can hand work to ChatGPT and Gemini.** It follows them like its own agents, reads the answer and carries on.
- **Windows and WSL side by side.** A WSL project runs Claude Code inside WSL, with the sign-in, settings, CLAUDE.md and history that live there.
- **Activity panel.** RAM and CPU of the session, a map of its agents (what each one is doing, for how long, and what its commands use) and the files Claude made. Stop a single agent without stopping the rest.
- **Machine at a glance.** CPU, disk and GPU charts (GPU needs an NVIDIA driver), the app's RAM, and RAM, swap and `/tmp` of WSL while a WSL project is running.
- **Model, effort and Ultracode** next to the prompt box, changeable while Claude is working.
- **Click to preview.** File paths, images, video, PDF, HTML and Markdown that Claude mentions open in a tab beside the conversation. Zoom into pictures, and copy the image, the text or the file itself. Colour codes get a swatch.
- **Edit Markdown in place.** Click any text on the page, table cells included, and type.
- **Picks up after a usage limit.** If a session stops halfway because the limit ran out, it continues by itself when the limit resets.
- **Keeps working when you close it.** Sessions run in a small background process, so closing the app, updating it, or a crash doesn't stop Claude halfway. Open the app again and you are back where it is.
- **View on your phone.** Scan one QR code and your phone shows which projects are running, need you or just finished, and can notify you. Open a session to read it and see its output, and answer or approve from the phone if you turn that on.
- **Free up RAM** of a project you are done with and keep all its tabs.
- **Search your history** by session name or by what was said, and jump straight to that message.
- **Remote Control** on for every session, so you can follow along from claude.ai/code or the Claude app.
- Also: rewind, permission modes, session history (including sessions started in VS Code), Windows notifications, an editor for instruction files (with a button that has Claude write CLAUDE.md for you), web tabs, RAM per project.

![The activity panel: RAM, CPU, three agents running, and the files Claude made](docs/agents-en.png)

![Claude has handed the tests to Gemini, which runs as a GEM card in the agent map](docs/handoff-en.png)

## Requirements

- Windows 10 (1809 or later) or Windows 11. macOS and Linux desktops are not supported yet.
- One of: a Claude plan that includes Claude Code, or an API key from the [Claude Console](https://platform.claude.com)
- For WSL projects: WSL with Claude Code installed in it
- For ChatGPT sessions: a ChatGPT plan that includes Codex, such as Plus
- For Gemini sessions: a Google account that Antigravity accepts, for example one with Google AI Pro

## Install

1. Download **[Nah-Center-Setup.exe](https://github.com/nhatanhnay/nahcenter/releases/latest/download/Nah-Center-Setup.exe)** and run it. It needs no admin rights, no Git and no Node.js.
2. While installing, it downloads Claude Code from npm, where Anthropic publishes it. That is a few hundred MB, so give it a few minutes.
3. The app opens when it is done, and is in the Start Menu from then on.

The file isn't code-signed yet, so Windows SmartScreen may show a warning: choose **More info**, then **Run anyway**. If you would rather not, use the source install below.

Nah Center updates itself from this repository. To remove it, use Windows **Settings** → **Apps**.

### From source

You need [Node.js](https://nodejs.org) 22.12 or later and [Git](https://git-scm.com/downloads/win). In PowerShell:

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

1. Open a Windows project in Nah Center (**Add project** adds a folder).
2. Click **Settings** at the bottom left, then **Switch account…**
3. A terminal tab opens with Claude Code's own `auth login` command already typed. Press Enter.
4. Finish in the browser. If the terminal asks for a code, paste the one from the browser.
5. Nah Center notices the new sign-in within a few seconds and shows your email in **Settings**.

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

   Or open a WSL project in Nah Center and use **Settings** → **Switch account…** as above.

### With an API key

Put the key in Claude Code's settings file. On Windows that is `%USERPROFILE%\.claude\settings.json`, in WSL it is `~/.claude/settings.json`:

```json
{
  "env": {
    "ANTHROPIC_API_KEY": "sk-ant-..."
  }
}
```

If the file already has content, add the `env` part to it. **Settings** then shows "Using an API key". This file is plain text, so keep it out of any repo. Remote Control and the usage bars need a Claude account and stay off with an API key.

### ChatGPT

1. Click **+** in a project and choose **Open a ChatGPT session**.
2. The first time, the tab offers to download Codex: about 165 MB, or 500 MB once unpacked. It comes from npm, where OpenAI publishes it. Windows and each WSL distro get their own copy.
3. Click **Sign in to ChatGPT** and finish in your browser.

**If Codex is already signed in on this machine, the app uses that account**, even when your browser is on a different one. Check the email and plan on the ChatGPT line in **Settings**, and use **Change ChatGPT account…** if it is the wrong one. OpenAI decides the model list per account, so look there first when a model is missing.

If the browser can't get back to the app, choose **Use a code instead**. ChatGPT accounts also have one sign-in for Windows and one for each WSL distro.

### Gemini

1. Click **+** in a project and choose **Open a Gemini session**.
2. If the machine has no Antigravity CLI yet, the tab offers to download it. It comes from Google's own release storage, is checked against Google's checksum, and goes where Google's installer puts it, so `agy` in a terminal is the same program. Windows and each WSL distro get their own copy.
3. Click **Sign in to Google** and finish in your browser. In WSL, copy the code from the last page into the tab.

If `agy` is already signed in there, the app uses that account too. Check or change it on the Gemini line in **Settings**.

With a personal account, Google may use what you send to improve its models by default. To turn that off, run `agy` in a terminal, type `/config` and switch off **Enable Telemetry**.

### Changing accounts

In **Settings**, Claude, ChatGPT and Gemini each have a line with the email, the plan and their own button to change it. Open sessions reconnect with the new account and keep their conversation. The browser signs in with whichever account it is currently on, so switch accounts on that company's website first. The change also applies to `claude`, `codex`, `agy` and the VS Code extension in the same place, because they share the sign-in.

## Accounts and Anthropic's terms

- Your password and tokens never pass through Nah Center. Claude Code does the signing in, in its own terminal and your browser, and keeps the credentials itself.
- Use your own account or key, one per person. Your use falls under Anthropic's terms, not under this project's licence.
- The same goes for ChatGPT: Codex does the signing in and keeps the credentials, in `.codex` in your home folder, and your use falls under OpenAI's terms.
- And for Gemini: `agy` does the signing in and keeps the credentials. Section 6 of [Google's Antigravity terms](https://antigravity.google/terms) allows another interface to run the unmodified program through ACP, which is what Nah Center does, and forbids other software from using its sign-in tokens, which Nah Center never reads.
- Anthropic's [legal page](https://code.claude.com/docs/en/legal-and-compliance) asks developers who build products on the Agent SDK to use API keys. If you want to build a product or service from this code, read that page first. If you are unsure about using a subscription with Nah Center, use an API key.

## Using it

```
nah                 open the window
nah .               add the current folder to the open window
nah ../web ../api   add several folders at once
nah --ram           compare the RAM used by VS Code and Nah Center
```

For a chat that has nothing to do with a project, pick **Plain chat, no project** in the same menu as **Add project**. It runs in a `nah-chat` folder in your home folder.

To use `nah .` from inside WSL, open WSL in the nahcenter folder (`/mnt/c/...`) and run this once:

```bash
mkdir -p ~/.local/bin && ln -sf "$PWD/bin/nah-wsl.sh" ~/.local/bin/nah
```

**Let Claude hand work to ChatGPT or Gemini.** Ask for it in a Claude session, for example "have ChatGPT write the tests for this file" or "ask that Gemini session to review your change". Claude opens a tab for it next to its own, or writes to one that is already there, then gets the answer and carries on. It can also hand out several tasks and get the answers later. Each session it hands work to is a card in the agent map of the Claude session, with what it is doing, for how long, its model and its RAM. Click the name to open its tab, or the square to stop only that task. The other side works in the same folder but does not see your conversation with Claude, only what Claude writes to it. It never gets more permission than Claude has at that moment or than its own tab allows, and it asks you in its own tab. Stopping Claude while it waits stops that task too. Claude only has this once Codex or Antigravity CLI is on the machine.

ChatGPT and Gemini sessions have no Remote Control or Ultracode, those are Claude features. Rewinding one goes back in the conversation but not in the code, because Codex and Antigravity CLI keep no old copies of files. ChatGPT reads AGENTS.md, or CLAUDE.md if there is no AGENTS.md. Gemini reads GEMINI.md and AGENTS.md. Auto mode in a Gemini session needs the sandbox of your operating system; where that is missing, the session asks first instead. According to Google, on Windows that means Windows 11 24H2 or later and a personal account. In a project inside the Windows temp folder, Gemini edits files without asking, even in Ask first mode; anywhere else it asks.

### Files

![Editing a table cell of a Markdown file on the page](docs/edit-en.png)

Click a file path in the conversation, or a file under **Output**, to open it in a tab on the right. `file.py:120` opens at line 120. Ctrl+click opens it in VS Code, and the two-way arrow fills the window.

- **Pictures:** hold Ctrl and turn the wheel to zoom at the pointer. Drag to move around a picture that is larger than the pane, and click it or press Ctrl+`0` to fit it again.
- **Copying:** use the copy button or Ctrl+C. Pictures are copied as images, text files as text, and PDF or video as the file itself, ready to paste into a folder or a chat. Right-click for the other ways, including the path.
- **Editing Markdown:** click any text, table cells and code blocks included, and type. It saves by itself and replaces only the part you changed. If Claude edits another part of the file at the same time, both changes are kept. If Claude edits the same part, your text is not written over it and is put on the clipboard. A few passages with unusual Markdown can't be edited on the page, and the app then points you to VS Code.

| Key while editing Markdown | Action |
|---|---|
| Enter | New paragraph or list item; in a table, the cell below |
| Shift+Enter | Line break in the same paragraph |
| Tab / Shift+Tab | Next / previous cell; Tab in the last cell adds a row |
| Ctrl+B / Ctrl+I | Bold / italic |
| Ctrl+Z / Ctrl+Y | Undo / redo, also after saving |
| Esc | Stop editing |

Right-click a table to add or delete a row. Click a checkbox in a task list to tick it.

### Permissions and keys

New sessions start in Auto mode, as in Claude Code, where another model reviews most steps for you. If you would rather approve each step, choose **Ask first** under "New sessions start in" in **Settings**.

| Key | Action |
|---|---|
| Ctrl+1 … Ctrl+9 | Go to a project by number |
| Ctrl+Shift+J | Go to the next project that needs you |
| Ctrl+Tab | Next tab in the project |
| Ctrl+Shift+T / W | New tab / close tab |
| Ctrl+Shift+H | Past sessions, searchable by name and content |
| Ctrl+Shift+E | Instruction files |
| Ctrl+Shift+A | Activity panel |
| Ctrl+Shift+O | Add a project |
| Ctrl+Shift+B | Collapse the left column |
| Shift+Tab | Change permission mode |
| Enter / Shift+Enter | Send / new line |
| Ctrl+wheel | Text size, or zoom when the pointer is on a picture |

Rings in the left column: solid yellow needs you, spinning blue is running, green has finished and is unread, grey has nothing new.

## Free up RAM

Done with a project for the day? Hover over it on the left and click the moon, or use **⋯** → **Free up RAM**. Nah Center stops that project's Claude Code, terminals and web pages, but keeps every tab.

- Click the project or a tab to open it again. The conversation is read back from history, and only the tab you open uses RAM.
- Text you haven't sent stays in the box.
- A session that is still working is left to finish, then freed.
- If you have used a terminal, or a session left a command running in the background, it asks before stopping them. You can choose to leave those alone.
- A terminal opens with a new shell. Scroll up to read the old text.
- Remote Control for those sessions is off until you open them again.

## Closing the app while Claude works

Claude, ChatGPT and Gemini sessions run in a separate background process. If you close the app while one is busy, it asks whether to keep running, stop everything, or stay. If you keep it running, the work carries on, and opening Nah Center again reconnects you to the same point, including any question waiting for an answer. A crash or an update doesn't interrupt sessions either. When all the work is done, the background process exits by itself.

- Idle sessions close with the app, and so do terminals.
- While the app is closed there is no Windows notification when Claude finishes. You see the result when you open the app. A paired phone still gets notified, see [View on your phone](#view-on-your-phone).
- To turn this off, use **Keep unfinished sessions running after closing** in **Settings**.

## View on your phone

The **View on your phone** button at the bottom left lets a phone or another laptop see every project in Nah Center: what is running and for how long, what needs you and what just finished. The page is called Nah Satellite. Tap a session to read its conversation, see the result of each command and open the files it made. It is off by default.

There are two ways to connect, chosen in the panel:

- **Tailscale:** no server needed. Install a free app on the computer and the phone.
- **My VPS:** if you have a VPS, install [Nah Link](https://github.com/nhatanhnay/nahlink) on it with one command. The phone needs nothing installed, and a domain is optional.

### With Tailscale

1. Install [Tailscale](https://tailscale.com/download) on this computer and on the phone, and sign in to both with the same account. It is a private network between your own machines. Its Personal plan is free, for non-commercial use only.
2. Click **View on your phone**, then **Turn on remote view**. The first time, Tailscale may give you a page where you agree to turn on HTTPS. Your computer's Tailscale name then appears in the public certificate log, so don't put anything private in that name.
3. Turn on Tailscale on the phone and scan the QR code. It works once, for 5 minutes.

### With a VPS

1. On the VPS, run the command from the [Nah Link page](https://github.com/nhatanhnay/nahlink). At the end it prints a connection code that belongs to that VPS.
2. Click **View on your phone**, **Turn on remote view**, choose **My VPS** and paste the code.
3. Scan the QR code with your phone.

This computer calls out to the VPS, so no port opens at home. Messages through the VPS are encrypted with a key that only the phone and this computer have. The web page itself comes from the VPS, so use only a VPS of your own.

### On the phone

On Android, choose **Install app** in Chrome's menu to get an icon like any other app. On iPhone, open the address from the panel in Safari, add it to the Home Screen first, open it from there and type the code from the panel, because Home Screen apps don't share sign-ins with Safari.

Tap **Notifications** on the phone to hear when a project has needed you for more than 15 seconds, or when a run of a minute or longer finishes. Each kind can be turned on or off per device.

**Output** in a session lists the files it created, edited, sent you, or mentioned inside the project folder (hidden files and key files are left out). Pictures, video, audio, Markdown and text open on the phone, and any file can be saved to it. PDFs open only in browsers that can show them. The limit is 25 MB through a VPS and 100 MB through Tailscale. An HTML file runs in an isolated frame without network access, so parts that load from the internet or from other files are missing.

- If you close the app and keep sessions running, the phone still sees them and still gets notified. When all the work is done, the background process stays another 30 minutes so you can see the result, then exits. Terminals show only while the app is open.
- If the computer is off or asleep, or Nah Center is closed with nothing running, the phone says that the connection is lost.
- Remove a device in the same panel, or turn off its switch, and it takes effect at once.

### Answer and approve from the phone

This is off for every device until you turn on **Let it answer and approve** next to that device in the panel on your computer. The phone can then send a message to a Claude, ChatGPT or Gemini session, answer its questions, and allow or refuse one request at a time.

- The phone shows the whole command or change before the buttons. A request too long to show in full can only be approved on the computer.
- There is no "don't ask again" on the phone, and approving a plan there still asks before each file edit.
- Each approval belongs to one request, so a late or repeated tap does nothing.
- It can't type in terminals, start new sessions, change settings or run commands that start with `/`.
- If the session has stopped because you closed the app, a message starts it again with its own model and permission mode. A session in a mode that doesn't ask will act on your message without asking.
- The panel lists what was last done from a phone.

Anyone who holds that unlocked phone can then make sessions run commands on your computer. With a VPS, so can anyone who takes over the VPS, because they could change the web page your phone opens. Tailscale doesn't have that second risk, since the page comes straight from your computer.

## Updates

The app checks this repo when it starts and every 30 minutes. When `main` has a new commit, it downloads it and shows a button at the bottom left. The update is applied when you click that button or the next time you open the app.

After an update, the sessions you had open come back one after another, in the same project and tab order, with any text you were typing. If less than 1 GB of RAM is free, it stops there and the rest open when you click their tab. A terminal can't keep a running command, so it starts fresh in the same folder.

Running sessions keep going in the background while the app reopens, still on the previous version. Once nothing is running, the background process switches to the new version, and that is when your phone gets the new page. If you don't want to wait, open **View on your phone** and click **Switch now**: sessions stop briefly and then continue. If an update needs new packages, running sessions also have to stop, so the app asks first: wait until they finish and update then, or update now.

This means that you run whatever is on `main`. To decide for yourself, turn off **Update automatically from GitHub** in **Settings**. With a source install you can then use `git pull` when you want to. If you have changed files in the folder, the app does not overwrite them.

## What leaves your machine

- Claude Code sends your conversations to Anthropic, as it does everywhere else. ChatGPT sessions go to OpenAI through Codex and Gemini sessions go to Google through Antigravity CLI, and so does anything Claude hands to them.
- Remote Control is on by default. While it is on, session content is also stored on Anthropic's servers to sync between devices. Turn it off per session or for good in **Settings**.
- View on your phone is off by default. When it is on, each device has to be paired with a code first. With Tailscale, Nah Center listens only on the computer itself (127.0.0.1) and Tailscale lets your devices in. With a VPS, Nah Center calls out to your Nah Link; the VPS sees IP addresses, connection times and message sizes but can't read the content, unless someone takes over the VPS and changes the web page on it. A device sees project names, session and tab names, status and times. The conversation, command results and output files are sent only when you open them on a paired device, and Nah Link stores none of it. Someone who takes over the VPS and changes that page could read whatever you open from then on, and act in your sessions if you let the device answer and approve. If you turn on notifications on a device, the project name and status pass through the push service of your browser's maker (Google, Apple, Mozilla or Microsoft), encrypted so that it can't read them.
- Apart from those two, Nah Center contacts only GitHub, for updates, npm, to download libraries and Codex, and Google's release storage, to download Antigravity CLI if you use Gemini, plus whatever pages you open in its web tabs. It has no analytics and no server.

## Troubleshooting

| Problem | Try |
|---|---|
| `nah` is not recognized | Open a new terminal. If it still fails, run `npm link` again in the nahcenter folder. |
| "running scripts is disabled on this system" | PowerShell is blocking npm's scripts. Type `nah.cmd` (and `npm.cmd`) instead, or allow scripts for your user with `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| npm 12 says install scripts for `node-pty` were blocked | Safe to ignore on Windows. The files it needs come prebuilt. |
| A session says it isn't signed in | Sign in for the place that project lives in, Windows or WSL, then send your message again. |
| A ChatGPT session is missing models, for example it only offers Luna | Check the email and plan on the ChatGPT line in **Settings**. Often Codex was already signed in with another account. |
| WSL project cannot find Claude Code | Install it inside WSL with the command above, then open a new session. |
| Remote Control icon is yellow | It could not connect, or the session uses an API key. The rest of the session still works. |

To remove Nah Center: if you used the installer, go to Windows **Settings** → **Apps**. For a source install, close it, run `npm rm -g nahcenter`, then delete the nahcenter folder, `%APPDATA%\nahcenter`, `%LOCALAPPDATA%\nahcenter` and the "Nah Center" shortcut in the Start Menu. Your Claude Code sessions and settings are kept in `.claude` and are not touched.

## Status

A personal project, built for one person's daily work and shared as it is. Most checks run on Linux with a simulated WSL, and each installer is tried on a real Windows machine before release, but without WSL or a GPU. ChatGPT and Gemini sessions are tried there with the real Codex and Antigravity CLI, but with a stand-in for the model. The phone view has so far been tried with a simulated Tailscale and VPS. Problems are still possible. If something breaks, open an issue with what you did, your Windows version and the output of `node -v`. Please remove any project names or keys from screenshots first.

Pull requests are welcome. The code is plain JavaScript without a build step: `src/main.js` is the Electron main process, `src/engine.js` talks to the Agent SDK, `src/codex.js` to Codex and `src/agy.js` to Antigravity CLI, all usually in the background process (`src/host.js`), `src/wsl.js` handles WSL, `src/satellite/` is the phone view, and the other files in `src/` are the interface.

## Licence

[MIT](LICENSE). It covers the code in this repo. Claude Code and the Claude Agent SDK are installed from npm and stay under Anthropic's own terms. Codex is downloaded from npm the first time you use ChatGPT and is under the [Apache License 2.0](https://github.com/openai/codex/blob/main/LICENSE). Antigravity CLI is downloaded from Google the first time you use Gemini and stays under Google's own terms.

The icons in `src/icons.js` are adapted from [It's Hover](https://www.itshover.com), under the [Apache License 2.0](src/icons-LICENSE.txt). File type icons in `src/filetypes` come from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme), under the [MIT License](src/filetypes/LICENSE.txt).
