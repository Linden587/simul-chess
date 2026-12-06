"""Export the color-relative Simul-Chess champion checkpoint for browser inference.

Run from the repository root with the project's training virtual environment:
    python training/export_champion_onnx.py

The checkpoint remains local. Only the exported ONNX file is written to public/.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import sys

import torch

from model import OBSERVATION_ENCODING_VERSION, SimulChessNet

ROOT = Path(__file__).resolve().parents[1]
MODEL_CONFIG = {"channels": 32, "residual_blocks": 2}
EXPECTED_ENCODING = "color_relative_vertical_v1"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--checkpoint",
        type=Path,
        default=Path("training/checkpoints/simul-chess-relative-v1.pt"),
        help="local PyTorch checkpoint (never copied into public assets)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("public/models/simul-chess-champion-18000.onnx"),
        help="browser-facing ONNX output path",
    )
    parser.add_argument(
        "--expected-games",
        type=int,
        default=18000,
        help="require this games_trained value; use 0 to skip the total-game check",
    )
    parser.add_argument(
        "--expected-games-per-size",
        type=int,
        default=4500,
        help="require this number of training games for each board size",
    )
    return parser.parse_args()


def resolve(path: Path) -> Path:
    return path if path.is_absolute() else ROOT / path


def main() -> int:
    args = parse_args()
    checkpoint_path = resolve(args.checkpoint)
    output_path = resolve(args.output)

    if OBSERVATION_ENCODING_VERSION != EXPECTED_ENCODING:
        raise RuntimeError(
            f"training/model.py uses {OBSERVATION_ENCODING_VERSION!r}; "
            f"expected {EXPECTED_ENCODING!r}. Use the color-relative-v1 model.py."
        )
    if not checkpoint_path.is_file():
        raise FileNotFoundError(f"Checkpoint not found: {checkpoint_path}")

    # This checkpoint is created by our own trainer and contains tensors plus
    # primitive metadata. weights_only=True avoids arbitrary pickle loading.
    saved = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
    if not isinstance(saved, dict):
        raise RuntimeError("Checkpoint did not contain the expected dictionary.")
    if saved.get("observation_encoding") != EXPECTED_ENCODING:
        raise RuntimeError(
            "Checkpoint observation encoding is incompatible: "
            f"{saved.get('observation_encoding')!r}"
        )
    if saved.get("model_config") != MODEL_CONFIG:
        raise RuntimeError(
            f"Checkpoint model_config is {saved.get('model_config')!r}; "
            f"expected {MODEL_CONFIG!r}."
        )
    if saved.get("training_mode") != "opponent_pool_mixed_v1":
        raise RuntimeError(
            "Checkpoint training_mode does not identify the color-relative mixed-board "
            f"opponent-pool run: {saved.get('training_mode')!r}"
        )
    learner_temperature = saved.get("learner_temperature")
    if not isinstance(learner_temperature, (int, float)) or abs(learner_temperature - 1.15) > 1e-8:
        raise RuntimeError(
            f"Checkpoint learner_temperature is {learner_temperature!r}; expected 1.15."
        )
    games_by_size = saved.get("games_trained_by_size")
    expected_by_size = {str(size): args.expected_games_per_size for size in (5, 6, 7, 8)}
    if games_by_size != expected_by_size:
        raise RuntimeError(
            f"Checkpoint games_trained_by_size does not match expected balanced counts "
            f"{expected_by_size!r}: {games_by_size!r}"
        )

    games_trained = saved.get("games_trained")
    if not isinstance(games_trained, int):
        raise RuntimeError("Checkpoint is missing the games_trained metadata.")
    if args.expected_games and games_trained != args.expected_games:
        raise RuntimeError(
            f"Checkpoint contains {games_trained} games, not the expected "
            f"{args.expected_games}. Re-run with --expected-games 0 only after "
            "confirming this is the intended champion."
        )

    state_dict = saved.get("model_state_dict")
    if not isinstance(state_dict, dict):
        raise RuntimeError("Checkpoint is missing model_state_dict.")

    model = SimulChessNet(**MODEL_CONFIG).cpu()
    model.load_state_dict(state_dict, strict=True)
    model.eval()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    board_planes = torch.zeros((1, 20, 8, 8), dtype=torch.float32)
    board_sizes = torch.zeros((1, 4), dtype=torch.float32)

    try:
        import onnx
    except ImportError as exc:
        raise RuntimeError(
            "The ONNX exporter package is missing. Install it with: "
            "training\\.venv\\Scripts\\python.exe -m pip install onnx"
        ) from exc

    torch.onnx.export(
        model,
        (board_planes, board_sizes),
        str(output_path),
        export_params=True,
        opset_version=17,
        do_constant_folding=True,
        input_names=["board_planes", "board_sizes"],
        output_names=["policy_logits", "value"],
        dynamo=False,
    )

    onnx_model = onnx.load(str(output_path))
    onnx.checker.check_model(onnx_model)
    input_names = [item.name for item in onnx_model.graph.input]
    output_names = [item.name for item in onnx_model.graph.output]
    if input_names != ["board_planes", "board_sizes"]:
        raise RuntimeError(f"Unexpected ONNX input names: {input_names}")
    if output_names != ["policy_logits", "value"]:
        raise RuntimeError(f"Unexpected ONNX output names: {output_names}")

    metadata = {
        "observation_encoding": EXPECTED_ENCODING,
        "games_trained": str(games_trained),
        "update_number": str(saved.get("update_number", "unknown")),
        "model_config": "channels=32,residual_blocks=2",
    }
    for key, value in metadata.items():
        entry = onnx_model.metadata_props.add()
        entry.key = key
        entry.value = value
    onnx.save(onnx_model, str(output_path))

    size_mb = output_path.stat().st_size / (1024 * 1024)
    print("ONNX export passed validation.")
    print(f"Checkpoint: {checkpoint_path}")
    print(f"Observation encoding: {EXPECTED_ENCODING}")
    print(f"Games trained: {games_trained}")
    print(f"Update: {saved.get('update_number', 'unknown')}")
    print(f"Model config: {MODEL_CONFIG}")
    print(f"Output: {output_path} ({size_mb:.2f} MB)")
    print("The .pt checkpoint was not modified or copied.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
