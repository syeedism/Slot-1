import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Music, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { PaytableView } from './components/PaytableView';
import { SdkPlaygroundView, type LoggedSdkEvent } from './components/SdkPlaygroundView';
import {
  SandsOfAmunEngine,
  EgyptianSoundEngine,
  SandsOfAmunSlot,
  attachEmbedBridge,
  registerGlobalSDK,
  type SandsOfAmunSlotHandle,
  type SlotEventName,
  type SlotGameState,
} from './sdk';
import { TEMPLE_BACKDROP_URL } from './sdk/symbols';

type AppTab = 'play' | 'paytable' | 'rules' | 'sdk';

function parseEmbedParams() {
  if (typeof window === 'undefined') {
    return { isEmbed: false, initialBalance: 2500, defaultBet: 25, currency: 'GC' };
  }
  const params = new URLSearchParams(window.location.search);
  const isEmbed = params.get('embed') === '1' || params.get('embed') === 'true';
  const balanceNum = Number(params.get('balance'));
  const betNum = Number(params.get('bet'));
  const currency = params.get('currency')?.trim() || 'GC';

  return {
    isEmbed,
    initialBalance: Number.isFinite(balanceNum) && balanceNum > 0 ? balanceNum : 2500,
    defaultBet: Number.isFinite(betNum) && betNum > 0 ? betNum : 25,
    currency,
  };
}

export function App() {
  const embedParams = useMemo(() => parseEmbedParams(), []);

  const engine = useMemo(
    () =>
      new SandsOfAmunEngine({
        initialBalance: embedParams.initialBalance,
        defaultBet: embedParams.defaultBet,
        currency: embedParams.currency,
        persistKey: embedParams.isEmbed ? null : 'sands_of_amun_state_v1',
      }),
    [embedParams]
  );

  const soundEngine = useMemo(() => new EgyptianSoundEngine(), []);
  const slotRef = useRef<SandsOfAmunSlotHandle>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('play');
  const [gameState, setGameState] = useState<SlotGameState>(() => engine.getState());
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [musicEnabled, setMusicEnabled] = useState(true);
  const [sdkEvents, setSdkEvents] = useState<LoggedSdkEvent[]>([]);
  const [backdropError, setBackdropError] = useState(false);
  const eventIdRef = useRef(0);

  useEffect(() => {
    registerGlobalSDK();
  }, []);

  useEffect(() => {
    const pushEvent = (event: SlotEventName, summary: string) => {
      const now = new Date();
      const time = now.toTimeString().slice(0, 8);
      eventIdRef.current += 1;
      setSdkEvents((prev) =>
        [{ id: eventIdRef.current, event, time, summary }, ...prev].slice(0, 40)
      );
    };

    const unsubs = [
      engine.on('stateChange', (next) => setGameState(next)),
      engine.on('spinStart', ({ bet, isFreeSpin }) =>
        pushEvent('spinStart', isFreeSpin ? 'Free Spin started' : `Bet ${bet}`)
      ),
      engine.on('spinResult', (res) =>
        pushEvent(
          'spinResult',
          `Win ${res.totalWin} · Scatters ${res.scatterCount} · Expanded ${res.expandedColumns.length}`
        )
      ),
      engine.on('win', ({ amount, isBigWin }) =>
        pushEvent('win', `${isBigWin ? 'Royal Win' : 'Win'} +${amount}`)
      ),
      engine.on('freeSpinsTriggered', ({ spinsAwarded, totalRemaining }) =>
        pushEvent('freeSpinsTriggered', `+${spinsAwarded} spins (total ${totalRemaining})`)
      ),
      engine.on('expandingJackpot', ({ tier, payout, launchesWheel }) =>
        pushEvent(
          'expandingJackpot',
          launchesWheel ? '3 Pillars -> Wheel of Ra' : `${tier} Jackpot +${payout}`
        )
      ),
      engine.on('bonusComplete', ({ type, totalAwarded, extraFreeSpins }) =>
        pushEvent(
          'bonusComplete',
          `${type} awarded +${totalAwarded}${extraFreeSpins ? ` & +${extraFreeSpins} FS` : ''}`
        )
      ),
    ];

    return () => unsubs.forEach((u) => u());
  }, [engine]);

  useEffect(() => {
    return attachEmbedBridge(engine, {
      onSpinCommand: () => slotRef.current?.spin(),
      onTriggerFeatureCommand: (feature) => {
        setActiveTab('play');
        window.setTimeout(() => slotRef.current?.spin(feature), 80);
      },
      onToggleSoundCommand: (enabled) => {
        setSoundEnabled((prev) => {
          const next = typeof enabled === 'boolean' ? enabled : !prev;
          soundEngine.setEnabled(next);
          return next;
        });
      },
    });
  }, [engine, soundEngine]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundEngine.setEnabled(next);
      if (next) soundEngine.playButtonClick();
      return next;
    });
  }, [soundEngine]);

  const handleToggleMusic = useCallback(() => {
    setMusicEnabled((prev) => {
      const next = !prev;
      soundEngine.setMusicEnabled(next);
      if (next) {
        soundEngine.unlockAudio();
        if (!soundEnabled) {
          setSoundEnabled(true);
          soundEngine.setEnabled(true);
        }
      }
      return next;
    });
  }, [soundEngine, soundEnabled]);

  const handleTriggerFeatureAndPlay = useCallback(
    (feature: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT') => {
      setActiveTab('play');
      window.setTimeout(() => {
        slotRef.current?.spin(feature);
      }, 120);
    },
    []
  );

  // Chromeless iframe embed mode (`?embed=1`) — includes ancient background music & SFX toggles inside cabinet
  if (embedParams.isEmbed) {
    return (
      <div className="min-h-screen w-full bg-[#0B0A09] flex items-center justify-center p-3">
        <SandsOfAmunSlot
          ref={slotRef}
          engine={engine}
          soundEngine={soundEngine}
          soundEnabled={soundEnabled}
          musicEnabled={musicEnabled}
          onSoundChange={setSoundEnabled}
          onMusicChange={setMusicEnabled}
          compact
        />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0B0A09] text-[#F4ECE0] overflow-x-hidden">
      <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
        {!backdropError ? (
          <img
            src={TEMPLE_BACKDROP_URL}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setBackdropError(true)}
            className="w-full h-full object-cover opacity-32"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-b from-[#1B140C] via-[#0E0B08] to-[#090807]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B0A09]/85 via-[#0B0A09]/70 to-[#0B0A09]/95" />
      </div>

      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-30 border-b border-[#2C2317] bg-[#0D0B09]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('play')}
            className="font-display text-lg sm:text-xl font-bold tracking-[0.06em] text-[#FCE394] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Sands of Amun
          </button>

          <nav
            aria-label="Primary navigation"
            className="flex items-center gap-4 sm:gap-7 text-sm font-medium overflow-x-auto"
          >
            {(
              [
                { id: 'play', label: 'Play' },
                { id: 'paytable', label: 'Paytable' },
                { id: 'rules', label: 'Bonus Rules' },
                { id: 'sdk', label: 'SDK & API' },
              ] as { id: AppTab; label: string }[]
            ).map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playButtonClick();
                    setActiveTab(item.id);
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#E5B84B] text-[#FFE28A]'
                      : 'border-transparent text-[#BCAE98] hover:text-[#F4ECE0]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              aria-pressed={soundEnabled}
              className="h-10 px-4 rounded-lg border border-[#4D3B21] bg-[#18130D] text-xs font-semibold text-[#F4DDA0] hover:border-[#D9A73B] flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-4 h-4 text-[#F5C84C]" />
                  <span>Sound On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4 text-[#8E7F6B]" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {activeTab === 'play' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8">
              <SandsOfAmunSlot
                ref={slotRef}
                engine={engine}
                soundEngine={soundEngine}
                soundEnabled={soundEnabled}
                musicEnabled={musicEnabled}
                onSoundChange={setSoundEnabled}
                onMusicChange={setMusicEnabled}
              />
            </div>

            <aside className="lg:col-span-4 space-y-6">
              <div className="rounded-xl border border-[#322719] bg-[#14100C]/92 p-5 space-y-4">
                <div className="border-b border-[#2A2116] pb-3">
                  <h2 className="font-display text-lg font-bold text-[#FCE394]">
                    Sanctuary Ledger
                  </h2>
                  <p className="text-xs text-[#9E8E76] mt-0.5">
                    Progress and progressive jackpots save automatically.
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-y-4 gap-x-3 text-xs">
                  <div>
                    <dt className="text-[#8E7F6B]">Total Spins</dt>
                    <dd className="font-mono tabular-nums text-base font-bold text-[#F4ECE0] mt-0.5">
                      {gameState.totalSpins.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#8E7F6B]">Biggest Win</dt>
                    <dd className="font-mono tabular-nums text-base font-bold text-[#FFE28A] mt-0.5">
                      {gameState.biggestWin.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#8E7F6B]">Total Wagered</dt>
                    <dd className="font-mono tabular-nums text-sm font-semibold text-[#D6C7B2] mt-0.5">
                      {gameState.totalWagered.toLocaleString()} {gameState.currency}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#8E7F6B]">Total Won</dt>
                    <dd className="font-mono tabular-nums text-sm font-semibold text-[#5BF0E2] mt-0.5">
                      {gameState.totalWon.toLocaleString()} {gameState.currency}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#2A2116]">
                  <button
                    type="button"
                    onClick={handleToggleMusic}
                    aria-pressed={musicEnabled}
                    className={`h-10 px-3.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                      musicEnabled
                        ? 'border-[#25D0C1] bg-[#0F2A29] text-[#6FF5E8]'
                        : 'border-[#3E311F] bg-[#19140E] text-[#C8B8A0] hover:text-[#F4ECE0]'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5" />
                    <span>{musicEnabled ? 'Ancient Music On' : 'Ancient Music Off'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playButtonClick();
                      engine.resetGame();
                    }}
                    className="h-10 px-3.5 rounded-lg border border-[#3E311F] bg-[#19140E] text-xs font-semibold text-[#C8B8A0] hover:text-[#F4ECE0] flex items-center gap-1.5 transition-colors whitespace-nowrap ml-auto cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Session</span>
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[#322719] bg-[#14100C]/92 p-5 space-y-3.5">
                <div>
                  <h2 className="font-display text-base font-bold text-[#F5E2B0]">
                    Instant Feature Preview
                  </h2>
                  <p className="text-xs text-[#9E8E76] mt-0.5">
                    Experience every bonus mechanic immediately or inspect its SDK & API triggers.
                  </p>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => slotRef.current?.spin('FREE_SPINS')}
                    className="w-full h-10 px-3.5 rounded-lg border border-[#245A58] bg-[#102625] text-xs font-semibold text-[#6FF5E8] hover:border-[#39E0D2] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Sparkles className="w-3.5 h-3.5" />
                      Scarab Free Spins
                    </span>
                    <span className="text-[11px] text-[#8CD9D2]">8 Spins</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => slotRef.current?.spin('CANOPIC_BONUS')}
                    className="w-full h-10 px-3.5 rounded-lg border border-[#5A441E] bg-[#21190C] text-xs font-semibold text-[#FCE18C] hover:border-[#E5B84B] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Sparkles className="w-3.5 h-3.5" />
                      Chamber of Canopic Jars
                    </span>
                    <span className="text-[11px] text-[#C9A86A]">Pick Bonus</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => slotRef.current?.spin('EXPANDING_JACKPOT')}
                    className="w-full h-10 px-3.5 rounded-lg border border-[#725017] bg-[#281C09] text-xs font-semibold text-[#FFE38A] hover:border-[#F5C84C] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Sparkles className="w-3.5 h-3.5" />
                      Expanding Jackpot Wheel
                    </span>
                    <span className="text-[11px] text-[#D7B26B]">Wheel of Ra</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-[#2A2116] flex items-center justify-between text-xs text-[#9E8E76]">
                  <span>Want to integrate via SDK or API?</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('sdk')}
                    className="font-semibold text-[#F5C84C] hover:text-[#FFE38A] underline underline-offset-2 whitespace-nowrap cursor-pointer"
                  >
                    Open SDK & API
                  </button>
                </div>
              </div>
            </aside>
          </div>
        )}

        {activeTab === 'paytable' && (
          <PaytableView
            currentBet={gameState.bet}
            currency={gameState.currency}
            mode="paytable"
          />
        )}

        {activeTab === 'rules' && (
          <PaytableView
            currentBet={gameState.bet}
            currency={gameState.currency}
            mode="rules"
          />
        )}

        {activeTab === 'sdk' && (
          <SdkPlaygroundView
            engine={engine}
            state={gameState}
            events={sdkEvents}
            onTriggerFeatureAndPlay={handleTriggerFeatureAndPlay}
            onClearEvents={() => setSdkEvents([])}
          />
        )}
      </main>

      <footer className="relative z-10 border-t border-[#251E15] bg-[#0B0907]/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#887A65]">
          <span>Sands of Amun · 3×3 Ancient Egypt Slot, SDK & REST API</span>
          <div className="flex items-center gap-3">
            <span>Press Space to Spin</span>
            <span aria-hidden="true">·</span>
            <span>For entertainment & developer integration</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
