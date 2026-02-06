import React, { useEffect, useState } from 'react';

// TxHistory - full-page styled card, no modal overlay
export default function TxHistory({
  isOpen,
  onClose,
  chain,
  address,
  addresses = [],
  fetchHistory,
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [txs, setTxs] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (isOpen === false) return;
      if ((!address && (!addresses || addresses.length === 0)) || !chain || !fetchHistory) return;
      setLoading(true);
      setError('');
      try {
        const result = await fetchHistory(chain, addresses.length ? addresses : address);
        if (!cancelled) setTxs(Array.isArray(result) ? result : []);
      } catch (e) {
        if (!cancelled) setError(e?.message || 'Failed to fetch transactions');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [isOpen, chain, address, JSON.stringify(addresses), fetchHistory]);

  return (
    <div className={`w-full ${isOpen === false ? 'hidden' : ''}`}>
      <div className="p-6 rounded-2xl bg-gray-900/90 border border-white/10">
        <div className="flex items-center justify-between mb-6">
          <button className="flex items-center gap-2 text-purple-400 hover:text-purple-300 transition-colors" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
            </svg>
            Back to Assets
          </button>
          <div className="text-sm text-white/60">{addresses?.length || (address ? 1 : 0)} address(es)</div>
        </div>

        {loading && (
          <div className="text-center text-white/80">
            <div className="animate-spin rounded-lg h-8 w-8 border-b-2 border-purple-500 mx-auto"></div>
            <div className="text-sm mt-2">Fetching transactions...</div>
          </div>
        )}

        {!loading && error && (
          <div className="flex items-start gap-2 bg-red-500/10 border border-red-500/30 text-red-200 rounded-2xl p-3">
            <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v4m0 4h.01M7.938 4.938l-3 3A2 2 0 004 9.314v5.372a2 2 0 00.938 1.688l3 1.8A2 2 0 009 17.314V6.686a2 2 0 00-1.062-1.748z" />
            </svg>
            <div className="text-sm leading-relaxed">{error}</div>
          </div>
        )}

        {!loading && !error && txs.length === 0 && (
          <div className="text-center text-white/60 py-8">No transactions found</div>
        )}

        {!loading && !error && txs.length > 0 && (
          <div className="space-y-3">
            {txs.map((tx, idx) => (
              <div key={tx.hash || tx.txid || idx} className="p-4 rounded-lg bg-white/5 border border-white/10">
                <div className="flex items-center justify-between">
                  <div className="text-white font-semibold text-sm">
                    {tx.type || 'Transfer'}
                    {tx.chainTag && (
                      <span className="ml-2 inline-flex items-center px-2 py-0.5 rounded text-[10px] bg-white/10 border border-white/20 text-white/80 uppercase tracking-wide">{tx.chainTag}</span>
                    )}
                  </div>
                  <div className="text-xs text-white/60">
                    {new Date(Number(tx.time || tx.timestamp || tx.timeStamp) * (String(tx.time || tx.timestamp || tx.timeStamp)?.length > 10 ? 1 : 1000)).toLocaleString()}
                  </div>
                </div>
                <div className="text-xs text-white/70 mt-1 break-all">{tx.hash || tx.txid}</div>
                <div className="flex gap-2 mt-3">
                  {tx.explorerUrl && (
                    <a href={tx.explorerUrl} target="_blank" rel="noreferrer" className="secondary-button text-xs px-2 py-1">Open in explorer</a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
