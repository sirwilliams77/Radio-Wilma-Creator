'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('rwc', {
  init: () => call('init'),
  validate: c => call('validate', c),
  pickDir: t => call('pickDir', t),
  pickImage: t => call('pickImage', t),
  generate: (c, o, l) => call('generate', c, o, l),
  openPath: p => call('openPath', p),
  showItem: p => call('showItem', p),
  openExternal: u => call('openExternal', u),
  checkUpdate: () => call('checkUpdate')
});
