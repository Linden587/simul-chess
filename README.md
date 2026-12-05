# Simul-Chess 5x5

A Vite + React version of the uploaded Gemini `.tsx` game, prepared for static website hosting.

## Run it on your computer

1. Install Node.js 20 or newer.
2. Extract this folder.
3. Open a terminal in this folder and run:

   ```bash
   npm install
   npm run dev
   ```

4. Open the local URL Vite prints (usually `http://localhost:5173`).

## What works without setup

**Pass & Play** runs entirely in the browser and does not need a database or account.

**Host Online / Join** uses Firebase Authentication and Cloud Firestore. Those buttons remain unavailable until a Firebase web app configuration is supplied.

Online games remember the last room in the browser. Refreshing the page rejoins the game automatically, and after **Quit** the menu offers a **Rejoin** button. Either player's browser can resolve a turn once both moves are locked, so the game keeps moving even if the host's phone is asleep. Players are identified by an anonymous Firebase login, so rejoining only works from the same browser on the same device.

## Enable online rooms (optional)

1. Create a Firebase project and register a Web app in the Firebase console.
2. Enable **Authentication → Sign-in method → Anonymous**.
3. Create a **Cloud Firestore** database.
4. Copy the web app config object into a local `.env` file based on `.env.example`, as a single-line JSON value for `VITE_FIREBASE_CONFIG`.
5. In Firestore → Rules, paste the rules from `firestore.rules` and publish them. They limit room reads and writes to the host and guest, while allowing an unoccupied room to be joined by code. Review and adjust them before using the game with strangers.
   **Republish the rules every time `firestore.rules` changes.** The game writes new fields over time (for example `checkTracker`), and stale rules silently reject turn resolution, which leaves both players showing *Locked* forever.
6. When deploying to Vercel, add the same `VITE_FIREBASE_CONFIG` and `VITE_APP_ID` values under the project's Environment Variables, then redeploy.

The Firebase web configuration is visible to website visitors by design; it is not a server secret. Security depends on Authentication and Firestore Security Rules.

## Deploy to Vercel

1. Put this project in a GitHub repository, or use Vercel's CLI from this folder.
2. Import the repository into Vercel.
3. Use the defaults: **Framework Preset: Vite**, **Build Command: `npm run build`**, **Output Directory: `dist`**.
4. Deploy. Vercel will provide a public `*.vercel.app` address.
5. For Google Sites, use **Insert → Embed → By URL**, paste the deployed URL, size the embed, and publish the Google Site.
6. Later, add a custom domain in the Vercel project's **Settings → Domains**. You can keep embedding the same deployment, or link the domain directly to the project.

## Build locally

```bash
npm install
npm run build
npm run preview
```

The static production site is generated in `dist/`.
