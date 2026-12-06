# Champion bot + game review integration

## Current feature-branch implementation

- Adds a local Champion Bot mode for 5x5, 6x6, 7x7, and 8x8.
- The human and bot choose independently from the same pre-resolution board. The bot does not receive the human's pending action.
- Legal actions and simultaneous resolution use the existing TypeScript game engine.
- Completed local games are recorded for review.
- Review labels are policy-preference labels (Good, Neutral, Bad), not deep-search proof of move quality.
- Browser inference uses the same color-relative vertical observation encoding and action indexing as the relative-v1 training package.
- Bot sampling temperature is 1.15, matching the relative-v1 learner training temperature.

## Champion model and exporter

The matching relative-v1 model definition is in \`training/model.py\`. It uses 20 input planes, a shared residual CNN with 32 channels and 2 residual blocks for this checkpoint, and an 8,192-entry policy output.

The checkpoint must be the relative-v1 18,000-game champion at:

\`training/checkpoints/simul-chess-relative-v1.pt\`

The exporter reads the checkpoint locally, verifies:
- \`observation_encoding == "color_relative_vertical_v1"\`
- \`model_config == {"channels": 32, "residual_blocks": 2}\`
- \`games_trained == 18000\` by default

It then writes the browser model to:

\`public/models/simul-chess-champion-18000.onnx\`

The original PyTorch \`.pt\` checkpoint is not copied into public assets and must not be committed.

## Export instructions

From the repository root, using the training virtual environment:

\`\`\`powershell
.\\training\\.venv\\Scripts\\python.exe -m pip install -r .\\training\\onnx-export-requirements.txt
.\\training\\.venv\\Scripts\\python.exe .\\training\\export_champion_onnx.py
\`\`\`

The exporter stops with an explicit error if the checkpoint path, training encoding, model config, or 18,000-game count does not match. Only override \`--expected-games\` after checking that the file really is the intended champion.

## Validation still required

Run the relative representation checks:

\`\`\`powershell
.\\training\\.venv\\Scripts\\python.exe .\\training\\test_relative_encoding.py
\`\`\`

Then run \`npm.cmd run build\`, serve the built app, and test bot play and game review on all four board sizes and with the bot as both White and Black. The Python-versus-browser logits and legal-action ranking should also be compared before treating the integration as fully verified.

The exported ONNX file is a deployable browser asset; the local \`.pt\` checkpoint remains private and unchanged.
