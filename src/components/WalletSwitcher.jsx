// WalletSwitcher.jsx - Component for switching between wallets
import React, { useState, useEffect } from 'react';
import { WalletService } from '../utils/walletService';
import AddWalletModal from './AddWalletModal';

function WalletSwitcher({ 
    activeWallet, 
    activeWalletKey, 
    onWalletSwitch, 
    onClose,
    seedPhrase,
    accessToken,
    walletAddress,
    onDevveAuthRequired,
    onWalletsUpdated // New prop to notify parent when wallets change
}) {
    const [wallets, setWallets] = useState({});
    const [error, setError] = useState('');
    const [showAddWalletModal, setShowAddWalletModal] = useState(false);

    // Load wallets on component mount and when auth status changes
    useEffect(() => {
        loadWallets();
    }, [accessToken, walletAddress]); // Reload when DevvE auth changes

    const loadWallets = () => {
        try {
            const walletData = WalletService.loadWalletsFromStorage();
            let loadedWallets = {};
            
            if (walletData && walletData.wallets) {
                loadedWallets = { ...walletData.wallets };
            }
            
            // Always show DevvE option
            loadedWallets.devve = {
                name: accessToken ? 'DevvE Wallet' : 'DevvE (Login Required)',
                chain: 'devve',
                isDevvE: true,
                address: walletAddress || null,
                authenticated: !!accessToken,
                createdAt: new Date().toISOString()
            };
            
            setWallets(loadedWallets);
            console.log('WalletSwitcher: Loaded wallets:', Object.keys(loadedWallets));
        } catch (error) {
            console.error('Failed to load wallets:', error);
            setError('Failed to load wallets');
        }
    };

    const handleWalletAdded = (chainId, walletData) => {
        console.log('Wallet added:', chainId, walletData);
        // Reload wallets to show the new one
        loadWallets();
        setError(''); // Clear any previous errors
        // Close the add wallet modal
        setShowAddWalletModal(false);
        
        // Notify parent component that wallets have been updated
        if (onWalletsUpdated) {
            onWalletsUpdated();
        }
    };

    const switchActiveWallet = async (walletKey, wallet) => {
        try {
            console.log('WalletSwitcher: Switching to wallet:', walletKey, wallet);
            console.log('Current activeWalletKey before switch:', activeWalletKey);
            console.log('Current activeWallet before switch:', activeWallet);
            
            // Always notify parent component first - let parent handle DevvE auth
            // Note: parent expects (wallet, walletKey) - WALLET FIRST, THEN KEY
            if (onWalletSwitch) {
                console.log('Calling parent onWalletSwitch with:', { wallet, walletKey });
                onWalletSwitch(wallet, walletKey);
            }
            
            // Only proceed with local storage and close if it's not an unauthenticated DevvE wallet
            if (walletKey !== 'devve' || wallet.authenticated) {
                // Save active wallet to localStorage for persistence
                console.log('Saving to localStorage - wallet:', wallet, 'walletKey:', walletKey);
                localStorage.setItem('activeWallet', JSON.stringify(wallet));
                localStorage.setItem('activeWalletKey', walletKey);
                
                // Close the switcher
                onClose();
            } else {
                // For unauthenticated DevvE, parent will handle redirect, don't close
                console.log('DevvE wallet not authenticated - parent will handle auth');
            }
        } catch (error) {
            console.error('Failed to switch active wallet:', error);
            setError('Failed to switch wallet');
        }
    };

    const getChainIcon = (chain) => {
        if (!chain) return '🪙';
        
        switch (chain) {
            case 'btc':
                return '₿';
            case 'eth':
                return 'Ξ';
            case 'devve':
                return '🔮';
            default:
                return '🪙';
        }
    };

    const getChainName = (chain) => {
        if (!chain) return 'Unknown';
        
        switch (chain) {
            case 'btc':
                return 'Bitcoin';
            case 'eth':
                return 'Ethereum';
            case 'devve':
                return 'DevvE';
            default:
                return chain.toString().toUpperCase();
        }
    };

    return (
        <div className="flex flex-col h-full text-white">
            {/* Fixed Header */}
            <div className="flex-shrink-0 p-6 pb-4">
                {/* Drag Handle */}
                <div className="flex justify-center mb-4">
                    <div className="w-12 h-1 bg-gray-400 rounded-full"></div>
                </div>
                
                {/* Header */}
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white">Switch Wallet</h2>
                    <button 
                        onClick={onClose}
                        className="p-2 hover:bg-gray-700/50 rounded-xl transition-colors"
                    >
                        <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"/>
                        </svg>
                    </button>
                </div>
            </div>
            
            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto px-6">
                {/* Wallets List */}
                <div className="space-y-3 mb-6">
                {Object.entries(wallets).map(([walletKey, wallet]) => {
                    // Fix isActive check - handle case where activeWalletKey might be an object
                    let isActive = false;
                    if (typeof activeWalletKey === 'string') {
                        isActive = walletKey === activeWalletKey;
                    } else if (typeof activeWalletKey === 'object' && activeWalletKey && wallet && activeWalletKey.address) {
                        // If activeWalletKey is an object, compare addresses
                        isActive = activeWalletKey.address === wallet.address;
                    } else if (typeof activeWallet === 'object' && activeWallet && wallet && activeWallet.address) {
                        // Fallback: compare activeWallet address with wallet address
                        isActive = activeWallet.address === wallet.address;
                    }
                    
                    console.log('WalletSwitcher debug:', {
                        walletKey,
                        walletAddress: wallet?.address,
                        activeWalletKeyType: typeof activeWalletKey,
                        activeWalletKeyAddress: typeof activeWalletKey === 'object' ? activeWalletKey?.address : activeWalletKey,
                        activeWalletAddress: activeWallet?.address,
                        isActive
                    });
                    
                    return (
                        <button
                            key={walletKey}
                            onClick={() => switchActiveWallet(walletKey, wallet)}
                            className={`w-full flex items-center justify-between p-4 rounded-xl border transition-colors ${
                                isActive 
                                    ? 'bg-purple-500/20 border-purple-400/50' 
                                    : 'bg-gray-700/50 border-gray-600/30 hover:bg-gray-600/50'
                            }`}
                        >
                            <div className="flex items-center space-x-4">
                                <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl ${
                                    isActive ? 'bg-purple-500/30' : 'bg-gray-600/50'
                                }`}>
                                    {getChainIcon(walletKey)}
                                </div>
                                <div className="text-left">
                                    <h3 className="text-white font-semibold">
                                        {wallet.name || `${getChainName(walletKey)} Wallet`}
                                    </h3>
                                    <p className="text-gray-400 text-sm">
                                        {walletKey === 'devve' && !wallet.authenticated ? 
                                            'Click to login' : 
                                            (wallet.address ? 
                                                `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}` : 
                                                'No address'
                                            )
                                        }
                                    </p>
                                </div>
                            </div>
                            
                            {isActive && (
                                <div className="flex items-center space-x-2">
                                    <div className="w-2 h-2 bg-green-400 rounded-full"></div>
                                    <span className="text-green-400 text-sm font-medium">Active</span>
                                </div>
                            )}
                        </button>
                    );
                })}
                </div>

                {/* Add New Wallet Button */}
                <button 
                    onClick={() => setShowAddWalletModal(true)}
                    className="w-full flex items-center justify-center space-x-3 p-4 bg-gray-700/30 border-2 border-dashed border-gray-500 rounded-xl hover:bg-gray-600/30 hover:border-gray-400 transition-colors mb-6"
                >
                    <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6m0 0v6m0-6h6m-6 0H6"/>
                    </svg>
                    <span className="text-gray-400 font-medium">Add New Wallet</span>
                </button>

                {error && (
                    <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4 mb-6">
                        <p className="text-red-300 text-sm">{error}</p>
                    </div>
                )}
            </div>

            {/* Add Wallet Modal */}
            <AddWalletModal
                isOpen={showAddWalletModal}
                onClose={() => setShowAddWalletModal(false)}
                onWalletAdded={handleWalletAdded}
                seedPhrase={seedPhrase}
            />
        </div>
    );
}

export default WalletSwitcher;