const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = ch => (...a) => ipcRenderer.invoke(ch, ...a);
const tell = ch => (...a) => ipcRenderer.send(ch, ...a);
const on = ch => fn => { ipcRenderer.on(ch, (_e, ...a) => fn(...a)); };
contextBridge.exposeInMainWorld('nah', {
  lang: ipcRenderer.sendSync('lang'), init: call('init'), pick: call('pick'), recent: call('recent'), describe: call('describe'), loose: call('loose'), branches: call('branches'), confirm: call('confirm'),
  save: tell('save'), touched: tell('touched'), tabs: tell('tabs'), satInfo: call('sat:info'), satSet: call('sat:set'), satLink: call('sat:link'), satWay: call('sat:way'), satDrop: call('sat:drop'), satCtl: call('sat:ctl'), hostSwap: call('host:swap'), onHostMoved: on('host:moved'), onSatDid: on('sat:did'), attention: tell('attention'), notify: tell('notify'), unnotify: tell('unnotify'), onGoto: on('goto'), onTick: on('tick'), onWebOpen: on('web:open'), onWebKey: on('web:key'),
  openUrl: tell('open-url'), reveal: tell('reveal'), code: tell('code'),
  spawn: call('pty:spawn'), write: tell('pty:write'), resize: tell('pty:resize'), kill: tell('pty:kill'),
  chatStart: call('chat:start'), chatSend: call('chat:send'), chatAnswer: call('chat:answer'), chatInterrupt: call('chat:interrupt'),
  chatModel: call('chat:model'), chatMode: call('chat:mode'), chatEffort: call('chat:effort'), chatStop: tell('chat:stop'), chatRemote: call('chat:remote'), chatFlags: call('chat:flags'), ramAll: call('ram:all'), pulse: tell('pulse'), onPulse: on('pulse'), acctStatus: call('acct:status'), acctCmd: call('acct:cmd'), chatState: call('chat:state'), chatRewind: call('chat:rewind'), chatStyle: call('chat:style'), chatUsage: call('chat:usage'),
  chatMcp: call('chat:mcp'), chatMcpSet: call('chat:mcpset'), saveText: call('save-text'), chatStopTask: call('chat:stoptask'), chatRam: call('chat:ram'),
  chatSessions: call('chat:sessions'), chatHistory: call('chat:history'), chatPics: call('chat:pics'), chatSearch: call('chat:search'), onChatFound: on('chat:found'), chatRename: call('chat:rename'),
  // ChatGPT và Gemini: ai là 'gpt' hay 'gem'
  ai: Object.fromEntries(['status', 'login', 'code', 'cancel', 'logout'].map(k => [k, (ai, ...a) => call(`${ai}:${k}`)(...a)])), aiGet: call('ai:get'), aiSize: call('ai:size'), onAiGot: on('ai:got'), onAiSigned: on('ai:signed'),
  chatFiles: call('chat:files'), chatAttach: call('chat:attach'), chatPickFiles: call('chat:pickfiles'), openFile: call('open-file'), view: call('view'), exist: call('exist'), openOut: tell('open-out'), copyOut: call('copy-out'), copyPng: call('copy-png'), docEdit: call('doc:edit'),
  guideList: call('guide:list'), guideRead: call('guide:read'), guideWrite: call('guide:write'), guideStat: call('guide:stat'),
  onChatMsg: on('chat:msg'), onChatAsk: on('chat:ask'), onChatAskGone: on('chat:askgone'), onChatEnd: on('chat:end'), onChatTitle: on('chat:title'), onChatCtx: on('chat:ctx'), onChatHanded: on('chat:handed'),
  onData: on('pty:data'), onExit: on('pty:exit'), onAdd: on('add'), onUsage: on('usage'), onUpdate: on('update'), onLibs: on('libs'), updateCheck: call('update:check'), updateApply: call('update:apply'),
  pathOf: f => webUtils.getPathForFile(f),
});
