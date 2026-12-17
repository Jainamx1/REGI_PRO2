import { app, BrowserWindow, session } from 'electron';
import path from 'node:path';
import type { AppMode } from '../../shared/constants/app';
import { registerAppIpcHandlers } from './ipc/appIpc';

const APP_MODE: AppMode =
  process.env.PROPERTYDESK_MODE === 'production' ? 'production' : 'demo';

const DEV_SERVER_URL = 'http://127.0.0.1:5173';
const useViteDev = !app.isPackaged && process.argv.includes('--dev');

let mainWindow: BrowserWindow | null = null;

function getContentSecurityPolicy(devMode: boolean): string {
  if (devMode) {
    return [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "font-src 'self' data:",
      "img-src 'self' data:",
      "connect-src 'self' http://127.0.0.1:5173 ws://127.0.0.1:5173",
      "object-src 'none'",
      "frame-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
  }

  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function configureSessionSecurity(): void {
  // Deny all browser permission requests (camera, mic, geolocation, notifications, etc.).
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  session.defaultSession.setPermissionCheckHandler(() => false);

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const csp = getContentSecurityPolicy(useViteDev && details.url.startsWith(DEV_SERVER_URL));
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });
}

function createMainWindow(): void {
  const preloadPath = path.join(__dirname, '..', 'preload', 'index.js');

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 768,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    title: APP_MODE === 'demo' ? 'PropertyDesk — DEMO (Not For Real Use)' : 'PropertyDesk',
    backgroundColor: '#FAF6EE',
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Block popups / new windows.
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // Block unexpected navigations away from our local app.
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (useViteDev && targetUrl.startsWith(DEV_SERVER_URL)) {
      return;
    }
    if (targetUrl.startsWith('file://')) {
      return;
    }
    event.preventDefault();
  });

  // Block webview attachments.
  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  // Disable DevTools keyboard shortcuts in packaged builds.
  if (app.isPackaged) {
    mainWindow.webContents.on('before-input-event', (event, input) => {
      const key = input.key.toLowerCase();
      if (
        key === 'f12' ||
        ((input.control || input.meta) && input.shift && (key === 'i' || key === 'j' || key === 'c'))
      ) {
        event.preventDefault();
      }
    });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const distHtml = path.resolve(__dirname, '..', '..', '..', 'dist', 'index.html');
  if (useViteDev) {
    void mainWindow.loadURL(DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(distHtml);
  }
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    configureSessionSecurity();
    registerAppIpcHandlers(() => mainWindow, useViteDev);
    createMainWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
