const {app, BrowserWindow, net, protocol, session} = require('electron');
const {join} = require('node:path');
const {pathToFileURL} = require('node:url');

const origin = 'sonomorph://studio';
protocol.registerSchemesAsPrivileged([{
  scheme: 'sonomorph', privileges: {standard: true, secure: true, supportFetchAPI: true}
}]);

app.whenReady().then(() => {
  const workspace = session.fromPartition('persist:sonomorph');
  workspace.protocol.handle('sonomorph', request => {
    const url = new URL(request.url);
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const allowed = /^\/(?:index\.html|studio\.css|manifest\.webmanifest|src\/[\w-]+\.js|assets\/[\w-]+\.(?:png|svg))$/;
    if (url.host !== 'studio' || request.method !== 'GET' || !allowed.test(path)) {
      return new Response(null, {status: 404});
    }
    return net.fetch(pathToFileURL(join(app.getAppPath(), path.slice(1))).href);
  });
  workspace.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  workspace.setPermissionCheckHandler(() => false);
  workspace.webRequest.onBeforeRequest((details, callback) => {
    callback({cancel: !/^(?:sonomorph|blob|data):/.test(details.url)});
  });
  workspace.on('will-download', (event, item) => {
    if (!item.getURL().startsWith('blob:' + origin + '/')) {
      event.preventDefault();
      return;
    }
    const filename = item.getFilename();
    item.setSaveDialogOptions({title: 'Save Sonomorph video', defaultPath: join(app.getPath('videos'), filename)});
  });

  function openStudio() {
    const window = new BrowserWindow({
      width: 1360, height: 900, minWidth: 760, minHeight: 580,
      backgroundColor: '#101112',
      icon: join(app.getAppPath(), 'assets', 'icon-512.png'),
      autoHideMenuBar: true,
      webPreferences: {session: workspace, sandbox: true, contextIsolation: true, nodeIntegration: false}
    });
    window.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
    window.webContents.on('will-navigate', event => event.preventDefault());
    window.loadURL(origin + '/');
  }
  openStudio();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) openStudio(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
