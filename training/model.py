"""Shared-policy neural network for Simul-Chess with color-relative input.

Every observation is normalized so the player making the decision is White
and sits at the bottom of the board. For Black observations, rows are flipped
and piece colors are swapped. Legal actions still come from the TypeScript
engine; action_to_id applies the matching coordinate transform.
"""
from __future__ import annotations

import math
from typing import Any

import torch
from torch import nn

BOARD_CAPACITY = 8
INPUT_CHANNELS = 20
ACTION_COUNT = 64 * 64 * 2
OBSERVATION_ENCODING_VERSION = "color_relative_vertical_v1"

# In normalized observations, w* always means the player making the decision;
# b* always means the opponent, regardless of their actual game color.
PIECE_TO_PLANE = {
    "wK": 0, "wQ": 1, "wR": 2, "wB": 3, "wN": 4, "wP": 5,
    "bK": 6, "bQ": 7, "bR": 8, "bB": 9, "bN": 10, "bP": 11,
}


def _validate_perspective(perspective: str) -> None:
    if perspective not in ("w", "b"):
        raise ValueError("perspective must be 'w' or 'b'")


def _relative_y(y: int, board_size: int, perspective: str) -> int:
    return board_size - 1 - y if perspective == "b" else y


def action_to_id(
    action: dict[str, Any], perspective: str = "w", board_size: int = BOARD_CAPACITY
) -> int:
    _validate_perspective(perspective)
    if not isinstance(board_size, int) or board_size not in (5, 6, 7, 8):
        raise ValueError("board_size must be 5, 6, 7, or 8")
    values = (action.get("fromX"), action.get("fromY"), action.get("toX"), action.get("toY"))
    if any(not isinstance(value, int) for value in values):
        raise ValueError(f"Action has invalid coordinates: {action!r}")
    from_x, from_y, to_x, to_y = values
    if any(value < 0 or value >= board_size for value in values):
        raise ValueError(f"Action coordinates are outside the {board_size}x{board_size} board: {action!r}")
    from_y = _relative_y(from_y, board_size, perspective)
    to_y = _relative_y(to_y, board_size, perspective)
    from_square = from_y * BOARD_CAPACITY + from_x
    to_square = to_y * BOARD_CAPACITY + to_x
    take_switch = 1 if bool(action.get("ts", False)) else 0
    return ((from_square * 64 + to_square) * 2) + take_switch


def encode_observation(
    observation: dict[str, Any], perspective: str
) -> tuple[torch.Tensor, torch.Tensor]:
    _validate_perspective(perspective)
    board = observation.get("board")
    size = observation.get("boardSize")
    if not isinstance(board, list) or not isinstance(size, int) or size not in (5, 6, 7, 8):
        raise ValueError("Observation must contain a valid board and boardSize (5, 6, 7, or 8).")
    if len(board) != size or any(not isinstance(row, list) or len(row) != size for row in board):
        raise ValueError("Observation board dimensions do not match boardSize.")

    planes = torch.zeros((1, INPUT_CHANNELS, BOARD_CAPACITY, BOARD_CAPACITY), dtype=torch.float32)
    for y, row in enumerate(board):
        relative_y = _relative_y(y, size, perspective)
        for x, piece in enumerate(row):
            if piece is not None:
                if piece not in PIECE_TO_PLANE:
                    raise ValueError(f"Unknown piece code in board: {piece!r}")
                actual_color, piece_type = piece[0], piece[1]
                relative_color = "w" if actual_color == perspective else "b"
                planes[0, PIECE_TO_PLANE[relative_color + piece_type], relative_y, x] = 1.0
            planes[0, 12, relative_y, x] = 1.0

    en_passant = observation.get("enPassantTargets") or {}
    for actual_color in ("w", "b"):
        target = en_passant.get(actual_color)
        if not target:
            continue
        relative_color = "w" if actual_color == perspective else "b"
        pawn_plane, target_plane = (13, 14) if relative_color == "w" else (15, 16)
        for key, plane_index in (("pawn", pawn_plane), ("target", target_plane)):
            x, y = target.get(f"{key}X"), target.get(f"{key}Y")
            if isinstance(x, int) and isinstance(y, int) and 0 <= x < size and 0 <= y < size:
                planes[0, plane_index, _relative_y(y, size, perspective), x] = 1.0

    check_tracker = observation.get("checkTracker") or {}
    for actual_color in ("w", "b"):
        record = check_tracker.get(actual_color)
        if not record:
            continue
        relative_color = "w" if actual_color == perspective else "b"
        plane_index = 17 if relative_color == "w" else 18
        for attacker in record.get("attackers", []):
            x, y = attacker.get("x"), attacker.get("y")
            if isinstance(x, int) and isinstance(y, int) and 0 <= x < size and 0 <= y < size:
                planes[0, plane_index, _relative_y(y, size, perspective), x] = 1.0

    planes[0, 19, :, :] = 1.0
    size_vector = torch.zeros((1, 4), dtype=torch.float32)
    size_vector[0, (5, 6, 7, 8).index(size)] = 1.0
    return planes, size_vector


class ResidualBlock(nn.Module):
    def __init__(self, channels: int) -> None:
        super().__init__()
        self.conv1 = nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False)
        self.norm1 = nn.GroupNorm(8, channels)
        self.conv2 = nn.Conv2d(channels, channels, kernel_size=3, padding=1, bias=False)
        self.norm2 = nn.GroupNorm(8, channels)
        self.activation = nn.ReLU(inplace=True)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        residual = x
        x = self.activation(self.norm1(self.conv1(x)))
        x = self.norm2(self.conv2(x))
        return self.activation(x + residual)


class SimulChessNet(nn.Module):
    def __init__(self, channels: int = 64, residual_blocks: int = 3) -> None:
        super().__init__()
        if channels % 8 != 0:
            raise ValueError("channels must be divisible by 8 for GroupNorm.")
        self.stem = nn.Sequential(
            nn.Conv2d(INPUT_CHANNELS, channels, kernel_size=3, padding=1, bias=False),
            nn.GroupNorm(8, channels),
            nn.ReLU(inplace=True),
        )
        self.board_size_embedding = nn.Linear(4, channels)
        self.residual_tower = nn.Sequential(*(ResidualBlock(channels) for _ in range(residual_blocks)))
        self.normal_query = nn.Conv2d(channels, channels, kernel_size=1)
        self.normal_key = nn.Conv2d(channels, channels, kernel_size=1)
        self.take_query = nn.Conv2d(channels, channels, kernel_size=1)
        self.take_key = nn.Conv2d(channels, channels, kernel_size=1)
        self.value_head = nn.Sequential(
            nn.Linear(channels + 4, 128),
            nn.ReLU(inplace=True),
            nn.Linear(128, 1),
            nn.Tanh(),
        )

    @staticmethod
    def _pair_scores(query: torch.Tensor, key: torch.Tensor) -> torch.Tensor:
        query = query.flatten(2).transpose(1, 2)
        key = key.flatten(2).transpose(1, 2)
        return torch.bmm(query, key.transpose(1, 2)) / math.sqrt(query.shape[-1])

    def forward(
        self,
        board_planes: torch.Tensor,
        board_sizes: torch.Tensor,
    ) -> tuple[torch.Tensor, torch.Tensor]:
        if board_planes.ndim != 4 or board_planes.shape[1:] != (INPUT_CHANNELS, 8, 8):
            raise ValueError("board_planes must have shape [batch, 20, 8, 8].")
        if board_sizes.ndim != 2 or board_sizes.shape[1] != 4:
            raise ValueError("board_sizes must have shape [batch, 4].")
        x = self.stem(board_planes)
        x = x + self.board_size_embedding(board_sizes).unsqueeze(-1).unsqueeze(-1)
        x = self.residual_tower(x)
        normal_scores = self._pair_scores(self.normal_query(x), self.normal_key(x))
        take_scores = self._pair_scores(self.take_query(x), self.take_key(x))
        policy_logits = torch.stack((normal_scores, take_scores), dim=-1).reshape(-1, ACTION_COUNT)
        pooled = x.mean(dim=(2, 3))
        value = self.value_head(torch.cat((pooled, board_sizes), dim=1)).squeeze(-1)
        return policy_logits, value


def choose_legal_action(
    model: SimulChessNet,
    observation: dict[str, Any],
    color: str,
    temperature: float = 1.0,
) -> tuple[dict[str, Any], float]:
    if temperature <= 0:
        raise ValueError("temperature must be greater than zero.")
    legal_key = "whiteLegalActions" if color == "w" else "blackLegalActions" if color == "b" else None
    if legal_key is None:
        raise ValueError("color must be 'w' or 'b'.")
    legal_actions = observation.get(legal_key) or []
    if not legal_actions:
        raise ValueError(f"No legal actions were supplied for {color}.")
    board_size = observation.get("boardSize")
    action_by_id: dict[int, dict[str, Any]] = {}
    for action in legal_actions:
        index = action_to_id(action, perspective=color, board_size=board_size)
        if index in action_by_id:
            raise ValueError(f"Two legal actions map to the same policy index {index}.")
        action_by_id[index] = action
    device = next(model.parameters()).device
    planes, size_vector = encode_observation(observation, color)
    planes, size_vector = planes.to(device), size_vector.to(device)
    model.eval()
    with torch.no_grad():
        logits, value = model(planes, size_vector)
        legal_indices = torch.tensor(list(action_by_id.keys()), dtype=torch.long, device=device)
        legal_logits = logits[0, legal_indices] / temperature
        probabilities = torch.softmax(legal_logits, dim=0)
        sampled_position = torch.multinomial(probabilities, num_samples=1).item()
        chosen_id = int(legal_indices[sampled_position].item())
        estimated_value = float(value[0].item())
    return action_by_id[chosen_id], estimated_value
