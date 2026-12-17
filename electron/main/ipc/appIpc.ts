import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { z } from 'zod';
import type { AppMode } from '../../../shared/constants/app';
import {
  AppInfoResponse,
  PingRequestSchema,
  PingResponse,
} from '../../../shared/schemas/ipc';
import { registerValidatedIpc } from '../security/ipcSecurity';

const APP_MODE: AppMode =
  process.env.PROPERTYDESK_MODE === 'production' ? 'production' : 'demo';

const EmptySchema = z.object({});

export function registerAppIpcHandlers(
  getMainWindow: () => BrowserWindow | null,
  isDev: boolean
): void {
  registerValidatedIpc(
    'app:getInfo',
    EmptySchema,
    (): AppInfoResponse => ({
      appName: 'PropertyDesk',
      version: app.getVersion(),
      mode: APP_MODE,
      electronVersion: process.versions.electron,
      platform: process.platform,
      isPackaged: app.isPackaged,
      // Expose folder name only; never leak full local filesystem paths to UI.
      localDataRootName: path.basename(app.getPath('userData')),
    }),
    getMainWindow,
    isDev
  );

  registerValidatedIpc(
    'app:ping',
    PingRequestSchema,
    (_input): PingResponse => ({
      ok: true,
      serverTimeIso: new Date().toISOString(),
      mode: APP_MODE,
    }),
    getMainWindow,
    isDev
  );
}
