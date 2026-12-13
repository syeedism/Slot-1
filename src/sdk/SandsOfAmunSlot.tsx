import React, { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { CanopicBonusModal } from '../components/CanopicBonusModal';
import {
  GoldenParticlesCanvas,
  type ParticleBurstSignal,
} from '../components/GoldenParticlesCanvas';
import { SlotMachine3x3 } from '../components/SlotMachine3x3';
import { WheelOfRaModal } from '../components/WheelOfRaModal';
import { SandsOfAmunEngine } from './engine';
import { EgyptianSoundEngine } from './soundEngine';
import { SYMBOLS } from './symbols';
import type {
  SlotConfig,
  SlotGameState,
  SpinResult,
  SymbolId,
} from './types';

export interface SandsOfAmunSlotHandle {
  spin: (forcedFeature?: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT') => void;
  getState: () => SlotGameState;
  getEngine: () => SandsOfAmunEngine;
  toggleSound: (enabled?: boolean) => void;
  toggleMusic: (enabled?: boolean) => void;
}

export interface SandsOfAmunSlotProps {
  /** Optional pre-created engine instance (recommended when sharing state with host UI) */
  engine?: SandsOfAmunEngine;
  /** Optional sound synthesizer instance */
  soundEngine?: EgyptianSoundEngine;
  /** Configuration used if creating an internal engine */
  config?: SlotConfig;
  /** Controlled sound effects enabled flag */
  soundEnabled?: boolean;
  /** Controlled ancient background music enabled flag */
  musicEnabled?: boolean;
  /** Notify parent when user toggles sound inside widget */
  onSoundChange?: (enabled: boolean) => void;
  /** Notify parent when user toggles music inside widget */
  onMusicChange?: (enabled: boolean) => void;
  /** Callback fired after every completed spin reveal */
  onSpinComplete?: (result: SpinResult) => void;
  /** Callback fired whenever balance changes */
  onBalanceChange?: (balance: number) => void;
  /** Compact mode for iframe / tight embeds */
  compact?: boolean;
}

export const SandsOfAmunSlot = React.forwardRef<SandsOfAmunSlotHandle, SandsOfAmunSlotProps>(
  (
    {
      engine: externalEngine,
      soundEngine: externalSound,
      config,
      soundEnabled: controlledSound,
      musicEnabled: controlledMusic,
      onSoundChange,
      onMusicChange,
      onSpinComplete,
      onBalanceChange,
      compact = false,
    },
    ref
  ) => {
    const internalEngineRef = useRef<SandsOfAmunEngine | null>(null);
    if (!externalEngine && !internalEngineRef.current) {
      internalEngineRef.current = new SandsOfAmunEngine(config);
    }
    const engine = externalEngine ?? internalEngineRef.current!;

    const internalSoundRef = useRef<EgyptianSoundEngine | null>(null);
    if (!externalSound && !internalSoundRef.current) {
      internalSoundRef.current = new EgyptianSoundEngine();
    }
    const sound = externalSound ?? internalSoundRef.current!;

    const [gameState, setGameState] = useState<SlotGameState>(() => engine.getState());
    const [displayGrid, setDisplayGrid] = useState<SymbolId[][]>(() => engine.getState().grid);
    const [spinningCols, setSpinningCols] = useState<[boolean, boolean, boolean]>([
      false,
      false,
      false,
    ]);
    const [landedCols, setLandedCols] = useState<[boolean, boolean, boolean]>([
      false,
      false,
      false,
    ]);
    const [isSpinning, setIsSpinning] = useState(false);
    const [activeResult, setActiveResult] = useState<SpinResult | null>(null);
    const [bannerText, setBannerText] = useState<string | null>(null);
    const [bannerTone, setBannerTone] = useState<'gold' | 'teal' | 'neutral'>('neutral');
    const [autoSpin, setAutoSpin] = useState(false);
    const [turbo, setTurbo] = useState(false);
    const [localSound, setLocalSound] = useState(() => sound.isEnabled());
    const [localMusic, setLocalMusic] = useState(() => sound.isMusicEnabled());
    const [burst, setBurst] = useState<ParticleBurstSignal | null>(null);
    const [showCanopicModal, setShowCanopicModal] = useState(false);
    const [showWheelModal, setShowWheelModal] = useState(false);

    const soundOn = controlledSound ?? localSound;
    const musicOn = controlledMusic ?? localMusic;

    const timersRef = useRef<number[]>([]);
    const isSpinningRef = useRef(false);
    const burstCounterRef = useRef(0);

    const emitBurst = useCallback((intensity: ParticleBurstSignal['intensity']) => {
      burstCounterRef.current += 1;
      setBurst({ id: burstCounterRef.current, intensity });
    }, []);

    useEffect(() => {
      sound.setEnabled(soundOn);
    }, [sound, soundOn]);

    useEffect(() => {
      sound.setMusicEnabled(musicOn);
    }, [sound, musicOn]);

    // Auto-unlock ancient background music on first user gesture anywhere in the game
    useEffect(() => {
      const handleFirstGesture = () => {
        if (sound.isEnabled() && sound.isMusicEnabled()) {
          sound.unlockAudio();
        }
      };
      window.addEventListener('pointerdown', handleFirstGesture, { once: true });
      window.addEventListener('keydown', handleFirstGesture, { once: true });
      return () => {
        window.removeEventListener('pointerdown', handleFirstGesture);
        window.removeEventListener('keydown', handleFirstGesture);
      };
    }, [sound]);

    useEffect(() => {
      const unsubState = engine.on('stateChange', (nextState) => {
        setGameState(nextState);
        if (!isSpinningRef.current) {
          setDisplayGrid(nextState.grid);
        }
      });

      const unsubBal = engine.on('balanceChange', ({ balance }) => {
        onBalanceChange?.(balance);
      });

      return () => {
        unsubState();
        unsubBal();
      };
    }, [engine, onBalanceChange]);

    useEffect(() => {
      return () => {
        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];
      };
    }, []);

    const handleToggleSound = useCallback(
      (forced?: boolean) => {
        const next = typeof forced === 'boolean' ? forced : !soundOn;
        setLocalSound(next);
        sound.setEnabled(next);
        onSoundChange?.(next);
        if (next) sound.playButtonClick();
      },
      [soundOn, sound, onSoundChange]
    );

    const handleToggleMusic = useCallback(
      (forced?: boolean) => {
        const next = typeof forced === 'boolean' ? forced : !musicOn;
        setLocalMusic(next);
        sound.setMusicEnabled(next);
        onMusicChange?.(next);
        if (next) sound.unlockAudio();
      },
      [musicOn, sound, onMusicChange]
    );

    const triggerSpin = useCallback(
      (forcedFeature?: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT') => {
        if (isSpinningRef.current) return;
        if (showCanopicModal || showWheelModal) return;

        sound.unlockAudio();

        const result = engine.spin(forcedFeature);
        if (!result) {
          setAutoSpin(false);
          setBannerTone('neutral');
          setBannerText('Insufficient balance for current wager — add credits or lower bet.');
          return;
        }

        timersRef.current.forEach((id) => window.clearTimeout(id));
        timersRef.current = [];

        isSpinningRef.current = true;
        setIsSpinning(true);
        setActiveResult(null);
        setLandedCols([false, false, false]);
        setSpinningCols([true, true, true]);
        setBannerTone(result.isFreeSpin ? 'teal' : 'neutral');
        setBannerText(
          result.isFreeSpin
            ? `Free Spin active (${result.freeSpinMultiplier}× win multiplier)...`
            : 'Spinning the sanctuary reels...'
        );

        sound.playSpinStart();

        // Subtle rhythmic reel tick during smooth continuous CSS ribbon scroll
        const tickInterval = window.setInterval(() => {
          sound.playReelTick();
        }, turbo ? 85 : 115);

        const spinningColsRef = { current: [true, true, true] as [boolean, boolean, boolean] };

        const col0Special =
          result.rawGrid[0].includes('SCATTER') || result.rawGrid[0].includes('JACKPOT');
        const col1Special =
          result.rawGrid[1].includes('SCATTER') || result.rawGrid[1].includes('JACKPOT');
        const suspenseThird = col0Special && col1Special;

        const t0 = turbo ? 280 : 540;
        const t1 = turbo ? 500 : 900;
        const t2 = turbo ? 720 : suspenseThird ? 1480 : 1240;

        const stopColumn = (colIdx: 0 | 1 | 2, delayMs: number) => {
          const id = window.setTimeout(() => {
            spinningColsRef.current[colIdx] = false;
            setSpinningCols([...spinningColsRef.current] as [boolean, boolean, boolean]);
            setDisplayGrid((prev) => {
              const next = prev.map((c) => [...c]);
              next[colIdx] = [...result.rawGrid[colIdx]];
              return next;
            });
            setLandedCols((prev) => {
              const next: [boolean, boolean, boolean] = [...prev];
              next[colIdx] = true;
              return next;
            });

            const colHasSpecial =
              result.rawGrid[colIdx].includes('SCATTER') ||
              result.rawGrid[colIdx].includes('JACKPOT') ||
              result.rawGrid[colIdx].includes('WILD');
            sound.playReelStop(colIdx, colHasSpecial);

            if (result.rawGrid[colIdx].includes('SCATTER')) {
              sound.playScarabChime(colIdx + 1);
            }
          }, delayMs);
          timersRef.current.push(id);
        };

        stopColumn(0, t0);
        stopColumn(1, t1);
        stopColumn(2, t2);

        const settleDelay = t2 + (result.expandedColumns.length > 0 ? 360 : 150);
        const settleId = window.setTimeout(() => {
          window.clearInterval(tickInterval);
          isSpinningRef.current = false;
          setIsSpinning(false);
          setDisplayGrid(result.grid);
          setActiveResult(result);

          if (result.triggeredWheelOfRa) {
            sound.playExpandingJackpot();
            emitBurst('jackpot');
            setAutoSpin(false);
            setBannerTone('gold');
            setBannerText('Three Anubis Pillars Expanded — Opening Wheel of Ra!');
            const openWheelId = window.setTimeout(() => setShowWheelModal(true), 860);
            timersRef.current.push(openWheelId);
          } else if (result.expandingJackpotTier) {
            sound.playExpandingJackpot();
            emitBurst('jackpot');
            setBannerTone('gold');
            setBannerText(
              `Expanding Anubis ${result.expandingJackpotTier} Jackpot — Won ${result.totalWin.toLocaleString()} ${engine.getState().currency}!`
            );
          } else if (result.triggeredFreeSpins > 0) {
            sound.playFreeSpinsTrigger();
            emitBurst('scatter');
            setBannerTone('teal');
            setBannerText(
              `${result.scatterCount} Winged Scarabs — ${result.triggeredFreeSpins} Free Spins Unlocked (+${result.totalWin.toLocaleString()} ${engine.getState().currency})!`
            );
          } else if (result.triggeredCanopicBonus) {
            sound.playFreeSpinsTrigger();
            emitBurst('scatter');
            setAutoSpin(false);
            setBannerTone('teal');
            setBannerText('Scarab Vault Full — Entering Chamber of Canopic Jars!');
            const openCanopicId = window.setTimeout(() => setShowCanopicModal(true), 800);
            timersRef.current.push(openCanopicId);
          } else if (result.totalWin > 0) {
            const isBig = result.totalWin >= result.bet * 8;
            sound.playWin(isBig);
            sound.playCoinCascade(isBig ? 9 : 5);
            emitBurst(isBig ? 'big' : 'win');
            setBannerTone('gold');
            const topSym = result.lineWins[0]
              ? SYMBOLS[result.lineWins[0].symbol].name
              : 'Scarab Scatter';
            setBannerText(
              `${isBig ? 'Royal Win' : 'Winning Spin'} — ${topSym} paid ${result.totalWin.toLocaleString()} ${engine.getState().currency}`
            );
          } else {
            setBannerTone('neutral');
            setBannerText(
              result.scatterCount === 1
                ? '1 Winged Scarab charged the Scarab Vault.'
                : 'No payline match — spin again.'
            );
          }

          onSpinComplete?.(result);
        }, settleDelay);

        timersRef.current.push(settleId);
        timersRef.current.push(
          window.setTimeout(() => {
            window.clearInterval(tickInterval);
          }, settleDelay + 50)
        );
      },
      [engine, sound, turbo, emitBurst, onSpinComplete, showCanopicModal, showWheelModal]
    );

    useImperativeHandle(
      ref,
      () => ({
        spin: (forcedFeature) => triggerSpin(forcedFeature),
        getState: () => engine.getState(),
        getEngine: () => engine,
        toggleSound: (enabled) => handleToggleSound(enabled),
        toggleMusic: (enabled) => handleToggleMusic(enabled),
      }),
      [triggerSpin, engine, handleToggleSound, handleToggleMusic]
    );

    useEffect(() => {
      if (!autoSpin || isSpinning || showCanopicModal || showWheelModal) return;
      if (!engine.canSpin()) {
        setAutoSpin(false);
        return;
      }
      const delay = turbo ? 520 : 950;
      const id = window.setTimeout(() => {
        triggerSpin();
      }, delay);
      return () => window.clearTimeout(id);
    }, [autoSpin, isSpinning, showCanopicModal, showWheelModal, turbo, engine, triggerSpin, gameState.balance, gameState.freeSpinsRemaining]);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code !== 'Space') return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
        if (showCanopicModal || showWheelModal) return;
        e.preventDefault();
        triggerSpin();
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [triggerSpin, showCanopicModal, showWheelModal]);

    const handleStepBet = (dir: -1 | 1) => {
      sound.playButtonClick();
      engine.stepBet(dir);
    };

    const handleMaxBet = () => {
      sound.playButtonClick();
      engine.setMaxBet();
    };

    const handleAddCredits = () => {
      sound.unlockAudio();
      sound.playCoinCascade(5);
      engine.addCredits(1000, 'user_refill');
      setBannerTone('gold');
      setBannerText(`Added 1,000 ${gameState.currency} to your balance.`);
    };

    const handlePickJar = (index: number) => {
      const updated = engine.pickCanopicJar(index);
      if (!updated) return;
      const picked = updated.jars[index];
      sound.playJarOpen(picked.rewardType === 'MUMMY_SEAL');
      if (picked.rewardType !== 'MUMMY_SEAL') {
        emitBurst(picked.rewardType === 'SCARAB_KEY' ? 'big' : 'win');
      }
    };

    const handleCollectCanopic = () => {
      const awarded = gameState.canopicBonus?.totalAwarded ?? 0;
      sound.playCoinCascade(8);
      emitBurst('big');
      engine.closeCanopicBonus();
      setShowCanopicModal(false);
      setBannerTone('gold');
      setBannerText(
        `Claimed ${awarded.toLocaleString()} ${gameState.currency} from the Chamber of Canopic Jars!`
      );
    };

    const handleSpinWheel = () => {
      sound.playSpinStart();
      engine.spinWheelOfRa();
    };

    const handleWheelFinished = useCallback(() => {
      engine.completeWheelOfRa();
      sound.playExpandingJackpot();
      emitBurst('jackpot');
    }, [engine, sound, emitBurst]);

    const handleCollectWheel = () => {
      const awarded = gameState.wheelOfRa?.awardedAmount ?? 0;
      sound.playCoinCascade(10);
      engine.closeWheelOfRa();
      setShowWheelModal(false);
      setBannerTone('gold');
      setBannerText(
        `Wheel of Ra awarded ${awarded.toLocaleString()} ${gameState.currency}!`
      );
    };

    return (
      <div className={`relative w-full ${compact ? '' : 'py-1'}`}>
        <GoldenParticlesCanvas burst={burst} />

        <SlotMachine3x3
          state={gameState}
          displayGrid={displayGrid}
          spinningCols={spinningCols}
          landedCols={landedCols}
          isSpinning={isSpinning}
          autoSpin={autoSpin}
          turbo={turbo}
          soundEnabled={soundOn}
          musicEnabled={musicOn}
          activeResult={activeResult}
          bannerText={bannerText}
          bannerTone={bannerTone}
          onSpin={() => triggerSpin()}
          onStepBet={handleStepBet}
          onMaxBet={handleMaxBet}
          onToggleAutoSpin={() => {
            sound.playButtonClick();
            setAutoSpin((prev) => !prev);
          }}
          onToggleTurbo={() => {
            sound.playButtonClick();
            setTurbo((prev) => !prev);
          }}
          onToggleSound={() => handleToggleSound()}
          onToggleMusic={() => handleToggleMusic()}
          onAddCredits={handleAddCredits}
        />

        <AnimatePresence>
          {showCanopicModal && gameState.canopicBonus && (
            <CanopicBonusModal
              bonus={gameState.canopicBonus}
              currency={gameState.currency}
              onPickJar={handlePickJar}
              onCollect={handleCollectCanopic}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showWheelModal && gameState.wheelOfRa && (
            <WheelOfRaModal
              wheel={gameState.wheelOfRa}
              currency={gameState.currency}
              onSpinWheel={handleSpinWheel}
              onSpinAnimationFinished={handleWheelFinished}
              onWheelTick={(pitch) => sound.playWheelTick(pitch)}
              onCollect={handleCollectWheel}
            />
          )}
        </AnimatePresence>
      </div>
    );
  }
);

SandsOfAmunSlot.displayName = 'SandsOfAmunSlot';
