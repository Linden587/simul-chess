# Simul-Chess champion model asset

The app expects the 18,000-game color-relative champion at:

`public/models/simul-chess-champion-18000.onnx`

The ONNX binary is not checked into this source branch. Export it from your local preserved checkpoint:

```powershell
training\.venv\Scripts\python.exe -m pip install onnx
training\.venv\Scripts\python.exe .\training\export_champion_onnx.py
```

The exporter reads `training/champions/simul-chess-champion-18000.pt` and validates that it uses `color_relative_vertical_v1`.

Commit the generated ONNX file to your project before deploying to Vercel. Do not put the original `.pt` checkpoint in the public folder.
