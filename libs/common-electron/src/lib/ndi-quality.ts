import type { OutputChannelConfig } from './common-electron';
import type { NdiStreamConfig } from './context-bridge.types';

export const NDI_RESOLUTIONS = {
  '1080p': { width: 1920, height: 1080 },
  '720p': { width: 1280, height: 720 },
  '540p': { width: 960, height: 540 },
  '360p': { width: 640, height: 360 },
};

export type NdiResolution = keyof typeof NDI_RESOLUTIONS;

export const NDI_PROFILES = [
  { label: 'Максимальный', resolution: '1080p', fps: 60 },
  { label: 'Высокий', resolution: '1080p', fps: 30 },
  { label: 'Оптимальный', resolution: '720p', fps: 30 },
  { label: 'Экономичный', resolution: '540p', fps: 25 },
  { label: 'Мобильный', resolution: '360p', fps: 25 },
  { label: 'Статичный', resolution: '720p', fps: 5 },
] satisfies { label: string; resolution: NdiResolution; fps: number }[];

export function ndiFps(value?: number): number {
  return value !== undefined && Number.isInteger(value) && value >= 5 && value <= 60
    ? value
    : 30;
}

export function ndiStreamConfig(channel: OutputChannelConfig, castingPath?: string[]): NdiStreamConfig {
  const resolution = channel.ndiResolution ?? '1080p';
  return {
    channelId: channel.id,
    streamName: channel.ndiStreamName || `Lyricast-${channel.name.replace(/\s+/g, '-')}`,
    role: channel.role,
    castingPath,
    fps: ndiFps(channel.ndiFps),
    adaptiveFps: channel.ndiAdaptiveFps === true,
    ...(NDI_RESOLUTIONS[resolution] ?? NDI_RESOLUTIONS['1080p']),
    hasAlpha: channel.role === 'lower_third',
  };
}
