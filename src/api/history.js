// history.js - Unified transaction history fetchers
// Supports: BTC via BlockCypher, SOL via RPC, EVM via Moralis
import { getRpcForChain } from '../config/chainRegistry';

export async function getTxHistory({ chain, address, chainId, moralisApiKey }) {
  try {
    if (!chain || !address) return [];
    const key = typeof chain === 'string' ? chain.toLowerCase() : (chain.id || chain.chain || chain.symbol || '').toLowerCase();
    console.log(`[getTxHistory] chain=${key}, address=${address?.slice(0, 10)}, chainId=${chainId}`);

    // BTC via BlockCypher
    if (key === 'btc' || key === 'bitcoin') {
      try {
        if (!/^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(address) && !/^bc1[a-z0-9]{39,59}$/.test(address)) {
          return [];
        }
        const blockcypherToken = 'aaa31080fcad404eba1590b2f567fc95';
        const res = await fetch(`https://api.blockcypher.com/v1/btc/main/addrs/${address}?token=${blockcypherToken}`);
        if (!res.ok) return [];
        const data = await res.json();
        const txrefs = data.txrefs || [];
        console.log(`  [btc] found ${txrefs.length} txs`);
        return txrefs.map(t => ({
          hash: t.tx_hash,
          txid: t.tx_hash,
          time: t.confirmed || t.received,
          value: t.value,
          confirmations: t.confirmations,
          status: (t.confirmations && t.confirmations > 0) ? 'confirmed' : 'pending',
          explorerUrl: `https://www.blockchain.com/btc/tx/${t.tx_hash}`,
          raw: t,
          type: 'native'
        }));
      } catch (e) {
        console.log(`  [btc] failed:`, e.message);
        return [];
      }
    }

    // Solana via RPC
    if (key === 'sol' || key === 'solana') {
      try {
        const rpc = getRpcForChain('sol');
        if (!rpc) return [];
        const resp = await fetch(rpc, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 1,
            method: 'getSignaturesForAddress',
            params: [address, { limit: 50 }]
          })
        });
        if (!resp.ok) return [];
        const data = await resp.json();
        const sigs = Array.isArray(data?.result) ? data.result : [];
        console.log(`  [sol] found ${sigs.length} txs`);
        return sigs.map(s => ({
          hash: s.signature,
          txid: s.signature,
          time: s.blockTime || 0,
          status: s.err ? 'failed' : 'confirmed',
          explorerUrl: `https://explorer.solana.com/tx/${s.signature}`,
          raw: s,
          type: 'native'
        }));
      } catch (e) {
        console.log(`  [sol] failed:`, e.message);
        return [];
      }
    }

    // EVM chains via Moralis
    if (key !== 'btc' && key !== 'bitcoin' && key !== 'sol' && key !== 'solana') {
      try {
        const apiKey = moralisApiKey || (import.meta?.env?.VITE_MORALIS_API_KEY) || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjE2ZDJkMzY3LTg1NDMtNDhiNy1iM2ViLTI0YTAzZmNjY2E3MCIsIm9yZ0lkIjoiNDg4MTk0IiwidXNlcklkIjoiNTAyMjk3IiwidHlwZUlkIjoiMjQ2ZjY1YjYtZjBmOC00YmQ5LWJkOTMtNThlMTIxOWUwOWE1IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjcxOTM1NjUsImV4cCI6NDkyMjk1MzU2NX0.F_sZWnDVZVtLCc2PGNYNBBltbPRBYFLrpF_toIb2cOk';
        if (!apiKey) {
          console.log(`  [moralis] no API key, skipping`);
          return [];
        }

        const chainParam = (() => {
          const id = Number(chainId);
          const map = { 1: 'eth', 56: 'bsc', 137: 'polygon', 8453: 'base', 42161: 'arbitrum', 10: 'optimism', 43114: 'avalanche' };
          if (map[id]) return map[id];
          return id ? ('0x' + id.toString(16)) : 'eth';
        })();
        console.log(`  [moralis] querying ${address.slice(0, 10)} on chain=${chainParam} (chainId=${chainId})`);
        const url = `https://deep-index.moralis.io/api/v2/${address}?chain=${encodeURIComponent(chainParam)}&limit=100&order=DESC`;
        const res = await fetch(url, {
          method: 'GET',
          headers: { 'X-API-Key': apiKey, 'Accept': 'application/json' }
        });

        if (!res.ok) {
          console.log(`  [moralis] api error ${res.status}:`, await res.text());
          return [];
        }

        const data = await res.json();
        const txs = Array.isArray(data?.result) ? data.result : [];
        console.log(`  [moralis] found ${txs.length} txs`);

        // Map Moralis txs to our format
        return txs.map(tx => {
          const explorerBaseForChainId = (id) => {
            switch (Number(id)) {
              case 1: return 'https://etherscan.io/tx/';
              case 56: return 'https://bscscan.com/tx/';
              case 137: return 'https://polygonscan.com/tx/';
              case 8453: return 'https://basescan.org/tx/';
              case 42161: return 'https://arbiscan.io/tx/';
              case 10: return 'https://optimistic.etherscan.io/tx/';
              case 43114: return 'https://snowtrace.io/tx/';
              default: return 'https://etherscan.io/tx/';
            }
          };

          return {
            hash: tx.hash,
            time: Math.floor(new Date(tx.block_timestamp).getTime() / 1000),
            from: tx.from_address,
            to: tx.to_address,
            value: tx.value || '0',
            status: tx.receipt_status === '1' ? 'confirmed' : 'failed',
            explorerUrl: explorerBaseForChainId(chainId) + tx.hash,
            raw: tx,
            blockNumber: tx.block_number,
            chainId,
            type: tx.to_address?.toLowerCase() === address.toLowerCase() ? 'incoming' : 'outgoing'
          };
        });
      } catch (e) {
        console.log(`  [moralis] error:`, e.message);
        return [];
      }
    }

    return [];
  } catch (e) {
    console.error('getTxHistory failed:', e);
    return [];
  }
}
