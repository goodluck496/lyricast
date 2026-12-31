import { AppDisplay, AppWindowTypes, OutputRole } from './common-electron';

import { BrowserWindowConstructorOptions } from 'electron';

export interface NdiStreamConfig {
  streamName: string;
  channelId: string;
  role: OutputRole;
  castingPath?: string[];
  fps?: number;
  adaptiveFps?: boolean;
  width?: number;
  height?: number;
  hasAlpha?: boolean;
}

export interface NdiPreviewCursor {
  windowId: number;
  revision: number;
}

export type NdiPreviewFrame =
  | { kind: 'waiting' }
  | { kind: 'unchanged' }
  | { kind: 'frame'; cursor: NdiPreviewCursor; jpeg: string };

export interface NdiPreviewInput {
  windowId: number;
  type: 'move' | 'down' | 'up' | 'wheel';
  x: number;
  y: number;
  deltaX?: number;
  deltaY?: number;
}

export type OpenWindowArgs = BrowserWindowConstructorOptions & {
  type: AppWindowTypes;
  title: string;
  display?: AppDisplay;
  channelId?: string;
  emulated?: boolean;
  initialPage?: { path: string[]; queryParams?: Record<string, string> };
};

export type CloseWindowArgs = {
  type: AppWindowTypes;
  channelId?: string;
};

export const APP_COMMON_ACTIONS = {
  appInit: 'APP_INIT',
  setProcId: 'SET_PROC_ID',
  /**
   * Этот экшен нужен чтобы вызывать редюсер который обновит стейт,
   * при этом не запустит функцию закрытия уже закрытого окна.
   * Используется в случае, когда второе окно закрывают с помощью "крестика" а не кнопкой в интерфейсе
   * (возможно костыль, todo по исследовать)
   */
  clearWindowId: 'CLEAR_WINDOW_ID',
  openPage: 'OPEN_PAGE',
  openedPage: 'OPENED_PAGE',

  focusPage: 'FOCUS_PAGE',

  closeWindow: 'CLOSE_WINDOW',
} as const;

export type AppCommonActionKeys = keyof typeof APP_COMMON_ACTIONS;

export type EventData = {
  event: string;
  payload: unknown;
  targetChannelId?: string | string[];
};

export type Context = {
  getWindowType: () => Promise<AppWindowTypes>;
  getWindowChannel?: () => Promise<string | null>;
  getMainWindowChrome?: () => Promise<{ customControls: boolean }>;
  minimizeMainWindow?: () => void;
  closeMainWindow?: () => void;
  getAppVersion: () => Promise<string>;
  openWindow: (arg: OpenWindowArgs) => Promise<number>;
  closeWindow: (arg: CloseWindowArgs) => Promise<void>;
  closeCastingWindow?: (channelId: string) => Promise<void>;
  closeAllCastingWindows?: () => Promise<void>;
  onDisplaysChanged?: (callback: () => void) => () => void;
  getDisplays: () => Promise<AppDisplay[]>;

  send: (data: EventData) => void;
  receive: (cb: (event: string, payload: EventData) => void) => void;

  onAppUpdateStatus: (cb: (status: any) => void) => void;
  checkForAppUpdates: () => void;
  quitAndInstallUpdate?: () => void;
  getAppUpdateStatus?: () => Promise<any>;

  loadUserSettings: () => Promise<unknown | null>;
  saveUserSettings: (settings: unknown) => Promise<void>;

  loginGoogle?: () => Promise<{ ok: boolean; token?: string; email?: string; name?: string; error?: string }>;

  getFileServerPort?: () => Promise<number | null>;
  getNdiStatus?: () => Promise<{ available: boolean; activeStreams: string[]; version?: string; error?: string }>;
  startNdiBroadcast?: (config: NdiStreamConfig) => Promise<boolean>;
  stopNdiBroadcast?: (channelId: string) => Promise<void>;
  getNdiClients?: (channelId: string) => Promise<number>;
  getNdiPreviewFrame?: (channelId: string, cursor?: NdiPreviewCursor) => Promise<NdiPreviewFrame>;
  sendNdiPreviewInput?: (channelId: string, input: NdiPreviewInput) => void;

  // Legacy quiz entrypoints (Electron IPC).
  // После миграции квизов на HTTP API через svc://quiz эти методы могут отсутствовать.
  loadQuizState?: () => Promise<unknown | null>;
  saveQuizState?: (state: unknown) => Promise<void>;

  // Multi-quiz management (optional, feature-detected on consumer side)
  listQuizzes?: () => Promise<unknown[]>;
  loadQuizById?: (id: string) => Promise<unknown | null>;
  saveQuizAsNew?: (payload: { id?: string; title?: string; date?: string; state: unknown }) => Promise<{ id: string }>;
  deleteQuiz?: (id: string) => Promise<void>;

  platform: string;
};
