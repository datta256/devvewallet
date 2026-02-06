import React, { useEffect, useMemo, useState } from 'react';
import { WalletService } from '../utils/walletService';
import { BlockchainAPI } from '../api/blockchain';
import { getChainById } from '../config/chainRegistry';
import { getAdapter } from '../adapters';

function ChainIcon({ chain, url }) {
  const [logoUrl, setLogoUrl] = useState(url || null);
  
  // Ensure chain is a string
  const chainStr = typeof chain === 'string' ? chain : (chain?.id || chain?.symbol || '').toLowerCase();

  const iconMap = {
    btc: '₿',
    eth: '◇',
    sol: '◎',
    polygon: '⬢',
    bsc: '◉',
    avalanche: '🗻',
    arbitrum: '🌀',
    optimism: '⬤',
    devve: '🧬'
  };

  const logoUrls = {
    btc: 'https://cryptologos.cc/logos/bitcoin-btc-logo.png',
    eth: 'https://cryptologos.cc/logos/ethereum-eth-logo.png',
    sol: 'https://cryptologos.cc/logos/solana-sol-logo.png',
    polygon: 'https://cryptologos.cc/logos/polygon-matic-logo.png',
    bsc: 'https://cryptologos.cc/logos/bnb-bnb-logo.png',
    avalanche: 'https://cryptologos.cc/logos/avalanche-avax-logo.png',
    arbitrum: 'https://cryptologos.cc/logos/arbitrum-arb-logo.png',
    optimism: 'https://cryptologos.cc/logos/optimism-op-logo.png',
    devve: null
  };

  useEffect(() => {
    if (logoUrl) return;

    const fetchLogo = async () => {
      try {
        const chainLower = chain?.toLowerCase();
        const url = logoUrls[chainLower];
        
        if (!url) return;

        const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
        const cgHeaders = { 'x-cg-api-key': COINGECKO_API_KEY, Accept: 'application/json' };
        const response = await fetch(`/cg/api/v3/coins/ethereum/contract/${tokenAddress}`, { headers: cgHeaders });
        if (response.ok) {
          setLogoUrl(url);
        }
      } catch (error) {
        console.log('Logo fetch failed for:', chain);
      }
    };

    fetchLogo();
  }, [chain, logoUrl]);

  return (
    <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white text-sm overflow-hidden">
      {logoUrl ? (
        <img 
          src={logoUrl} 
          alt={chain} 
          className="w-full h-full object-contain bg-white/5"
          onError={() => setLogoUrl(null)}
        />
      ) : (
        <span>{iconMap[chainStr] || '⧉'}</span>
      )}
    </div>
  );
}

export default function Transfer({ onBack, activeWallet, activeWalletKey, wallets }) {
  // State management
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [assets, setAssets] = useState([]);
  const [assetsLoading, setAssetsLoading] = useState(true);
  const [recipientAddress, setRecipientAddress] = useState('');
  const [amount, setAmount] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [txStatus, setTxStatus] = useState(null);
  const [error, setError] = useState(null);
  const [chainInfo, setChainInfo] = useState(null);
  const [showAssetSelector, setShowAssetSelector] = useState(false);
  const [customChains, setCustomChains] = useState([]);

  // Load custom chains from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem('customChains');
      if (stored) {
        setCustomChains(JSON.parse(stored));
      }
    } catch (err) {
      console.error('Error loading custom chains:', err);
    }
  }, []);

  // Get chain info and fetch assets
  useEffect(() => {
    const loadChainAndAssets = async () => {
      try {
        setAssetsLoading(true);
        setError(null);

        if (!activeWallet || !activeWalletKey) {
          setError('No active wallet selected');
          return;
        }

        // Normalize activeWalletKey to string
        let chainKey = activeWalletKey;
        if (typeof activeWalletKey === 'object') {
          // If it's a wallet object, try to extract the chain
          if (activeWalletKey?.id) {
            chainKey = activeWalletKey.id;
          } else if (activeWalletKey?.symbol) {
            chainKey = activeWalletKey.symbol.toLowerCase();
          } else if (activeWalletKey?.type) {
            // It's likely a full wallet object - try to detect chain from wallet properties
            if (activeWalletKey.type === 'P2WPKH') {
              chainKey = 'btc';
            } else if (activeWalletKey.publicKey && activeWalletKey.address?.startsWith('0x')) {
              chainKey = 'eth';
            } else if (activeWalletKey.address && activeWalletKey.address.length === 44) {
              chainKey = 'sol';
            }
          } else {
            // Fallback - use first property value
            chainKey = String(Object.values(activeWalletKey)[0] || 'btc').toLowerCase();
          }
        }

        chainKey = String(chainKey).toLowerCase();
        
        const assets = await fetchChainAssets(chainKey, activeWallet, wallets, customChains);
        
        setAssets(assets);
        
        // Set first asset as selected
        if (assets.length > 0) {
          setSelectedAsset(assets[0]);
        }

        // Set chain info
        const info = getChainInfo(chainKey, customChains);
        setChainInfo(info);

      } catch (err) {
        console.error('Chain load error:', err);
        setError('Failed to load chain assets');
      } finally {
        setAssetsLoading(false);
      }
    };

    loadChainAndAssets();
  }, [activeWallet, activeWalletKey, wallets, customChains]);

  const handleMaxClick = () => {
    if (selectedAsset?.balance !== null && selectedAsset?.balance !== undefined) {
      setAmount(selectedAsset.balance.toString());
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    
    if (!recipientAddress.trim()) {
      setError('Please enter a recipient address');
      return;
    }
    
    if (!amount || parseFloat(amount) <= 0) {
      setError('Please enter a valid amount');
      return;
    }

    if (parseFloat(amount) > (selectedAsset?.balance || 0)) {
      setError('Insufficient balance');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);
      setTxStatus('Preparing transaction...');

      // Validate address based on chain
      const isValidAddress = validateAddress(recipientAddress, activeWalletKey);
      if (!isValidAddress) {
        setError('Invalid recipient address for this chain');
        return;
      }

      // Sign and send transaction
      const txHash = await signAndSendTransaction({
        fromAddress: activeWallet.address,
        toAddress: recipientAddress,
        amount: parseFloat(amount),
        asset: selectedAsset,
        chainKey: activeWalletKey,
        wallet: activeWallet
      });

      setTxStatus(`✓ Transaction sent! Hash: ${txHash.slice(0, 20)}...`);
      setRecipientAddress('');
      setAmount('');
      
      setTimeout(() => {
        setTxStatus(null);
      }, 5000);
    } catch (err) {
      setError('Transaction failed: ' + err.message);
      setTxStatus(null);
    } finally {
      setIsSubmitting(false);
    }
  };

  const walletAddressShort = activeWallet?.address 
    ? `${String(activeWallet.address).slice(0, 10)}...${String(activeWallet.address).slice(-8)}`
    : 'Unknown';

  const [estimatedFee, setEstimatedFee] = useState('0.000500');

  useEffect(() => {
    const calcFee = async () => {
      try {
        if (!selectedAsset || !activeWallet || !recipientAddress) { setEstimatedFee('0.000500'); return; }
        const chainKey = String(displayChainKey).toLowerCase();
        const meta = getChainById(chainKey) || (chainKey.startsWith('custom_') ? { id: chainKey, type: 'EVM' } : null);
        const adapter = meta ? getAdapter(meta, { rpcUrl: activeWallet.rpcUrl }) : null;
        if (adapter && typeof adapter.estimateFee === 'function') {
          const fee = await adapter.estimateFee({
            fromAddress: activeWallet.address,
            toAddress: recipientAddress,
            amount: parseFloat(amount || '0'),
            tokenAddress: selectedAsset.address && selectedAsset.address !== 'native' ? selectedAsset.address : null,
            decimals: selectedAsset.decimals || 18
          });
          if (!isNaN(fee)) setEstimatedFee(Number(fee).toFixed(6));
        }
      } catch (_) {
        // keep previous
      }
    };
    calcFee();
  }, [selectedAsset, activeWallet, recipientAddress, amount, displayChainKey]);

  // Normalize chainKey for display - ensure it's always a string
  let displayChainKey = activeWalletKey;
  if (typeof activeWalletKey === 'object') {
    // If it's a wallet object, try to extract the chain
    if (activeWalletKey?.id) {
      displayChainKey = String(activeWalletKey.id).toLowerCase();
    } else if (activeWalletKey?.symbol) {
      displayChainKey = String(activeWalletKey.symbol).toLowerCase();
    } else if (activeWalletKey?.type) {
      // It's likely a full wallet object - try to detect chain from wallet properties
      if (activeWalletKey.type === 'P2WPKH') {
        displayChainKey = 'btc';
      } else if (activeWalletKey.publicKey && activeWalletKey.address?.startsWith('0x')) {
        displayChainKey = 'eth';
      } else if (activeWalletKey.address && activeWalletKey.address.length === 44) {
        displayChainKey = 'sol';
      } else {
        displayChainKey = String(Object.values(activeWalletKey)[0] || 'btc').toLowerCase();
      }
    } else {
      // Fallback for any other object structure
      displayChainKey = String(Object.values(activeWalletKey)[0] || 'btc').toLowerCase();
    }
  } else {
    displayChainKey = String(displayChainKey).toLowerCase();
  }

  return (
    <div className="fixed inset-0 overflow-y-auto overflow-x-hidden bg-gradient-to-b from-[#0A0022] via-[#1A1340] to-[#0A0022] text-white" style={{ WebkitOverflowScrolling: 'touch' }}>
      <div className="w-full h-full min-h-screen px-3 py-4 sm:px-4 sm:py-5 md:px-6">
        
        {/* Header */}
        <div className="flex items-center justify-between mb-4 sm:mb-6">
          <button 
            onClick={onBack} 
            className="p-2 rounded-full bg-white/10 border border-white/10 hover:bg-white/20 transition-colors active:scale-95"
            title="Back"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-white">
              <path d="M19 12H5M12 19l-7-7 7-7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
          <h1 className="text-lg sm:text-2xl font-bold">Send</h1>
          <div className="w-10 sm:w-11" />
        </div>

        {/* Active Wallet Info */}
        {activeWallet && chainInfo && (
          <div className="bg-gradient-to-br from-white/8 to-white/4 backdrop-blur-md border border-white/15 rounded-xl sm:rounded-2xl p-3 sm:p-4 mb-4 sm:mb-6">
            <div className="flex items-center gap-2 sm:gap-3 mb-3">
              <ChainIcon chain={displayChainKey} />
              <div className="flex-1 min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-white truncate">{String(chainInfo.name)}</h3>
                <p className="text-xs text-white/50 truncate">{walletAddressShort}</p>
              </div>
            </div>
          </div>
        )}

        {/* Asset Selector */}
        {assets.length > 0 && (
          <div className="mb-4 sm:mb-6 relative z-20">
            <label className="block text-xs sm:text-sm font-medium text-white/70 mb-2">
              Select Asset
            </label>
            <button
              onClick={() => setShowAssetSelector(!showAssetSelector)}
              className="w-full bg-gradient-to-br from-white/8 to-white/4 backdrop-blur-md border border-white/15 rounded-xl sm:rounded-2xl p-3 sm:p-4 hover:border-white/30 transition-all text-left active:scale-95"
            >
              {selectedAsset ? (
                <div className="flex items-center gap-2 sm:gap-3">
                  <ChainIcon chain={selectedAsset.symbol} url={selectedAsset.logoUrl || selectedAsset.iconUrl} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm sm:text-base font-bold text-white truncate">{String(selectedAsset.name)}</p>
                    <p className="text-xs text-white/50 truncate">
                      Balance: {selectedAsset.balance?.toFixed(6) || '0'} {String(selectedAsset.symbol)}
                    </p>
                  </div>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" className={`text-white/60 transition-transform flex-shrink-0 ${showAssetSelector ? 'rotate-180' : ''}`}>
                    <path d="M6 9l6 6 6-6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              ) : assetsLoading ? (
                <div className="flex items-center gap-2">
                  <div className="animate-spin rounded-full h-4 w-4 border border-white/30 border-t-white"></div>
                  <p className="text-xs text-white/60">Loading assets...</p>
                </div>
              ) : (
                <p className="text-xs text-white/60">No assets available</p>
              )}
            </button>

            {/* Asset Dropdown */}
            {showAssetSelector && assets.length > 1 && (
              <div className="absolute left-0 right-0 mt-2 bg-gradient-to-br from-white/8 to-white/4 backdrop-blur-md border border-white/15 rounded-xl sm:rounded-2xl overflow-hidden z-50 max-h-64 overflow-y-auto">
                {assets.map((asset, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSelectedAsset(asset);
                      setShowAssetSelector(false);
                      setAmount('');
                    }}
                    className="w-full px-3 sm:px-4 py-2.5 sm:py-3.5 hover:bg-white/10 transition-colors text-left border-b border-white/10 last:border-b-0 flex items-center gap-2 sm:gap-3 active:bg-white/20"
                  >
                    <ChainIcon chain={asset.symbol} url={asset.logoUrl || asset.iconUrl} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate">{String(asset.name)}</p>
                      <p className="text-xs text-white/50 truncate">
                        {asset.balance?.toFixed(6) || '0'} {String(asset.symbol)}
                      </p>
                    </div>
                    {selectedAsset?.address === asset.address && (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-green-400 flex-shrink-0">
                        <path d="M20 6L9 17l-5-5" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Error Message */}
        {error && (
          <div className="bg-red-500/20 border border-red-500/50 rounded-lg p-2.5 sm:p-3 mb-3 sm:mb-4">
            <p className="text-xs sm:text-sm text-red-300">{error}</p>
          </div>
        )}

        {/* Success Message */}
        {txStatus && (
          <div className="bg-green-500/20 border border-green-500/50 rounded-lg p-2.5 sm:p-3 mb-3 sm:mb-4">
            <p className="text-xs sm:text-sm text-green-300">{txStatus}</p>
          </div>
        )}

        {/* Transfer Form */}
        <form onSubmit={handleTransfer} className="space-y-3 sm:space-y-4 pb-8">
          
          {/* Recipient Address Input */}
          <div>
            <label className="block text-xs sm:text-sm font-medium text-white/70 mb-2">
              Recipient Address
            </label>
            <input
              type="text"
              value={recipientAddress}
              onChange={(e) => setRecipientAddress(e.target.value)}
              placeholder="Enter recipient address"
              className="w-full px-3 py-2.5 sm:py-3 rounded-lg bg-white/5 border border-white/20 text-white placeholder-white/40 text-sm sm:text-base focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all"
              disabled={isSubmitting}
            />
          </div>

          {/* Amount Input */}
          <div>
            <label className="block text-xs sm:text-sm font-medium text-white/70 mb-2">
              Amount
            </label>
            <div className="relative flex items-center">
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                step={selectedAsset ? Math.pow(10, -selectedAsset.decimals) : 0.000001}
                min="0"
                className="w-full px-3 py-2.5 sm:py-3 rounded-lg bg-white/5 border border-white/20 text-white placeholder-white/40 text-sm sm:text-base focus:border-white/40 focus:outline-none focus:ring-1 focus:ring-white/20 transition-all"
                disabled={isSubmitting}
              />
              <button
                type="button"
                onClick={handleMaxClick}
                disabled={!selectedAsset || isSubmitting}
                className="absolute right-3 px-2 py-1 text-xs sm:text-sm bg-white/10 hover:bg-white/20 border border-white/20 rounded transition-colors disabled:opacity-50 active:scale-95"
              >
                Max
              </button>
            </div>
            {selectedAsset && (
              <p className="text-xs text-white/50 mt-1.5">
                Max: {selectedAsset.balance?.toFixed(6) || '0'} {String(selectedAsset.symbol)}
              </p>
            )}
          </div>

          {/* Fee Estimate */}
          {selectedAsset && (
            <div className="bg-black/30 rounded-lg p-2.5 sm:p-3 border border-white/10">
              <div className="flex items-center justify-between mb-2 text-xs sm:text-sm">
                <p className="text-white/50">Network Fee</p>
                <p className="text-white/80">~{estimatedFee} {String(selectedAsset.symbol)}</p>
              </div>
              <div className="flex items-center justify-between text-xs sm:text-sm">
                <p className="text-white/50">Total</p>
                <p className="font-bold text-white">
                  {amount ? (parseFloat(amount) + parseFloat(estimatedFee || '0')).toFixed(6) : '0'} {String(selectedAsset.symbol)}
                </p>
              </div>
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting || assetsLoading || !activeWallet || !selectedAsset}
            className="w-full py-2.5 sm:py-3.5 rounded-lg font-semibold text-sm sm:text-base bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 active:scale-95"
          >
            {isSubmitting ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border border-white/30 border-t-white"></div>
                <span className="text-xs sm:text-sm">Processing...</span>
              </>
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path d="M5 12h14M12 5l7 7-7 7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                <span className="text-xs sm:text-sm">Send {selectedAsset?.symbol || 'Token'}</span>
              </>
            )}
          </button>

          {/* Info Box */}
          <div className="bg-blue-500/10 border border-blue-500/30 rounded-lg p-2.5 sm:p-3.5">
            <p className="text-xs text-blue-300">
              💡 Double-check the recipient address. Transactions cannot be reversed.
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}

// Adapter-based asset fetching for any chain
async function fetchChainAssets(chainKey, activeWallet, wallets, customChains) {
  const assets = [];
  try {
    const key = String(chainKey).toLowerCase();
    let meta = getChainById(key);
    if (!meta && key.startsWith('custom_')) {
      // derive minimal meta for custom EVM chains
      const custom = (customChains || []).find(c => `custom_${c.chainId}` === key || `custom_${String(c.chainId || '').toLowerCase()}` === key);
      if (custom) meta = { id: key, name: custom.chainName || custom.name || key, symbol: custom.symbol || 'ETH', type: 'EVM', chainId: Number(custom.chainId) || null, rpc: custom.rpcUrl };
    }
    if (!meta) meta = { id: key, name: key.toUpperCase(), symbol: key.toUpperCase(), type: key === 'btc' ? 'UTXO' : key === 'sol' ? 'SPL' : 'EVM' };

    const adapter = getAdapter(meta, { rpcUrl: meta.rpc || activeWallet?.rpcUrl });
    if (!adapter) return assets;

    // Native asset
    let nativeDecimals = meta.type === 'UTXO' ? 8 : meta.type === 'SPL' ? 9 : 18;
    const nativeBalance = await adapter.getNativeBalance(activeWallet.address);
    assets.push({
      name: String(meta.name),
      symbol: String(meta.symbol),
      balance: Number(nativeBalance) || 0,
      decimals: nativeDecimals,
      address: 'native',
      logoUrl: null
    });

    // Tokens (if supported)
    if (typeof adapter.listTokens === 'function') {
      const tokens = await adapter.listTokens(activeWallet.address);
      assets.push(...tokens);
    }
  } catch (err) {
    console.error('Error fetching chain assets:', err);
  }
  return assets.filter((asset, index, self) => index === self.findIndex(a => (a.address || 'native') === (asset.address || 'native')));
}

// (Legacy helper functions removed in favor of adapters)

function getChainInfo(chainKey, customChains) {
  const chainMap = {
    btc: { name: 'Bitcoin', symbol: 'BTC', decimals: 8 },
    eth: { name: 'Ethereum', symbol: 'ETH', decimals: 18 },
    sol: { name: 'Solana', symbol: 'SOL', decimals: 9 },
    polygon: { name: 'Polygon', symbol: 'MATIC', decimals: 18 },
    bsc: { name: 'BSC', symbol: 'BNB', decimals: 18 },
    avalanche: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 },
    arbitrum: { name: 'Arbitrum', symbol: 'ETH', decimals: 18 },
    optimism: { name: 'Optimism', symbol: 'ETH', decimals: 18 },
    devve: { name: 'DevvE', symbol: 'DEVVE', decimals: 18 }
  };

  if (chainMap[chainKey]) {
    const info = chainMap[chainKey];
    return {
      name: String(info.name),
      symbol: String(info.symbol),
      decimals: info.decimals
    };
  }

  if (chainKey.startsWith('custom_')) {
    const customChain = customChains.find(c => `custom_${c.chainId}` === chainKey);
    if (customChain) {
      return {
        name: String(customChain.chainName || customChain.name),
        symbol: String(customChain.symbol),
        decimals: 18
      };
    }
  }

  return { 
    name: String(chainKey).toUpperCase(), 
    symbol: String(chainKey).toUpperCase(), 
    decimals: 18 
  };
}



function validateAddress(address, chainKey) {
  if (!address || address.length < 20) return false;
  const key = String(typeof chainKey === 'string' ? chainKey : (chainKey?.id || '')).toLowerCase();

  // Try adapter first (scalable path)
  const meta = getChainById(key) || (key.startsWith('custom_') ? { id: key, type: 'EVM' } : null);
  const adapter = meta ? getAdapter(meta) : null;
  if (adapter && typeof adapter.validateAddress === 'function') {
    return adapter.validateAddress(address);
  }

  // Fallbacks for non-adapted chains
  switch (key) {
    case 'btc':
      return /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$|^bc1[a-z0-9]{39,59}$/.test(address);
    case 'sol':
      return /^[1-9A-HJ-NP-Za-km-z]{44}$/.test(address);
    default:
      return true;
  }
}

async function signAndSendTransaction({ fromAddress, toAddress, amount, asset, chainKey, wallet }) {
  try {
    console.log('Signing transaction:', { fromAddress, toAddress, amount, asset, chainKey });

    // Normalize chainKey if it's an object
    const chain = typeof chainKey === 'string' ? chainKey : (chainKey.id || chainKey.symbol || '').toLowerCase();

    let txHash = null;

    // Handle different chain types
    switch (chain) {
      case 'btc':
        // Bitcoin via adapter
        {
          const adapter = getAdapter(getChainById('btc'));
          console.log('Using BTC adapter:', adapter);
          if (!adapter) throw new Error('No adapter for BTC');
          if (asset.address === 'native') {
            console.log('Sending BTC native transfer');
            const result = await adapter.sendNative({ privateKey: wallet.privateKey, fromAddress: wallet.address, toAddress, amount: parseFloat(amount), feeRate: 10 });
            if (!result || result.success === false) {
              throw new Error(result?.error || 'BTC transfer failed');
            }
            txHash = result.txId;
            console.log('BTC transaction hash:', txHash);
          }
        }
        break;

      case 'eth':
      case 'polygon':
      case 'bsc':
      case 'avalanche':
      case 'arbitrum':
      case 'optimism':
      case 'base':
        // EVM chain transfer via adapter
        {
          const adapter = getAdapter(getChainById(chain));
          if (!adapter) throw new Error(`No adapter for chain ${chain}`);
          if (asset.address === 'native') {
            txHash = await adapter.sendNative({ privateKey: wallet.privateKey, toAddress, amount: parseFloat(amount) });
          } else {
            txHash = await adapter.sendToken({ privateKey: wallet.privateKey, toAddress, tokenAddress: asset.address, amount: parseFloat(amount), decimals: asset.decimals });
          }
        }
        break;

      case 'sol':
        // Solana via adapter
        {
          const adapter = getAdapter(getChainById('sol'));
          if (!adapter) throw new Error('No adapter for Solana');
          if (asset.address === 'native') {
            txHash = await adapter.sendNative({ privateKey: wallet.privateKey, toAddress, amount: parseFloat(amount) });
          } else {
            txHash = await adapter.sendToken({ privateKey: wallet.privateKey, toAddress, tokenMint: asset.address, amount: parseFloat(amount), decimals: asset.decimals });
          }
        }
        break;

      case 'devve':
        // DevvE chain transfer via API
        if (asset.address === 'native' && asset.symbol === 'DEVVE') {
          const { apiCall } = await import('../api/devve');
          
          // Prepare DevvE transfer data
          const transferData = {
            fromAddress: wallet.address,
            toAddress,
            amount: parseFloat(amount),
            chainId: wallet.chainId || 'devve',
            privateKey: wallet.privateKey
          };

          // Call DevvE API for transfer
          const response = await apiCall('/core/transactions/send', transferData);
          
          if (response && response.transactionHash) {
            txHash = response.transactionHash;
          } else {
            throw new Error('Failed to send DevvE transaction');
          }
        }
        break;

      default:
        // Custom chain transfer (assume EVM-compatible via adapter)
        if (chain.startsWith('custom_')) {
          const adapter = getAdapter({ id: chain, type: 'EVM' }, { rpcUrl: wallet.rpcUrl });
          if (!adapter) throw new Error(`No adapter for custom chain ${chain}`);
          if (asset.address === 'native') {
            txHash = await adapter.sendNative({ privateKey: wallet.privateKey, toAddress, amount: parseFloat(amount) });
          } else {
            txHash = await adapter.sendToken({ privateKey: wallet.privateKey, toAddress, tokenAddress: asset.address, amount: parseFloat(amount), decimals: asset.decimals });
          }
        } else {
          throw new Error(`Unsupported chain: ${chain}`);
        }
    }

    if (!txHash) {
      throw new Error('Transaction failed - no hash returned');
    }

    return txHash;
  } catch (err) {
    console.error('Transaction signing/sending error:', err);
    throw new Error(`Transfer failed: ${err.message}`);
  }
}
