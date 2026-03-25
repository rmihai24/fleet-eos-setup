import { app, BrowserWindow, clipboard, dialog, ipcMain, shell } from 'electron';
import Store from 'electron-store';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { setupAutoUpdater } from './updater.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const store = new Store({
  defaults: {
    serverUrl: '',
    setupStep: 0,
    draftInventory: { chargers: [], buses: [] },
  },
});

const isDev = !app.isPackaged;
let mainWindow;

function revealMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!mainWindow.isVisible()) mainWindow.show();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1280,
    minHeight: 800,
    show: false,
    backgroundColor: '#07101d',
    title: 'Fleet-EOS Setup',
    icon: join(__dirname, '../assets/icon.png'),
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL ?? 'http://127.0.0.1:5180');
  } else {
    mainWindow.loadFile(join(__dirname, '../dist/index.html'));
  }

  mainWindow.once('ready-to-show', revealMainWindow);
  mainWindow.webContents.once('did-finish-load', revealMainWindow);
  mainWindow.webContents.on('did-fail-load', (_, errorCode, errorDescription) => {
    dialog.showErrorBox(
      'Fleet-EOS Setup',
      `No se pudo cargar la interfaz de inicio. Codigo ${errorCode}: ${errorDescription}`,
    );
    revealMainWindow();
  });
  mainWindow.webContents.on('render-process-gone', (_, details) => {
    dialog.showErrorBox(
      'Fleet-EOS Setup',
      `La interfaz se cerro inesperadamente: ${details.reason}`,
    );
  });
  setTimeout(revealMainWindow, 1500);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (!isDev) {
    setupAutoUpdater(mainWindow);
  }
}

function ensureParentDir(filePath) {
  const parent = dirname(filePath);
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
}

function getMimeType(filePath) {
  const ext = extname(filePath).toLowerCase();
  const map = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.csv': 'text/csv',
    '.txt': 'text/plain',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  return map[ext] ?? 'application/octet-stream';
}

ipcMain.handle('dialog:select-file', async (_, filters = []) => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Seleccionar archivo',
    properties: ['openFile'],
    filters,
  });

  if (result.canceled || !result.filePaths[0]) return { canceled: true };

  const filePath = result.filePaths[0];
  const buffer = readFileSync(filePath);
  const mimeType = getMimeType(filePath);
  const isImage = mimeType.startsWith('image/');
  const isText = mimeType.startsWith('text/');

  return {
    canceled: false,
    path: filePath,
    name: basename(filePath),
    text: isText ? buffer.toString('utf8') : null,
    bufferBase64: buffer.toString('base64'),
    dataUrl: isImage ? `data:${mimeType};base64,${buffer.toString('base64')}` : null,
  };
});

ipcMain.handle('app:export-pdf', async (_, payload) => {
  const hiddenWindow = new BrowserWindow({
    show: false,
    webPreferences: {
      sandbox: true,
    },
  });

  const html = payload?.html ?? '<html><body></body></html>';
  await hiddenWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  const saveResult = await dialog.showSaveDialog(mainWindow, {
    title: 'Guardar PDF',
    defaultPath: `${payload?.title ?? 'fleet-eos-setup'}.pdf`,
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });

  if (saveResult.canceled || !saveResult.filePath) {
    hiddenWindow.close();
    return { canceled: true };
  }

  const pdfBuffer = await hiddenWindow.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A4',
  });

  ensureParentDir(saveResult.filePath);
  writeFileSync(saveResult.filePath, pdfBuffer);
  hiddenWindow.close();

  return { canceled: false, filePath: saveResult.filePath };
});

ipcMain.handle('fs:save-text-file', async (_, payload) => {
  const saveResult = await dialog.showSaveDialog(mainWindow, {
    title: payload?.title ?? 'Guardar archivo',
    defaultPath: payload?.defaultPath ?? 'fleet-eos-template.csv',
    filters: payload?.filters ?? [{ name: 'CSV', extensions: ['csv'] }],
  });

  if (saveResult.canceled || !saveResult.filePath) return { canceled: true };

  ensureParentDir(saveResult.filePath);
  writeFileSync(saveResult.filePath, payload?.content ?? '', 'utf8');

  if (payload?.openAfterSave) {
    await shell.openPath(saveResult.filePath);
  }

  return { canceled: false, filePath: saveResult.filePath };
});

ipcMain.handle('shell:open-external', async (_, targetUrl) => {
  await shell.openExternal(targetUrl);
  return true;
});

ipcMain.handle('clipboard:write-text', async (_, text) => {
  clipboard.writeText(String(text ?? ''));
  return true;
});

ipcMain.handle('store:get-url', () => store.get('serverUrl', ''));
ipcMain.handle('store:set-url', (_, url) => {
  store.set('serverUrl', url ?? '');
  return true;
});

ipcMain.handle('store:get-setup-state', () => ({
  setupStep: store.get('setupStep', 0),
  draftInventory: store.get('draftInventory', { chargers: [], buses: [] }),
}));

ipcMain.handle('store:set-setup-state', (_, state = {}) => {
  if (state.setupStep !== undefined) store.set('setupStep', state.setupStep);
  if (state.draftInventory !== undefined) store.set('draftInventory', state.draftInventory);
  return true;
});

app.whenReady().then(() => {
  createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});