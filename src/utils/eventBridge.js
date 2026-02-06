// eventBridge.js — Centralized event system for web + React Native WebView
// Provides publish/subscribe, RN bridge via postMessage, and request-response helpers

let _subscribers = new Map(); // eventName -> Set<handler>
let _reqCounter = 0;
const _pending = new Map(); // requestId -> { resolve, reject, timeout }

function _isBypassEnabled() {
  try {
    // Env flag via Vite/ESBuild
    const envBypass = (import.meta && import.meta.env && (import.meta.env.VITE_BIOMETRICS_BYPASS || import.meta.env.VITE_BIOMETRICS_DEV_APPROVE)) ? String(import.meta.env.VITE_BIOMETRICS_BYPASS || import.meta.env.VITE_BIOMETRICS_DEV_APPROVE) : null;
    if (envBypass && envBypass.toLowerCase() === 'true') return true;
  } catch (_) {}
  try {
    if (typeof window !== 'undefined') {
      if (window.__BIOMETRICS_BYPASS === true) return true;
      const ls = localStorage.getItem('biometricBypass');
      if (ls && ls.toLowerCase() === 'true') return true;
      const ss = sessionStorage.getItem('biometricBypass');
      if (ss && ss.toLowerCase() === 'true') return true;
    }
  } catch (_) {}
  return false;
}

function _ensureSet(eventName) {
  if (!_subscribers.has(eventName)) _subscribers.set(eventName, new Set());
  return _subscribers.get(eventName);
}

export function on(eventName, handler) {
  const set = _ensureSet(eventName);
  set.add(handler);
  return () => set.delete(handler);
}

export function off(eventName, handler) {
  const set = _subscribers.get(eventName);
  if (set) set.delete(handler);
}

export function emit(eventName, payload = {}, options = {}) {
  // Local subscribers
  const set = _subscribers.get(eventName);
  if (set) set.forEach(fn => {
    try { fn(payload); } catch (e) { console.warn(`[EventBridge] handler error for ${eventName}:`, e); }
  });

  // DOM CustomEvent for any listeners outside the bridge
  try {
    const evt = new CustomEvent(eventName, { detail: payload });
    window.dispatchEvent(evt);
  } catch (_) {}

  // RN Bridge via ReactNativeWebView.postMessage
  const shouldBridge = options.bridge !== false; // default true
  if (shouldBridge && window && window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
    try {
      const msg = JSON.stringify({ type: eventName, payload });
      window.ReactNativeWebView.postMessage(msg);
    } catch (e) {
      console.warn('[EventBridge] postMessage failed:', e);
    }
  }
}

// Convenience: wait for one event occurrence
export function once(eventName, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const offFn = on(eventName, (payload) => {
      clearTimeout(t);
      offFn();
      resolve(payload);
    });
    const t = setTimeout(() => {
      offFn();
      reject(new Error(`Timeout waiting for event: ${eventName}`));
    }, timeoutMs);
  });
}

// Request biometrics from native; returns a promise resolved by a matching biometric:result
// ctx: 'wallet_create' | 'wallet_password' | 'transaction_sign' | 'danger_action' | custom
export function requestBiometric(ctx, metadata = {}, timeoutMs = 60000) {
  const requestId = `bio_${Date.now()}_${++_reqCounter}`;
  // Development bypass: auto-approve if enabled
  if (_isBypassEnabled()) {
    // Emit synthetic result for any listeners
    setTimeout(() => emit('biometric:result', { requestId, success: true, data: { bypass: true, ctx } }, { bridge: false }), 0);
    return Promise.resolve({ bypass: true });
  }
  emit('biometric:request', { requestId, ctx, metadata }, { bridge: true });
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      _pending.delete(requestId);
      reject(new Error('Biometric request timeout'));
    }, timeoutMs);
    _pending.set(requestId, { resolve, reject, timeout });
  });
}

// Request a user-facing notification (native can show system toast/notification)
// payload: { id?, level?: 'info'|'warn'|'error'|'success', title, message, meta? }
export function notify(payload) {
  // Persist to localStorage for history
  try {
    const ts = Date.now();
    const id = `${ts}-${Math.random().toString(36).slice(2)}`;
    const entry = { id, ts, ...payload };
    const key = 'notifications';
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    arr.unshift(entry);
    localStorage.setItem(key, JSON.stringify(arr.slice(0, 200)));
  } catch (_) {}
  // Emit to listeners and bridge to RN
  emit('notification:show', payload, { bridge: true });
}

// Internal: handle results coming from native
function _handleNativeMessage(obj) {
  if (!obj || typeof obj !== 'object') return;
  const { type, payload } = obj;
  if (!type) return;

  // Forward to local subscribers immediately
  emit(type, payload, { bridge: false });

  // Resolve request-response flows
  if (type === 'biometric:result') {
    const rid = payload && payload.requestId;
    if (rid && _pending.has(rid)) {
      const p = _pending.get(rid);
      clearTimeout(p.timeout);
      _pending.delete(rid);
      // payload: { requestId, success: boolean, data?, error? }
      if (payload.success) p.resolve(payload.data);
      else p.reject(new Error(payload.error || 'Biometric failed'));
    }
  }
}

// Expose a global receiver API for RN to call via WebView.injectJavaScript
if (typeof window !== 'undefined') {
  window.DevveBridge = window.DevveBridge || {};
  window.DevveBridge.receive = function(message) {
    try {
      const obj = typeof message === 'string' ? JSON.parse(message) : message;
      _handleNativeMessage(obj);
    } catch (e) {
      console.warn('[EventBridge] receive parse failed:', e);
    }
  };

  // Optional: listen to window 'message' for environments that use postMessage into the web view
  try {
    window.addEventListener('message', (evt) => {
      const data = evt && (evt.data || evt.detail);
      if (!data) return;
      try {
        const obj = typeof data === 'string' ? JSON.parse(data) : data;
        _handleNativeMessage(obj);
      } catch (_) {}
    });
  } catch (_) {}
}

export default {
  on,
  off,
  emit,
  once,
  requestBiometric,
  notify
};
