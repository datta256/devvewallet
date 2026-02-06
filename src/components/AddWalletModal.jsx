// AddWalletModal.jsx - Modal for adding new wallets with custom names

import React, { useState } from 'react';
import { WalletService } from '../utils/walletService';

export default function AddWalletModal({ 
  isOpen, 
  onClose, 
  onWalletAdded,
  seedPhrase
}) {
  const [step, setStep] = useState('select-chain'); // 'select-chain' or 'name-wallet'
  const [selectedChain, setSelectedChain] = useState(null);
  const [walletName, setWalletName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');

  const supportedChains = [
    {
      id: 'btc',
      name: 'Bitcoin',
      symbol: 'BTC',
      icon: '₿',
      color: '#f7931a',
      description: 'Add a Bitcoin wallet'
    },
    {
      id: 'eth',
      name: 'Ethereum',
      symbol: 'ETH',
      icon: 'Ξ',
      color: '#627eea',
      description: 'Add an Ethereum wallet'
    }
  ];

  const handleChainSelect = (chain) => {
    setSelectedChain(chain);
    setWalletName(`My ${chain.name} Wallet`); // Default name
    setStep('name-wallet');
    setError('');
  };

  const handleBackToChainSelection = () => {
    setStep('select-chain');
    setSelectedChain(null);
    setWalletName('');
    setError('');
  };

  const handleCreateWallet = async () => {
    if (!selectedChain || !walletName.trim()) {
      setError('Please enter a wallet name');
      return;
    }

    setIsCreating(true);
    setError('');

    try {
      // Load existing wallets to determine account index
      const existingWallets = WalletService.loadWalletsFromStorage();
      let accountIndex = 0;
      
      // Count existing wallets for this chain to determine next account index
      if (existingWallets && existingWallets.wallets) {
        const chainWallets = Object.keys(existingWallets.wallets).filter(key => 
          key === selectedChain.id || key.startsWith(selectedChain.id + '_')
        );
        accountIndex = chainWallets.length;
      }
      
      console.log('Creating wallet with accountIndex:', accountIndex);
      
      // Generate wallet for the selected chain with unique account index
      const walletData = await WalletService.generateWallet(selectedChain.id, seedPhrase, accountIndex);
      
      if (!walletData) {
        throw new Error('Failed to generate wallet');
      }

      // Add custom name to the wallet data
      const namedWallet = {
        ...walletData,
        name: walletName.trim(),
        createdAt: new Date().toISOString()
      };

      // Save the new wallet
      const success = WalletService.addWalletToStorage(selectedChain.id, namedWallet);
      
      if (!success) {
        throw new Error('Failed to save wallet');
      }

      console.log('Created new wallet:', selectedChain.id, namedWallet);

      // Notify parent component
      if (onWalletAdded) {
        onWalletAdded(selectedChain.id, namedWallet);
      }

      // Reset and close
      handleClose();
    } catch (error) {
      console.error('Failed to create wallet:', error);
      setError(error.message || 'Failed to create wallet');
    } finally {
      setIsCreating(false);
    }
  };

  const handleClose = () => {
    setStep('select-chain');
    setSelectedChain(null);
    setWalletName('');
    setError('');
    setIsCreating(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-gradient-to-br from-purple-900/90 to-blue-900/90 border border-white/20 backdrop-blur-xl rounded-3xl w-full max-w-md max-h-[90vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-white/10">
          <h2 className="text-xl font-bold text-white">
            {step === 'select-chain' ? 'Add New Wallet' : `Add ${selectedChain?.name} Wallet`}
          </h2>
          <button 
            onClick={handleClose}
            className="p-2 hover:bg-white/10 rounded-xl transition-colors"
          >
            <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 max-h-[70vh] overflow-y-auto">
          {step === 'select-chain' && (
            <div className="space-y-4">
              <p className="text-gray-300 text-sm mb-6">
                Choose which blockchain you'd like to add a wallet for:
              </p>
              
              {supportedChains.map((chain) => (
                <button
                  key={chain.id}
                  onClick={() => handleChainSelect(chain)}
                  className="w-full flex items-center gap-4 p-4 bg-white/10 border border-white/20 rounded-xl hover:bg-white/15 transition-all duration-200"
                >
                  <div 
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-xl"
                    style={{ backgroundColor: chain.color }}
                  >
                    {chain.icon}
                  </div>
                  <div className="text-left flex-1">
                    <h3 className="text-white font-semibold text-lg">{chain.name}</h3>
                    <p className="text-gray-400 text-sm">{chain.description}</p>
                  </div>
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7"/>
                  </svg>
                </button>
              ))}
            </div>
          )}

          {step === 'name-wallet' && selectedChain && (
            <div className="space-y-6">
              {/* Back button */}
              <button 
                onClick={handleBackToChainSelection}
                className="flex items-center gap-2 text-purple-400 hover:text-purple-300 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
                </svg>
                Back to Chain Selection
              </button>

              {/* Selected chain display */}
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4">
                <div className="flex items-center gap-3">
                  <div 
                    className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-bold text-xl"
                    style={{ backgroundColor: selectedChain.color }}
                  >
                    {selectedChain.icon}
                  </div>
                  <div>
                    <h3 className="text-white font-semibold text-lg">{selectedChain.name}</h3>
                    <p className="text-gray-400 text-sm">New {selectedChain.symbol} wallet</p>
                  </div>
                </div>
              </div>

              {/* Wallet name input */}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-white mb-2">
                    Wallet Name
                  </label>
                  <input
                    type="text"
                    value={walletName}
                    onChange={(e) => setWalletName(e.target.value)}
                    placeholder={`My ${selectedChain.name} Wallet`}
                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-white/50 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    Give your wallet a memorable name
                  </p>
                </div>

                {/* Error message */}
                {error && (
                  <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-3">
                    <p className="text-red-300 text-sm">{error}</p>
                  </div>
                )}

                {/* Create wallet button */}
                <button
                  onClick={handleCreateWallet}
                  disabled={!walletName.trim() || isCreating}
                  className="w-full py-3 text-white font-semibold rounded-xl transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  style={{ 
                    backgroundColor: selectedChain.color,
                    opacity: (!walletName.trim() || isCreating) ? '0.5' : '1'
                  }}
                >
                  {isCreating ? 'Creating Wallet...' : `Create ${selectedChain.name} Wallet`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}