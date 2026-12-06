"""Fast unit checks for the color-relative board and action representation."""
from __future__ import annotations

import torch

from model import (
    OBSERVATION_ENCODING_VERSION,
    SimulChessNet,
    action_to_id,
    encode_observation,
)

INITIAL_BOARDS = {
    5: [
        ["bR", "bN", "bK", "bQ", "bB"],
        ["bP", "bP", "bP", "bP", "bP"],
        [None, None, None, None, None],
        ["wP", "wP", "wP", "wP", "wP"],
        ["wR", "wN", "wK", "wQ", "wB"],
    ],
    6: [
        ["bR", "bN", "bK", "bQ", "bB", "bR"],
        ["bP", "bP", "bP", "bP", "bP", "bP"],
        [None] * 6,
        [None] * 6,
        ["wP", "wP", "wP", "wP", "wP", "wP"],
        ["wR", "wN", "wK", "wQ", "wB", "wR"],
    ],
    7: [
        ["bR", "bB", "bN", "bK", "bQ", "bB", "bR"],
        ["bP"] * 7,
        [None] * 7,
        [None] * 7,
        [None] * 7,
        ["wP"] * 7,
        ["wR", "wB", "wN", "wK", "wQ", "wB", "wR"],
    ],
    8: [
        ["bR", "bN", "bB", "bQ", "bK", "bB", "bN", "bR"],
        ["bP"] * 8,
        [None] * 8,
        [None] * 8,
        [None] * 8,
        [None] * 8,
        ["wP"] * 8,
        ["wR", "wN", "wB", "wQ", "wK", "wB", "wN", "wR"],
    ],
}


def main() -> None:
    assert OBSERVATION_ENCODING_VERSION == "color_relative_vertical_v1"

    for size, board in INITIAL_BOARDS.items():
        observation = {
            "board": board,
            "boardSize": size,
            "enPassantTargets": {
                "w": {"pawnX": 2, "pawnY": size - 2, "targetX": 2, "targetY": size - 3},
                "b": {"pawnX": 2, "pawnY": 1, "targetX": 2, "targetY": 2},
            },
            "checkTracker": {
                "w": {"attackers": [{"x": 0, "y": 0}]},
                "b": {"attackers": [{"x": 0, "y": size - 1}]},
            },
        }
        white_planes, white_size = encode_observation(observation, "w")
        black_planes, black_size = encode_observation(observation, "b")
        assert torch.equal(white_planes, black_planes), f"Perspective mismatch on {size}x{size}"
        assert torch.equal(white_size, black_size)

        white_move = {
            "fromX": 2, "fromY": size - 2,
            "toX": 2, "toY": size - 3,
            "ts": False,
        }
        black_equivalent_move = {
            "fromX": 2, "fromY": 1,
            "toX": 2, "toY": 2,
            "ts": False,
        }
        assert action_to_id(white_move, "w", size) == action_to_id(black_equivalent_move, "b", size)
        assert action_to_id({**white_move, "ts": True}, "w", size) == action_to_id(
            {**black_equivalent_move, "ts": True}, "b", size
        )

    model = SimulChessNet(channels=32, residual_blocks=2)
    planes, sizes = encode_observation(
        {"board": INITIAL_BOARDS[6], "boardSize": 6}, "b"
    )
    with torch.no_grad():
        logits, values = model(planes, sizes)
    assert logits.shape == (1, 8192)
    assert values.shape == (1,)
    assert torch.isfinite(logits).all() and torch.isfinite(values).all()

    print("PASS: White/Black normalized initial positions match for 5x5, 6x6, 7x7, and 8x8.")
    print("PASS: mirrored White/Black action indexes match, including Take Switch.")
    print("PASS: model forward pass returns finite [1, 8192] policy and [1] value outputs.")
    print(f"Encoding version: {OBSERVATION_ENCODING_VERSION}")


if __name__ == "__main__":
    main()
