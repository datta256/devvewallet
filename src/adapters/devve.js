// DevvE adapter - unified operations for DevvE API
import { apiCall, generateChecksum, TEST_COIN_ID } from '../api/devve';

export function createDevveAdapter(options = {}) {
  const { accessToken, walletAddress, coinId = TEST_COIN_ID } = options;

  return {
    id: 'devve',
    type: 'DEVVE',

    validateAddress(address) {
      // Current UX constraint used across the app
      return typeof address === 'string' && address.length === 66;
    },

    async getNativeBalance() {
      // Native here means the primary fungible coin configured via TEST_COIN_ID
      const endpoint = '/core/wallet/balances';
      const data = { coinIds: [coinId] };
      const result = await apiCall(endpoint, data, accessToken);
      const entry = Array.isArray(result?.balances) ? result.balances.find(b => String(b.coinId) === String(coinId)) : null;
      const balance = entry ? entry.balance : 0;
      return typeof balance === 'string' ? parseFloat(balance) : (balance || 0);
    },

    async sendNative({ toAddress, amount, comment = 'Transfer from DevvE Wallet' }) {
      const clientId = crypto.randomUUID();
      const checksum = await generateChecksum(coinId, parseInt(amount), clientId);
      const endpoint = '/core/transactions/send';
      const data = {
        clientId,
        checksum,
        coinId,
        amount: parseInt(amount),
        to: toAddress,
        wallet: walletAddress,
        comment
      };
      const res = await apiCall(endpoint, data, accessToken);
      // Normalize to a hash-like id
      return res?.receiptUri || res?.transactionHash || res?.hash || JSON.stringify(res);
    },

    async sendToken({ toAddress, amount, tokenCoinId, comment = 'Transfer from DevvE Wallet' }) {
      // For DevvE, tokens are also referenced by coinId; default to configured coinId
      const cid = tokenCoinId || coinId;
      const clientId = crypto.randomUUID();
      const checksum = await generateChecksum(cid, parseInt(amount), clientId);
      const endpoint = '/core/transactions/send';
      const data = {
        clientId,
        checksum,
        coinId: cid,
        amount: parseInt(amount),
        to: toAddress,
        wallet: walletAddress,
        comment
      };
      const res = await apiCall(endpoint, data, accessToken);
      return res?.receiptUri || res?.transactionHash || res?.hash || JSON.stringify(res);
    },

    async sendNft({ nftUri, recipientAddr }) {
      const clientId = crypto.randomUUID();
      // NFT checksum rule: hash with coinId=0 and amount=0
      const checksum = await generateChecksum(0, 0, clientId);
      const endpoint = '/core/nft/send';
      const data = { clientId, checksum, nftUri, recipientAddr };
      const res = await apiCall(endpoint, data, accessToken);
      return res?.receiptUri || JSON.stringify(res);
    },

    async mint({ amount: mintAmount }) {
      // Mint fungible tokens for the configured coinId
      const clientId = crypto.randomUUID();
      const checksum = await generateChecksum(coinId, parseInt(mintAmount), clientId);
      const endpoint = '/core/asset/create';
      const data = { clientId, checksum, coinId, amount: parseInt(mintAmount) };
      const res = await apiCall(endpoint, data, accessToken);
      return res?.receiptUri || JSON.stringify(res);
    },

    async estimateFee() {
      // DevvE managed ledger; assume negligible or included — return 0 for now
      return 0;
    }
  };
}

export default createDevveAdapter;
