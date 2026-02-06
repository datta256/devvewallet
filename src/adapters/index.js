// Adapter factory - returns chain-specific adapter implementations
import { getChainById } from '../config/chainRegistry';
import { createEvmAdapter } from './evm';
import { createSolanaAdapter } from './solana';
import { createBtcTransferAdapter } from './btcTransferAdapter';
import { createDevveAdapter } from './devve';

export function getAdapter(chainKeyOrMeta, opts = {}) {
  const meta = typeof chainKeyOrMeta === 'string' ? getChainById(chainKeyOrMeta) : chainKeyOrMeta;
  if (!meta) return null;

  switch ((meta.type || '').toUpperCase()) {
    case 'EVM':
      return createEvmAdapter(meta.id, opts.rpcUrl);
    case 'SPL':
      return createSolanaAdapter();
    case 'UTXO':
      return createBtcTransferAdapter();
    case 'DEVVE':
      return createDevveAdapter({ accessToken: opts.accessToken, walletAddress: opts.walletAddress, coinId: opts.coinId });
    default:
      return null;
  }
}

export default { getAdapter };
