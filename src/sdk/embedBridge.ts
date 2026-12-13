import { SandsOfAmunEngine } from './engine';
import { EgyptianSoundEngine } from './soundEngine';
import type {
  EmbedInboundCommand,
  EmbedOutboundMessage,
  SlotConfig,
  SlotEventName,
} from './types';

export interface BridgeHandlers {
  onSpinCommand: () => void;
  onTriggerFeatureCommand: (
    feature: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT'
  ) => void;
  onToggleSoundCommand: (enabled?: boolean) => void;
}

const FORWARDED_EVENTS: SlotEventName[] = [
  'stateChange',
  'spinStart',
  'spinResult',
  'win',
  'freeSpinsTriggered',
  'expandingJackpot',
  'bonusStart',
  'bonusComplete',
  'balanceChange',
];

/**
 * Connects a SandsOfAmunEngine instance to `window.postMessage` so any host website
 * embedding this app via `<iframe src="...?embed=1">` can send commands and listen
 * to structured game events in real time.
 */
export function attachEmbedBridge(
  engine: SandsOfAmunEngine,
  handlers: BridgeHandlers
): () => void {
  if (typeof window === 'undefined') return () => {};

  const postToParent = <K extends SlotEventName>(
    event: K,
    payload: EmbedOutboundMessage<K>['payload']
  ) => {
    if (window.parent && window.parent !== window) {
      const msg: EmbedOutboundMessage<K> = {
        type: 'SANDS_OF_AMUN_EVENT',
        event,
        payload,
        timestamp: Date.now(),
      };
      window.parent.postMessage(msg, '*');
    }
  };

  const unsubscribers = FORWARDED_EVENTS.map((eventName) =>
    engine.on(eventName, (payload) => {
      postToParent(eventName, payload);
    })
  );

  const onMessage = (ev: MessageEvent) => {
    const data = ev.data as EmbedInboundCommand | null | undefined;
    if (!data || typeof data !== 'object' || data.type !== 'SANDS_OF_AMUN_CMD') return;

    switch (data.action) {
      case 'SPIN':
        handlers.onSpinCommand();
        break;
      case 'SET_BET':
        if (typeof data.bet === 'number') engine.setBet(data.bet);
        break;
      case 'SET_BALANCE':
        if (typeof data.balance === 'number') engine.setBalance(data.balance, 'bridge_set');
        break;
      case 'ADD_CREDITS':
        if (typeof data.amount === 'number') engine.addCredits(data.amount, 'bridge_topup');
        break;
      case 'TOGGLE_SOUND':
        handlers.onToggleSoundCommand(data.enabled);
        break;
      case 'TRIGGER_FEATURE':
        handlers.onTriggerFeatureCommand(data.feature);
        break;
      case 'GET_STATE':
        postToParent('stateChange', engine.getState());
        break;
      case 'RESET':
        engine.resetGame();
        break;
    }
  };

  window.addEventListener('message', onMessage);

  // Announce initial state to parent host
  postToParent('stateChange', engine.getState());

  return () => {
    window.removeEventListener('message', onMessage);
    unsubscribers.forEach((u) => u());
  };
}

/**
 * Registers a clean global SDK namespace on `window.SandsOfAmunSDK` so vanilla JS
 * apps or host scripts can instantiate the engine or build embed URLs directly.
 */
export function registerGlobalSDK(): void {
  if (typeof window === 'undefined') return;
  const sdk = {
    createEngine: (config?: SlotConfig) => new SandsOfAmunEngine(config),
    createSoundEngine: () => new EgyptianSoundEngine(),
    getEmbedUrl: (options?: { balance?: number; bet?: number; currency?: string }) => {
      const url = new URL(window.location.href);
      url.search = '';
      url.searchParams.set('embed', '1');
      if (options?.balance) url.searchParams.set('balance', String(options.balance));
      if (options?.bet) url.searchParams.set('bet', String(options.bet));
      if (options?.currency) url.searchParams.set('currency', options.currency);
      return url.toString();
    },
  };

  (window as unknown as { SandsOfAmunSDK?: typeof sdk }).SandsOfAmunSDK = sdk;
}
