import { contextBridge, ipcRenderer } from 'electron';
import type {
  AppInfoResponse,
  PingRequest,
  PingResponse,
} from '../../shared/schemas/ipc';

const propertyDeskApi = {
  app: {
    getInfo: (): Promise<AppInfoResponse> => ipcRenderer.invoke('app:getInfo', {}),
    ping: (payload: PingRequest = {}): Promise<PingResponse> =>
      ipcRenderer.invoke('app:ping', payload),
  },
} as const;

contextBridge.exposeInMainWorld('propertyDesk', propertyDeskApi);

export type PropertyDeskApi = typeof propertyDeskApi;
