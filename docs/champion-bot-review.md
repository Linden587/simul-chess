# Champion bot + game review integration

## What this adds

- A local "Play Champion Bot" mode for 5x5, 6x6, 7x7, and 8x8.
- The user chooses White or Black.
- Both sides choose independently from the same pre-resolution board. The bot never receives the human's pending move.
- Legal actions and simultaneous resolution stay in the existing TypeScript engine.
- A post-game review labels each move Good, Neutral, or Bad using the champion policy's rank among legal moves. These are model-preference labels, not deep-search proof of move quality.
- The ONNX model runs in the browser with ONNX Runtime Web. No game moves are sent to a remote inference server.

## Model asset required

The checkpoint itself is not committed to Git. Export the preserved checkpoint on your computer:

```powershell
training\.venv\Scripts\python.exe -m pip install onnx
training\.venv\Scripts\python.exe .\training\export_champion_onnx.py
```

The exporter expects:

`training/champions/simul-chess-champion-18000.pt`

It writes:

`public/models/simul-chess-champion-18000.onnx`

Commit that generated ONNX file before deploying. The app gives a readable error if the model asset has not been added yet.

## Install and test

```powershell
npm.cmd install
npm.cmd run build
npm.cmd run dev
```

Choose a board size, choose your color in the Champion Bot panel, and start a game. After the game ends, choose Review Game.

The review classifies the top quarter of policy-ranked legal moves as Good and the bottom quarter as Bad; the middle half is Neutral. It is a lightweight first review, not a tactical search engine.
