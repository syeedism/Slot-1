import React, { useMemo, useState } from 'react';
import { Check, Copy, Play, RotateCcw, Server, Sparkles } from 'lucide-react';
import type { SandsOfAmunEngine } from '../sdk/engine';
import type { SlotEventName, SlotGameState } from '../sdk/types';

export interface LoggedSdkEvent {
  id: number;
  event: SlotEventName;
  time: string;
  summary: string;
}

interface SdkPlaygroundViewProps {
  engine: SandsOfAmunEngine;
  state: SlotGameState;
  events: LoggedSdkEvent[];
  onTriggerFeatureAndPlay: (
    feature: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT'
  ) => void;
  onClearEvents: () => void;
}

type IntegrationTab = 'rest' | 'react' | 'iframe' | 'headless' | 'vanilla';

export const SdkPlaygroundView: React.FC<SdkPlaygroundViewProps> = ({
  engine,
  state,
  events,
  onTriggerFeatureAndPlay,
  onClearEvents,
}) => {
  const [activeTab, setActiveTab] = useState<IntegrationTab>('rest');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [embedBalance, setEmbedBalance] = useState(2500);
  const [embedBet, setEmbedBet] = useState(25);
  const [embedCurrency, setEmbedCurrency] = useState('GC');
  const [restSessionId, setRestSessionId] = useState<string | null>(null);
  const [restResponse, setRestResponse] = useState<string | null>(null);
  const [restLoading, setRestLoading] = useState(false);

  const originBase =
    typeof window !== 'undefined'
      ? `${window.location.origin}`
      : 'https://your-host-domain.example';

  const embedUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://your-host-domain.example/';
    const url = new URL(origin);
    url.searchParams.set('embed', '1');
    url.searchParams.set('balance', String(embedBalance));
    url.searchParams.set('bet', String(embedBet));
    url.searchParams.set('currency', embedCurrency);
    return url.toString();
  }, [embedBalance, embedBet, embedCurrency]);

  const handleTestRestApi = async () => {
    setRestLoading(true);
    try {
      let sid = restSessionId;
      if (!sid) {
        const sRes = await fetch('/api/slot/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            initialBalance: embedBalance,
            defaultBet: embedBet,
            currency: embedCurrency,
          }),
        });
        const sData = (await sRes.json()) as { sessionId?: string };
        sid = sData.sessionId ?? null;
        setRestSessionId(sid);
      }

      const spinRes = await fetch('/api/slot/spin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: sid }),
      });
      const payload = await spinRes.json();
      setRestResponse(JSON.stringify(payload, null, 2));
    } catch (err) {
      setRestResponse(
        JSON.stringify({ ok: false, error: err instanceof Error ? err.message : 'Request failed' }, null, 2)
      );
    } finally {
      setRestLoading(false);
    }
  };

  const codeSnippets: Record<IntegrationTab, { title: string; subtitle: string; code: string }> = {
    rest: {
      title: 'HTTP REST API (/api/slot/*)',
      subtitle:
        'Server-authoritative Express endpoints for backend wallets, mobile clients, or any language via JSON over HTTPS.',
      code: `// 1. Create a player slot session
const sessionRes = await fetch('${originBase}/api/slot/session', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    initialBalance: ${embedBalance},
    defaultBet: ${embedBet},
    currency: '${embedCurrency}'
  })
});
const { sessionId } = await sessionRes.json();

// 2. Spin the 3x3 reels
const spinRes = await fetch('${originBase}/api/slot/spin', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ sessionId })
});
const { result, state } = await spinRes.json();
console.log('Grid:', result.grid, 'Win:', result.totalWin, 'Balance:', state.balance);

// 3. Other available routes:
// GET  /api/slot/state?sessionId=...
// POST /api/slot/bet         { sessionId, bet }
// POST /api/slot/credits     { sessionId, amount }
// POST /api/slot/bonus/jar   { sessionId, jarIndex: 0..8 }
// POST /api/slot/wheel/spin  { sessionId }
// POST /api/slot/reset       { sessionId }`,
    },
    react: {
      title: 'React Component SDK',
      subtitle: 'Import the self-contained 3×3 cabinet directly into any React or Next.js view (includes ancient background music & SFX).',
      code: `import { useRef } from 'react';
import { SandsOfAmunSlot, type SandsOfAmunSlotHandle } from './sdk';

export function CasinoLobbyWidget() {
  const slotRef = useRef<SandsOfAmunSlotHandle>(null);

  return (
    <SandsOfAmunSlot
      ref={slotRef}
      config={{
        initialBalance: ${embedBalance},
        defaultBet: ${embedBet},
        currency: '${embedCurrency}',
        persistKey: 'my_app_egypt_slot',
      }}
      onSpinComplete={(result) => {
        console.log('Spin settled:', result.totalWin, result.grid);
      }}
      onBalanceChange={(balance) => {
        console.log('Updated balance:', balance);
      }}
    />
  );
}`,
    },
    iframe: {
      title: 'Iframe Embed + postMessage API',
      subtitle: 'Embed in any framework (Vue, Svelte, Shopify, Webflow, or plain HTML) with built-in ancient music & two-way postMessage control.',
      code: `<iframe
  id="sands-of-amun-frame"
  src="${embedUrl}"
  width="700"
  height="860"
  style="border: 0; border-radius: 16px;"
  allow="autoplay"
></iframe>

<script>
  const frame = document.getElementById('sands-of-amun-frame');

  // 1. Listen to real-time structured events from the slot game
  window.addEventListener('message', (event) => {
    if (event.data?.type !== 'SANDS_OF_AMUN_EVENT') return;
    const { event: name, payload } = event.data;
    console.log('[SandsOfAmun]', name, payload);
  });

  // 2. Send commands from your host application
  function spinRemotely() {
    frame.contentWindow.postMessage(
      { type: 'SANDS_OF_AMUN_CMD', action: 'SPIN' },
      '*'
    );
  }

  function grantBonusCredits(amount) {
    frame.contentWindow.postMessage(
      { type: 'SANDS_OF_AMUN_CMD', action: 'ADD_CREDITS', amount },
      '*'
    );
  }
</script>`,
    },
    headless: {
      title: 'Headless TypeScript Engine API',
      subtitle: 'Use the pure zero-DOM math engine in Node.js servers, custom WebGL canvases, or provably-fair PRNG flows.',
      code: `import { SandsOfAmunEngine } from './sdk';

const engine = new SandsOfAmunEngine({
  initialBalance: ${embedBalance},
  defaultBet: ${embedBet},
  currency: '${embedCurrency}',
  persistKey: null,
  rng: () => Math.random(),
});

engine.on('win', ({ amount, isBigWin }) => {
  console.log(isBigWin ? 'Royal Win!' : 'Win:', amount);
});

engine.on('expandingJackpot', ({ tier, launchesWheel }) => {
  console.log('Expanding Anubis:', { tier, launchesWheel });
});

const result = engine.spin();
console.log('3x3 Grid:', result?.grid, 'Payout:', result?.totalWin);`,
    },
    vanilla: {
      title: 'Global Browser SDK',
      subtitle: 'Access the registered window.SandsOfAmunSDK namespace from host scripts or bookmarklets.',
      code: `const engine = window.SandsOfAmunSDK.createEngine({
  initialBalance: ${embedBalance},
  defaultBet: ${embedBet},
  currency: '${embedCurrency}',
});

const audio = window.SandsOfAmunSDK.createSoundEngine();
const spinResult = engine.spin();

if (spinResult && spinResult.totalWin > 0) {
  audio.playWin(spinResult.totalWin >= spinResult.bet * 8);
}

const url = window.SandsOfAmunSDK.getEmbedUrl({
  balance: ${embedBalance},
  bet: ${embedBet},
  currency: '${embedCurrency}',
});`,
    },
  };

  const handleCopy = (key: string, text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const activeSnippet = codeSnippets[activeTab];

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="border-b border-[#2E2418] pb-4">
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#FCE394]">
          Embeddable SDK & REST API
        </h2>
        <p className="text-sm text-[#B8A994] mt-1 max-w-2xl">
          Integrate Sands of Amun into your own projects via **both** a live HTTP REST API (
          <code className="font-mono text-xs text-[#F5D061]">/api/slot/*</code>) and an embeddable React/Iframe SDK with{' '}
          <code className="font-mono text-xs text-[#F5D061]">postMessage</code> control.
        </p>
      </div>

      {/* Live SDK + REST Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-xl border border-[#34291A] bg-[#15110D] p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-[#F5E2B0]">
                Live Engine & API Controls
              </h3>
              <p className="text-xs text-[#A89882] mt-0.5">
                Trigger bonuses in the client cabinet or run a live server spin over HTTP.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs border-y border-[#2A2116] py-3">
              <div>
                <div className="text-[#8E7F6B]">Balance</div>
                <div className="font-mono tabular-nums text-base font-bold text-[#F7EFE2]">
                  {state.balance.toLocaleString()} {state.currency}
                </div>
              </div>
              <div>
                <div className="text-[#8E7F6B]">Spins · Biggest Win</div>
                <div className="font-mono tabular-nums text-base font-bold text-[#F5D061]">
                  {state.totalSpins} · {state.biggestWin.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium text-[#C8B8A0]">
                Test Client SDK Bonuses
              </div>
              <button
                type="button"
                onClick={() => onTriggerFeatureAndPlay('FREE_SPINS')}
                className="w-full h-10 px-4 rounded-lg border border-[#235E5B] bg-[#0F2625] text-xs font-semibold text-[#6FF5E8] hover:border-[#3CE3D5] flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Sparkles className="w-3.5 h-3.5" />
                  Trigger 3 Scarabs (Free Spins)
                </span>
                <Play className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onTriggerFeatureAndPlay('CANOPIC_BONUS')}
                className="w-full h-10 px-4 rounded-lg border border-[#5B451E] bg-[#21190C] text-xs font-semibold text-[#FCE18C] hover:border-[#E5B84B] flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Sparkles className="w-3.5 h-3.5" />
                  Trigger Chamber of Canopic Jars
                </span>
                <Play className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onTriggerFeatureAndPlay('EXPANDING_JACKPOT')}
                className="w-full h-10 px-4 rounded-lg border border-[#745218] bg-[#291D0A] text-xs font-semibold text-[#FFE38A] hover:border-[#F5C84C] flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <Sparkles className="w-3.5 h-3.5" />
                  Trigger Expanding Anubis Wheel
                </span>
                <Play className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#2A2116]">
            <button
              type="button"
              onClick={handleTestRestApi}
              disabled={restLoading}
              className="h-9 px-3 rounded-lg border border-[#7D5E26] bg-[#241B0D] text-xs font-semibold text-[#FFE38A] hover:border-[#F5C84C] flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Server className="w-3.5 h-3.5" />
              <span>{restLoading ? 'Calling API...' : 'Test REST Spin'}</span>
            </button>
            <button
              type="button"
              onClick={() => engine.addCredits(1000, 'sdk_playground')}
              className="h-9 px-3 rounded-lg border border-[#423421] bg-[#1A140E] text-xs font-semibold text-[#E8D8C0] hover:border-[#C99A3B] hover:text-[#FFE38A] transition-colors whitespace-nowrap cursor-pointer"
            >
              +1,000 Credits
            </button>
            <button
              type="button"
              onClick={() => engine.resetGame()}
              className="h-9 px-3 rounded-lg border border-[#423421] bg-[#1A140E] text-xs font-semibold text-[#BCAE98] hover:text-[#F4ECE0] flex items-center gap-1.5 transition-colors whitespace-nowrap ml-auto cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {/* Right: Live Event Stream + REST API Response Preview */}
        <div className="lg:col-span-7 rounded-xl border border-[#34291A] bg-[#120F0B] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2A2116]">
            <div>
              <h3 className="font-display text-lg font-bold text-[#F5E2B0]">
                {restResponse ? 'REST API JSON Response & SDK Events' : 'Live SDK Event Stream'}
              </h3>
              <p className="text-xs text-[#9E8E76]">
                Structured payloads from <code className="font-mono">POST /api/slot/spin</code> and <code className="font-mono">engine.on()</code>.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {restResponse && (
                <button
                  type="button"
                  onClick={() => setRestResponse(null)}
                  className="text-xs font-medium text-[#5BF0E2] hover:underline whitespace-nowrap cursor-pointer"
                >
                  Show Events
                </button>
              )}
              <button
                type="button"
                onClick={onClearEvents}
                className="text-xs font-medium text-[#A89882] hover:text-[#F5D061] transition-colors whitespace-nowrap cursor-pointer"
              >
                Clear Log
              </button>
            </div>
          </div>

          {restResponse ? (
            <pre className="flex-1 max-h-[280px] overflow-auto rounded-lg border border-[#241C13] bg-[#0B0907] p-3 text-xs font-mono text-[#E7DAC6]">
              <code>{restResponse}</code>
            </pre>
          ) : (
            <div className="flex-1 max-h-[280px] overflow-y-auto space-y-2 pr-1 font-mono text-xs">
              {events.length === 0 ? (
                <div className="h-44 flex items-center justify-center text-[#7E705D]">
                  Spin the reels or click "Test REST Spin" to inspect live payloads.
                </div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-baseline gap-3 rounded-lg border border-[#241C13] bg-[#17130E] px-3 py-2"
                  >
                    <span className="text-[#7E705D] tabular-nums shrink-0">{ev.time}</span>
                    <span className="text-[#5BF0E2] font-semibold shrink-0">{ev.event}</span>
                    <span className="text-[#D8C9B4] truncate">{ev.summary}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Embed URL Configurator + Copyable Integration Recipes */}
      <div className="rounded-xl border border-[#34291A] bg-[#15110D] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-[#2A2116] bg-[#110E0A]">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-2 text-[#BFB09A]">
              <span>Initial Balance</span>
              <input
                type="number"
                min={100}
                step={500}
                value={embedBalance}
                onChange={(e) => setEmbedBalance(Math.max(100, Number(e.target.value) || 2500))}
                className="w-24 rounded-md border border-[#3E311F] bg-[#19140E] px-2.5 py-1.5 font-mono tabular-nums text-[#F4ECE0] focus:outline-none focus:border-[#E5B84B]"
              />
            </label>
            <label className="flex items-center gap-2 text-[#BFB09A]">
              <span>Default Bet</span>
              <select
                value={embedBet}
                onChange={(e) => setEmbedBet(Number(e.target.value))}
                className="rounded-md border border-[#3E311F] bg-[#19140E] px-2.5 py-1.5 font-mono text-[#F4ECE0] focus:outline-none focus:border-[#E5B84B]"
              >
                {[5, 10, 25, 50, 100, 250].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-[#BFB09A]">
              <span>Currency</span>
              <input
                type="text"
                maxLength={6}
                value={embedCurrency}
                onChange={(e) => setEmbedCurrency(e.target.value.trim() || 'GC')}
                className="w-16 rounded-md border border-[#3E311F] bg-[#19140E] px-2.5 py-1.5 font-mono text-[#F4ECE0] focus:outline-none focus:border-[#E5B84B]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => handleCopy('embed-url', embedUrl)}
            className="h-9 px-3.5 rounded-lg border border-[#4D3C23] bg-[#1C160F] text-xs font-semibold text-[#FCE18C] hover:border-[#E5B84B] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedKey === 'embed-url' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#5BF0E2]" />
                <span>Embed URL Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Embed URL</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E0B08] border border-[#2C2317] overflow-x-auto">
            {(
              [
                { id: 'rest', label: 'REST API' },
                { id: 'react', label: 'React SDK' },
                { id: 'iframe', label: 'Iframe + postMessage' },
                { id: 'headless', label: 'Headless Engine' },
                { id: 'vanilla', label: 'Global JS SDK' },
              ] as { id: IntegrationTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-[#281F11] text-[#FFE28A]'
                    : 'text-[#A69781] hover:text-[#F4ECE0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => handleCopy(activeTab, activeSnippet.code)}
            className="h-9 px-3.5 rounded-lg border border-[#423421] bg-[#18130D] text-xs font-semibold text-[#E8D8C0] hover:border-[#D9A73B] hover:text-[#FFE38A] flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            {copiedKey === activeTab ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#5BF0E2]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Code</span>
              </>
            )}
          </button>
        </div>

        <div className="p-5">
          <div className="mb-3">
            <h4 className="font-display text-base font-bold text-[#F5E2B0]">
              {activeSnippet.title}
            </h4>
            <p className="text-xs text-[#A89882] mt-0.5">{activeSnippet.subtitle}</p>
          </div>
          <pre className="rounded-xl border border-[#2B2216] bg-[#0B0907] p-4 overflow-x-auto text-xs font-mono leading-relaxed text-[#E7DAC6]">
            <code>{activeSnippet.code}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
