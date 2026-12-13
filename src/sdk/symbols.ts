import pharaohImg from '../assets/images/symbol_pharaoh_wild_1797097397297.jpg';
import scarabImg from '../assets/images/symbol_scarab_scatter_1797097397287.jpg';
import anubisImg from '../assets/images/symbol_anubis_jackpot_1797097398446.jpg';
import eyeHorusImg from '../assets/images/symbol_eye_horus_1797097398492.jpg';
import ankhImg from '../assets/images/symbol_ankh_lotus_1797097398008.jpg';
import templeBackdropImg from '../assets/images/egypt_temple_backdrop_1797097395738.jpg';

import {
  DEFAULT_GRID,
  PAYLINES,
  SYMBOLS as BASE_SYMBOLS,
  SYMBOL_ORDER,
  WHEEL_OF_RA_SEGMENTS,
} from './constants.ts';
import type { SymbolDefinition, SymbolId } from './types.ts';

export { DEFAULT_GRID, PAYLINES, SYMBOL_ORDER, WHEEL_OF_RA_SEGMENTS };

export const TEMPLE_BACKDROP_URL = templeBackdropImg;

export const SYMBOLS: Record<SymbolId, SymbolDefinition> = {
  WILD: { ...BASE_SYMBOLS.WILD, imageUrl: pharaohImg },
  SCATTER: { ...BASE_SYMBOLS.SCATTER, imageUrl: scarabImg },
  JACKPOT: { ...BASE_SYMBOLS.JACKPOT, imageUrl: anubisImg },
  EYE: { ...BASE_SYMBOLS.EYE, imageUrl: eyeHorusImg },
  ANKH: { ...BASE_SYMBOLS.ANKH, imageUrl: ankhImg },
  PYRAMID: { ...BASE_SYMBOLS.PYRAMID },
  CHALICE: { ...BASE_SYMBOLS.CHALICE },
};
