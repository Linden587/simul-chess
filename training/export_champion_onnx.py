"""Export the 18,000-game color-relative Simul-Chess checkpoint for browser inference.

Run from the project root:
  python training/export_champion_onnx.py
"""
from __future__ import annotations

import argparse
from pathlib import Path

import torch

from model import OBSERVATION_ENCODING_VERSION, SimulChessNet

ROOT = Path(__file__).resolve().parents[1]


def main() -> int:
    parser = argparse.ArgumentParser(description="Export the Simul-Chess champion to ONNX.")
    parser.add_argument(
        "--checkpoint",
        type=Path,
        default=Path("training/champions/simul-chess-champion-18000.pt"),
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("public/models/simul-chess-champion-18000.onnx"),
    )
    args = parser.parse_args()

    checkpoint_path = args.checkpoint if args.checkpoint.is_absolute() else ROOT / args.checkpoint
    output_path = args.output if args.output.is_absolute() else ROOT / args.output
    if not checkpoint_path.exists():
        raise FileNotFoundError(
            f"Champion checkpoint not found: {checkpoint_path}. "
            "Copy your preserved 18,000-game checkpoint into training/champions first."
        )

    saved = torch.load(checkpoint_path, map_location="cpu", weights_only=True)
    if saved.get("observation_encoding") != OBSERVATION_ENCODING_VERSION:
        raise ValueError(
            "This exporter requires a color_relative_vertical_v1 checkpoint; "
            f"found {saved.get('observation_encoding')!r}."
        )

    config = saved.get("model_config", {})
    if config != {"channels": 32, "residual_blocks": 2}:
        raise ValueError(f"Unexpected champion model configuration: {config!r}")

    model = SimulChessNet(**config).cpu()
    model.load_state_dict(saved["model_state_dict"])
    model.eval()

    board_planes = torch.zeros((1, 20, 8, 8), dtype=torch.float32)
    board_sizes = torch.zeros((1, 4), dtype=torch.float32)
    board_sizes[0, 1] = 1.0

    output_path.parent.mkdir(parents=True, exist_ok=True)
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

    try:
        import onnx
    except ImportError as error:
        raise RuntimeError("Install the ONNX checker with: pip install onnx") from error
    onnx_model = onnx.load(str(output_path))
    onnx.checker.check_model(onnx_model)

    print(f"Exported champion update {saved.get('update_number', '?')}")
    print(f"Encoding: {saved.get('observation_encoding')}")
    print(f"Checkpoint: {checkpoint_path}")
    print(f"ONNX model: {output_path}")
    print(f"Size: {output_path.stat().st_size / (1024 * 1024):.2f} MiB")
    print("ONNX validation: PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
