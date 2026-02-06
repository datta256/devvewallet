import React, { useEffect, useState } from 'react';
import { on } from '../utils/eventBridge';

export default function Notifications({ onBack }) {
  const [items, setItems] = useState([]);

  useEffect(() => {
    // Load persisted notifications
    try {
      const stored = JSON.parse(localStorage.getItem('notifications') || '[]');
      if (Array.isArray(stored)) {
        setItems(stored.slice(0, 50));
      }
    } catch (_) {}

    const addItem = (payload) => {
      const ts = Date.now();
      const id = `${ts}-${Math.random().toString(36).slice(2)}`;
      setItems((prev) => [{ id, ts, ...payload }, ...prev].slice(0, 50));
      // Persist append
      try {
        const key = 'notifications';
        const arr = JSON.parse(localStorage.getItem(key) || '[]');
        arr.unshift({ id, ts, ...payload });
        localStorage.setItem(key, JSON.stringify(arr.slice(0, 200)));
      } catch (_) {}
    };

    const unsubNotify = on('notification:show', (payload) => {
      // Normalize payload
      const level = (payload && payload.level) || 'info';
      const title = (payload && payload.title) || 'Notification';
      const message = (payload && payload.message) || '';
      addItem({ level, title, message, meta: payload?.meta });
    });

    const unsubBioReq = on('biometric:request', (payload) => {
      const ctx = payload?.ctx || 'action';
      addItem({ level: 'info', title: 'Biometric Required', message: `Please verify identity for ${ctx}`, meta: { ctx } });
    });

    const unsubBioRes = on('biometric:result', (payload) => {
      const ok = !!payload?.success;
      const title = ok ? 'Biometric Verified' : 'Biometric Failed';
      const message = ok ? 'Identity verified successfully.' : (payload?.error || 'Verification canceled or failed.');
      addItem({ level: ok ? 'success' : 'error', title, message, meta: { ctx: payload?.ctx, requestId: payload?.requestId } });
    });

    return () => {
      try { unsubNotify && unsubNotify(); } catch (_) {}
      try { unsubBioReq && unsubBioReq(); } catch (_) {}
      try { unsubBioRes && unsubBioRes(); } catch (_) {}
    };
  }, []);

  const formatTime = (ts) => {
    try {
      const diff = Math.floor((Date.now() - ts) / 1000);
      if (diff < 5) return 'Just now';
      if (diff < 60) return `${diff}s ago`;
      const m = Math.floor(diff / 60);
      if (m < 60) return `${m}m ago`;
      const h = Math.floor(m / 60);
      return `${h}h ago`;
    } catch (_) { return ''; }
  };

  const iconForLevel = (level) => {
    switch (String(level).toLowerCase()) {
      case 'success':
        return { bg: 'bg-green-500/20', border: 'border-green-400/30', color: 'text-green-300', path: 'M9 12l2 2 4-4' };
      case 'warn':
      case 'warning':
        return { bg: 'bg-yellow-400/20', border: 'border-yellow-300/30', color: 'text-yellow-200', path: 'M12 9v4m0 4h.01' };
      case 'error':
        return { bg: 'bg-red-500/20', border: 'border-red-400/30', color: 'text-red-300', path: 'M6 18L18 6M6 6l12 12' };
      default:
        return { bg: 'bg-blue-500/20', border: 'border-blue-400/30', color: 'text-blue-300', path: 'M13 16h-1v-4h-1m1-4h.01' };
    }
  };

  const dismiss = (id) => {
    setItems((prev) => prev.filter((x) => x.id !== id));
    try {
      const key = 'notifications';
      const arr = JSON.parse(localStorage.getItem(key) || '[]');
      localStorage.setItem(key, JSON.stringify(arr.filter((x) => x.id !== id)));
    } catch (_) {}
  };
  const clearAll = () => {
    setItems([]);
    try { localStorage.removeItem('notifications'); } catch (_) {}
  };

  return (
    <div
      className="w-full px-6 py-6 overflow-y-auto"
      style={{
        backgroundImage: "url('/bg-4.png')",
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <div className="w-full max-w-md mx-auto">
        {/* Header */}
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={onBack}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-white/10 border border-white/20"
            title="Back"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <h1 className="text-white text-lg font-semibold">Notifications</h1>
          <div className="ml-auto">
            <button onClick={clearAll} className="text-xs px-3 py-1 rounded-lg bg-white/10 border border-white/20 hover:bg-white/15 text-white">Clear All</button>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 text-white/70 text-sm">
            No notifications yet.
          </div>
        ) : (
          items.map((n) => {
            const icon = iconForLevel(n.level);
            return (
              <div key={n.id} className="mt-3 first:mt-0 rounded-2xl bg-white/10 border border-white/20 p-4 text-white shadow-xl backdrop-blur-sm">
                <div className="flex items-start gap-3">
                  <div className={`w-9 h-9 rounded-xl ${icon.bg} ${icon.border} flex items-center justify-center`}>
                    <svg className={`w-5 h-5 ${icon.color}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d={icon.path} />
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <div className="font-semibold">{n.title}</div>
                      <div className="text-xs text-white/60">{formatTime(n.ts)}</div>
                    </div>
                    {n.message && <div className="text-sm text-white/80 mt-1">{n.message}</div>}
                    <div className="mt-3 flex gap-2">
                      {n.meta && n.meta.txUrl && (
                        <a href={n.meta.txUrl} target="_blank" rel="noopener noreferrer" className="text-xs px-3 py-1 rounded-lg bg-white/10 border border-white/20 hover:bg-white/15">View</a>
                      )}
                      <button onClick={() => dismiss(n.id)} className="text-xs px-3 py-1 rounded-lg bg-white/10 border border-white/20 hover:bg-white/15">Dismiss</button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
