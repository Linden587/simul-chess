import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, onSnapshot, updateDoc, getDoc, runTransaction } from 'firebase/firestore';
import { Info, Moon, Sun, MonitorSmartphone, Globe, Copy, X, Power, Share2 } from 'lucide-react';

// --- Firebase Initialization ---
const firebaseConfigStr = import.meta.env.VITE_FIREBASE_CONFIG || (typeof __firebase_config !== 'undefined' ? __firebase_config : '{}');
let app, auth, db;
try {
  const firebaseConfig = JSON.parse(firebaseConfigStr);
  if (Object.keys(firebaseConfig).length > 0) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  }
} catch (e) {
  console.warn("Firebase config not found or invalid.");
}
const appId = import.meta.env.VITE_APP_ID || (typeof __app_id !== 'undefined' ? __app_id : 'simul-chess-5x5');

// --- Rejoin support ---
// The last online room this browser was part of is remembered so a refresh or
// an accidental Quit does not lock the player out of a game in progress.
const SAVED_ROOM_KEY = `simul-chess:${appId}:room`;
const loadSavedRoom = () => {
  try {
    const raw = localStorage.getItem(SAVED_ROOM_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.code === 'string' && (parsed.color === 'w' || parsed.color === 'b') ? parsed : null;
  } catch {
    return null;
  }
};
const persistSavedRoom = (room) => {
  try {
    if (room) localStorage.setItem(SAVED_ROOM_KEY, JSON.stringify(room));
    else localStorage.removeItem(SAVED_ROOM_KEY);
  } catch {}
};

// --- Game Constants & Logic ---
const PIECES = {
  wK: { type: 'K', color: 'w', val: 6 },
  wQ: { type: 'Q', color: 'w', val: 5 },
  wR: { type: 'R', color: 'w', val: 4 },
  wB: { type: 'B', color: 'w', val: 3 },
  wN: { type: 'N', color: 'w', val: 3 },
  wP: { type: 'P', color: 'w', val: 1 },
  bK: { type: 'K', color: 'b', val: 6 },
  bQ: { type: 'Q', color: 'b', val: 5 },
  bR: { type: 'R', color: 'b', val: 4 },
  bB: { type: 'B', color: 'b', val: 3 },
  bN: { type: 'N', color: 'b', val: 3 },
  bP: { type: 'P', color: 'b', val: 1 },
};

const INITIAL_BOARD_5 = [
  ['bR', 'bN', 'bK', 'bQ', 'bB'],
  ['bP', 'bP', 'bP', 'bP', 'bP'],
  [null, null, null, null, null],
  ['wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wK', 'wQ', 'wB']
];

// Expanded mode keeps the original five-piece setup and adds a rook on the
// far side of each back rank, plus one pawn for each player.
const INITIAL_BOARD_6 = [
  ['bR', 'bN', 'bK', 'bQ', 'bB', 'bR'],
  ['bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
  [null, null, null, null, null, null],
  [null, null, null, null, null, null],
  ['wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wK', 'wQ', 'wB', 'wR']
];

// Seven-file setup requested for the larger variant.
const INITIAL_BOARD_7 = [
  ['bR', 'bB', 'bN', 'bK', 'bQ', 'bB', 'bR'],
  ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
  [null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null],
  ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wB', 'wN', 'wK', 'wQ', 'wB', 'wR']
];

// Standard chess back rank for the 8x8 variant.
const INITIAL_BOARD_8 = [
  ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'],
  ['bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP', 'bP'],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  [null, null, null, null, null, null, null, null],
  ['wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR']
];

const SUPPORTED_BOARD_SIZES = [5, 6, 7, 8];
const INITIAL_BOARDS = {
  5: INITIAL_BOARD_5,
  6: INITIAL_BOARD_6,
  7: INITIAL_BOARD_7,
  8: INITIAL_BOARD_8
};

const getInitialBoard = (size = 5) =>
  (INITIAL_BOARDS[size] || INITIAL_BOARD_5).map(row => [...row]);

// En-passant opportunities last for one resolved turn. Each entry records
// the pawn that moved two squares and the empty square it passed over.
const createEmptyEnPassantTargets = () => ({ w: null, b: null });

const PIECE_PATHS = {
  P: <g><path d="M 22.5 9 C 19.5 9 17 11.5 17 14.5 C 17 17 18.5 19 20.5 19.5 C 18 21.5 16 26 15 31 L 30 31 C 29 26 27 21.5 24.5 19.5 C 26.5 19 28 17 28 14.5 C 28 11.5 25.5 9 22.5 9 z M 14 34 L 31 34 L 31 37 L 14 37 z"/></g>,
  N: <g><path d="M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18"/><path d="M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10" /></g>,
  B: <g>
    <path d="M 9,39 L 36,39 L 36,36 L 9,36 z M 12,36 L 12,32 L 33,32 L 33,36 z M 13,32 C 14.2,27.8 16.4,25 19.2,23.2 C 16.7,21.3 15.2,18.7 15.2,15.7 C 15.2,10.3 18.4,6.5 22.5,6.5 C 26.6,6.5 29.8,10.3 29.8,15.7 C 29.8,18.7 28.3,21.3 25.8,23.2 C 28.6,25 30.8,27.8 32,32 z" />
    <path d="M 17.7,16.3 L 27.4,10.8" fill="none" stroke="inherit" strokeWidth="2.2" strokeLinecap="round" />
  </g>,
  R: <g><path d="M 9,39 L 36,39 L 36,36 L 9,36 z M 12,36 L 12,32 L 33,32 L 33,36 z M 11,14 L 11,9 L 15,9 L 15,11 L 20,11 L 20,9 L 25,9 L 25,11 L 30,11 L 30,9 L 34,9 L 34,14" /><path d="M 34,14 L 31,17 L 14,17 L 11,14 M 31,17 L 31,29.5 L 14,29.5 L 14,17 M 31,29.5 L 32.5,32 L 12.5,32 L 14,29.5" /></g>,
  Q: <g><path d="M 9,39 L 36,39 L 36,36 L 9,36 z M 12,36 L 12,32 L 33,32 L 33,36 z M 11.5,32 L 33.5,32 L 33.5,30 L 11.5,30 z" /><path d="M 9,26 C 17.5,24.5 30,24.5 36,26 L 38,14 L 31,25 L 27,11 L 22.5,24 L 18,11 L 14,25 L 7,14 z" /></g>,
  K: <g><path d="M 9,39 L 36,39 L 36,36 L 9,36 z M 12,36 L 12,32 L 33,32 L 33,36 z M 11.5,32 L 33.5,32 L 33.5,30 L 11.5,30 z" /><path d="M 22.5,11.63 L 22.5,6 L 20,6 L 20,11.63 L 15,11.63 L 15,14 L 20,14 L 20,19 L 25,19 L 25,14 L 30,14 L 30,11.63 L 25,11.63 L 25,6 L 22.5,6 z M 22.5,25 C 22.5,25 27,17.5 35.5,14.5 C 35.5,14.5 31.5,25 31.5,25 L 13.5,25 C 13.5,25 9.5,14.5 9.5,14.5 C 18,17.5 22.5,25 22.5,25 z" /></g>
};

const PieceIcon = ({ piece, theme }) => {
  const type = piece[1];
  const color = piece[0];
  const isWhite = color === 'w';
  
  const fillClass = isWhite 
    ? (theme === 'dark' ? 'fill-[#EDEAE2]' : 'fill-[#F3EFE6]')
    : (theme === 'dark' ? 'fill-[#121212]' : 'fill-[#1C1C1C]');
    
  const strokeClass = isWhite
    ? (theme === 'dark' ? 'stroke-[#121212]' : 'stroke-[#1C1C1C]')
    : (theme === 'dark' ? 'stroke-[#EDEAE2]' : 'stroke-[#F3EFE6]');

  return (
    <svg 
        viewBox="0 0 45 45" 
        className={`w-full h-full transition-all duration-300 ${fillClass} ${strokeClass}`}
        strokeWidth="1.5"
        strokeLinejoin="round"
    >
      {PIECE_PATHS[type]}
    </svg>
  );
};

// Movement Validation considering Take Switch
const getPseudoLegalMoves = (board, x, y, color, takeSwitchActive, enPassantTargets = null) => {
  const pieceStr = board[y][x];
  if (!pieceStr || PIECES[pieceStr].color !== color) return [];
  const piece = PIECES[pieceStr];
  const moves = [];
  
  const addIfValid = (nx, ny) => {
    if (nx >= 0 && nx < board[0].length && ny >= 0 && ny < board.length) {
      const targetPiece = board[ny][nx];
      if (!targetPiece) {
        moves.push({ x: nx, y: ny });
        return true; 
      }
      const isFriendly = PIECES[targetPiece].color === color;
      if (!isFriendly || takeSwitchActive) {
        moves.push({ x: nx, y: ny });
      }
      return false; 
    }
    return false;
  };

  const slide = (dx, dy) => {
    let nx = x + dx, ny = y + dy;
    while (addIfValid(nx, ny)) { nx += dx; ny += dy; }
  };

  if (piece.type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startingRank = color === 'w' ? board.length - 2 : 1;
    const opponentColor = color === 'w' ? 'b' : 'w';
    const enPassant = enPassantTargets?.[opponentColor];

    if (y + dir >= 0 && y + dir < board.length) {
      if (!takeSwitchActive && !board[y + dir][x]) {
        moves.push({ x, y: y + dir });

        // The larger variants use the standard two-square first pawn move.
        // Pawns cannot move backward, so being on the starting rank means
        // the pawn has not moved yet.
        const twoStepY = y + (2 * dir);
        if (board.length >= 6 && y === startingRank &&
            twoStepY >= 0 && twoStepY < board.length && !board[twoStepY][x]) {
          moves.push({ x, y: twoStepY });
        }
      }

      [-1, 1].forEach(dx => {
        const targetX = x + dx;
        if (targetX < 0 || targetX >= board[0].length) return;
        const targetY = y + dir;
        const targetPiece = board[targetY][targetX];
        const canEnPassant = Boolean(
          board.length >= 6 && enPassant &&
          enPassant.pawnX === targetX && enPassant.pawnY === y &&
          enPassant.targetX === targetX && enPassant.targetY === targetY &&
          board[enPassant.pawnY]?.[enPassant.pawnX] === `${opponentColor}P` &&
          !targetPiece
        );

        if (canEnPassant) {
          moves.push({
            x: targetX,
            y: targetY,
            enPassant: true,
            captureX: enPassant.pawnX,
            captureY: enPassant.pawnY
          });
        } else if (takeSwitchActive || (targetPiece && PIECES[targetPiece].color !== color)) {
          moves.push({ x: targetX, y: targetY });
        }
      });
    }
  } else if (piece.type === 'N') {
    const jumps = [[-1,-2], [1,-2], [-2,-1], [2,-1], [-2,1], [2,1], [-1,2], [1,2]];
    jumps.forEach(([dx, dy]) => addIfValid(x + dx, y + dy));
  } else if (piece.type === 'K') {
    const dirs = [[-1,-1], [0,-1], [1,-1], [-1,0], [1,0], [-1,1], [0,1], [1,1]];
    dirs.forEach(([dx, dy]) => addIfValid(x + dx, y + dy));
    // The king's Take Switch self-capture replaces the separate Risk It All action.
    if (takeSwitchActive && isKingInCheck(board, color)) addIfValid(x, y);
  } else if (piece.type === 'R') {
    [[0,-1], [0,1], [-1,0], [1,0]].forEach(([dx, dy]) => slide(dx, dy));
  } else if (piece.type === 'B') {
    [[-1,-1], [1,-1], [-1,1], [1,1]].forEach(([dx, dy]) => slide(dx, dy));
  } else if (piece.type === 'Q') {
    [[-1,-1], [0,-1], [1,-1], [-1,0], [1,0], [-1,1], [0,1], [1,1]].forEach(([dx, dy]) => slide(dx, dy));
  }
  return moves;
};

// --- Check, king safety, and checkmate rules ---
const findKing = (board, color) => {
  const kingCode = color === 'w' ? 'wK' : 'bK';
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      if (board[y][x] === kingCode) return { x, y };
    }
  }
  return null;
};

const pieceAttacksSquare = (board, x, y, targetX, targetY) => {
  const pieceCode = board[y][x];
  if (!pieceCode) return false;
  const type = PIECES[pieceCode].type;
  const attackingColor = PIECES[pieceCode].color;
  const dx = targetX - x;
  const dy = targetY - y;
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (type === 'P') {
    const pawnDirection = attackingColor === 'w' ? -1 : 1;
    return dy === pawnDirection && absX === 1;
  }
  if (type === 'N') return (absX === 1 && absY === 2) || (absX === 2 && absY === 1);
  if (type === 'K') return Math.max(absX, absY) === 1;

  const isDiagonal = absX === absY && absX > 0;
  const isStraight = (dx === 0) !== (dy === 0);
  const canSlide = type === 'Q'
    ? (isDiagonal || isStraight)
    : type === 'R'
      ? isStraight
      : type === 'B'
        ? isDiagonal
        : false;
  if (!canSlide) return false;

  const stepX = Math.sign(dx);
  const stepY = Math.sign(dy);
  let pathX = x + stepX;
  let pathY = y + stepY;
  while (pathX !== targetX || pathY !== targetY) {
    if (board[pathY][pathX]) return false;
    pathX += stepX;
    pathY += stepY;
  }
  return true;
};

const getCheckingPieces = (board, kingColor) => {
  const king = findKing(board, kingColor);
  if (!king) return [];
  const attackerColor = kingColor === 'w' ? 'b' : 'w';
  const attackers = [];
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      const piece = board[y][x];
      if (piece && PIECES[piece].color === attackerColor && pieceAttacksSquare(board, x, y, king.x, king.y)) {
        attackers.push({ x, y, piece });
      }
    }
  }
  return attackers;
};

const isSquareAttacked = (board, targetX, targetY, attackingColor) => {
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      const piece = board[y][x];
      if (piece && PIECES[piece].color === attackingColor && pieceAttacksSquare(board, x, y, targetX, targetY)) return true;
    }
  }
  return false;
};
const isKingInCheck = (board, color) => {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.x, king.y, color === 'w' ? 'b' : 'w');
};

const applyMoveForSafetyCheck = (board, fromX, fromY, move) => {
  const nextBoard = board.map(row => [...row]);
  const piece = nextBoard[fromY][fromX];
  if (!piece) return nextBoard;

  nextBoard[fromY][fromX] = null;
  if (move.enPassant && Number.isInteger(move.captureX) && Number.isInteger(move.captureY)) {
    nextBoard[move.captureY][move.captureX] = null;
  }
  let movedPiece = piece;
  if (piece === 'wP' && move.y === 0) movedPiece = 'wQ';
  if (piece === 'bP' && move.y === board.length - 1) movedPiece = 'bQ';
  nextBoard[move.y][move.x] = movedPiece;
  return nextBoard;
};

const moveLeavesKingInCheck = (board, x, y, move, color) => {
  const nextBoard = applyMoveForSafetyCheck(board, x, y, move);
  // A move that removes your own king is never legal.
  if (!findKing(nextBoard, color)) return true;
  return isKingInCheck(nextBoard, color);
};

const getLegalMoves = (board, x, y, color, takeSwitchActive, enPassantTargets = null) => {
  return getPseudoLegalMoves(board, x, y, color, takeSwitchActive, enPassantTargets)
    .filter(move => {
      const kingSelfCapture = board[y][x] === `${color}K`
        && move.x === x && move.y === y
        && takeSwitchActive && isKingInCheck(board, color);
      // Self-capture deliberately leaves the king in place; the opponent must
      // target that same square for the Take Switch collision to resolve.
      return kingSelfCapture || !moveLeavesKingInCheck(board, x, y, move, color);
    });
};

const hasAnyLegalMove = (board, color, enPassantTargets = null) => {
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      const pieceCode = board[y][x];
      if (!pieceCode || PIECES[pieceCode].color !== color) continue;
      const candidates = getPseudoLegalMoves(board, x, y, color, false, enPassantTargets);
      if (candidates.some(move => !moveLeavesKingInCheck(board, x, y, move, color))) return true;
    }
  }
  return false;
};

// Records which pieces are currently checking each king. A checking piece is
// identified by its type/color and square; a move record confirms it did not move.
const createCheckTracker = (board) => {
  const recordFor = (color) => {
    const king = findKing(board, color);
    const attackers = getCheckingPieces(board, color);
    return king && attackers.length ? { king, attackers } : null;
  };
  return { w: recordFor('w'), b: recordFor('b') };
};

const isRepeatedStationaryCheck = (previousTracker, currentTracker, color, executedMoves) => {
  const previous = previousTracker?.[color];
  const current = currentTracker?.[color];
  if (!previous || !current) return false;
  if (previous.king.x !== current.king.x || previous.king.y !== current.king.y) return false;

  const actuallyMovedFrom = (x, y) => executedMoves.some(move =>
    move.fromX === x && move.fromY === y &&
    (move.toX !== move.fromX || move.toY !== move.fromY)
  );
  const kingMoved = actuallyMovedFrom(previous.king.x, previous.king.y);
  if (kingMoved) return false;

  return previous.attackers.some(oldAttacker => {
    const attackerMoved = actuallyMovedFrom(oldAttacker.x, oldAttacker.y);
    if (attackerMoved) return false;
    return current.attackers.some(attacker =>
      attacker.x === oldAttacker.x &&
      attacker.y === oldAttacker.y &&
      attacker.piece === oldAttacker.piece
    );
  });
};

// Engine
const resolveTurn = (currentBoard, wMoveOrig, bMoveOrig, previousCheckTracker = null, previousEnPassantTargets = createEmptyEnPassantTargets()) => {
  let nextBoard = currentBoard.map(row => [...row]);
  
  let wExecutes = true;
  let bExecutes = true;

  // Resolve Take Switch logic
  if (wMoveOrig && wMoveOrig.ts) {
    // ONLY executes if opponent's move has the exact same destination square
    wExecutes = bMoveOrig && bMoveOrig.toX === wMoveOrig.toX && bMoveOrig.toY === wMoveOrig.toY;
  }

  if (bMoveOrig && bMoveOrig.ts) {
    // ONLY executes if opponent's move has the exact same destination square
    bExecutes = wMoveOrig && wMoveOrig.toX === bMoveOrig.toX && wMoveOrig.toY === bMoveOrig.toY;
  }

  const isValidEnPassantMove = (move, movingColor) => {
    if (!move?.enPassant) return true;
    const victimColor = movingColor === 'w' ? 'b' : 'w';
    const target = previousEnPassantTargets?.[victimColor];
    return Boolean(
      target &&
      target.pawnX === move.captureX && target.pawnY === move.captureY &&
      target.targetX === move.toX && target.targetY === move.toY &&
      currentBoard[move.captureY]?.[move.captureX] === `${victimColor}P` &&
      !currentBoard[move.toY]?.[move.toX]
    );
  };
  const wMove = wExecutes && isValidEnPassantMove(wMoveOrig, 'w') ? wMoveOrig : null;
  const bMove = bExecutes && isValidEnPassantMove(bMoveOrig, 'b') ? bMoveOrig : null;

  let wPiece = null, bPiece = null;
  
  if (wMove) {
    wPiece = currentBoard[wMove.fromY][wMove.fromX];
    nextBoard[wMove.fromY][wMove.fromX] = null;
  }
  if (bMove) {
    bPiece = currentBoard[bMove.fromY][bMove.fromX];
    nextBoard[bMove.fromY][bMove.fromX] = null;
  }

  const boardSize = currentBoard.length;
  const promote = (piece, y) => {
    if (piece === 'wP' && y === 0) return 'wQ';
    if (piece === 'bP' && y === boardSize - 1) return 'bQ';
    return piece;
  };

  if (wMove && bMove) {
    const isSwap = wMove.toX === bMove.fromX && wMove.toY === bMove.fromY && 
                   bMove.toX === wMove.fromX && bMove.toY === wMove.fromY;
    const isCollision = wMove.toX === bMove.toX && wMove.toY === bMove.toY;

    if (isCollision) {
      let wWins = false;
      let bWins = false;
      let tie = false;

      // Take Switch Assassin Rule
      if (isCollision && wMove.ts && !bMove.ts) {
        wWins = true;
      } else if (isCollision && !wMove.ts && bMove.ts) {
        bWins = true;
      } else {
        // Standard Hierarchy
        const vW = PIECES[wPiece].val;
        const vB = PIECES[bPiece].val;
        if (vW > vB) wWins = true;
        else if (vB > vW) bWins = true;
        else tie = true;
      }
      
      if (wWins) {
        nextBoard[wMove.toY][wMove.toX] = promote(wPiece, wMove.toY);
      } else if (bWins) {
        nextBoard[bMove.toY][bMove.toX] = promote(bPiece, bMove.toY);
      } else if (tie) {
        nextBoard[wMove.toY][wMove.toX] = null;
      }
    } else {
      nextBoard[wMove.toY][wMove.toX] = promote(wPiece, wMove.toY);
      nextBoard[bMove.toY][bMove.toX] = promote(bPiece, bMove.toY);
    }
  } else {
    if (wMove) nextBoard[wMove.toY][wMove.toX] = promote(wPiece, wMove.toY);
    if (bMove) nextBoard[bMove.toY][bMove.toX] = promote(bPiece, bMove.toY);
  }

  // En passant removes the pawn that just double-stepped. If that pawn also
  // submitted a move in this simultaneous turn, remove it from its resolved
  // landing square instead of leaving a captured pawn on the board.
  const applyEnPassantCapture = (capturingMove, victimMove, victimPiece) => {
    if (!capturingMove?.enPassant) return;
    const { captureX, captureY } = capturingMove;
    if (!Number.isInteger(captureX) || !Number.isInteger(captureY)) return;
    const victimMoved = victimMove && victimMove.fromX === captureX && victimMove.fromY === captureY;
    if (victimMoved) {
      const victimLanding = victimMove.toY >= 0 && victimMove.toY < boardSize
        ? nextBoard[victimMove.toY]?.[victimMove.toX]
        : null;
      if (victimLanding === victimPiece) nextBoard[victimMove.toY][victimMove.toX] = null;
    } else if (nextBoard[captureY]?.[captureX] === victimPiece) {
      nextBoard[captureY][captureX] = null;
    }
  };
  applyEnPassantCapture(wMove, bMove, 'bP');
  applyEnPassantCapture(bMove, wMove, 'wP');

  // A new double-step replaces every older en-passant opportunity. Rights
  // are only recorded when the pawn actually survives on its landing square.
  const nextEnPassantTargets = createEmptyEnPassantTargets();
  const recordDoubleStep = (move, piece, color) => {
    if (piece !== `${color}P` || !move || move.fromX !== move.toX) return;
    const startingRank = color === 'w' ? boardSize - 2 : 1;
    const expectedLandingY = color === 'w' ? boardSize - 4 : 3;
    if (boardSize < 6 || move.fromY !== startingRank || move.toY !== expectedLandingY) return;
    if (nextBoard[move.toY]?.[move.toX] !== piece) return;
    nextEnPassantTargets[color] = {
      pawnX: move.toX,
      pawnY: move.toY,
      targetX: move.toX,
      targetY: (move.fromY + move.toY) / 2
    };
  };
  recordDoubleStep(wMove, wPiece, 'w');
  recordDoubleStep(bMove, bPiece, 'b');

  let wKing = false, bKing = false;
  for(let y=0; y<nextBoard.length; y++) {
    for(let x=0; x<nextBoard[y].length; x++) {
      if(nextBoard[y][x] === 'wK') wKing = true;
      if(nextBoard[y][x] === 'bK') bKing = true;
    }
  }

  let status = 'playing';
  if (!wKing && !bKing) {
    status = 'draw';
  } else if (!wKing) {
    status = 'b_win';
  } else if (!bKing) {
    status = 'w_win';
  }

  const nextCheckTracker = createCheckTracker(nextBoard);
  if (status === 'playing') {
    const executedMoves = [wMove, bMove].filter(Boolean);
    const whiteRepeatedCheck = isRepeatedStationaryCheck(previousCheckTracker, nextCheckTracker, 'w', executedMoves);
    const blackRepeatedCheck = isRepeatedStationaryCheck(previousCheckTracker, nextCheckTracker, 'b', executedMoves);
    const whiteHasLegalMove = hasAnyLegalMove(nextBoard, 'w', nextEnPassantTargets);
    const blackHasLegalMove = hasAnyLegalMove(nextBoard, 'b', nextEnPassantTargets);

    // A king gets one checked turn to respond; the repeated stationary-check
    // rule then determines whether the position is checkmate.
    if (whiteRepeatedCheck && blackRepeatedCheck) status = 'draw';
    else if (whiteRepeatedCheck) status = 'b_checkmate';
    else if (blackRepeatedCheck) status = 'w_checkmate';
    // A side with no legal move and no check is stalemated.
    else if ((!isKingInCheck(nextBoard, 'w') && !whiteHasLegalMove) ||
             (!isKingInCheck(nextBoard, 'b') && !blackHasLegalMove)) status = 'draw';
  }

  return { newBoard: nextBoard, status, checkTracker: nextCheckTracker, enPassantTargets: nextEnPassantTargets };
};

// Work out which chosen moves actually landed on the resolved board. This
// keeps Take Switch fizzles and losing collision pieces from being animated.
const getResolvedMoveAnimations = (previousBoard, nextBoard, wMove, bMove) => {
  const sameDestination = (a, b) => Boolean(a && b && a.toX === b.toX && a.toY === b.toY);
  const wExecutes = Boolean(wMove && (!wMove.ts || sameDestination(wMove, bMove)));
  const bExecutes = Boolean(bMove && (!bMove.ts || sameDestination(bMove, wMove)));
  const animations = [];

  [
    { move: wMove, executes: wExecutes },
    { move: bMove, executes: bExecutes }
  ].forEach(({ move, executes }) => {
    if (!move || !executes || (move.fromX === move.toX && move.fromY === move.toY)) return;
    const piece = previousBoard?.[move.fromY]?.[move.fromX];
    if (!piece) return;

    let landingPiece = piece;
    if (piece === 'wP' && move.toY === 0) landingPiece = 'wQ';
    if (piece === 'bP' && move.toY === nextBoard.length - 1) landingPiece = 'bQ';

    // Only animate a piece if it is the piece that survived at the destination.
    if (nextBoard?.[move.toY]?.[move.toX] !== landingPiece) return;
    animations.push({
      piece,
      landingPiece,
      fromX: move.fromX,
      fromY: move.fromY,
      toX: move.toX,
      toY: move.toY
    });
  });

  return animations;
};


export default function App() {
  const [theme, setTheme] = useState('dark');
  const [view, setView] = useState('menu');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [user, setUser] = useState(null);
  
  const [board, setBoard] = useState(() => getInitialBoard(5));
  const [boardSizeChoice, setBoardSizeChoice] = useState(5);
  const [moveAnimation, setMoveAnimation] = useState(null);
  const [wMove, setWMove] = useState(null);
  const [bMove, setBMove] = useState(null);
  const [wLocked, setWLocked] = useState(false);
  const [bLocked, setBLocked] = useState(false);
  
  const [gameStatus, setGameStatus] = useState('playing'); 
  const [turn, setTurn] = useState(1);
  const [checkTracker, setCheckTracker] = useState({ w: null, b: null });
  const [enPassantTargets, setEnPassantTargets] = useState(createEmptyEnPassantTargets);
  const [activeLocalPlayer, setActiveLocalPlayer] = useState('w');
  const [showInterstitial, setShowInterstitial] = useState(false);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [legalMoves, setLegalMoves] = useState([]);
  
  // Take Switch State
  const [takeSwitchEnabled, setTakeSwitchEnabled] = useState(false);

  const [roomCode, setRoomCode] = useState('');
  const [playerColor, setPlayerColor] = useState(null); 
  const [joinInput, setJoinInput] = useState('');
  const [hostColorChoice, setHostColorChoice] = useState('w');
  const [onlineError, setOnlineError] = useState('');
  const [roomRole, setRoomRole] = useState(null); // 'host' | 'guest'
  const [savedRoom, setSavedRoom] = useState(loadSavedRoom);
  const [rejoining, setRejoining] = useState(false);
  const [guestJoined, setGuestJoined] = useState(false);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteRoomCode] = useState(() => new URLSearchParams(window.location.search).get('room') || '');
  const lastSeenTurnRef = useRef(0);
  const lastOnlineBoardRef = useRef(null);
  const lastOnlineMovesRef = useRef({ wMove: null, bMove: null });
  const moveAnimationIdRef = useRef(0);
  const autoRejoinAttemptedRef = useRef(false);
  const inviteAttemptedRef = useRef(false);

  useEffect(() => {
    if (!auth) return;
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch(e) {}
    };
    initAuth();
    const unsub = onAuthStateChanged(auth, u => setUser(u));
    return () => unsub();
  }, []);

  // Start the 500ms piece glide after the starting position has been painted.
  // In pass-and-play, wait until the hand-off screen is dismissed so the next
  // player does not see the move before pressing Ready.
  useEffect(() => {
    if (!moveAnimation || (view === 'local' && showInterstitial)) return;

    const animationId = moveAnimation.id;
    let firstFrame = null;
    let secondFrame = null;
    const timer = window.setTimeout(() => {
      setMoveAnimation(current => current?.id === animationId ? null : current);
    }, 560);

    firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        setMoveAnimation(current => current?.id === animationId
          ? { ...current, started: true }
          : current
        );
      });
    });

    return () => {
      if (firstFrame !== null) window.cancelAnimationFrame(firstFrame);
      if (secondFrame !== null) window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(timer);
    };
  }, [moveAnimation?.id, view, showInterstitial]);

  useEffect(() => {
    if (view !== 'online' || !roomCode || !user || !db) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', roomCode);
    const unsub = onSnapshot(roomRef, (docSnap) => {
      if (!docSnap.exists()) {
        setOnlineError('This room no longer exists.');
        return;
      }

      const data = docSnap.data();
      try {
        const previousTurn = lastSeenTurnRef.current;
        const turnChanged = data.turn !== previousTurn;
        lastSeenTurnRef.current = data.turn;

        const liveBoard = JSON.parse(data.board);
        if (turnChanged && previousTurn > 0 && lastOnlineBoardRef.current) {
          const animations = getResolvedMoveAnimations(
            lastOnlineBoardRef.current,
            liveBoard,
            lastOnlineMovesRef.current.wMove,
            lastOnlineMovesRef.current.bMove
          );
          if (animations.length) {
            setMoveAnimation({ id: ++moveAnimationIdRef.current, moves: animations, started: false });
          }
          lastOnlineMovesRef.current = { wMove: null, bMove: null };
        } else if (data.wMove || data.bMove) {
          lastOnlineMovesRef.current = {
            wMove: data.wMove ?? lastOnlineMovesRef.current.wMove,
            bMove: data.bMove ?? lastOnlineMovesRef.current.bMove
          };
        }
        lastOnlineBoardRef.current = liveBoard;
        setBoard(liveBoard);
        setBoardSizeChoice(SUPPORTED_BOARD_SIZES.includes(liveBoard.length) ? liveBoard.length : 5);
        setGuestJoined(Boolean(data.guest));
        setWLocked(Boolean(data.wLocked));
        setBLocked(Boolean(data.bLocked));
        // A move this player is still choosing lives only in local state. Any
        // snapshot (for example the opponent locking) must not wipe it; only a
        // confirmed move or a new turn replaces it.
        setWMove(prev => (playerColor === 'w' && !data.wLocked && !turnChanged) ? prev : (data.wMove ?? null));
        setBMove(prev => (playerColor === 'b' && !data.bLocked && !turnChanged) ? prev : (data.bMove ?? null));
        if (turnChanged) {
          setSelectedSquare(null);
          setLegalMoves([]);
        }
        setGameStatus(data.status);
        setTurn(data.turn);
        setCheckTracker(data.checkTracker ?? { w: null, b: null });
        setEnPassantTargets(data.enPassantTargets ?? createEmptyEnPassantTargets());
        setRoomRole(data.host === user.uid ? 'host' : 'guest');
        setOnlineError('');
      } catch (error) {
        console.error('Invalid room data:', error);
        setOnlineError('The room data could not be read. Try leaving and rejoining.');
      }
    }, (error) => {
      console.error('Error listening to room:', error);
      setOnlineError(`Connection problem: ${error.message}`);
    });

    return () => unsub();
  }, [view, roomCode, user, playerColor]);

  // Resolve a completed online turn. Either player may do this: the result is
  // deterministic, and the transaction re-checks the room so a turn is never
  // resolved twice. The host tries first; the guest steps in after a short
  // delay in case the host's browser is asleep or offline. Attempts repeat
  // while the room stays locked so a single failed write cannot stall the game.
  useEffect(() => {
    if (view !== 'online' || !db || !roomCode || !user || !roomRole) return;
    if (!(wLocked && bLocked && gameStatus === 'playing')) return;

    const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', roomCode);
    let cancelled = false;
    let timer = null;

    const resolveOnce = async () => {
      await runTransaction(db, async (transaction) => {
        const latestSnap = await transaction.get(roomRef);
        if (!latestSnap.exists()) return;
        const latest = latestSnap.data();
        // Someone else may already have resolved this turn.
        if (!latest.wLocked || !latest.bLocked || latest.status !== 'playing') return;

        const {
          newBoard,
          status,
          checkTracker: nextCheckTracker,
          enPassantTargets: nextEnPassantTargets
        } = resolveTurn(
          JSON.parse(latest.board),
          latest.wMove,
          latest.bMove,
          latest.checkTracker ?? { w: null, b: null },
          latest.enPassantTargets ?? createEmptyEnPassantTargets()
        );

        transaction.update(roomRef, {
          board: JSON.stringify(newBoard),
          wMove: null,
          bMove: null,
          wLocked: false,
          bLocked: false,
          status,
          checkTracker: nextCheckTracker,
          enPassantTargets: nextEnPassantTargets,
          turn: latest.turn + 1
        });
      });
    };

    const schedule = (delay) => {
      timer = setTimeout(async () => {
        if (cancelled) return;
        try {
          await resolveOnce();
          if (!cancelled) setOnlineError('');
        } catch (error) {
          console.error('Could not resolve multiplayer turn:', error);
          if (!cancelled) {
            const hint = error?.code === 'permission-denied'
              ? ' The Firestore rules in firestore.rules must be published for this version of the game.'
              : '';
            setOnlineError(`The turn could not finish: ${error?.message || 'Unknown Firebase error'}.${hint} Retrying…`);
          }
        }
        // If the room is still locked after this attempt the effect stays
        // mounted, so keep trying at a gentle pace.
        if (!cancelled) schedule(Math.min(delay * 2 || 3000, 15000));
      }, delay);
    };

    schedule(roomRole === 'host' ? 0 : 1500);

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [view, roomCode, user, roomRole, wLocked, bLocked, gameStatus, turn]);

  useEffect(() => {
    if (view === 'local' && wLocked && bLocked && gameStatus === 'playing') {
       const { newBoard, status, checkTracker: nextCheckTracker, enPassantTargets: nextEnPassantTargets } = resolveTurn(board, wMove, bMove, checkTracker, enPassantTargets);
       const timer = window.setTimeout(() => {
           const animations = getResolvedMoveAnimations(board, newBoard, wMove, bMove);
           if (animations.length) {
             setMoveAnimation({ id: ++moveAnimationIdRef.current, moves: animations, started: false });
           }
           setBoard(newBoard);
           setGameStatus(status);
           setCheckTracker(nextCheckTracker);
           setEnPassantTargets(nextEnPassantTargets);
           setWMove(null); setBMove(null);
           setWLocked(false); setBLocked(false);
           setTurn(t => t + 1);
           setActiveLocalPlayer('w');
           setShowInterstitial(status === 'playing');
           setTakeSwitchEnabled(false);
       }, 100);
       return () => window.clearTimeout(timer);
    }
  }, [wLocked, bLocked, view, board, wMove, bMove, gameStatus, checkTracker, enPassantTargets]);


  const startLocal = () => {
    setBoard(getInitialBoard(boardSizeChoice)); setWMove(null); setBMove(null); setWLocked(false); setBLocked(false);
    setMoveAnimation(null);
    setGameStatus('playing'); setTurn(1); setCheckTracker({ w: null, b: null }); setEnPassantTargets(createEmptyEnPassantTargets()); setActiveLocalPlayer('w'); setShowInterstitial(false);
    setSelectedSquare(null); setLegalMoves([]); setTakeSwitchEnabled(false); setView('local');
  };

  const createRoom = async () => {
    if (!user || !db) return;
    setOnlineError('');
    try {
      const code = Math.random().toString(36).substring(2, 6).toUpperCase();
      const assignedHostColor = hostColorChoice === 'random'
        ? (Math.random() < 0.5 ? 'w' : 'b')
        : hostColorChoice;
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', code);
      await setDoc(roomRef, {
        host: user.uid, guest: null, hostColor: assignedHostColor,
        boardSize: boardSizeChoice,
        board: JSON.stringify(getInitialBoard(boardSizeChoice)),
        wMove: null, bMove: null,
        wLocked: false, bLocked: false,
        checkTracker: { w: null, b: null },
        enPassantTargets: createEmptyEnPassantTargets(),
        status: 'playing', turn: 1
      });
      enterRoom(code, assignedHostColor, 'host', getInitialBoard(boardSizeChoice));
    } catch (error) {
      console.error('Could not create room:', error);
      setOnlineError(`Could not create room: ${error?.message || 'Unknown Firebase error'}`);
    }
  };

  const enterRoom = (code, color, role, roomBoard = getInitialBoard(boardSizeChoice)) => {
    lastSeenTurnRef.current = 0;
    const normalizedBoard = Array.isArray(roomBoard)
      && SUPPORTED_BOARD_SIZES.includes(roomBoard.length)
      && roomBoard.every(row => Array.isArray(row) && row.length === roomBoard.length)
      ? roomBoard.map(row => [...row])
      : getInitialBoard(5);
    lastOnlineBoardRef.current = normalizedBoard;
    lastOnlineMovesRef.current = { wMove: null, bMove: null };
    setMoveAnimation(null);
    setBoard(normalizedBoard);
    setBoardSizeChoice(normalizedBoard.length);
    setGuestJoined(false);
    setWMove(null); setBMove(null); setWLocked(false); setBLocked(false);
    setGameStatus('playing'); setCheckTracker({ w: null, b: null }); setEnPassantTargets(createEmptyEnPassantTargets());
    setSelectedSquare(null); setLegalMoves([]); setTakeSwitchEnabled(false);
    setRoomCode(code);
    setPlayerColor(color);
    setRoomRole(role);
    const remembered = { code, color };
    persistSavedRoom(remembered);
    setSavedRoom(remembered);
    setView('online');
  };

  const forgetSavedRoom = () => {
    persistSavedRoom(null);
    setSavedRoom(null);
  };

  const leaveRoom = () => {
    // The room stays remembered so the player can come back from the menu.
    setView('menu');
  };

  const finishOnlineGame = () => {
    forgetSavedRoom();
    setView('menu');
  };

  // Joins a room by code. If this browser is already the host or guest of
  // that room (after a refresh or Quit) it simply re-enters with its old color.
  // `auto` marks the silent rejoin on page load, which must never leave the
  // player staring at an error or a finished game.
  const openRoom = async (codeInput, { auto = false } = {}) => {
    if (!user || !db || !codeInput) return;
    setOnlineError('');
    setRejoining(true);
    try {
      const code = codeInput.trim().toUpperCase();
      const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', code);
      const r = await getDoc(roomRef);
      if (!r.exists()) {
        if (savedRoom?.code === code) forgetSavedRoom();
        if (!auto) setOnlineError('Room not found. Check the four-character code.');
        return;
      }
      const data = r.data();
      const roomBoard = data.board ? JSON.parse(data.board) : getInitialBoard(data.boardSize);
      const hostColor = data.hostColor === 'b' ? 'b' : 'w';
      const guestColor = hostColor === 'w' ? 'b' : 'w';

      if (data.host === user.uid || data.guest === user.uid) {
        if (auto && data.status !== 'playing') {
          forgetSavedRoom();
          return;
        }
        enterRoom(code, data.host === user.uid ? hostColor : guestColor, data.host === user.uid ? 'host' : 'guest', roomBoard);
        return;
      }
      if (data.guest) {
        if (savedRoom?.code === code) forgetSavedRoom();
        if (!auto) setOnlineError('That room already has a second player. If that was you, rejoin from the same device and browser you used before, or ask the host to create a new room.');
        return;
      }
      await updateDoc(roomRef, { guest: user.uid });
      enterRoom(code, guestColor, 'guest', roomBoard);
    } catch (error) {
      console.error('Could not join room:', error);
      if (!auto) {
        const message = error?.code === 'permission-denied'
          ? 'That room is full, or it belongs to other players.'
          : (error?.message || 'Unknown Firebase error');
        setOnlineError(`Could not join room: ${message}`);
      }
    } finally {
      setRejoining(false);
    }
  };

  const joinRoom = () => openRoom(joinInput);

  const shareRoomInvite = async () => {
    if (!roomCode) return;
    const inviteUrl = new URL(window.location.href);
    inviteUrl.search = '';
    inviteUrl.searchParams.set('room', roomCode);
    const invite = inviteUrl.toString();
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Join my Simul-Chess game', text: 'Play Simul-Chess with me.', url: invite });
      } else {
        await navigator.clipboard.writeText(invite);
        setInviteCopied(true);
        window.setTimeout(() => setInviteCopied(false), 2200);
      }
    } catch (error) {
      // A dismissed native share sheet is not an error; try clipboard as a fallback.
      try {
        await navigator.clipboard.writeText(invite);
        setInviteCopied(true);
        window.setTimeout(() => setInviteCopied(false), 2200);
      } catch {
        setOnlineError('Could not share automatically. Copy this invite URL from your browser address bar: ' + invite);
      }
    }
  };

  // A room invite link automatically opens the room after anonymous Firebase
  // sign-in. Invite links take priority over a previously saved room.
  useEffect(() => {
    if (!inviteRoomCode || inviteAttemptedRef.current || !user || !db || view !== 'menu') return;
    inviteAttemptedRef.current = true;
    void openRoom(inviteRoomCode);
  }, [user, inviteRoomCode, view]);

  // After a refresh, drop straight back into the remembered game if there is
  // no explicit room invite in the URL.
  useEffect(() => {
    if (inviteRoomCode || autoRejoinAttemptedRef.current || !user || !db || !savedRoom || view !== 'menu') return;
    autoRejoinAttemptedRef.current = true;
    void openRoom(savedRoom.code, { auto: true });
  }, [user, savedRoom, view, inviteRoomCode]);


  const handleSquareClick = (x, y) => {
    if (gameStatus !== 'playing') return;
    // In local mode, use the player whose turn it is. In online mode, use this
    // browser's assigned color. Keeping these separate avoids the local default
    // (white) accidentally overriding a black online player's identity.
    const color = view === 'local' ? activeLocalPlayer : playerColor;
    if (!color) return;
    const hasLocked = color === 'w' ? wLocked : bLocked;
    if (hasLocked) return;

    const move = legalMoves.find(m => m.x === x && m.y === y);
    if (move && selectedSquare) {
      const chosenMove = {
        fromX: selectedSquare.x, fromY: selectedSquare.y, toX: x, toY: y,
        ts: takeSwitchEnabled,
        ...(move.enPassant ? { enPassant: true, captureX: move.captureX, captureY: move.captureY } : {})
      };
      if (color === 'w') setWMove(chosenMove);
      else setBMove(chosenMove);
      setSelectedSquare(null);
      setLegalMoves([]);
      return;
    }

    if (board[y][x] && PIECES[board[y][x]].color === color) {
      setSelectedSquare({ x, y });
      setLegalMoves(getLegalMoves(board, x, y, color, takeSwitchEnabled, enPassantTargets));
    } else {
      setSelectedSquare(null);
      setLegalMoves([]);
    }
  };

  // Re-calculate legal moves instantly if Take Switch changes while a square is selected
  useEffect(() => {
      if (selectedSquare) {
          const color = (view === 'local' ? activeLocalPlayer : playerColor) || 'w';
          setLegalMoves(getLegalMoves(board, selectedSquare.x, selectedSquare.y, color, takeSwitchEnabled, enPassantTargets));
      }
  }, [takeSwitchEnabled, selectedSquare, board, activeLocalPlayer, playerColor, view, enPassantTargets]);


  const lockInMove = async () => {
      const isW = (view === 'local' && activeLocalPlayer === 'w') || (view === 'online' && playerColor === 'w');
      
      if (view === 'local') {
          if (isW) { setWLocked(true); setActiveLocalPlayer('b'); setShowInterstitial(true); setTakeSwitchEnabled(false); }
          else { setBLocked(true); setTakeSwitchEnabled(false); }
      } else {
          if (!db || !roomCode) {
            setOnlineError('The room connection is missing. Return to the menu and rejoin.');
            return;
          }
          try {
            const roomRef = doc(db, 'artifacts', appId, 'public', 'data', 'rooms', roomCode);
            if (isW) {
              if (!wMove) throw new Error('Choose a move before confirming.');
              await updateDoc(roomRef, { wMove, wLocked: true });
            } else {
              if (!bMove) throw new Error('Choose a move before confirming.');
              await updateDoc(roomRef, { bMove, bLocked: true });
            }
            setOnlineError('');
            setTakeSwitchEnabled(false);
          } catch (error) {
            console.error('Could not confirm move:', error);
            setOnlineError(`Your move could not be submitted: ${error?.message || 'Unknown Firebase error'}`);
            return;
          }
      }
      setSelectedSquare(null); setLegalMoves([]);
  };

  const themeClasses = theme === 'dark' 
    ? 'bg-[#121212] text-[#EDEAE2] border-[#2A2A2A]' 
    : 'bg-[#F3EFE6] text-[#1C1C1C] border-[#D5CEC0]';

  const isFlipped = (view === 'local' && activeLocalPlayer === 'b') || (view === 'online' && playerColor === 'b');
  const whiteInCheck = gameStatus === 'playing' && isKingInCheck(board, 'w');
  const blackInCheck = gameStatus === 'playing' && isKingInCheck(board, 'b');
  const boardCoordinates = Array.from({ length: board.length }, (_, index) => index);
  const displayRows = isFlipped ? [...boardCoordinates].reverse() : boardCoordinates;
  const displayCols = isFlipped ? [...boardCoordinates].reverse() : boardCoordinates;
  const winningColor = ['w_win', 'w_checkmate'].includes(gameStatus)
    ? 'w'
    : ['b_win', 'b_checkmate'].includes(gameStatus)
      ? 'b'
      : null;
  const gameResultMessage = gameStatus === 'draw'
    ? 'DRAW'
    : view === 'online' && playerColor && winningColor
      ? (playerColor === winningColor ? 'YOU WIN' : 'YOU LOSE')
      : `${winningColor === 'w' ? 'WHITE' : 'BLACK'} WINS`;
  const gameResultDetail = gameStatus.includes('checkmate')
    ? 'CHECKMATE'
    : gameStatus === 'draw'
      ? 'THE GAME IS A DRAW'
      : 'KING CAPTURED';

  return (
    <div className={`min-h-screen w-full flex flex-col font-sans transition-colors duration-300 touch-manipulation ${themeClasses}`}>
      <header className={`p-4 flex justify-between items-center border-b ${theme === 'dark' ? 'border-[#2A2A2A]' : 'border-[#D5CEC0]'}`}>
        <h1 className="text-lg sm:text-xl font-bold tracking-widest uppercase truncate">Simul-Chess {board.length}x{board.length}</h1>
        <div className="flex gap-2 sm:gap-4 shrink-0">
            <button onClick={() => setRulesOpen(true)} className="p-3 border border-current hover:opacity-70 transition-opacity">
                <Info size={20} />
            </button>
            <button onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')} className="p-3 border border-current hover:opacity-70 transition-opacity">
                {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
            </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 relative">
        {onlineError && (
          <div role="alert" className="w-full max-w-lg mb-4 border border-red-500 text-red-500 p-3 text-sm break-words">
            {onlineError}
          </div>
        )}
        {view === 'menu' && (
          <div className={`w-full max-w-md p-6 sm:p-8 border ${theme === 'dark' ? 'border-[#2A2A2A] bg-[#1E1E1E]' : 'border-[#D5CEC0] bg-[#EAE4D7]'} flex flex-col gap-6 mx-auto`}>
            <h2 className="text-2xl font-bold uppercase text-center mb-2 border-b pb-4 border-current">Select Mode</h2>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-center">Board size</p>
              <div className="grid grid-cols-2 gap-2">
                {SUPPORTED_BOARD_SIZES.map(size => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setBoardSizeChoice(size)}
                    aria-pressed={boardSizeChoice === size}
                    className={`p-3 border uppercase text-sm font-bold tracking-wider transition-colors ${
                      boardSizeChoice === size
                        ? (theme === 'dark' ? 'bg-[#EDEAE2] text-[#121212] border-[#EDEAE2]' : 'bg-[#1C1C1C] text-[#F3EFE6] border-[#1C1C1C]')
                        : 'border-current hover:opacity-70'
                    }`}
                  >
                    {size} × {size}
                  </button>
                ))}
              </div>
              <p className="text-xs opacity-60 text-center">Choose the board for your next game or hosted room.</p>
            </div>
            <button onClick={startLocal} className="w-full flex items-center justify-center gap-3 p-4 sm:p-5 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider">
               <MonitorSmartphone size={24} /> Pass & Play
            </button>
            <div className="border-t border-current my-1"></div>
            <div className="flex flex-col gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-center">Host plays as</p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { value: 'w', label: 'White' },
                  { value: 'b', label: 'Black' },
                  { value: 'random', label: 'Random' }
                ].map(option => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setHostColorChoice(option.value)}
                    className={`p-3 border uppercase text-xs sm:text-sm font-bold tracking-wider transition-colors ${
                      hostColorChoice === option.value
                        ? (theme === 'dark' ? 'bg-[#EDEAE2] text-[#121212] border-[#EDEAE2]' : 'bg-[#1C1C1C] text-[#F3EFE6] border-[#1C1C1C]')
                        : 'border-current hover:opacity-70'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
              <p className="text-xs opacity-60 text-center">The joining player gets the opposite color.</p>
            </div>
            <button onClick={createRoom} disabled={!user || !db} className={`w-full flex items-center justify-center gap-3 p-4 sm:p-5 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider ${(!user || !db) ? 'opacity-50 cursor-not-allowed' : ''}`}>
               <Globe size={24} /> {!db ? 'Online Setup Required' : !user ? 'Connecting...' : 'Host Online'}
            </button>
            {!db && <p className="text-xs opacity-70 text-center -mt-4">Pass &amp; Play works now. Online rooms require Firebase setup.</p>}
            {db && user && savedRoom && (
              <div className="flex gap-2">
                <button
                  onClick={() => openRoom(savedRoom.code)}
                  disabled={rejoining}
                  className={`flex-1 flex items-center justify-center gap-3 p-4 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider ${rejoining ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {rejoining ? 'Rejoining…' : `Rejoin ${savedRoom.code} as ${savedRoom.color === 'w' ? 'White' : 'Black'}`}
                </button>
                <button
                  onClick={forgetSavedRoom}
                  title="Forget this room"
                  aria-label="Forget this room"
                  className="p-4 border border-current hover:opacity-70"
                >
                  <X size={20} />
                </button>
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2 mt-2">
                <input 
                    type="text" placeholder="ROOM CODE" maxLength={4}
                    className={`flex-1 p-4 sm:p-5 border ${theme === 'dark' ? 'border-[#2A2A2A] bg-[#121212]' : 'border-[#D5CEC0] bg-[#F3EFE6]'} outline-none uppercase font-mono text-center tracking-[0.5em] w-full`}
                    value={joinInput} onChange={e => setJoinInput(e.target.value)}
                />
                <button onClick={joinRoom} disabled={!user || !db || !joinInput} className={`w-full sm:w-auto p-4 sm:px-6 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors font-bold uppercase ${(!user || !db || !joinInput) ? 'opacity-50 cursor-not-allowed' : ''}`}>Join</button>
            </div>
          </div>
        )}

        {view !== 'menu' && (
          <div className="w-full max-w-lg flex flex-col gap-4">
             <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end border-b border-current pb-2 px-1 gap-2">
                 <div className="text-sm font-mono uppercase w-full flex justify-between sm:block">
                     <div className={whiteInCheck ? 'text-red-500 font-bold' : ''}>White: {wLocked ? 'Locked' : 'Thinking'}{whiteInCheck ? ' · CHECK' : ''}</div>
                     <div className={blackInCheck ? 'text-red-500 font-bold' : ''}>Black: {bLocked ? 'Locked' : 'Thinking'}{blackInCheck ? ' · CHECK' : ''}</div>
                 </div>
                 <div className="text-right">
                   <div className="text-xl font-bold tracking-wider uppercase whitespace-nowrap">Turn {turn}</div>
                   {view === 'online' && gameStatus === 'playing' && wLocked && bLocked && (
                     <div className="text-xs font-mono uppercase opacity-70 whitespace-nowrap">Resolving…</div>
                   )}
                 </div>
             </div>

             <div
               className={`w-full aspect-square border ${theme === 'dark' ? 'border-[#2A2A2A]' : 'border-[#D5CEC0]'} grid relative`}
               style={{ gridTemplateRows: `repeat(${board.length}, minmax(0, 1fr))` }}
             >
                {view === 'local' && showInterstitial && gameStatus === 'playing' && (
                    <div className={`absolute inset-0 z-10 flex flex-col items-center justify-center ${theme === 'dark' ? 'bg-[#121212]' : 'bg-[#F3EFE6]'}`}>
                        <h3 className="text-xl sm:text-2xl font-bold uppercase tracking-widest mb-6">
                            Pass to {activeLocalPlayer === 'w' ? 'White' : 'Black'}
                        </h3>
                        <button onClick={() => setShowInterstitial(false)} className="px-8 py-4 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider">
                            Ready
                        </button>
                    </div>
                )}

                {displayRows.map((y) => (
                    <div key={y} className="grid h-full" style={{ gridTemplateColumns: `repeat(${board.length}, minmax(0, 1fr))` }}>
                        {displayCols.map((x) => {
                            const piece = board[y][x];
                            const isDark = (x + y) % 2 === 1;
                            let bgClass = isDark 
                                ? (theme === 'dark' ? 'bg-[#1E1E1E]' : 'bg-[#D5CEC0]') 
                                : (theme === 'dark' ? 'bg-[#2A2A2A]' : 'bg-[#EAE4D7]');
                            
                            const isSelected = selectedSquare?.x === x && selectedSquare?.y === y;
                            const isLegal = legalMoves.some(m => m.x === x && m.y === y);
                            
                            const myMove = (view === 'local' && activeLocalPlayer === 'w') || (view === 'online' && playerColor === 'w') ? wMove : 
                                           (view === 'local' && activeLocalPlayer === 'b') || (view === 'online' && playerColor === 'b') ? bMove : null;
                            const isPendingDest = myMove && myMove.toX === x && myMove.toY === y;
                            const isPendingSource = myMove && myMove.fromX === x && myMove.fromY === y;

                            if (isSelected) bgClass = theme === 'dark' ? 'bg-[#404040]' : 'bg-[#C4BFAF]';
                            
                            return (
                                <div 
                                    key={x} 
                                    onClick={() => handleSquareClick(x, y)}
                                    className={`relative flex items-center justify-center cursor-pointer transition-colors duration-150 touch-manipulation ${bgClass}`}
                                >
                                    {isLegal && <div className={`absolute w-1/4 h-1/4 rounded-none ${takeSwitchEnabled ? 'bg-red-500' : 'bg-current'} opacity-60 pointer-events-none z-10`}></div>}
                                    {isPendingDest && <div className={`absolute inset-1 border-2 border-dashed ${myMove.ts ? 'border-red-500' : 'border-current'} opacity-40 pointer-events-none z-10`}></div>}
                                    {piece && (
                                        <div className={`w-3/4 h-3/4 transition-opacity duration-150 ${isPendingSource ? 'opacity-30' : 'opacity-100'} z-0`} style={{
                                          opacity: moveAnimation?.moves.some(move => move.toX === x && move.toY === y && move.landingPiece === piece) ? 0 : undefined
                                        }}>
                                            <PieceIcon piece={piece} theme={theme} />
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ))}
                {moveAnimation?.moves.map((move, index) => {
                  const visualFromX = isFlipped ? board.length - 1 - move.fromX : move.fromX;
                  const visualFromY = isFlipped ? board.length - 1 - move.fromY : move.fromY;
                  const visualToX = isFlipped ? board.length - 1 - move.toX : move.toX;
                  const visualToY = isFlipped ? board.length - 1 - move.toY : move.toY;
                  const cellPercent = 100 / board.length;
                  const insetPercent = cellPercent * 0.125;
                  return (
                    <div
                      key={`${moveAnimation.id}-${index}`}
                      className="absolute pointer-events-none z-0"
                      style={{
                        left: `${(moveAnimation.started ? visualToX : visualFromX) * cellPercent + insetPercent}%`,
                        top: `${(moveAnimation.started ? visualToY : visualFromY) * cellPercent + insetPercent}%`,
                        width: `${cellPercent * 0.75}%`,
                        height: `${cellPercent * 0.75}%`,
                        transition: moveAnimation.started
                          ? 'left 500ms cubic-bezier(0.22, 1, 0.36, 1), top 500ms cubic-bezier(0.22, 1, 0.36, 1)'
                          : 'none'
                      }}
                    >
                      <PieceIcon piece={move.piece} theme={theme} />
                    </div>
                  );
                })}
                {gameStatus !== 'playing' && (
                  <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-[2px] p-4">
                    <div className={`w-full max-w-xs border p-5 sm:p-7 text-center shadow-2xl ${theme === 'dark' ? 'bg-[#1E1E1E] border-[#EDEAE2] text-[#EDEAE2]' : 'bg-[#F3EFE6] border-[#1C1C1C] text-[#1C1C1C]'}`}>
                      <p className="text-xs sm:text-sm font-mono font-bold tracking-[0.25em] opacity-70 mb-3">GAME OVER</p>
                      <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-widest mb-3">{gameResultMessage}</h2>
                      <p className="text-xs sm:text-sm font-mono tracking-wider opacity-70 mb-6">{gameResultDetail}</p>
                      <button
                        onClick={view === 'local' ? startLocal : finishOnlineGame}
                        className="w-full p-3 sm:p-4 border border-current hover:bg-current hover:text-white dark:hover:text-black transition-colors uppercase font-bold tracking-wider"
                      >
                        {view === 'local' ? 'Play Again' : 'Back to Menu'}
                      </button>
                    </div>
                  </div>
                )}
             </div>

             <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center mt-2 gap-4">
                 {view === 'online' && (
                     <div className="flex flex-wrap justify-center items-center gap-3 font-mono text-sm border border-current p-3">
                         <span>ROOM: {roomCode} · YOU: {playerColor === 'w' ? 'WHITE' : 'BLACK'}</span>
                         <button
                           type="button"
                           title="Copy room code"
                           aria-label="Copy room code"
                           className="p-1 hover:opacity-70"
                           onClick={() => navigator.clipboard.writeText(roomCode)}
                         >
                           <Copy size={18} />
                         </button>
                         {roomRole === 'host' && !guestJoined && (
                           <button
                             type="button"
                             onClick={shareRoomInvite}
                             className="flex items-center justify-center gap-2 px-3 py-2 border border-current hover:opacity-70 uppercase text-xs font-bold tracking-wider"
                           >
                             <Share2 size={16} /> {inviteCopied ? 'Link Copied' : 'Share Invite'}
                           </button>
                         )}
                     </div>
                 )}
                 {view === 'local' && <div className="hidden sm:block" />} {/* Spacer for local mode */}

                 <div className="flex flex-col sm:flex-row justify-end gap-2">
                     <button onClick={view === 'online' ? leaveRoom : () => setView('menu')} className="p-4 sm:p-3 border border-current hover:opacity-70 uppercase text-sm font-bold tracking-wider w-full sm:w-auto">
                         Quit
                     </button>
                     
                     {gameStatus === 'playing' && (
                        <div className="flex flex-1 border border-current">
                             <button 
                                onClick={() => setTakeSwitchEnabled(!takeSwitchEnabled)}
                                className={`p-4 sm:p-3 flex-1 sm:flex-none uppercase text-sm font-bold tracking-wider flex items-center justify-center gap-2 transition-colors
                                ${takeSwitchEnabled ? 'bg-red-600 text-white' : (theme === 'dark' ? 'bg-[#1E1E1E] text-[#EDEAE2]' : 'bg-[#EAE4D7] text-[#1C1C1C]')}`}
                             >
                                 <Power size={18} /> Take Switch
                             </button>

                             {( (view === 'local' && ((activeLocalPlayer==='w' && wMove) || (activeLocalPlayer==='b' && bMove))) || 
                                (view === 'online' && ((playerColor==='w' && wMove && !wLocked) || (playerColor==='b' && bMove && !bLocked))) ) && (
                                 <button onClick={lockInMove} className={`p-4 sm:p-3 flex-1 sm:flex-none hover:opacity-80 transition-opacity uppercase text-sm font-bold tracking-wider border-l border-current ${theme === 'dark' ? 'bg-[#EDEAE2] text-[#121212]' : 'bg-[#1C1C1C] text-[#F3EFE6]'}`}>
                                     Confirm
                                 </button>
                             )}
                        </div>
                     )}
                 </div>
             </div>

          </div>
        )}
      </main>

      {rulesOpen && (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 touch-none`}>
            <div className={`w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 sm:p-8 border ${theme === 'dark' ? 'bg-[#121212] border-[#2A2A2A]' : 'bg-[#F3EFE6] border-[#D5CEC0]'} relative overscroll-contain`}>
                <button onClick={() => setRulesOpen(false)} className="absolute top-2 right-2 sm:top-4 sm:right-4 p-4 hover:opacity-70">
                    <X size={24} />
                </button>
                <h2 className="text-xl sm:text-2xl font-bold uppercase mb-6 border-b border-current pb-2 pr-8">Rules & Resolution</h2>
                <div className="space-y-4 text-sm sm:text-base leading-relaxed opacity-90">
                    <p><strong>Simultaneous Movement:</strong> Both players select their move blindly. When both lock in, moves resolve simultaneously based on the board state at the start of the turn.</p>
                    <p><strong>Pawn moves (6×6, 7×7, and 8×8):</strong> A pawn may move one or two squares forward on its first move, provided both squares are empty. After that, it moves one square at a time.</p>
                    <p><strong>En passant:</strong> On 6×6 and larger boards, if an opposing pawn moves two squares and finishes beside your pawn, you may capture it diagonally onto the square it passed over. This opportunity lasts for the next turn only.</p>
                    <p><strong>Check:</strong> Your king may not remain in check after your own selected move. Moves that leave your king threatened are not available. If your king is in check, you must choose a legal move that gets it out of check.</p>
                    <p><strong>Checkmate:</strong> Checkmate occurs when a king remains in check for two consecutive resolved turns from the same checking piece, while that piece and the king both stay on their same squares. The checked player gets one turn to escape. A position with no legal moves but no check is a stalemate draw. Capturing the king directly also remains an immediate win.</p>
                    <p><strong>King self-capture:</strong> When your king is in check, turn on Take Switch, select your king, then select its current square. This submits a self-capture using the Take Switch collision rule. If the opponent moves a piece onto that exact square in the same turn, your king wins the collision and captures that piece without moving. If the opponent does not target that square, your king remains in check.</p>
                    <p><strong><span className="text-red-500 font-bold">Take Switch:</span></strong> Turning this on expands your piece's movement options to allow targeting any square in its movement geometry, even a friendly-occupied square. The move only executes if the opponent also targets that exact destination this turn. If your king is in check, you may also select the king's current square to attempt the self-capture described above. Ordinary Take Switch moves must still leave your own king safe.</p>
                    <p><strong>Assassin Rule:</strong> If a collision occurs and you used the Take Switch while your opponent didn't, your piece instantly destroys theirs regardless of standard piece value hierarchy (e.g., Pawn kills Queen). If both or neither used it, standard rank rules apply.</p>
                    <p><strong>Dodging:</strong> If you attack a square occupied by an enemy, but they move away simultaneously (without you using the Take Switch), your piece simply moves to that square without capturing.</p>
                    <p><strong>Collisions & Swaps:</strong> If pieces land on the same square, or swap positions, the higher value piece wins. Equal values destroy each other.</p>
                    <p className="p-4 border border-current font-mono text-center my-4">
                        KING (6) &gt; QUEEN (5) &gt; ROOK (4) &gt; BISHOP/KNIGHT (3) &gt; PAWN (1)
                    </p>
                </div>
            </div>
        </div>
      )}
    </div>
  );
}
