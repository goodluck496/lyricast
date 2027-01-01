import type { OutputRole } from './common-electron';

/** Route selection must be identical for physical displays and reused NDI senders. */
export function outputChannelPage(channel: { id: string; role: OutputRole }, featurePath?: string[]) {
  let path = featurePath?.length ? featurePath : ['bible-feature', 'casting'];
  const queryParams: Record<string, string> = { channelId: channel.id };
  if (channel.role === 'secondary_bible' || (channel.role === 'stage' && featurePath?.[0] === 'bible-feature')) {
    path = ['bible-feature', 'casting'];
    queryParams['role'] = 'secondary_bible';
  } else if (channel.role === 'stage') {
    path = ['stage-display'];
  } else if (channel.role === 'lower_third') {
    path = ['obs', channel.id];
  }
  return { path, queryParams };
}
