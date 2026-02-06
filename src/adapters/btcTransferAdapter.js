// btcTransferAdapter.js - Robust Bitcoin transfer adapter (P2WPKH)
// Works in browser environment with bitcoinjs-lib v7 and ecpair v3

import * as bitcoin from 'bitcoinjs-lib';
import ECPairFactory from 'ecpair';
import * as ecc from 'tiny-secp256k1';
import * as bip39 from 'bip39';
import { WalletService } from '../utils/walletService';
import { getNetworkMode } from '../config/chainRegistry';

const ECPair = ECPairFactory(ecc);

function isBech32P2WPKH(addr) {
  try {
    const dec = bitcoin.address.fromBech32(addr);
    return dec.version === 0 && dec.data.length === 20;
  } catch (_) { return false; }
}

function normalizePrivateKey({ key, fromAddress, accountIndex }) {
  try {
    if (!key) throw new Error('Missing private key or mnemonic');
    // Uint8Array(32) or Array(32)
    if (key instanceof Uint8Array && key.length === 32) {
      return Buffer.from(key).toString('hex');
    }
    if (Array.isArray(key)) {
      const arr = Uint8Array.from(key);
      if (arr.length === 32) return Buffer.from(arr).toString('hex');
    }
    // Buffer (Node or polyfill)
    try {
      // eslint-disable-next-line no-undef
      if (typeof Buffer !== 'undefined' && Buffer.isBuffer && Buffer.isBuffer(key)) {
        if (key.length === 32) return key.toString('hex');
      }
    } catch (_) {}

    let pk = String(key).trim().replace(/\r\n|\n|\r/g, ' ').replace(/\s+/g, ' ').trim();
    // Strip wrapping quotes if present
    if ((pk.startsWith('"') && pk.endsWith('"')) || (pk.startsWith("'") && pk.endsWith("'"))) {
      pk = pk.slice(1, -1);
    }

    // JSON-wrapped
    if (pk.startsWith('{') && pk.endsWith('}')) {
      try {
        const obj = JSON.parse(pk);
        if (obj && typeof obj.privateKey === 'string') pk = obj.privateKey;
        else if (obj && typeof obj.secretKey === 'string') pk = obj.secretKey;
        else if (Array.isArray(obj)) {
          const arr = Uint8Array.from(obj);
          if (arr.length === 32) return Buffer.from(arr).toString('hex');
        }
      } catch (_) {}
    }

    // Mnemonic derivation: deterministic if accountIndex provided; else match fromAddress
    if (pk.includes(' ') && bip39.validateMnemonic(pk)) {
      if (Number.isInteger(accountIndex)) {
        const w = WalletService.generateBitcoinWallet(pk, accountIndex);
        if (!w || !w.privateKey) throw new Error('Failed to derive BTC key from mnemonic');
        if (fromAddress && w.address !== fromAddress) throw new Error(`Derived address mismatch for account ${accountIndex}`);
        return w.privateKey;
      }
      // Scan indices to locate the sender address
      for (let i = 0; i < 100; i++) {
        const w = WalletService.generateBitcoinWallet(pk, i);
        if (w && w.address === fromAddress) return w.privateKey;
      }
      throw new Error('Mnemonic does not correspond to fromAddress');
    }

    // WIF is parsed later by ECPair; leave string as-is
    const isWifMain = /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
    const isWifTest = /^[9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
    if (isWifMain || isWifTest) return pk;

    // Hex with/without 0x
    if (/^0x/i.test(pk)) pk = pk.slice(2);
    // Remove spaces from hex if any
    pk = pk.replace(/[^a-fA-F0-9]/g, '').toLowerCase();
    if (/^[a-f0-9]{64}$/.test(pk)) return pk;

    // Base64 32-byte
    try {
      const buf = Buffer.from(pk, 'base64');
      if (buf.length === 32) return buf.toString('hex');
    } catch (_) {}

    // URL-safe base64
    try {
      const b64url = pk.replace(/-/g, '+').replace(/_/g, '/');
      const buf2 = Buffer.from(b64url, 'base64');
      if (buf2.length === 32) return buf2.toString('hex');
    } catch (_) {}

    throw new Error('Invalid BTC private key format');
  } catch (err) {
    throw err;
  }
}

async function fetchUtxos(address, networkMode) {
  const isTestnet = networkMode === 'testnet';
  const apis = [
    {
      name: 'Blockstream',
      url: `https://blockstream.info/${isTestnet ? 'testnet/' : ''}api/address/${address}/utxo`,
      parse: (data) => data.map(u => ({ txid: u.txid, vout: u.vout, value: u.value }))
    },
    {
      name: 'BlockCypher',
      url: `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/addrs/${address}?unspentOnly=true`,
      parse: (data) => (data.txrefs || []).map(u => ({ txid: u.tx_hash, vout: u.tx_output_n, value: u.value }))
    }
  ];
  for (const api of apis) {
    try {
      const r = await fetch(api.url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const utxos = api.parse(j);
      if (Array.isArray(utxos)) return utxos;
    } catch (_) { /* try next */ }
  }
  throw new Error('Failed to fetch UTXOs');
}

function segwitVbytes(inputs, outputs) {
  // Approx: 10 + 68 vB per input + 31 vB per output (P2WPKH)
  return 10 + (68 * inputs) + (31 * outputs);
}

function selectUtxos(utxos, targetSats, feeRate) {
  const dust = 546;
  const sorted = [...utxos].sort((a, b) => a.value - b.value);
  let selected = [];
  let inputTotal = 0;
  let inputs = 0;
  let outputs = 1; // recipient only by default
  let fee = 0;
  for (const u of sorted) {
    selected.push(u);
    inputs += 1;
    inputTotal += u.value;
    outputs = 1;
    let size = segwitVbytes(inputs, outputs);
    fee = Math.ceil(size * feeRate);
    let change = inputTotal - targetSats - fee;
    if (change > dust) {
      outputs = 2; // add change
      size = segwitVbytes(inputs, outputs);
      fee = Math.ceil(size * feeRate);
      change = inputTotal - targetSats - fee;
    }
    if (inputTotal >= targetSats + fee && (change <= 0 || change > dust)) break;
  }
  if (inputTotal < targetSats + fee) throw new Error('Insufficient funds including fee');
  const finalSize = segwitVbytes(inputs, (inputTotal - targetSats - fee) > dust ? 2 : 1);
  fee = Math.ceil(finalSize * feeRate);
  const change = inputTotal - targetSats - fee;
  return { selected, fee, change: change > dust ? change : 0 };
}

async function broadcast(txHex, networkMode) {
  const isTestnet = networkMode === 'testnet';
  const endpoints = [
    { name: 'Blockstream', url: `https://blockstream.info/${isTestnet ? 'testnet/' : ''}api/tx`, headers: { 'Content-Type': 'text/plain' }, body: txHex, transform: async (resp) => resp.text() },
    { name: 'BlockCypher', url: `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/txs/push`, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tx: txHex }), transform: async (resp) => (await resp.json()).tx?.hash }
  ];
  for (const ep of endpoints) {
    try {
      const r = await fetch(ep.url, { method: 'POST', headers: ep.headers, body: ep.body });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const txid = await ep.transform(r);
      if (txid && typeof txid === 'string') return txid;
    } catch (_) { /* try next */ }
  }
  throw new Error('Broadcast failed');
}

export function createBtcTransferAdapter() {
  const mode = getNetworkMode();
  const network = mode === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin;
  const isNodeRuntime = () => typeof process !== 'undefined' && !!(process.versions && process.versions.node) && typeof window === 'undefined';

  return {
    id: 'btc-transfer',
    type: 'UTXO',

     // Send using send-crypto in Node; fall back to PSBT in browser
    async sendNative({ fromAddress, toAddress, amount, privateKey, accountIndex, subtractFee = true, feeRate = 10 }) {
      try {
        // Validate inputs
        if (!fromAddress || !toAddress) throw new Error('Sender and recipient required');
        if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) throw new Error('Amount must be positive');

        // Normalize/derive the key
        const normalized = normalizePrivateKey({ key: privateKey, fromAddress, accountIndex });

        // Node path: use send-crypto
        if (isNodeRuntime()) {
          const mod = await (1, eval)('import("send-crypto")');
          const CryptoAccount = mod.default || mod;

          let rawPriv;
          const isWifMain = /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(normalized);
          const isWifTest = /^[9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(normalized);
          if (isWifMain || isWifTest) {
            const kp = ECPair.fromWIF(normalized, network);
            rawPriv = kp.privateKey; // Buffer
          } else {
            const hex = normalized.startsWith('0x') ? normalized.slice(2) : normalized;
            if (!/^[a-fA-F0-9]{64}$/.test(hex)) throw new Error('Invalid BTC private key format');
            rawPriv = Buffer.from(hex, 'hex');
          }

          const account = new CryptoAccount(rawPriv);
          const options = mode === 'testnet' ? { network: 'testnet' } : undefined;

          let txHash;
          const sendOpts = { subtractFee: !!subtractFee, ...(options || {}) };
          const result = await account
            .send(toAddress, amount, 'BTC', sendOpts)
            .on('transactionHash', (hash) => { txHash = hash; })
            .on('confirmation', () => {});

          return { success: true, txId: txHash || result, amount };
        }

        // Browser path: PSBT via bitcoinjs-lib (P2WPKH only)
        if (!isBech32P2WPKH(fromAddress)) throw new Error('Sender must be Bech32 v0 P2WPKH (bc1q/tb1q)');

        const satoshis = Math.floor(amount * 100000000);
        if (satoshis < 546) throw new Error('Amount below dust threshold');

        const utxos = await fetchUtxos(fromAddress, mode);
        if (!utxos.length) throw new Error('No UTXOs available to spend');

        const { selected, fee, change } = selectUtxos(utxos, satoshis, feeRate);

        const psbt = new bitcoin.Psbt({ network });
        const senderScript = Uint8Array.from(bitcoin.address.toOutputScript(fromAddress, network));

        for (const u of selected) {
          psbt.addInput({
            hash: u.txid,
            index: u.vout,
            sequence: 0xfffffffd,
            witnessUtxo: { script: senderScript, value: BigInt(u.value) }
          });
        }

        psbt.addOutput({ address: toAddress, value: BigInt(satoshis) });
        if (change && change > 0) psbt.addOutput({ address: fromAddress, value: BigInt(change) });

        let keyPair;
        const pk = normalized;
        const isWifMain = /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
        const isWifTest = /^[9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
        if (isWifMain || isWifTest) {
          keyPair = ECPair.fromWIF(pk, network);
        } else {
          const hex = pk.startsWith('0x') ? pk.slice(2) : pk;
          if (!/^[a-fA-F0-9]{64}$/.test(hex)) throw new Error('Invalid BTC private key format');
          keyPair = ECPair.fromPrivateKey(Buffer.from(hex, 'hex'), { compressed: true });
        }

        psbt.signAllInputs(keyPair);
        psbt.finalizeAllInputs();

        const txHex = psbt.extractTransaction().toHex();
        const txid = await broadcast(txHex, mode);

        return { success: true, txId: txid, fee: fee / 100000000, amount };
      } catch (error) {
        const msg = String(error?.message || error);
        if (/Insufficient funds/i.test(msg)) return { success: false, error: 'Insufficient funds including fee' };
        if (/private key|mnemonic|Invalid BTC private key/i.test(msg)) return { success: false, error: msg };
        if (/network|testnet|mainnet/i.test(msg)) return { success: false, error: 'Network mismatch or unsupported address' };
        if (/dust/i.test(msg)) return { success: false, error: 'Amount below dust threshold' };
        if (/Bech32|P2WPKH/i.test(msg)) return { success: false, error: 'Sender must be bc1q/tb1q (P2WPKH)' };
        if (/UTXO|fetch/i.test(msg)) return { success: false, error: 'Failed to fetch UTXOs' };
        return { success: false, error: msg };
      }
    }
    ,
    async getNativeBalance(address) {
      try {
        const isTestnet = mode === 'testnet';
        const url = `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/addrs/${address}/balance`;
        const resp = await fetch(url);
        const data = await resp.json();
        return (data.balance || 0) / 100_000_000;
      } catch (_) {
        return 0;
      }
    }
    ,
    async estimateFee({ utxoCount = 1, outputs = 2, feeRate = 10 }) {
      const size = segwitVbytes(utxoCount, outputs);
      const sats = Math.ceil(size * feeRate);
      return sats / 100_000_000;
    }
  };
}

export default createBtcTransferAdapter;
