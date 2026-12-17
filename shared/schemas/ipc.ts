import { z } from 'zod';

export const PingRequestSchema = z.object({
  clientTimeIso: z.string().datetime({ offset: true }).optional(),
});

export type PingRequest = z.infer<typeof PingRequestSchema>;

export interface AppInfoResponse {
  appName: string;
  version: string;
  mode: 'demo' | 'production';
  electronVersion: string;
  platform: string;
  isPackaged: boolean;
  localDataRootName: string;
}

export interface PingResponse {
  ok: true;
  serverTimeIso: string;
  mode: 'demo' | 'production';
}
