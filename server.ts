import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { SandsOfAmunEngine } from './src/sdk/engine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_SESSIONS = 500;
const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const ALLOWED_FEATURES = new Set(['FREE_SPINS', 'CANOPIC_BONUS', 'EXPANDING_JACKPOT']);

interface SessionEntry {
  engine: SandsOfAmunEngine;
  lastAccess: number;
}

const sessions = new Map<string, SessionEntry>();

function pruneSessions(): void {
  if (sessions.size < MAX_SESSIONS) return;
  let oldestKey: string | null = null;
  let oldestTs = Infinity;
  for (const [key, entry] of sessions.entries()) {
    if (entry.lastAccess < oldestTs) {
      oldestTs = entry.lastAccess;
      oldestKey = key;
    }
  }
  if (oldestKey) {
    sessions.delete(oldestKey);
  }
}

function getOrCreateSession(
  rawSessionId?: unknown,
  opts?: { initialBalance?: number; defaultBet?: number; currency?: string }
): { sessionId: string; engine: SandsOfAmunEngine } | null {
  if (rawSessionId !== undefined && rawSessionId !== null && rawSessionId !== '') {
    if (typeof rawSessionId !== 'string' || !SESSION_ID_REGEX.test(rawSessionId)) {
      return null;
    }
    const existing = sessions.get(rawSessionId);
    if (existing) {
      existing.lastAccess = Date.now();
      return { sessionId: rawSessionId, engine: existing.engine };
    }
  }

  pruneSessions();
  const sessionId =
    typeof rawSessionId === 'string' && SESSION_ID_REGEX.test(rawSessionId)
      ? rawSessionId
      : `soa_${crypto.randomUUID()}`;

  const safeBalance =
    typeof opts?.initialBalance === 'number' &&
    Number.isFinite(opts.initialBalance) &&
    opts.initialBalance >= 50 &&
    opts.initialBalance <= 1_000_000
      ? Math.round(opts.initialBalance)
      : 2500;

  const allowedBets = [5, 10, 25, 50, 100, 250];
  const safeBet =
    typeof opts?.defaultBet === 'number' && allowedBets.includes(opts.defaultBet)
      ? opts.defaultBet
      : 25;

  const safeCurrency =
    typeof opts?.currency === 'string' && /^[A-Z0-9]{1,6}$/i.test(opts.currency.trim())
      ? opts.currency.trim().toUpperCase()
      : 'GC';

  const engine = new SandsOfAmunEngine({
    initialBalance: safeBalance,
    defaultBet: safeBet,
    currency: safeCurrency,
    persistKey: null,
  });

  sessions.set(sessionId, { engine, lastAccess: Date.now() });
  return { sessionId, engine };
}

function getExistingSession(rawSessionId: unknown): { sessionId: string; engine: SandsOfAmunEngine } | null {
  if (typeof rawSessionId !== 'string' || !SESSION_ID_REGEX.test(rawSessionId)) {
    return null;
  }
  const entry = sessions.get(rawSessionId);
  if (!entry) return null;
  entry.lastAccess = Date.now();
  return { sessionId: rawSessionId, engine: entry.engine };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  // Harden API responses
  app.use('/api', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // 1. Health & API Discovery
  app.get('/api/slot/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'Sands of Amun Slot Engine API',
      activeSessions: sessions.size,
      endpoints: [
        'POST /api/slot/session',
        'GET /api/slot/state?sessionId=...',
        'POST /api/slot/spin',
        'POST /api/slot/bet',
        'POST /api/slot/credits',
        'POST /api/slot/bonus/jar',
        'POST /api/slot/wheel/spin',
        'POST /api/slot/reset',
      ],
    });
  });

  // 2. Create or fetch a server-authoritative slot session
  app.post('/api/slot/session', (req: Request, res: Response) => {
    const { sessionId, initialBalance, defaultBet, currency } = (req.body ?? {}) as Record<
      string,
      unknown
    >;
    const resolved = getOrCreateSession(sessionId, {
      initialBalance: typeof initialBalance === 'number' ? initialBalance : undefined,
      defaultBet: typeof defaultBet === 'number' ? defaultBet : undefined,
      currency: typeof currency === 'string' ? currency : undefined,
    });

    if (!resolved) {
      res.status(400).json({
        ok: false,
        error: 'Invalid sessionId format. Use 4-64 alphanumeric, dash, or underscore characters.',
      });
      return;
    }

    res.json({
      ok: true,
      sessionId: resolved.sessionId,
      state: resolved.engine.getState(),
    });
  });

  // 3. Get current session state
  app.get('/api/slot/state', (req: Request, res: Response) => {
    const resolved = getExistingSession(req.query.sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found. Call POST /api/slot/session first.' });
      return;
    }
    res.json({ ok: true, sessionId: resolved.sessionId, state: resolved.engine.getState() });
  });

  // 4. Spin the 3x3 reels
  app.post('/api/slot/spin', (req: Request, res: Response) => {
    const { sessionId, forcedFeature } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = sessionId
      ? getExistingSession(sessionId)
      : getOrCreateSession(undefined);

    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found. Call POST /api/slot/session first.' });
      return;
    }

    if (forcedFeature !== undefined && (typeof forcedFeature !== 'string' || !ALLOWED_FEATURES.has(forcedFeature))) {
      res.status(400).json({ ok: false, error: 'Invalid forcedFeature value.' });
      return;
    }

    const result = resolved.engine.spin(
      forcedFeature as 'FREE_SPINS' | 'CANOPIC_BONUS' | 'EXPANDING_JACKPOT' | undefined
    );

    if (!result) {
      res.status(409).json({
        ok: false,
        error: 'Cannot spin right now (insufficient balance or active bonus minigame pending).',
        state: resolved.engine.getState(),
      });
      return;
    }

    res.json({
      ok: true,
      sessionId: resolved.sessionId,
      result,
      state: resolved.engine.getState(),
    });
  });

  // 5. Update wager bet
  app.post('/api/slot/bet', (req: Request, res: Response) => {
    const { sessionId, bet } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = getExistingSession(sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found.' });
      return;
    }
    if (typeof bet !== 'number' || !Number.isFinite(bet)) {
      res.status(400).json({ ok: false, error: 'Numeric bet is required.' });
      return;
    }
    const updated = resolved.engine.setBet(bet);
    if (!updated) {
      res.status(400).json({
        ok: false,
        error: 'Unsupported bet amount or Free Spins currently active.',
        betOptions: resolved.engine.getState().betOptions,
      });
      return;
    }
    res.json({ ok: true, sessionId: resolved.sessionId, state: resolved.engine.getState() });
  });

  // 6. Top-up credits
  app.post('/api/slot/credits', (req: Request, res: Response) => {
    const { sessionId, amount } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = getExistingSession(sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found.' });
      return;
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || amount > 100_000) {
      res.status(400).json({ ok: false, error: 'Amount must be between 1 and 100,000.' });
      return;
    }
    resolved.engine.addCredits(Math.round(amount), 'rest_api_topup');
    res.json({ ok: true, sessionId: resolved.sessionId, state: resolved.engine.getState() });
  });

  // 7. Pick Canopic Jar in bonus minigame
  app.post('/api/slot/bonus/jar', (req: Request, res: Response) => {
    const { sessionId, jarIndex } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = getExistingSession(sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found.' });
      return;
    }
    if (typeof jarIndex !== 'number' || !Number.isInteger(jarIndex) || jarIndex < 0 || jarIndex > 8) {
      res.status(400).json({ ok: false, error: 'jarIndex must be an integer between 0 and 8.' });
      return;
    }
    const bonus = resolved.engine.pickCanopicJar(jarIndex);
    if (!bonus) {
      res.status(409).json({ ok: false, error: 'No active Chamber of Canopic Jars bonus.' });
      return;
    }
    if (bonus.completed) {
      resolved.engine.closeCanopicBonus();
    }
    res.json({
      ok: true,
      sessionId: resolved.sessionId,
      bonus,
      state: resolved.engine.getState(),
    });
  });

  // 8. Spin & claim Wheel of Ra
  app.post('/api/slot/wheel/spin', (req: Request, res: Response) => {
    const { sessionId } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = getExistingSession(sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found.' });
      return;
    }
    const wheel = resolved.engine.spinWheelOfRa();
    if (!wheel) {
      res.status(409).json({ ok: false, error: 'No active Wheel of Ra bonus.' });
      return;
    }
    resolved.engine.completeWheelOfRa();
    const finalWheel = resolved.engine.getState().wheelOfRa;
    resolved.engine.closeWheelOfRa();
    res.json({
      ok: true,
      sessionId: resolved.sessionId,
      wheel: finalWheel,
      state: resolved.engine.getState(),
    });
  });

  // 9. Reset session
  app.post('/api/slot/reset', (req: Request, res: Response) => {
    const { sessionId } = (req.body ?? {}) as Record<string, unknown>;
    const resolved = getExistingSession(sessionId);
    if (!resolved) {
      res.status(404).json({ ok: false, error: 'Session not found.' });
      return;
    }
    const state = resolved.engine.resetGame();
    res.json({ ok: true, sessionId: resolved.sessionId, state });
  });

  // Mount Vite dev middleware or serve built dist/
  if (!IS_PROD) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Production bundle not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sands of Amun server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
