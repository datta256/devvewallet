// Example: Send BTC using send-crypto from a WIF key
// Install deps:
//   npm install --save send-crypto bitcoinjs-lib ecpair tiny-secp256k1
// Usage (mainnet):
//   WIF=L3xxxxxxxx TO=bc1qxxxxxxxx AMOUNT=0.001 SUBTRACT_FEE=1 node scripts/send-btc-wif.js
// Usage (testnet):
//   NETWORK=testnet WIF=cTxxxxxxxx TO=tb1qxxxxxxxx AMOUNT=0.001 SUBTRACT_FEE=1 node scripts/send-btc-wif.js

const bitcoin = require('bitcoinjs-lib');
const ECPairFactory = require('ecpair');
const ecc = require('tiny-secp256k1');
const CryptoAccount = require('send-crypto');

const NETWORK = (process.env.NETWORK || 'mainnet').toLowerCase(); // 'mainnet' | 'testnet'
const WIF = process.env.WIF;
const TO = process.env.TO;
const AMOUNT = process.env.AMOUNT; // decimal BTC amount
const SUBTRACT_FEE = process.env.SUBTRACT_FEE === '1';

if (!WIF || !TO || !AMOUNT) {
  console.error('Missing env. Required: WIF, TO, AMOUNT. Optional: NETWORK, SUBTRACT_FEE=1');
  process.exit(1);
}

const ECPair = ECPairFactory.ECPairFactory(ecc);
const network = NETWORK === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin;

async function main() {
  try {
    const keyPair = ECPair.fromWIF(WIF, network);
    const privateKey = keyPair.privateKey; // Buffer (32 bytes)

    const account = new CryptoAccount(privateKey);

    const options = NETWORK === 'testnet' ? { network: 'testnet' } : undefined;

    const fromAddress = await account.address('BTC', options);
    console.log('From address:', fromAddress);

    const fromBalance = await account.getBalance('BTC', options);
    console.log('From balance (BTC):', fromBalance);

    const toBalanceBefore = await account.getBalance('BTC', { address: TO, ...(options || {}) });
    console.log('To balance before (BTC):', toBalanceBefore);

    const amountNum = Number(AMOUNT);
    if (!Number.isFinite(amountNum) || amountNum <= 0) throw new Error('Invalid AMOUNT value');

    const sendOpts = { subtractFee: SUBTRACT_FEE, ...(options || {}) };

    console.log('Sending', amountNum, 'BTC to', TO, 'with options:', sendOpts);
    const tx = await account
      .send(TO, amountNum, 'BTC', sendOpts)
      .on('transactionHash', (hash) => console.log('txHash:', hash))
      .on('confirmation', (conf) => console.log('confirmation:', conf));

    console.log('Send result:', tx);

    const fromBalanceAfter = await account.getBalance('BTC', options);
    const toBalanceAfter = await account.getBalance('BTC', { address: TO, ...(options || {}) });
    console.log('From balance after (BTC):', fromBalanceAfter);
    console.log('To balance after (BTC):', toBalanceAfter);
  } catch (err) {
    console.error('Error:', err && err.message ? err.message : err);
    process.exit(1);
  }
}

main();
