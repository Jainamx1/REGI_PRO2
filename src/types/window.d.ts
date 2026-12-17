import type { PropertyDeskApi } from '../../electron/preload/index';

declare global {
  interface Window {
    propertyDesk?: PropertyDeskApi;
  }
}

export {};
