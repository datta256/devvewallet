# Devve Bridge Mobile

An Expo React Native app that loads your web app in a WebView and bridges biometrics + notifications via the existing EventBridge.

## Features
- Loads your local Vite site from the emulator (`localhost:5173` / `10.0.2.2:5173`).
- Receives `biometric:request` from web → triggers device biometrics.
- Sends `biometric:result` back to web via `window.DevveBridge.receive(...)`.
- Shows native alerts for `notification:show`.

## Run

First, install dependencies:

```bash
cd mobile
npm install
```

Start Expo:

```bash
npm run start
```

Open the app in Android emulator (recommended for localhost):

```bash
npm run android
```

Your web app should be running with Vite dev server:

```bash
# In the root of your web app
npm run dev
```

On Android emulator, the RN WebView uses `http://10.0.2.2:5173` to reach the host machine.

### Using a physical device (Expo Go)
- Make sure Expo Go is updated to SDK 51 on your device.
- Set the web app URL so your phone can reach your computer over LAN:

```bash
# Replace with your computer's LAN IP
set EXPO_PUBLIC_WEB_URL=http://192.168.1.123:5173
npm run start
```

Then start your Vite server bound to all interfaces (so LAN devices can connect):

```bash
# In your web app root
npm run dev -- --host
```

If the WebView shows a blank page or errors, check the banner in the mobile app (it now logs WebView errors) and verify the URL in [src/App.tsx](src/App.tsx) or via `EXPO_PUBLIC_WEB_URL`.

### Troubleshooting
- If you see `RNCWebViewModule could not be found`, update Expo Go on your device or use `npm run android` to build a dev client (requires Android SDK/ADB). Expo Go must match your SDK.
- Clear Expo/Metro cache: `npx expo start --clear`.
- Ensure your firewall allows incoming connections to the Vite dev server.

## Notes
- For production, set `WEB_URL` to your hosted domain.
- Ensure your web app includes `src/utils/eventBridge.js` so `window.DevveBridge.receive(...)` is defined.
- You can enable web-only biometric bypass while testing: `localStorage.setItem('biometricBypass','true')`.
