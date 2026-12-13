import { DEFAULT_GRID, PAYLINES, SYMBOLS, SYMBOL_ORDER, WHEEL_OF_RA_SEGMENTS } from './constants.ts';
import type {
  CanopicBonusState,
  CanopicJarItem,
  GridCoord,
  JackpotPools,
  JackpotTier,
  PaylineWin,
  SlotConfig,
  SlotEventMap,
  SlotEventName,
  SlotGameState,
  SpinResult,
  SymbolId,
  WheelOfRaState,
} from './types.ts';

const DEFAULT_BET_OPTIONS = [5, 10, 25, 50, 100, 250];
const DEFAULT_JACKPOT_SEEDS: JackpotPools = {
  MINI: 250,
  MINOR: 850,
  MAJOR: 3200,
  GRAND: 12500,
};

type Listener<K extends SlotEventName> = (payload: SlotEventMap[K]) => void;

export class SandsOfAmunEngine {
  private state: SlotGameState;
  private rng: () => number;
  private persistKey: string | null;
  private initialBalance: number;
  private jackpotSeeds: JackpotPools;
  private listeners: Map<SlotEventName, Set<Listener<SlotEventName>>> = new Map();
  private spinCounter = 0;

  constructor(config: SlotConfig = {}) {
    this.rng = config.rng ?? Math.random;
    this.persistKey =
      config.persistKey === undefined ? 'sands_of_amun_state_v1' : config.persistKey;
    this.initialBalance = config.initialBalance ?? 2500;
    this.jackpotSeeds = {
      MINI: config.jackpotSeeds?.MINI ?? DEFAULT_JACKPOT_SEEDS.MINI,
      MINOR: config.jackpotSeeds?.MINOR ?? DEFAULT_JACKPOT_SEEDS.MINOR,
      MAJOR: config.jackpotSeeds?.MAJOR ?? DEFAULT_JACKPOT_SEEDS.MAJOR,
      GRAND: config.jackpotSeeds?.GRAND ?? DEFAULT_JACKPOT_SEEDS.GRAND,
    };

    const betOptions =
      config.betOptions && config.betOptions.length > 0
        ? config.betOptions
        : DEFAULT_BET_OPTIONS;
    const defaultBet =
      config.defaultBet && betOptions.includes(config.defaultBet)
        ? config.defaultBet
        : betOptions[Math.min(2, betOptions.length - 1)];

    const baseState: SlotGameState = {
      balance: this.initialBalance,
      bet: defaultBet,
      betOptions,
      currency: config.currency ?? 'GC',
      grid: cloneGrid(DEFAULT_GRID),
      expandedColumns: [],
      phase: 'IDLE',
      freeSpinsRemaining: 0,
      freeSpinsTotal: 0,
      freeSpinMultiplier: 1,
      freeSpinsWinTotal: 0,
      scarabMeter: 2,
      scarabMeterMax: 6,
      jackpots: { ...this.jackpotSeeds },
      lastSpin: null,
      canopicBonus: null,
      wheelOfRa: null,
      totalSpins: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
    };

    this.state = this.loadPersisted(baseState);
  }

  /* -------------------------------------------------------------------------- */
  /*                               Event Emitter                                */
  /* -------------------------------------------------------------------------- */

  public on<K extends SlotEventName>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as Listener<SlotEventName>);
    return () => this.off(event, listener);
  }

  public off<K extends SlotEventName>(event: K, listener: Listener<K>): void {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(listener as Listener<SlotEventName>);
    }
  }

  private emit<K extends SlotEventName>(event: K, payload: SlotEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch {
        // Keep engine resilient to consumer listener errors
      }
    });
  }

  /* -------------------------------------------------------------------------- */
  /*                            State & Persistence                             */
  /* -------------------------------------------------------------------------- */

  public getState(): SlotGameState {
    return {
      ...this.state,
      grid: cloneGrid(this.state.grid),
      expandedColumns: [...this.state.expandedColumns],
      jackpots: { ...this.state.jackpots },
      canopicBonus: this.state.canopicBonus
        ? {
            ...this.state.canopicBonus,
            jars: this.state.canopicBonus.jars.map((j) => ({ ...j })),
          }
        : null,
      wheelOfRa: this.state.wheelOfRa ? { ...this.state.wheelOfRa } : null,
    };
  }

  public exportState(): string {
    return JSON.stringify(this.getState(), null, 2);
  }

  public importState(serialized: string): SlotGameState {
    const parsed = JSON.parse(serialized) as Partial<SlotGameState>;
    this.state = {
      ...this.state,
      ...parsed,
      phase: 'IDLE',
      canopicBonus: null,
      wheelOfRa: null,
    };
    this.persist();
    this.emit('stateChange', this.getState());
    return this.getState();
  }

  private loadPersisted(fallback: SlotGameState): SlotGameState {
    if (!this.persistKey || typeof window === 'undefined') return fallback;
    try {
      const raw = window.localStorage.getItem(this.persistKey);
      if (!raw) return fallback;
      const saved = JSON.parse(raw) as Partial<SlotGameState>;
      return {
        ...fallback,
        balance: typeof saved.balance === 'number' ? saved.balance : fallback.balance,
        bet:
          typeof saved.bet === 'number' && fallback.betOptions.includes(saved.bet)
            ? saved.bet
            : fallback.bet,
        scarabMeter:
          typeof saved.scarabMeter === 'number'
            ? Math.max(0, Math.min(fallback.scarabMeterMax - 1, saved.scarabMeter))
            : fallback.scarabMeter,
        freeSpinsRemaining:
          typeof saved.freeSpinsRemaining === 'number' ? saved.freeSpinsRemaining : 0,
        freeSpinsTotal:
          typeof saved.freeSpinsTotal === 'number' ? saved.freeSpinsTotal : 0,
        freeSpinMultiplier:
          typeof saved.freeSpinMultiplier === 'number' ? saved.freeSpinMultiplier : 1,
        freeSpinsWinTotal:
          typeof saved.freeSpinsWinTotal === 'number' ? saved.freeSpinsWinTotal : 0,
        jackpots: saved.jackpots ? { ...fallback.jackpots, ...saved.jackpots } : fallback.jackpots,
        totalSpins: typeof saved.totalSpins === 'number' ? saved.totalSpins : 0,
        totalWagered: typeof saved.totalWagered === 'number' ? saved.totalWagered : 0,
        totalWon: typeof saved.totalWon === 'number' ? saved.totalWon : 0,
        biggestWin: typeof saved.biggestWin === 'number' ? saved.biggestWin : 0,
      };
    } catch {
      return fallback;
    }
  }

  private persist(): void {
    if (!this.persistKey || typeof window === 'undefined') return;
    try {
      const snapshot = {
        balance: this.state.balance,
        bet: this.state.bet,
        scarabMeter: this.state.scarabMeter,
        freeSpinsRemaining: this.state.freeSpinsRemaining,
        freeSpinsTotal: this.state.freeSpinsTotal,
        freeSpinMultiplier: this.state.freeSpinMultiplier,
        freeSpinsWinTotal: this.state.freeSpinsWinTotal,
        jackpots: this.state.jackpots,
        totalSpins: this.state.totalSpins,
        totalWagered: this.state.totalWagered,
        totalWon: this.state.totalWon,
        biggestWin: this.state.biggestWin,
      };
      window.localStorage.setItem(this.persistKey, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota issues in restricted iframes
    }
  }

  /* -------------------------------------------------------------------------- */
  /*                             Bet & Balance API                              */
  /* -------------------------------------------------------------------------- */

  public setBet(bet: number): boolean {
    if (this.state.freeSpinsRemaining > 0) return false;
    if (!this.state.betOptions.includes(bet)) return false;
    this.state.bet = bet;
    this.persist();
    this.emit('stateChange', this.getState());
    return true;
  }

  public stepBet(direction: -1 | 1): number {
    if (this.state.freeSpinsRemaining > 0) return this.state.bet;
    const idx = this.state.betOptions.indexOf(this.state.bet);
    const nextIdx = Math.max(0, Math.min(this.state.betOptions.length - 1, idx + direction));
    this.state.bet = this.state.betOptions[nextIdx];
    this.persist();
    this.emit('stateChange', this.getState());
    return this.state.bet;
  }

  public setMaxBet(): number {
    if (this.state.freeSpinsRemaining > 0) return this.state.bet;
    const affordable = [...this.state.betOptions]
      .reverse()
      .find((b) => b <= this.state.balance);
    this.state.bet = affordable ?? this.state.betOptions[this.state.betOptions.length - 1];
    this.persist();
    this.emit('stateChange', this.getState());
    return this.state.bet;
  }

  public setBalance(amount: number, reason = 'external_set'): number {
    const safe = Math.max(0, Math.round(amount));
    const delta = safe - this.state.balance;
    this.state.balance = safe;
    this.persist();
    this.emit('balanceChange', { balance: this.state.balance, delta, reason });
    this.emit('stateChange', this.getState());
    return this.state.balance;
  }

  public addCredits(amount: number, reason = 'credit_topup'): number {
    return this.setBalance(this.state.balance + amount, reason);
  }

  public resetGame(): SlotGameState {
    this.state = {
      ...this.state,
      balance: this.initialBalance,
      grid: cloneGrid(DEFAULT_GRID),
      expandedColumns: [],
      phase: 'IDLE',
      freeSpinsRemaining: 0,
      freeSpinsTotal: 0,
      freeSpinMultiplier: 1,
      freeSpinsWinTotal: 0,
      scarabMeter: 2,
      jackpots: { ...this.jackpotSeeds },
      lastSpin: null,
      canopicBonus: null,
      wheelOfRa: null,
      totalSpins: 0,
      totalWagered: 0,
      totalWon: 0,
      biggestWin: 0,
    };
    this.persist();
    this.emit('balanceChange', {
      balance: this.state.balance,
      delta: 0,
      reason: 'reset',
    });
    this.emit('stateChange', this.getState());
    return this.getState();
  }

  /* -------------------------------------------------------------------------- */
  /*                              Core 3x3 Spin API                             */
  /* -------------------------------------------------------------------------- */

  public canSpin(): boolean {
    if (this.state.canopicBonus?.active || this.state.wheelOfRa?.active) return false;
    if (this.state.freeSpinsRemaining > 0) return true;
    return this.state.balance >= this.state.bet;
  }

  /**
   * Computes a complete 3x3 spin outcome immediately and updates state.
   * Visual reel animation layers can animate toward `result.grid` cleanly.
   */
  public spin(forcedFeature?: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT'): SpinResult | null {
    if (!forcedFeature && !this.canSpin()) return null;

    const isFreeSpin = this.state.freeSpinsRemaining > 0 && !forcedFeature;
    const bet = this.state.bet;

    this.emit('spinStart', { bet, isFreeSpin });

    // Deduct bet on paid spins & feed progressive jackpots
    if (!isFreeSpin) {
      if (!forcedFeature) {
        this.state.balance = Math.max(0, this.state.balance - bet);
        this.state.totalWagered += bet;
        this.emit('balanceChange', {
          balance: this.state.balance,
          delta: -bet,
          reason: 'wager',
        });
      }
      this.state.jackpots = {
        MINI: round2(this.state.jackpots.MINI + bet * 0.02),
        MINOR: round2(this.state.jackpots.MINOR + bet * 0.03),
        MAJOR: round2(this.state.jackpots.MAJOR + bet * 0.045),
        GRAND: round2(this.state.jackpots.GRAND + bet * 0.065),
      };
    } else {
      this.state.freeSpinsRemaining = Math.max(0, this.state.freeSpinsRemaining - 1);
    }

    const activeFreeSpinMult = isFreeSpin ? this.state.freeSpinMultiplier : 1;

    // 1. Roll 3x3 raw grid
    const rawGrid = forcedFeature
      ? this.buildForcedGrid(forcedFeature)
      : this.generateRandomGrid(isFreeSpin);

    // 2. Detect Expanding Wilds (during Free Spins) & Expanding Anubis Jackpot Pillars
    const grid = cloneGrid(rawGrid);
    const expandedColumns: { col: number; symbol: 'WILD' | 'JACKPOT' }[] = [];

    // Count Anubis jackpot columns
    const anubisCols: number[] = [];
    for (let col = 0; col < 3; col++) {
      if (rawGrid[col].includes('JACKPOT')) {
        anubisCols.push(col);
      }
    }

    let expandingJackpotTier: JackpotTier | null = null;
    let expandingJackpotPayout = 0;
    let triggeredWheelOfRa = false;

    // Expanding Jackpot triggers when 2+ columns have Anubis (or forced)
    const shouldExpandAnubis =
      forcedFeature === 'EXPANDING_JACKPOT' ||
      anubisCols.length === 3 ||
      (anubisCols.length === 2 && this.rng() < 0.72);

    if (shouldExpandAnubis && anubisCols.length >= 2) {
      anubisCols.forEach((col) => {
        grid[col] = ['JACKPOT', 'JACKPOT', 'JACKPOT'];
        expandedColumns.push({ col, symbol: 'JACKPOT' });
      });

      if (anubisCols.length === 3 || forcedFeature === 'EXPANDING_JACKPOT') {
        // All 3 columns expanded into golden pillars -> Launch Wheel of Ra!
        triggeredWheelOfRa = true;
      } else {
        // 2 expanded Anubis pillars -> Instant Mini or Minor Expanding Jackpot!
        expandingJackpotTier = this.rng() < 0.28 ? 'MINOR' : 'MINI';
        expandingJackpotPayout = Math.round(this.state.jackpots[expandingJackpotTier]);
        this.state.jackpots[expandingJackpotTier] = this.jackpotSeeds[expandingJackpotTier];
      }
    } else if (isFreeSpin) {
      // During Free Spins, Pharaoh Wilds expand to fill their entire column!
      for (let col = 0; col < 3; col++) {
        if (rawGrid[col].includes('WILD')) {
          grid[col] = ['WILD', 'WILD', 'WILD'];
          expandedColumns.push({ col, symbol: 'WILD' });
        }
      }
    }

    // 3. Evaluate all 5 paylines on the effective (post-expansion) grid
    const lineBet = bet / PAYLINES.length;
    const lineWins: PaylineWin[] = [];

    for (const line of PAYLINES) {
      const syms = line.coords.map((c) => grid[c.col][c.row]);
      // Scatters don't pay on paylines; they pay anywhere
      if (syms.includes('SCATTER')) continue;

      const nonWilds = syms.filter((s) => s !== 'WILD');
      let winningSym: SymbolId | null = null;
      let hasWild = false;

      if (nonWilds.length === 0) {
        // 3 Wilds on line!
        winningSym = 'WILD';
        hasWild = true;
      } else if (nonWilds.every((s) => s === nonWilds[0])) {
        winningSym = nonWilds[0];
        hasWild = syms.includes('WILD');
      }

      if (winningSym) {
        const basePayout = SYMBOLS[winningSym].payout3 * lineBet;
        const wildMult = hasWild && winningSym !== 'WILD' ? 2 : 1;
        const multiplierApplied = wildMult * activeFreeSpinMult;
        const payout = Math.round(basePayout * multiplierApplied);

        lineWins.push({
          lineId: line.id,
          lineName: line.name,
          symbol: winningSym,
          coords: line.coords,
          payout,
          hasWild,
          multiplierApplied,
        });
      }
    }

    // 4. Evaluate Scarab Scatters (anywhere on rawGrid)
    const scatterPositions: GridCoord[] = [];
    let jackpotSymbolCount = 0;
    for (let col = 0; col < 3; col++) {
      for (let row = 0; row < 3; row++) {
        if (rawGrid[col][row] === 'SCATTER') {
          scatterPositions.push({ col, row });
        }
        if (rawGrid[col][row] === 'JACKPOT') {
          jackpotSymbolCount++;
        }
      }
    }

    const scatterCount = scatterPositions.length;
    let scatterPayout = 0;
    let triggeredFreeSpins = 0;
    let triggeredCanopicBonus = false;

    if (scatterCount >= 3) {
      scatterPayout = Math.round(bet * SYMBOLS.SCATTER.payout3 * activeFreeSpinMult);
      triggeredFreeSpins = isFreeSpin ? 5 : 8;
    } else if (scatterCount === 2) {
      // 2 Scarabs award a subtle instant 1.5x scatter blessing
      scatterPayout = Math.round(bet * 1.5 * activeFreeSpinMult);
    }

    // Charge Scarab Relic Meter with every Scarab landed
    if (forcedFeature === 'CANOPIC_BONUS') {
      this.state.scarabMeter = this.state.scarabMeterMax;
      triggeredCanopicBonus = true;
    } else if (scatterCount > 0 && !triggeredWheelOfRa && triggeredFreeSpins === 0) {
      this.state.scarabMeter = Math.min(
        this.state.scarabMeterMax,
        this.state.scarabMeter + scatterCount
      );
      if (this.state.scarabMeter >= this.state.scarabMeterMax) {
        triggeredCanopicBonus = true;
      }
    }

    // 5. Tally spin totals
    const lineWinTotal = lineWins.reduce((sum, w) => sum + w.payout, 0);
    const totalWin = lineWinTotal + scatterPayout + expandingJackpotPayout;

    if (totalWin > 0) {
      this.state.balance += totalWin;
      this.state.totalWon += totalWin;
      if (totalWin > this.state.biggestWin) {
        this.state.biggestWin = totalWin;
      }
      if (isFreeSpin) {
        this.state.freeSpinsWinTotal += totalWin;
      }
      this.emit('balanceChange', {
        balance: this.state.balance,
        delta: totalWin,
        reason: 'spin_win',
      });
    }

    // Escalate Free Spin multiplier on wins during Free Spins (up to 5x)
    if (isFreeSpin) {
      if (totalWin > 0) {
        this.state.freeSpinMultiplier = Math.min(5, this.state.freeSpinMultiplier + 1);
      }
      if (this.state.freeSpinsRemaining === 0 && triggeredFreeSpins === 0) {
        // Free spins round finished
        this.state.freeSpinMultiplier = 1;
      }
    }

    if (triggeredFreeSpins > 0) {
      if (this.state.freeSpinsRemaining === 0) {
        this.state.freeSpinsTotal = triggeredFreeSpins;
        this.state.freeSpinsWinTotal = totalWin;
        this.state.freeSpinMultiplier = 2;
      } else {
        this.state.freeSpinsTotal += triggeredFreeSpins;
      }
      this.state.freeSpinsRemaining += triggeredFreeSpins;
    }

    this.state.grid = grid;
    this.state.expandedColumns = expandedColumns;
    this.state.totalSpins += 1;

    const result: SpinResult = {
      spinId: `spin_${Date.now()}_${++this.spinCounter}`,
      timestamp: Date.now(),
      rawGrid,
      grid,
      expandedColumns,
      bet,
      isFreeSpin,
      freeSpinMultiplier: activeFreeSpinMult,
      lineWins,
      scatterCount,
      scatterPositions,
      scatterPayout,
      jackpotSymbolCount,
      expandingJackpotTier,
      expandingJackpotPayout,
      totalWin,
      triggeredFreeSpins,
      triggeredCanopicBonus,
      triggeredWheelOfRa,
      newBalance: this.state.balance,
    };

    this.state.lastSpin = result;

    // Prepare minigame state if triggered
    if (triggeredWheelOfRa) {
      this.state.wheelOfRa = this.createWheelOfRaState(bet);
      this.emit('expandingJackpot', {
        columns: expandedColumns,
        tier: null,
        payout: 0,
        launchesWheel: true,
      });
      this.emit('bonusStart', { type: 'WHEEL_OF_RA' });
    } else if (expandingJackpotTier) {
      this.emit('expandingJackpot', {
        columns: expandedColumns,
        tier: expandingJackpotTier,
        payout: expandingJackpotPayout,
        launchesWheel: false,
      });
    }

    if (triggeredCanopicBonus) {
      this.state.canopicBonus = this.createCanopicBonusState(bet);
      this.state.scarabMeter = 0;
      this.emit('bonusStart', { type: 'CANOPIC_BONUS' });
    }

    if (triggeredFreeSpins > 0) {
      this.emit('freeSpinsTriggered', {
        spinsAwarded: triggeredFreeSpins,
        totalRemaining: this.state.freeSpinsRemaining,
      });
    }

    if (totalWin > 0) {
      this.emit('win', {
        amount: totalWin,
        isBigWin: totalWin >= bet * 10 || expandingJackpotTier !== null,
        result,
      });
    }

    this.persist();
    this.emit('spinResult', result);
    this.emit('stateChange', this.getState());
    return result;
  }

  /* -------------------------------------------------------------------------- */
  /*                     Minigame 1: Chamber of Canopic Jars                    */
  /* -------------------------------------------------------------------------- */

  private createCanopicBonusState(baseBet: number): CanopicBonusState {
    const template: Omit<CanopicJarItem, 'index' | 'opened'>[] = [
      { rewardType: 'COINS', value: Math.round(baseBet * 4), label: `${Math.round(baseBet * 4)} Gold` },
      { rewardType: 'COINS', value: Math.round(baseBet * 6), label: `${Math.round(baseBet * 6)} Gold` },
      { rewardType: 'COINS', value: Math.round(baseBet * 10), label: `${Math.round(baseBet * 10)} Gold` },
      { rewardType: 'COINS', value: Math.round(baseBet * 15), label: `${Math.round(baseBet * 15)} Gold` },
      { rewardType: 'MULTIPLIER', value: 1, label: '+1× Multiplier' },
      { rewardType: 'MULTIPLIER', value: 2, label: '+2× Multiplier' },
      { rewardType: 'FREE_SPINS', value: 4, label: '+4 Free Spins' },
      { rewardType: 'SCARAB_KEY', value: 2, label: 'Scarab Key (2× Haul)' },
      { rewardType: 'MUMMY_SEAL', value: 0, label: 'Tomb Seal' },
    ];

    // Fisher-Yates shuffle using engine RNG
    for (let i = template.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [template[i], template[j]] = [template[j], template[i]];
    }

    return {
      active: true,
      completed: false,
      jars: template.map((item, index) => ({
        ...item,
        index,
        opened: false,
      })),
      collectedCoins: Math.round(baseBet * 3), // Guaranteed entrance treasure
      multiplier: 1,
      extraFreeSpins: 0,
      hasScarabKey: false,
      picksRemaining: 4,
      totalAwarded: 0,
      baseBet,
    };
  }

  public pickCanopicJar(jarIndex: number): CanopicBonusState | null {
    const bonus = this.state.canopicBonus;
    if (!bonus || !bonus.active || bonus.completed) return null;

    const jar = bonus.jars[jarIndex];
    if (!jar || jar.opened) return bonus;

    jar.opened = true;
    bonus.picksRemaining = Math.max(0, bonus.picksRemaining - 1);

    let hitTrap = false;
    switch (jar.rewardType) {
      case 'COINS':
        bonus.collectedCoins += jar.value;
        break;
      case 'MULTIPLIER':
        bonus.multiplier += jar.value;
        break;
      case 'FREE_SPINS':
        bonus.extraFreeSpins += jar.value;
        break;
      case 'SCARAB_KEY':
        bonus.hasScarabKey = true;
        break;
      case 'MUMMY_SEAL':
        hitTrap = true;
        break;
    }

    if (hitTrap || bonus.picksRemaining === 0) {
      bonus.completed = true;
      const keyMult = bonus.hasScarabKey ? 2 : 1;
      bonus.totalAwarded = Math.round(bonus.collectedCoins * bonus.multiplier * keyMult);

      this.state.balance += bonus.totalAwarded;
      this.state.totalWon += bonus.totalAwarded;
      if (bonus.totalAwarded > this.state.biggestWin) {
        this.state.biggestWin = bonus.totalAwarded;
      }
      if (bonus.extraFreeSpins > 0) {
        if (this.state.freeSpinsRemaining === 0) {
          this.state.freeSpinsTotal = bonus.extraFreeSpins;
          this.state.freeSpinMultiplier = 2;
        } else {
          this.state.freeSpinsTotal += bonus.extraFreeSpins;
        }
        this.state.freeSpinsRemaining += bonus.extraFreeSpins;
      }

      this.emit('balanceChange', {
        balance: this.state.balance,
        delta: bonus.totalAwarded,
        reason: 'canopic_bonus',
      });
      this.emit('bonusComplete', {
        type: 'CANOPIC_BONUS',
        totalAwarded: bonus.totalAwarded,
        extraFreeSpins: bonus.extraFreeSpins,
      });
    }

    this.persist();
    this.emit('stateChange', this.getState());
    return this.getState().canopicBonus;
  }

  public closeCanopicBonus(): void {
    if (!this.state.canopicBonus) return;
    if (!this.state.canopicBonus.completed) {
      // Auto-finalize if closed early
      const bonus = this.state.canopicBonus;
      bonus.completed = true;
      bonus.totalAwarded = Math.round(
        bonus.collectedCoins * bonus.multiplier * (bonus.hasScarabKey ? 2 : 1)
      );
      this.state.balance += bonus.totalAwarded;
    }
    this.state.canopicBonus = null;
    this.persist();
    this.emit('stateChange', this.getState());
  }

  /* -------------------------------------------------------------------------- */
  /*                  Minigame 2: Wheel of Ra Expanding Jackpot                 */
  /* -------------------------------------------------------------------------- */

  private createWheelOfRaState(baseBet: number): WheelOfRaState {
    return {
      active: true,
      spun: false,
      completed: false,
      segments: WHEEL_OF_RA_SEGMENTS,
      winningSegmentIndex: null,
      awardedAmount: 0,
      awardedTier: null,
      baseBet,
    };
  }

  public spinWheelOfRa(): WheelOfRaState | null {
    const wheel = this.state.wheelOfRa;
    if (!wheel || !wheel.active || wheel.spun) return null;

    // Weighted selection so Grand is rare & exhilarating, Major/Minor/Mini/Multipliers feel rewarding
    const weights = [4, 14, 11, 12, 14, 10, 7, 14, 11, 11, 14, 8];
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let r = this.rng() * totalWeight;
    let selectedIndex = 0;
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        selectedIndex = i;
        break;
      }
    }

    const segment = wheel.segments[selectedIndex];
    let awarded = 0;
    let tier: JackpotTier | null = null;

    if (segment.type === 'JACKPOT' && segment.tier) {
      tier = segment.tier;
      awarded = Math.round(this.state.jackpots[tier]);
      this.state.jackpots[tier] = this.jackpotSeeds[tier];
    } else if (segment.multiplier) {
      awarded = Math.round(wheel.baseBet * segment.multiplier);
    }

    wheel.spun = true;
    wheel.winningSegmentIndex = selectedIndex;
    wheel.awardedAmount = awarded;
    wheel.awardedTier = tier;

    this.persist();
    this.emit('stateChange', this.getState());
    return this.getState().wheelOfRa;
  }

  public completeWheelOfRa(): void {
    const wheel = this.state.wheelOfRa;
    if (!wheel || !wheel.spun || wheel.completed) return;

    wheel.completed = true;
    this.state.balance += wheel.awardedAmount;
    this.state.totalWon += wheel.awardedAmount;
    if (wheel.awardedAmount > this.state.biggestWin) {
      this.state.biggestWin = wheel.awardedAmount;
    }

    this.emit('balanceChange', {
      balance: this.state.balance,
      delta: wheel.awardedAmount,
      reason: 'wheel_of_ra',
    });
    this.emit('bonusComplete', {
      type: 'WHEEL_OF_RA',
      totalAwarded: wheel.awardedAmount,
      extraFreeSpins: 0,
      tier: wheel.awardedTier,
    });

    this.persist();
    this.emit('stateChange', this.getState());
  }

  public closeWheelOfRa(): void {
    if (!this.state.wheelOfRa) return;
    if (this.state.wheelOfRa.spun && !this.state.wheelOfRa.completed) {
      this.completeWheelOfRa();
    }
    this.state.wheelOfRa = null;
    this.persist();
    this.emit('stateChange', this.getState());
  }

  /* -------------------------------------------------------------------------- */
  /*                               Grid Generators                              */
  /* -------------------------------------------------------------------------- */

  private pickWeightedSymbol(isFreeSpin: boolean): SymbolId {
    let total = 0;
    for (const id of SYMBOL_ORDER) {
      total += isFreeSpin ? SYMBOLS[id].weightFreeSpin : SYMBOLS[id].weightNormal;
    }
    let roll = this.rng() * total;
    for (const id of SYMBOL_ORDER) {
      roll -= isFreeSpin ? SYMBOLS[id].weightFreeSpin : SYMBOLS[id].weightNormal;
      if (roll <= 0) return id;
    }
    return 'CHALICE';
  }

  private generateRandomGrid(isFreeSpin: boolean): SymbolId[][] {
    const grid: SymbolId[][] = [];
    for (let col = 0; col < 3; col++) {
      const column: SymbolId[] = [];
      let hasScatterInCol = false;
      for (let row = 0; row < 3; row++) {
        let sym = this.pickWeightedSymbol(isFreeSpin);
        // Max 1 scatter per column for classic balanced cadence
        if (sym === 'SCATTER' && hasScatterInCol) {
          sym = 'EYE';
        }
        if (sym === 'SCATTER') hasScatterInCol = true;
        column.push(sym);
      }
      grid.push(column);
    }
    return grid;
  }

  private buildForcedGrid(
    feature: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT'
  ): SymbolId[][] {
    if (feature === 'FREE_SPINS') {
      return [
        ['EYE', 'SCATTER', 'ANKH'],
        ['SCATTER', 'WILD', 'PYRAMID'],
        ['ANKH', 'EYE', 'SCATTER'],
      ];
    }
    if (feature === 'CANOPIC_BONUS') {
      return [
        ['PYRAMID', 'SCATTER', 'EYE'],
        ['ANKH', 'WILD', 'SCATTER'],
        ['EYE', 'CHALICE', 'ANKH'],
      ];
    }
    // EXPANDING_JACKPOT: Anubis in all 3 columns -> Golden Pillars expand + Wheel of Ra!
    return [
      ['EYE', 'JACKPOT', 'ANKH'],
      ['JACKPOT', 'WILD', 'EYE'],
      ['ANKH', 'PYRAMID', 'JACKPOT'],
    ];
  }
}

function cloneGrid(grid: SymbolId[][]): SymbolId[][] {
  return grid.map((col) => [...col]);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
