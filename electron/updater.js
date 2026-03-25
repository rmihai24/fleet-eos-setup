import electronUpdater from 'electron-updater';

const { autoUpdater } = electronUpdater;

export function setupAutoUpdater(mainWindow) {
  if (!mainWindow) return;
  if (process.env.ENABLE_AUTO_UPDATE !== 'true') return;

  autoUpdater.autoDownload = false;

  autoUpdater.on('update-available', () => {
    mainWindow.webContents.send('updater:event', {
      type: 'update-available',
      message: 'Hay una nueva version disponible.',
    });
  });

  autoUpdater.on('error', (error) => {
    mainWindow.webContents.send('updater:event', {
      type: 'error',
      message: error?.message ?? 'No se pudo comprobar actualizaciones.',
    });
  });

  autoUpdater.checkForUpdates().catch(() => {});
}