'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const gen = require('./generator');
const upd = require('./updater');

const TEMPLATES = path.join(__dirname, 'templates');

function createWindow() {
  const win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 1040, minHeight: 700,
    title: 'Radio Wilma Creator', backgroundColor: '#0E0B1A',
    icon: path.join(__dirname, 'assets', 'appicon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

const dataUrl = (file, mime) => `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
const mimeOf = f => ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.svg': 'image/svg+xml' }[path.extname(f).toLowerCase()] || 'application/octet-stream');

ipcMain.handle('init', () => {
  const docs = app.getPath('documents');
  const arduino = path.join(docs, 'Arduino');
  const available = gen.catalog.templates.map(t => ({ id: t.id, ok: !t.soon && fs.existsSync(path.join(TEMPLATES, t.dir || t.id, t.files.main)) }));
  return {
    catalog: gen.catalog,
    defaultOut: fs.existsSync(arduino) ? arduino : path.join(docs, 'RadioWilma'),
    defaultLogo: dataUrl(path.join(__dirname, 'assets', 'logo_mikrofon.png'), 'image/png'),
    available, version: app.getVersion()
  };
});
ipcMain.handle('validate', (_e, cfg) => gen.validate(cfg));
ipcMain.handle('pickDir', async (_e, title) => {
  const r = await dialog.showOpenDialog({ title, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('pickImage', async (_e, title) => {
  const r = await dialog.showOpenDialog({ title, properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }] });
  if (r.canceled) return null;
  const f = r.filePaths[0];
  const size = fs.statSync(f).size;
  if (size > 15 * 1024 * 1024) return { error: 'too_big', size };
  return { name: path.basename(f), size, url: dataUrl(f, mimeOf(f)) };
});
ipcMain.handle('generate', (_e, cfg, outDir, logo) => {
  try {
    fs.mkdirSync(outDir, { recursive: true });
    const l = logo ? { w: logo.w, h: logo.h, rgb565: Buffer.from(logo.b64, 'base64') } : null;
    return { ok: true, ...gen.generate({ ...cfg, appVersion: app.getVersion() }, TEMPLATES, outDir, l) };
  } catch (e) {
    return { ok: false, error: e.message, details: e.details || [{ id: 'unknown', message: String(e.message) }] };
  }
});
ipcMain.handle('openPath', (_e, p) => shell.openPath(p));
ipcMain.handle('showItem', (_e, p) => shell.showItemInFolder(p));
ipcMain.handle('openExternal', (_e, url) => {
  if (typeof url !== 'string') return;
  const own = url === 'https://tkiedrowicz.pl' || url.startsWith('https://tkiedrowicz.pl/');
  const release = url === upd.PAGE_PREFIX || url.startsWith(upd.PAGE_PREFIX + '/');  // strona wydań tego projektu na GitHubie
  if (own || release) return shell.openExternal(url);
});
ipcMain.handle('checkUpdate', () => upd.checkLatest(app.getVersion()));
