// Bitcoin adapter - unified operations for Bitcoin with robust validation and errors
import { getNetworkMode } from '../config/chainRegistry';
import * as bitcoin from 'bitcoinjs-lib';
import * as bip39 from 'bip39';
import { WalletService } from '../utils/walletService';

export function createBitcoinAdapter() {
  const mode = getNetworkMode();
  const isTestnet = mode === 'testnet';
  return {
    id: 'btc',
    type: 'UTXO',

    validateAddress(address) {
      // Accept common mainnet and testnet patterns (P2PKH/P2SH/bech32)
      const a = address || '';
      const base58Main = /^[13][a-km-zA-HJ-NP-Z1-9]{25,39}$/;
      const base58Test = /^[mn2][a-km-zA-HJ-NP-Z1-9]{25,39}$/;
      // Bech32 v0 (P2WPKH/P2WSH). For sending we will require bc1q/tb1q (P2WPKH)
      const bechMain = /^bc1[a-z0-9]{39,59}$/;
      const bechTest = /^tb1[a-z0-9]{39,59}$/;
      return base58Main.test(a) || bechMain.test(a) || base58Test.test(a) || bechTest.test(a);
    },

    async getNativeBalance(address) {
      try {
        const url = `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/addrs/${address}/balance`;
        const response = await fetch(url);
        const data = await response.json();
        return (data.balance || 0) / 100_000_000;
      } catch (_) { return 0; }
    },

    async sendNative({ privateKey, fromAddress, toAddress, amount, feeRate = 10, accountIndex }) {
      try {
        const { default: TransactionService } = await import('../api/transactions');

        // Basic input validation
        if (!fromAddress || !toAddress) throw new Error('Sender and recipient addresses are required');
        if (typeof amount !== 'number' || isNaN(amount) || amount <= 0) throw new Error('Amount must be a positive number');
        if (typeof feeRate !== 'number' || isNaN(feeRate) || feeRate <= 0) throw new Error('feeRate must be a positive number');

        // Enforce P2WPKH (bech32 v0) for sender when spending witnessUtxo
        try {
          const dec = bitcoin.address.fromBech32(fromAddress);
          if (dec.version !== 0 || dec.data.length !== 20) {
            throw new Error('Only Bech32 v0 (bc1q/tb1q) P2WPKH sender addresses are supported');
          }
        } catch (_) {
          throw new Error('Sender must be a Bech32 v0 (bc1q/tb1q) P2WPKH address');
        }

        // Validate recipient formats broadly
        if (!this.validateAddress(toAddress)) throw new Error('Recipient address format is invalid');

        // Dust check
        const sats = Math.floor(amount * 100_000_000);
        if (sats < 546) throw new Error('Amount too small (below dust threshold)');

        // Normalize privateKey: allow mnemonic, hex with/without 0x, base64-32, WIF
        let normalizedKey = privateKey;
        try {
          if (typeof normalizedKey === 'string') {
            let pk = normalizedKey.trim().replace(/\r\n|\n|\r/g, ' ').replace(/\s+/g, ' ').trim();
            if (pk.includes(' ') && bip39.validateMnemonic(pk)) {
              if (Number.isInteger(accountIndex)) {
                const w = WalletService.generateBitcoinWallet(pk, accountIndex);
                if (!w || !w.privateKey) throw new Error('Failed to derive BTC key from mnemonic');
                if (w.address !== fromAddress) {
                  throw new Error(`Derived address mismatch for account ${accountIndex}`);
                }
                normalizedKey = w.privateKey;
              } else {
                // Derive by matching address over index range
                let found = null;
                for (let i = 0; i < 100; i++) {
                  const w = WalletService.generateBitcoinWallet(pk, i);
                  if (w && w.address === fromAddress) { found = w; break; }
                }
                if (!found) throw new Error('Mnemonic does not correspond to fromAddress');
                normalizedKey = found.privateKey;
              }
            } else if (/^0x/i.test(pk)) {
              normalizedKey = pk.slice(2);
            } else if (/^[a-fA-F0-9]{64}$/.test(pk)) {
              normalizedKey = pk;
            } else {
              // base64-32 check
              try { const buf = Buffer.from(pk, 'base64'); if (buf.length === 32) normalizedKey = buf.toString('hex'); } catch (_) {}
            }
          } else if (normalizedKey && normalizedKey.length === 32) {
            normalizedKey = Buffer.from(normalizedKey).toString('hex');
          }
        } catch (_) { /* leave as-is */ }

        // Pre-check UTXOs to give fast failures
        try {
          const utxos = await TransactionService.getBitcoinUTXOs(fromAddress);
          const total = utxos.reduce((s, u) => s + u.value, 0);
          if (total <= 0) throw new Error('No UTXOs available to spend');
        } catch (e) {
          throw new Error(`Failed to fetch UTXOs: ${e?.message || e}`);
        }

        // Delegate to TransactionService (which performs thorough PSBT building and signing)
        const txid = await TransactionService.sendBitcoin({ privateKey: normalizedKey, fromAddress, toAddress, amount: parseFloat(amount), feeRate });
        return { success: true, txId: txid };
      } catch (error) {
        const msg = String(error?.message || error);
        // Normalize common error messages to user-friendly formats
        if (/dust/i.test(msg)) return { success: false, error: 'Amount below dust threshold' };
        if (/Bech32/i.test(msg) || /P2WPKH/i.test(msg)) return { success: false, error: 'Sender address must be bc1q/tb1q (SegWit P2WPKH)' };
        if (/Insufficient funds/i.test(msg)) return { success: false, error: msg };
        if (/UTXO/i.test(msg)) return { success: false, error: msg };
        if (/private key/i.test(msg)) return { success: false, error: 'Invalid BTC private key format' };
        return { success: false, error: msg };
      }
    },

    async estimateFee({ utxoCount = 1, outputs = 2, feeRate = 10 }) {
      // SegWit vbytes approximation: base 10 + 68 vB per input + 31 vB per output
      const size = 10 + (68 * utxoCount) + (31 * outputs);
      const sats = Math.ceil(size * feeRate);
      return sats / 100_000_000;
    }
  };
}

export default createBitcoinAdapter;
