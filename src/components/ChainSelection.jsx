// ChainSelection.jsx - Chain selection and wallet management
import React, { useState, useEffect } from 'react';
import CrackerLogo from './CrackerLogo';
import { useEncryption } from '../hooks/useEncryption';
import { WalletService } from '../utils/walletService';

const SUPPORTED_CHAINS = [
    {
        id: 'btc',
        name: 'Bitcoin',
        symbol: 'BTC',
        icon: '₿',
        color: '#f7931a',
        type: 'utxo'
    },
    {
        id: 'eth',
        name: 'Ethereum',
        symbol: 'ETH',
        icon: 'Ξ',
        color: '#627eea',
        type: 'evm'
    },
    {
        id: 'sol',
        name: 'Solana',
        symbol: 'SOL',
        icon: 'S',
        color: '#9945ff',
        type: 'solana'
    },
    {
        id: 'devve',
        name: 'DevvE Network',
        symbol: 'DVT',
        icon: 'D',
        color: '#7b5cff',
        type: 'devve',
        requiresAuth: true
    }
];

function ChainSelection({ seedPhrase, onChainSelected, onDevveAuth }) {
    const [wallets, setWallets] = useState({});
    const [selectedChain, setSelectedChain] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const { encryptToken } = useEncryption();

    // Generate wallet addresses from seed phrase
    useEffect(() => {
        if (seedPhrase) {
            // First, try to load existing wallets
            loadExistingWallets();
        }
    }, [seedPhrase]);

    const loadExistingWallets = async () => {
        try {
            console.log('ChainSelection: Checking for existing wallets...');
            const savedWalletData = WalletService.loadWalletsFromStorage();
            
            if (savedWalletData && savedWalletData.wallets) {
                console.log('ChainSelection: Found existing wallets, using them:', Object.keys(savedWalletData.wallets));
                setWallets(savedWalletData.wallets);
            } else {
                console.log('ChainSelection: No existing wallets found, generating new ones');
                generateWallets();
            }
        } catch (error) {
            console.error('ChainSelection: Failed to load existing wallets, generating new ones:', error);
            generateWallets();
        }
    };

    const generateWallets = async () => {
        setIsGenerating(true);
        
        try {
            // Get password from session storage
            const password = sessionStorage.getItem('tempWalletPassword');
            if (!password) {
                throw new Error('Password not found. Please restart wallet setup.');
            }
            
            // First, save encrypted seed phrase for login purposes
            const encryptedSeedPhrase = await encryptToken(seedPhrase, password);
            
            // Save minimal wallet data for login verification
            const minimalWalletData = {
                wallets: {},
                encryptedKeys: {},
                encryptedSeedPhrase: encryptedSeedPhrase,
                timestamp: Date.now(),
                version: '1.0'
            };
            
            localStorage.setItem('crackerWallet', JSON.stringify(minimalWalletData));
            console.log('ChainSelection: Saved encrypted seed phrase for login');
            
            // Generate production wallets using WalletService
            const newWallets = WalletService.generateMultiChainWallets(seedPhrase);
            
            // Encrypt private keys
            const encryptedKeys = {
                btc: await encryptToken(newWallets.btc.privateKey, password),
                eth: await encryptToken(newWallets.eth.privateKey, password),
                sol: await encryptToken(newWallets.sol.privateKey, password)
            };
            
            // Update wallet objects with encrypted keys
            newWallets.btc.privateKey = encryptedKeys.btc;
            newWallets.btc.encrypted = true;
            newWallets.eth.privateKey = encryptedKeys.eth;
            newWallets.eth.encrypted = true;
            newWallets.sol.privateKey = encryptedKeys.sol;
            newWallets.sol.encrypted = true;
            
            // Save complete wallet data to localStorage
            WalletService.saveWalletsToStorage(newWallets, encryptedKeys, encryptedSeedPhrase);
            
            setWallets(newWallets);
            
        } catch (error) {
            console.error('Failed to generate wallets:', error);
            alert(`Failed to generate wallets: ${error.message}`);
        } finally {
            setIsGenerating(false);
        }
    };

    const handleChainSelect = (chain) => {
        if (chain.requiresAuth) {
            onDevveAuth(chain);
        } else {
            setSelectedChain(chain);
            onChainSelected(chain, wallets[chain.id]);
        }
    };

    const renderChainCard = (chain) => {
        const wallet = wallets[chain.id];
        const isConnected = wallet && (wallet.address || wallet.authenticated);
        
        return (
            <div 
                key={chain.id}
                className="chain-card"
                onClick={() => handleChainSelect(chain)}
            >
                <div className="chain-header">
                    <div className="chain-icon" style={{color: chain.color}}>
                        {chain.icon}
                    </div>
                    <div className="chain-info">
                        <h3>{chain.name}</h3>
                        <p>{chain.symbol}</p>
                    </div>
                    <div className="chain-status">
                        {isConnected ? (
                            <div className="status-connected">Connected</div>
                        ) : chain.requiresAuth ? (
                            <div className="status-auth">Auth Required</div>
                        ) : (
                            <div className="status-ready">Ready</div>
                        )}
                    </div>
                </div>
                
                {wallet && wallet.address && (
                    <div className="wallet-preview">
                        <p className="wallet-address">
                            {wallet.address.substring(0, 8)}...{wallet.address.slice(-6)}
                        </p>
                        <p className="wallet-balance">
                            {wallet.balance} {chain.symbol}
                        </p>
                    </div>
                )}
            </div>
        );
    };

    if (isGenerating) {
        return (
            <div className="min-h-screen flex items-center justify-center p-4 relative" style={{backgroundColor: '#0A0022'}}>
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo style={{transform: 'scale(0.8)'}} />
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 text-center">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500 mx-auto mb-4"></div>
                        <p className="text-white">
                            Generating your multichain wallets...
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-4 relative" style={{backgroundColor: '#0A0022'}}>
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <CrackerLogo style={{transform: 'scale(0.8)'}} />
                </div>
                <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10">
                    <h2 className="text-2xl font-bold text-white text-center mb-2">
                        Select Network
                    </h2>
                    <p className="text-gray-300 text-center mb-8 text-sm">
                        Choose a blockchain network to start using your wallet
                    </p>
                    
                    <div className="chains-list">
                        {SUPPORTED_CHAINS.map(renderChainCard)}
                    </div>
                </div>
            </div>
        </div>
    );
}

export default ChainSelection;