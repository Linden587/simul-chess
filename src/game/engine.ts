/**
 * Simul-Chess rules engine.
 *
 * This module contains the board definitions and deterministic game rules.
 * Keep this module free of React, JSX, Firebase, and browser UI dependencies
 * so it can be reused by the website and the self-play simulator.
 *
 * The rule implementations below were extracted from the existing App.tsx
 * without changing their behavior.
 */

export const PIECES = {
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

export const SUPPORTED_BOARD_SIZES = [5, 6, 7, 8];
const INITIAL_BOARDS = {
  5: INITIAL_BOARD_5,
  6: INITIAL_BOARD_6,
  7: INITIAL_BOARD_7,
  8: INITIAL_BOARD_8
};

export const getInitialBoard = (size = 5) =>
  (INITIAL_BOARDS[size] || INITIAL_BOARD_5).map(row => [...row]);

// En-passant opportunities last for one resolved turn. Each entry records
// the pawn that moved two squares and the empty square it passed over.
export const createEmptyEnPassantTargets = () => ({ w: null, b: null });

// Movement Validation considering Take Switch
export const getPseudoLegalMoves = (board, x, y, color, takeSwitchActive, enPassantTargets = null) => {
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
export const findKing = (board, color) => {
  const kingCode = color === 'w' ? 'wK' : 'bK';
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      if (board[y][x] === kingCode) return { x, y };
    }
  }
  return null;
};

export const pieceAttacksSquare = (board, x, y, targetX, targetY) => {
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

export const getCheckingPieces = (board, kingColor) => {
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

export const isSquareAttacked = (board, targetX, targetY, attackingColor) => {
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board[y].length; x++) {
      const piece = board[y][x];
      if (piece && PIECES[piece].color === attackingColor && pieceAttacksSquare(board, x, y, targetX, targetY)) return true;
    }
  }
  return false;
};
export const isKingInCheck = (board, color) => {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.x, king.y, color === 'w' ? 'b' : 'w');
};

export const applyMoveForSafetyCheck = (board, fromX, fromY, move) => {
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

export const moveLeavesKingInCheck = (board, x, y, move, color) => {
  const nextBoard = applyMoveForSafetyCheck(board, x, y, move);
  // A move that removes your own king is never legal.
  if (!findKing(nextBoard, color)) return true;
  return isKingInCheck(nextBoard, color);
};

export const getLegalMoves = (board, x, y, color, takeSwitchActive, enPassantTargets = null) => {
  const movingKing = board[y][x] === `${color}K`;
  return getPseudoLegalMoves(board, x, y, color, takeSwitchActive, enPassantTargets)
    .filter(move => {
      if (movingKing && takeSwitchActive) {
        // A Take Switch king move only executes if the opponent also chooses
        // this destination. If it does, the single piece guarding that square
        // can be removed in the collision; two or more remaining attackers
        // would still leave the king in check. Count attackers after the
        // hypothetical move so a captured piece on the destination is excluded.
        const candidateBoard = applyMoveForSafetyCheck(board, x, y, move);
        return getCheckingPieces(candidateBoard, color).length <= 1;
      }
      return !moveLeavesKingInCheck(board, x, y, move, color);
    });
};

export const hasAnyLegalMove = (board, color, enPassantTargets = null) => {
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
export const createCheckTracker = (board) => {
  const recordFor = (color) => {
    const king = findKing(board, color);
    const attackers = getCheckingPieces(board, color);
    return king && attackers.length ? { king, attackers } : null;
  };
  return { w: recordFor('w'), b: recordFor('b') };
};

export const isRepeatedStationaryCheck = (previousTracker, currentTracker, color, executedMoves) => {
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
export const resolveTurn = (currentBoard, wMoveOrig, bMoveOrig, previousCheckTracker = null, previousEnPassantTargets = createEmptyEnPassantTargets()) => {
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
export const getResolvedMoveAnimations = (previousBoard, nextBoard, wMove, bMove) => {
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
