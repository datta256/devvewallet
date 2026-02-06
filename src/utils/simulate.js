// simulate.js - quick transfer simulation runner
import txService from '../api/transactions.js';

// This script expects the app environment to provide window.localStorage assets
export async function runSimulations({ fromAddresses, amount = 0.001 }) {
  try {
    const raw = localStorage.getItem('customAssets');
    const assets = raw ? JSON.parse(raw) : [];
    const results = [];
    for (const asset of assets) {
      const chain = (asset.chain || '').toLowerCase();
      const from = fromAddresses[chain] || fromAddresses['eth'];
      const to = from; // loopback for simulation
      const res = await txService.simulateTransfer({ asset, fromAddress: from, toAddress: to, amount });
      results.push({ symbol: asset.symbol, chain: asset.chain, type: asset.type, canSend: res.canSend, reason: res.reason || null, extra: { needsAtaCreation: res.needsAtaCreation || false, rentLamports: res.rentLamports || 0 } });
    }
    console.table(results);
    return results;
  } catch (e) {
    console.error('Simulation failed:', e);
    return [];
  }
}
