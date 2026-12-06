import type * as ort from 'onnxruntime-web';
import { PIECES, getLegalMoves } from '../game/engine';

export type Color = 'w' | 'b';

export type SimulAction = {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ts: boolean;
  enPassant?: true;
  captureX?: number;
  captureY?: number;
};

export type MoveAssessment = {
  label: 'Good' | 'Neutral' | 'Bad';
  percentile: number;
};

export type BotObservation = {
  board: (string | null)[][];
  boardSize: number;
  checkTracker: Record<Color, any>;
  enPassantTargets: Record<Color, any>;
};

const BOARD_CAPACITY = 8;
const INPUT_CHANNELS = 20;
const ACTION_COUNT = 64 * 64 * 2;
export type BotDifficulty = 'easy' | 'medium';

const BOT_TEMPERATURE = 1.15; // Matches the relative-v1 trainer's learner temperature.
const MODEL_URLS: Record<BotDifficulty, string> = {
  easy: import.meta.env.BASE_URL + 'models/simul-chess-easy-18000.onnx',
  medium: import.meta.env.BASE_URL + 'models/simul-chess-medium-43000.onnx',
};

const sessionPromises: Partial<Record<BotDifficulty, Promise<ort.InferenceSession>>> = {};

function getSession(difficulty: BotDifficulty): Promise<ort.InferenceSession> {
  if (!sessionPromises[difficulty]) {
    const modelUrl = MODEL_URLS[difficulty];
    sessionPromises[difficulty] = (async () => {
      const response = await fetch(modelUrl);
      if (!response.ok) {
        throw new Error(
          `The ${difficulty} bot model is missing. Expected ${modelUrl}. ` +
          'Export the matching checkpoint into public/models and rebuild the app.'
        );
      }
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 1024) {
        throw new Error(`The ${difficulty} bot model file is empty or incomplete.`);
      }
      const ortRuntime = await import('onnxruntime-web');
      return ortRuntime.InferenceSession.create(new Uint8Array(bytes), {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
    })().catch((error) => {
      delete sessionPromises[difficulty];
      throw error;
    });
  }
  return sessionPromises[difficulty]!;
}

function validateObservation(observation: BotObservation, perspective: Color): number {
  if (perspective !== 'w' && perspective !== 'b') {
    throw new Error('The bot perspective must be White or Black.');
  }
  const size = observation.boardSize;
  if (![5, 6, 7, 8].includes(size) || observation.board.length !== size) {
    throw new Error('The bot received an invalid board size.');
  }
  if (observation.board.some((row) => row.length !== size)) {
    throw new Error('The bot received an invalid board shape.');
  }
  return size;
}

function relativeY(y: number, size: number, perspective: Color): number {
  return perspective === 'b' ? size - 1 - y : y;
}

function encodeObservation(
  observation: BotObservation,
  perspective: Color
): { boardPlanes: Float32Array; boardSizes: Float32Array } {
  const size = validateObservation(observation, perspective);
  const boardPlanes = new Float32Array(INPUT_CHANNELS * BOARD_CAPACITY * BOARD_CAPACITY);
  const planeIndex = (channel: number, y: number, x: number) =>
    channel * BOARD_CAPACITY * BOARD_CAPACITY + y * BOARD_CAPACITY + x;

  const piecePlanes: Record<string, number> = {
    wK: 0, wQ: 1, wR: 2, wB: 3, wN: 4, wP: 5,
    bK: 6, bQ: 7, bR: 8, bB: 9, bN: 10, bP: 11,
  };

  for (let y = 0; y < size; y += 1) {
    const normalizedY = relativeY(y, size, perspective);
    for (let x = 0; x < size; x += 1) {
      const piece = observation.board[y][x];
      if (piece) {
        const relativeColor = piece[0] === perspective ? 'w' : 'b';
        const normalizedPiece = relativeColor + piece[1];
        const channel = piecePlanes[normalizedPiece];
        if (channel === undefined) throw new Error('Unknown piece code: ' + piece);
        boardPlanes[planeIndex(channel, normalizedY, x)] = 1;
      }
      boardPlanes[planeIndex(12, normalizedY, x)] = 1;
    }
  }

  const enPassant = observation.enPassantTargets || { w: null, b: null };
  for (const actualColor of ['w', 'b'] as Color[]) {
    const target = enPassant[actualColor];
    if (!target) continue;
    const relativeColor = actualColor === perspective ? 'w' : 'b';
    const pawnPlane = relativeColor === 'w' ? 13 : 15;
    const targetPlane = relativeColor === 'w' ? 14 : 16;
    for (const [key, channel] of [['pawn', pawnPlane], ['target', targetPlane]] as const) {
      const x = target[key + 'X'];
      const y = target[key + 'Y'];
      if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < size && y >= 0 && y < size) {
        boardPlanes[planeIndex(channel, relativeY(y, size, perspective), x)] = 1;
      }
    }
  }

  const tracker = observation.checkTracker || { w: null, b: null };
  for (const actualColor of ['w', 'b'] as Color[]) {
    const record = tracker[actualColor];
    if (!record) continue;
    const relativeColor = actualColor === perspective ? 'w' : 'b';
    const channel = relativeColor === 'w' ? 17 : 18;
    for (const attacker of record.attackers || []) {
      const x = attacker.x;
      const y = attacker.y;
      if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < size && y >= 0 && y < size) {
        boardPlanes[planeIndex(channel, relativeY(y, size, perspective), x)] = 1;
      }
    }
  }

  // All relative observations use the same constant perspective plane.
  for (let y = 0; y < BOARD_CAPACITY; y += 1) {
    for (let x = 0; x < BOARD_CAPACITY; x += 1) {
      boardPlanes[planeIndex(19, y, x)] = 1;
    }
  }

  const boardSizes = new Float32Array(4);
  boardSizes[[5, 6, 7, 8].indexOf(size)] = 1;
  return { boardPlanes, boardSizes };
}

function actionToId(action: SimulAction, perspective: Color, size: number): number {
  const values = [action.fromX, action.fromY, action.toX, action.toY];
  if (values.some((value) => !Number.isInteger(value) || value < 0 || value >= size)) {
    throw new Error('The engine supplied an action outside the current board.');
  }
  const fromY = relativeY(action.fromY, size, perspective);
  const toY = relativeY(action.toY, size, perspective);
  const fromSquare = fromY * BOARD_CAPACITY + action.fromX;
  const toSquare = toY * BOARD_CAPACITY + action.toX;
  return ((fromSquare * 64 + toSquare) * 2) + (action.ts ? 1 : 0);
}

export function getAllLegalActions(
  board: (string | null)[][],
  color: Color,
  enPassantTargets: Record<Color, any>
): SimulAction[] {
  const actions: SimulAction[] = [];
  const seen = new Set<string>();
  for (let y = 0; y < board.length; y += 1) {
    for (let x = 0; x < board[y].length; x += 1) {
      const piece = board[y][x];
      if (!piece || PIECES[piece as keyof typeof PIECES].color !== color) continue;
      for (const takeSwitch of [false, true]) {
        const moves = getLegalMoves(board, x, y, color, takeSwitch, enPassantTargets);
        for (const move of moves) {
          const action: SimulAction = {
            fromX: x,
            fromY: y,
            toX: move.x,
            toY: move.y,
            ts: takeSwitch,
            ...(move.enPassant
              ? { enPassant: true as const, captureX: move.captureX, captureY: move.captureY }
              : {}),
          };
          const key = [
            action.fromX, action.fromY, action.toX, action.toY,
            action.ts ? 1 : 0, action.enPassant ? 1 : 0,
            action.captureX ?? '-', action.captureY ?? '-',
          ].join(':');
          if (!seen.has(key)) {
            seen.add(key);
            actions.push(action);
          }
        }
      }
    }
  }
  return actions;
}

async function getLegalLogits(
  observation: BotObservation,
  perspective: Color,
  legalActions: SimulAction[],
  difficulty: BotDifficulty
): Promise<{ actions: SimulAction[]; ids: number[]; logits: Float32Array }> {
  if (!legalActions.length) throw new Error('The engine supplied no legal moves for the champion bot.');
  const size = validateObservation(observation, perspective);
  const ids = legalActions.map((action) => actionToId(action, perspective, size));
  if (new Set(ids).size !== ids.length) {
    throw new Error('Two legal moves map to the same champion policy index.');
  }
  if (ids.some((id) => id < 0 || id >= ACTION_COUNT)) {
    throw new Error('A legal move mapped outside the champion policy output.');
  }

  const session = await getSession(difficulty);
  const encoded = encodeObservation(observation, perspective);
  const ortRuntime = await import('onnxruntime-web');
  const outputs = await session.run({
    board_planes: new ortRuntime.Tensor('float32', encoded.boardPlanes, [1, INPUT_CHANNELS, 8, 8]),
    board_sizes: new ortRuntime.Tensor('float32', encoded.boardSizes, [1, 4]),
  });
  const output = outputs.policy_logits;
  if (!output || !(output.data instanceof Float32Array) || output.data.length !== ACTION_COUNT) {
    throw new Error('The champion ONNX file has unexpected input or output names/shapes.');
  }
  return { actions: legalActions, ids, logits: output.data };
}

function assessSelectedMove(ids: number[], logits: Float32Array, selectedId: number): MoveAssessment {
  if (!ids.includes(selectedId)) throw new Error('The selected move is not legal in this position.');
  const selectedLogit = logits[selectedId];
  const higher = ids.filter((id) => logits[id] > selectedLogit).length;
  const equal = ids.filter((id) => logits[id] === selectedLogit).length;
  const ordinal = higher + Math.max(0, equal - 1) / 2;
  const percentile = ids.length <= 1 ? 0.5 : 1 - ordinal / (ids.length - 1);
  const normalized = Math.max(0, Math.min(1, percentile));
  return {
    label: normalized >= 0.75 ? 'Good' : normalized <= 0.25 ? 'Bad' : 'Neutral',
    percentile: normalized,
  };
}

export async function chooseChampionMove(
  observation: BotObservation,
  perspective: Color,
  legalActions: SimulAction[],
  difficulty: BotDifficulty = 'medium'
): Promise<{ action: SimulAction; assessment: MoveAssessment }> {
  const result = await getLegalLogits(observation, perspective, legalActions, difficulty);
  const values = result.ids.map((id) => result.logits[id]);
  const maxLogit = Math.max(...values);
  const weights = values.map((value) => Math.exp((value - maxLogit) / BOT_TEMPERATURE));
  const total = weights.reduce((sum, value) => sum + value, 0);
  let sample = Math.random() * total;
  let selectedPosition = weights.length - 1;
  for (let i = 0; i < weights.length; i += 1) {
    sample -= weights[i];
    if (sample <= 0) {
      selectedPosition = i;
      break;
    }
  }
  const action = result.actions[selectedPosition];
  return {
    action,
    assessment: assessSelectedMove(result.ids, result.logits, result.ids[selectedPosition]),
  };
}

export async function rateChampionMove(
  observation: BotObservation,
  perspective: Color,
  legalActions: SimulAction[],
  selectedAction: SimulAction,
  difficulty: BotDifficulty = 'medium'
): Promise<MoveAssessment> {
  const result = await getLegalLogits(observation, perspective, legalActions, difficulty);
  const selectedId = actionToId(selectedAction, perspective, observation.boardSize);
  return assessSelectedMove(result.ids, result.logits, selectedId);
}
