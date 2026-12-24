export const ElectronActionEvents = {
  GET_APP_VERSION: 'GET_APP_VERSION',
  GET_WINDOW_TYPE: 'GET_WINDOW_TYPE',
  OPEN_WINDOW: 'OPEN_WINDOW',
  CLOSE_WINDOW: 'CLOSE_WINDOW',
  GET_MAIN_WINDOW_CHROME: 'GET_MAIN_WINDOW_CHROME',
  MINIMIZE_MAIN_WINDOW: 'MINIMIZE_MAIN_WINDOW',
  CLOSE_MAIN_WINDOW: 'CLOSE_MAIN_WINDOW',
  PING: 'PING',
  LOAD_SETTINGS: 'LOAD_SETTINGS',
  SAVE_SETTINGS: 'SAVE_SETTINGS',
  LOGIN_GOOGLE: 'LOGIN_GOOGLE',
} as const;

export const ElectronCommonEvents = {
  SEND: 'send',
  RECEIVE: 'receive',
} as const;

export const ElectronAppEvents = {
  CLOSE: 'close',
  CLOSED: 'closed',
  READY_TO_SHOW: 'ready-to-show',
  WINDOW_ALL_CLOSED: 'window-all-closed',
  READY: 'ready',
  ACTIVATE: 'activate',
  GET_DISPLAYS: 'get-displays',
  DISPLAYS_CHANGED: 'displays-changed',
} as const;

//перенести в libs
export const ElectronBibleActionEvents = {
  GET_TRANSLATES: 'GET_TRANSLATES',
};
