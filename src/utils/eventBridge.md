# EventBridge (Web + React Native)

Centralized event system for biometrics and notifications. Works in web and React Native WebView.

## Events
- biometric:request: `{ requestId, ctx, metadata }`
- biometric:result: `{ requestId, success, data?, error? }`
- notification:show: `{ id?, level, title, message, meta? }`

## Web API
- `on(eventName, handler)` / `off(eventName, handler)`
- `emit(eventName, payload, { bridge?: boolean })`
- `once(eventName, timeoutMs?)`
- `requestBiometric(ctx, metadata?, timeoutMs?)` → `Promise`
- `notify(payload)`

Import from `src/utils/eventBridge.js` or use hooks in `src/hooks/useEventBridge.js`.

```js
import { requestBiometric, notify, on } from '../utils/eventBridge';

// When creating a wallet
async function createWallet() {
  const bio = await requestBiometric('wallet_create', { reason: 'Confirm identity' });
  // proceed after success
}

// Subscribe to biometric results if you need stream-level handling
on('biometric:result', (payload) => {
  console.log('Biometric result:', payload);
});

// Show a notification (bridged to RN)
notify({ level: 'info', title: 'Wallet created', message: 'Your wallet is ready.' });
```

## React Native WebView Bridge
Web → RN: `window.ReactNativeWebView.postMessage(JSON.stringify({ type, payload }))`

RN → Web: call `window.DevveBridge.receive(JSON.stringify({ type, payload }))` via `injectJavaScript`.

Example RN (simplified):
```tsx
<WebView
  source={{ uri: 'https://app' }}
  onMessage={(e) => {
    const msg = JSON.parse(e.nativeEvent.data);
    if (msg.type === 'biometric:request') {
      // Trigger device biometrics
      performBiometric()
        .then((data) => webViewRef.current?.injectJavaScript(`window.DevveBridge && window.DevveBridge.receive(${JSON.stringify(JSON.stringify({ type: 'biometric:result', payload: { requestId: msg.payload.requestId, success: true, data } }))}); true;`))
        .catch((err) => webViewRef.current?.injectJavaScript(`window.DevveBridge && window.DevveBridge.receive(${JSON.stringify(JSON.stringify({ type: 'biometric:result', payload: { requestId: msg.payload.requestId, success: false, error: String(err) } }))}); true;`));
    }
    if (msg.type === 'notification:show') {
      // Present native notification/toast
    }
  }}
/>
```

## Suggested contexts
- `wallet_create`, `wallet_password`, `transaction_sign`, `danger_action`

## Notes
- Emits also dispatch a DOM `CustomEvent` for flexibility.
- Timeouts default to 60s for biometric requests; adjust as needed.

### Development Bypass
To test in the web app without React Native biometrics, enable the bypass:
- Set an env var: `VITE_BIOMETRICS_BYPASS=true` or `VITE_BIOMETRICS_DEV_APPROVE=true`
- Or set a flag at runtime:
  - `localStorage.setItem('biometricBypass', 'true')`
  - `sessionStorage.setItem('biometricBypass', 'true')`
  - `window.__BIOMETRICS_BYPASS = true`

When enabled, `requestBiometric()` auto-approves and emits a synthetic `biometric:result` with `{ success: true, data: { bypass: true } }`.
