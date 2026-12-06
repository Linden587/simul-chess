# Champion bot + game review integration

## Current feature-branch implementation

- Adds a local Champion Bot mode for 5x5, 6x6, 7x7, and 8x8.
- The human and bot choose independently from the same pre-resolution board. The bot does not receive the human's pending action.
- Legal actions and simultaneous resolution use the existing TypeScript game engine.
- Completed local games are recorded for review.
- Review labels are policy-preference labels (Good, Neutral, Bad), not deep-search proof of move quality.

## Model integration still needs verification

The browser inference and action encoding in `src/ai/championBot.ts` are an integration scaffold. They must be checked against the exact local training implementation and the saved 18,000-game checkpoint before the bot is used for meaningful play.

Do not export or deploy a model yet. The exact training source file `training/model.py` is not tracked in the repository, and the earlier provisional exporter was removed rather than leaving an unverified model architecture in the branch.

To finish the integration, compare the user's actual local `training/model.py`, checkpoint metadata, observation encoding, action mapping, and training-time sampling temperature. Then implement an exporter for that exact model, export the ONNX model locally, and test matching logits/actions in Python and the browser.

The intended asset path is:

`public/models/simul-chess-champion-18000.onnx`

Do not commit the original PyTorch `.pt` checkpoint to the public repository.
