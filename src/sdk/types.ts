export type SymbolId =
  | 'WILD'
  | 'SCATTER'
  | 'JACKPOT'
  | 'EYE'
  | 'ANKH'
  | 'PYRAMID'
  | 'CHALICE';

export type JackpotTier = 'MINI' | 'MINOR' | 'MAJOR' | 'GRAND';

export type ActiveFeature =
  | 'NONE'
  | 'FREE_SPINS'
  | 'CANOPIC_BONUS'
  | 'WHEEL_OF_RA';

export type GamePhase =
  | 'IDLE'
  | 'SPINNING'
  | 'EXPANDING_JACKPOT'
  | 'BONUS_MINIGAME'
  | 'WHEEL_MINIGAME';

export interface SymbolDefinition {
  id: SymbolId;
  name: string;
  role: 'wild' | 'scatter' | 'jackpot' | 'high' | 'mid' | 'base';
  shortTag?: string;
  payout3: number; // Multiplier of line bet (totalBet / 5) or totalBet for scatter
  description: string;
  weightNormal: number;
  weightFreeSpin: number;
  accentColor: string;
  imageUrl?: string;
}

export interface GridCoord {
  col: number; // 0..2
  row: number; // 0..2
}

export interface PaylineDefinition {
  id: number;
  name: string;
  coords: [GridCoord, GridCoord, GridCoord];
  color: string;
}

export interface PaylineWin {
  lineId: number;
  lineName: string;
  symbol: SymbolId;
  coords: [GridCoord, GridCoord, GridCoord];
  payout: number;
  hasWild: boolean;
  multiplierApplied: number;
}

export interface JackpotPools {
  MINI: number;
  MINOR: number;
  MAJOR: number;
  GRAND: number;
}

export interface SpinResult {
  spinId: string;
  timestamp: number;
  /** Raw 3x3 grid indexed as grid[col][row] */
  rawGrid: SymbolId[][];
  /** Effective 3x3 grid after any Wild or Anubis column expansion */
  grid: SymbolId[][];
  /** Columns (0..2) that expanded into full golden pillars */
  expandedColumns: { col: number; symbol: 'WILD' | 'JACKPOT' }[];
  bet: number;
  isFreeSpin: boolean;
  freeSpinMultiplier: number;
  lineWins: PaylineWin[];
  scatterCount: number;
  scatterPositions: GridCoord[];
  scatterPayout: number;
  jackpotSymbolCount: number;
  expandingJackpotTier: JackpotTier | null;
  expandingJackpotPayout: number;
  totalWin: number;
  triggeredFreeSpins: number;
  triggeredCanopicBonus: boolean;
  triggeredWheelOfRa: boolean;
  newBalance: number;
}

export type CanopicJarRewardType =
  | 'COINS'
  | 'MULTIPLIER'
  | 'FREE_SPINS'
  | 'SCARAB_KEY'
  | 'MUMMY_SEAL';

export interface CanopicJarItem {
  index: number;
  opened: boolean;
  rewardType: CanopicJarRewardType;
  value: number;
  label: string;
}

export interface CanopicBonusState {
  active: boolean;
  completed: boolean;
  jars: CanopicJarItem[];
  collectedCoins: number;
  multiplier: number;
  extraFreeSpins: number;
  hasScarabKey: boolean;
  picksRemaining: number;
  totalAwarded: number;
  baseBet: number;
}

export interface WheelSegment {
  id: number;
  label: string;
  type: 'JACKPOT' | 'MULTIPLIER';
  tier?: JackpotTier;
  multiplier?: number;
  color: string;
  accent: string;
}

export interface WheelOfRaState {
  active: boolean;
  spun: boolean;
  completed: boolean;
  segments: WheelSegment[];
  winningSegmentIndex: number | null;
  awardedAmount: number;
  awardedTier: JackpotTier | null;
  baseBet: number;
}

export interface SlotGameState {
  balance: number;
  bet: number;
  betOptions: number[];
  currency: string;
  grid: SymbolId[][];
  expandedColumns: { col: number; symbol: 'WILD' | 'JACKPOT' }[];
  phase: GamePhase;
  freeSpinsRemaining: number;
  freeSpinsTotal: number;
  freeSpinMultiplier: number;
  freeSpinsWinTotal: number;
  scarabMeter: number; // 0..6 charges Chamber of Canopic Jars
  scarabMeterMax: number;
  jackpots: JackpotPools;
  lastSpin: SpinResult | null;
  canopicBonus: CanopicBonusState | null;
  wheelOfRa: WheelOfRaState | null;
  totalSpins: number;
  totalWagered: number;
  totalWon: number;
  biggestWin: number;
}

export interface SlotConfig {
  initialBalance?: number;
  betOptions?: number[];
  defaultBet?: number;
  currency?: string;
  persistKey?: string | null;
  /** Optional custom PRNG returning [0, 1) for deterministic or server-seeded spins */
  rng?: () => number;
  /** Initial progressive jackpot seed amounts */
  jackpotSeeds?: Partial<JackpotPools>;
}

export interface SlotEventMap {
  stateChange: SlotGameState;
  spinStart: { bet: number; isFreeSpin: boolean };
  spinResult: SpinResult;
  win: { amount: number; isBigWin: boolean; result: SpinResult };
  freeSpinsTriggered: { spinsAwarded: number; totalRemaining: number };
  expandingJackpot: {
    columns: { col: number; symbol: 'WILD' | 'JACKPOT' }[];
    tier: JackpotTier | null;
    payout: number;
    launchesWheel: boolean;
  };
  bonusStart: { type: 'CANOPIC_BONUS' | 'WHEEL_OF_RA' };
  bonusComplete: {
    type: 'CANOPIC_BONUS' | 'WHEEL_OF_RA';
    totalAwarded: number;
    extraFreeSpins: number;
    tier?: JackpotTier | null;
  };
  balanceChange: { balance: number; delta: number; reason: string };
}

export type SlotEventName = keyof SlotEventMap;

export type EmbedInboundCommand =
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'SPIN' }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'SET_BET'; bet: number }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'SET_BALANCE'; balance: number }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'ADD_CREDITS'; amount: number }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'TOGGLE_SOUND'; enabled?: boolean }
  | {
      type: 'SANDS_OF_AMUN_CMD';
      action: 'TRIGGER_FEATURE';
      feature: 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT';
    }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'GET_STATE' }
  | { type: 'SANDS_OF_AMUN_CMD'; action: 'RESET' };

export interface EmbedOutboundMessage<K extends SlotEventName = SlotEventName> {
  type: 'SANDS_OF_AMUN_EVENT';
  event: K;
  payload: SlotEventMap[K];
  timestamp: number;
}
