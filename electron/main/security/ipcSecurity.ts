import { BrowserWindow, IpcMainInvokeEvent, ipcMain } from 'electron';
import { z } from 'zod';

const ALLOWED_DEV_ORIGIN = 'http://127.0.0.1:5173';

export function isAllowedSender(
  event: IpcMainInvokeEvent,
  mainWindow: BrowserWindow | null,
  isDev: boolean
): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return false;
  }

  const senderFrame = event.senderFrame;
  if (!senderFrame) {
    return false;
  }

  // Only allow messages coming from the main window's top-level frame.
  if (senderFrame.routingId !== mainWindow.webContents.mainFrame.routingId) {
    return false;
  }

  const frameUrl = senderFrame.url || '';
  if (isDev) {
    return frameUrl.startsWith(ALLOWED_DEV_ORIGIN);
  }
  return frameUrl.startsWith('file://');
}

export function registerValidatedIpc<TSchema extends z.ZodTypeAny, TResult>(
  channel: string,
  schema: TSchema,
  handler: (input: z.infer<TSchema>) => Promise<TResult> | TResult,
  getMainWindow: () => BrowserWindow | null,
  isDev: boolean
): void {
  ipcMain.handle(channel, async (event, rawInput) => {
    if (!isAllowedSender(event, getMainWindow(), isDev)) {
      throw new Error('Unauthorized IPC sender');
    }

    const parsed = schema.safeParse(rawInput ?? {});
    if (!parsed.success) {
      throw new Error('Invalid request parameters');
    }

    return handler(parsed.data);
  });
}
