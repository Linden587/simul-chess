# Simul-Chess bot difficulties and game review

## Bot difficulties

The local bot menu offers two color-relative policy models:

- **Easy** uses the preserved 18,000-game checkpoint.
- **Medium** uses the 43,000-game checkpoint trained against the mixed-board opponent pool.

Both use the same 20-plane observation encoding, 32-channel / 2-residual-block network, legal action generator, and 1.15 sampling temperature. The app lazy-loads and caches each ONNX session independently.

The required browser assets are:

- `public/models/simul-chess-easy-18000.onnx`
- `public/models/simul-chess-medium-43000.onnx`

The ONNX binaries are local build assets and are not stored in this source branch. Keep the PyTorch `.pt` checkpoints outside the public directory.

## Export Medium from the 43,000-game checkpoint

The exporter validates the color-relative encoding, model configuration, total game count, and balanced per-board counts. The 18,000-game defaults remain in place for exporting Easy. To export Medium, run:

```cmd
training\.venv\Scripts\python.exe .\training\export_champion_onnx.py --checkpoint training\checkpoints\simul-chess-stronger-43000.pt --output public\models\simul-chess-medium-43000.onnx --expected-games 43000 --expected-games-per-size 10750
```

For the separate-worktree setup, the checkpoint path can be an absolute path and the training virtual environment can be supplied by absolute path. Copy the existing 18,000-game ONNX file to the Easy filename.

## Bot behavior

- Human and bot choose independently from the same pre-resolution board. The bot never receives the human's pending action.
- Legal actions and simultaneous resolution use the existing TypeScript game engine.
- Both bot difficulty sessions are lazy-loaded and cached separately.
- Local bot games record the pre-resolution board, both submitted moves, both legal-action lists, and the resolved board for every turn.

## Review UI

The review screen lets the player step through turns, inspect the board before or after simultaneous resolution, and see both players' move paths. Green indicates White; orange indicates Black; dashed arrows indicate Take Switch.

Move labels are based on the selected difficulty model's policy ranking among legal actions in the same position:

- **Good:** top quarter of legal actions by policy score.
- **Neutral:** middle half.
- **Bad:** bottom quarter.

These are model preferences, not tactical-search evaluations or guarantees that a move is objectively sound.

## Validation

Run `npm.cmd run build`, export both ONNX files, and test Easy and Medium with the bot as both White and Black on 5x5, 6x6, 7x7, and 8x8. Confirm the game review board shows both moves, the before/after states, and the corresponding policy assessments.
