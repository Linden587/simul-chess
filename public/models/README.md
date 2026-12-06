# Simul-Chess bot model assets

The app uses two color-relative ONNX models:

- Easy: `public/models/simul-chess-easy-18000.onnx` — the preserved 18,000-game checkpoint.
- Medium: `public/models/simul-chess-medium-43000.onnx` — the 43,000-game checkpoint.

The ONNX binaries are generated locally and are not included in this source branch. Keep the original PyTorch checkpoints outside `public/`.

## Export Medium

From the app repository root, use the training virtual environment that has PyTorch and ONNX installed. The stronger checkpoint can remain in your separate training folder:

```cmd
"C:\Users\home\simul-chess-ai\training\.venv\Scripts\python.exe" .\training\export_champion_onnx.py --checkpoint "C:\Users\home\simul-chess-ai\training\checkpoints\simul-chess-stronger-43000.pt" --output .\public\models\simul-chess-medium-43000.onnx --expected-games 43000 --expected-games-per-size 10750
```

## Preserve Easy

Copy the existing 18,000-game browser model to the Easy filename:

```cmd
copy "public\models\simul-chess-champion-18000.onnx" "public\models\simul-chess-easy-18000.onnx"
```

If the old ONNX model is in another worktree, copy it from that worktree instead. Do not overwrite the original checkpoint or place a `.pt` file in `public/models`.

After both ONNX files exist, run `npm.cmd run build` and test both difficulty options on all four board sizes.
