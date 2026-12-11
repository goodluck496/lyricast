import type { WebContents } from 'electron';
import type { NdiPreviewInput } from '@lyri-cast/common-electron';

type Point = { x: number; y: number };
type Target = Point & { sessionId: string };

export class NdiPreviewInputForwarder {
  private readonly frameSessions = new Map<string, string>();
  private readonly frameOwners = new Map<string, number>();
  private readonly ready: Promise<void>;
  private pending = Promise.resolve();
  private pressed = false;
  private dragTarget?: Target;
  private hoverTarget?: Target;

  constructor(private readonly contents: WebContents) {
    const debug = contents.debugger;
    debug.attach('1.3');
    debug.on('message', (_event, method, params) => {
      if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') {
        this.frameSessions.set(params.sessionId, params.targetInfo.targetId);
      } else if (method === 'Target.detachedFromTarget') {
        this.frameSessions.delete(params.sessionId);
        this.frameOwners.delete(params.sessionId);
      }
    });
    this.ready = debug.sendCommand('Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    }).then(() => undefined);
  }

  send(input: NdiPreviewInput, point: Point): void {
    this.pending = this.pending.then(async () => {
      if (this.contents.isDestroyed()) return;
      await this.ready;
      const debug = this.contents.debugger;
      const target = this.pressed && input.type !== 'wheel'
        ? this.dragTarget
        : await this.targetAt(point);
      const coordinates = { x: point.x - (target?.x ?? 0), y: point.y - (target?.y ?? 0) };

      if (input.type === 'move' && this.hoverTarget && target?.sessionId !== this.hoverTarget.sessionId) {
        // Give the previous player a pointer exit so its controls can fade out.
        await debug.sendCommand('Input.dispatchMouseEvent', {
          type: 'mouseMoved', x: -1, y: -1,
        }, this.hoverTarget.sessionId).catch(() => undefined);
      }
      this.hoverTarget = target;

      let parameters: Record<string, unknown>;
      switch (input.type) {
        case 'down':
          this.pressed = true;
          this.dragTarget = target;
          parameters = { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1 };
          break;
        case 'up':
          if (!this.pressed) return;
          this.pressed = false;
          this.dragTarget = undefined;
          parameters = { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1 };
          break;
        case 'wheel':
          parameters = { type: 'mouseWheel', deltaX: input.deltaX ?? 0, deltaY: input.deltaY ?? 0 };
          break;
        default:
          parameters = {
            type: 'mouseMoved',
            button: this.pressed ? 'left' : 'none',
            buttons: this.pressed ? 1 : 0,
          };
      }
      await debug.sendCommand('Input.dispatchMouseEvent', { ...parameters, ...coordinates }, target?.sessionId);
    }).catch((error) => {
      this.pressed = false;
      this.dragTarget = undefined;
      if (!this.contents.isDestroyed()) console.warn('[NDI] Ошибка управления превью', error);
    });
  }

  private async targetAt(point: Point): Promise<Target | undefined> {
    if (!this.frameSessions.size) return;
    const debug = this.contents.debugger;
    const hit: { backendNodeId: number } = await debug.sendCommand('DOM.getNodeForLocation', point);
    for (const [sessionId, frameId] of this.frameSessions) {
      let backendNodeId = this.frameOwners.get(sessionId);
      if (backendNodeId === undefined) {
        const owner: { backendNodeId: number } | undefined = await debug
          .sendCommand('DOM.getFrameOwner', { frameId }).catch(() => undefined);
        if (!owner || !this.frameSessions.has(sessionId)) continue;
        backendNodeId = owner.backendNodeId;
        this.frameOwners.set(sessionId, backendNodeId);
      }
      if (backendNodeId !== hit.backendNodeId) continue;
      const { model }: { model: { content: number[] } } = await debug.sendCommand(
        'DOM.getBoxModel', { backendNodeId }
      );
      return { sessionId, x: model.content[0], y: model.content[1] };
    }
  }
}
