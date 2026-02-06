// WalletDashboard.jsx - Multichain wallet dashboard

import EVMProviderService from '../api/evmProvider';
import React, { useState, useEffect } from 'react';
import Receive from './Receive';
// Import helpers and constants from your config file
import { apiCall, TEST_COIN_ID, generateQrCodeUrl, generateChecksum } from '../api/devve'; 
import { BlockchainAPI } from '../api/blockchain';
import TransactionService from '../api/transactions';
import TransactionForm from './TransactionForm';
import NewAssetDefinition from './NewAssetDefinition'; // Assumes you have this file
import ChainSelection from './ChainSelection';
import WalletSettings from './WalletSettings';
import WalletSwitcher from './WalletSwitcher';
import WalletDropdown from './WalletDropdown';
import CryptoCard from './CryptoCard';
import TransferModal from './TransferModal';
import { createEvmAdapter } from '../adapters/evm';
import Notifications from './Notifications';
import TxHistory from './TxHistory';
import { getTxHistory } from '../api/history';
import { getAdapter } from '../adapters';
import AssetInformation from './AssetInformation';
import { useEncryption } from '../hooks/useEncryption';
import { WalletService } from '../utils/walletService';
import { getChainById } from '../config/chainRegistry';
import { getWalletPfp, getWalletDisplayName } from '../utils/profileImages';
import BalanceService from '../api/balanceService';
import { requestBiometric, notify } from '../utils/eventBridge';
import * as bitcoin from 'bitcoinjs-lib';
import ECPairFactory from 'ecpair';
import * as ecc from 'tiny-secp256k1';



function WalletDashboard({ accessToken, walletAddress, onLogout, currentChain, wallets, seedPhrase, onChainSwitch, onBackToChainSelection, onDevveAuth, activeWallet, activeWalletKey, onWalletSwitch, onWalletsUpdated, onOpenSearch, assetsVersion }) {
    // Import encryption hooks
    const { decryptToken } = useEncryption();
    
    // Truncate helper for long names
    const truncateText = (value, maxLen = 16) => {
        try {
            const s = String(value || '').trim();
            if (!s) return '';
            return s.length > maxLen ? s.slice(0, Math.max(0, maxLen - 1)) + '…' : s;
        } catch (_) {
            return String(value || '');
        }
    };
    
    // Helper function to derive private key for a specific wallet
    const getPrivateKeyForWallet = async (walletKey) => {
        try {
            console.log('Deriving private key for wallet:', walletKey);
            
            // Load wallet data from storage
            const walletData = WalletService.loadWalletsFromStorage();
            
            if (!walletData) {
                throw new Error('No wallet data found');
            }
            
            // Handle case where walletKey might be an object instead of string
            let walletKeyStr = null;
            if (typeof walletKey === 'string') {
                walletKeyStr = walletKey;
            } else if (typeof walletKey === 'object' && walletKey && walletKey.address) {
                // Find the actual key by matching the address
                const wallets = walletData?.wallets || {};
                for (const [key, wallet] of Object.entries(wallets)) {
                    if (wallet.address === walletKey.address) {
                        walletKeyStr = key;
                        break;
                    }
                }
            }
            
            if (!walletKeyStr) {
                throw new Error('Could not determine wallet key');
            }
            
            const wallet = walletData?.wallets?.[walletKeyStr];

            // Derive chain and account index from key (e.g., btc_1 -> chain=btc, index=1)
            const parts = String(walletKeyStr).split('_');
            const chainKey = parts[0];
            const accountIndex = parts.length > 1 && !Number.isNaN(Number(parts[1])) ? Number(parts[1]) : 0;

            // Helper: normalize various stored formats into usable private key string
            const normalizePk = (raw) => {
                try {
                    if (!raw) return null;
                    if (raw instanceof Uint8Array) {
                        if (raw.length === 32) return Buffer.from(raw).toString('hex');
                    }
                    if (Array.isArray(raw)) {
                        const arr = Uint8Array.from(raw);
                        if (arr.length === 32) return Buffer.from(arr).toString('hex');
                    }
                    const pk = String(raw).trim();
                    // If mnemonic, derive per-chain
                    if (pk.includes(' ')) {
                        if (chainKey === 'btc') return WalletService.generateBitcoinWallet(pk, accountIndex).privateKey;
                        if (chainKey === 'eth') return WalletService.generateEthereumWallet(pk, accountIndex).privateKey;
                        if (chainKey === 'sol') return WalletService.generateSolanaWallet(pk, accountIndex).privateKey;
                        return pk;
                    }
                    // JSON-wrapped
                    if (pk.startsWith('{') && pk.endsWith('}')) {
                        try {
                            const obj = JSON.parse(pk);
                            if (obj && typeof obj.privateKey === 'string') return obj.privateKey;
                            if (obj && typeof obj.secretKey === 'string') return obj.secretKey;
                        } catch (_) {}
                    }
                    // 0x-prefixed hex
                    if (/^0x/i.test(pk) && pk.length === 66) return pk.slice(2);
                    return pk;
                } catch (_) {
                    return raw;
                }
            };

            // Prefer deriving BTC private key directly from encrypted seed phrase when available
            if (chainKey === 'btc' && walletData?.encryptedSeedPhrase) {
                try {
                    const storedPassword = sessionStorage.getItem('tempWalletPassword');
                    if (storedPassword) {
                        const seedPhrase = await decryptToken(walletData.encryptedSeedPhrase, storedPassword);
                        if (seedPhrase && seedPhrase.includes(' ')) {
                            const btcWallet = WalletService.generateBitcoinWallet(seedPhrase, accountIndex);
                            return btcWallet.privateKey;
                        }
                    }
                } catch (_) { /* fall back to per-wallet value */ }
            }
            
            // Check for encrypted private key first (older wallets or custom chains)
            const encryptedKey = walletData?.encryptedKeys?.[walletKeyStr];
            if (encryptedKey) {
                console.log('Found encrypted private key for:', walletKeyStr, 'attempting to decrypt');
                // Use session storage password for decryption
                const storedPassword = sessionStorage.getItem('tempWalletPassword');
                if (!storedPassword) {
                    throw new Error('Wallet password not available in session');
                }
                const decryptedKey = await decryptToken(encryptedKey, storedPassword);
                const normalized = normalizePk(decryptedKey);
                const looksHex64 = typeof normalized === 'string' && /^[a-fA-F0-9]{64}$/.test(normalized.startsWith('0x') ? normalized.slice(2) : normalized);
                const looksWif = typeof normalized === 'string' && (/^[5KL9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(normalized));
                const looksB64 = (() => { try { const b = Buffer.from(normalized, 'base64'); return b.length === 32; } catch (_) { return false; }})();
                
                // Check if decryptedKey is a seed phrase (contains spaces) instead of a private key
                if (normalized && normalized.includes && normalized.includes(' ')) {
                    console.log('Decrypted key appears to be a seed phrase, deriving private key');
                    
                    // Determine wallet type to derive correct private key
                    if (chainKey === 'btc') {
                        const btcWallet = WalletService.generateBitcoinWallet(normalized, accountIndex);
                        return btcWallet.privateKey;
                    } else if (chainKey === 'sol') {
                        const solWallet = WalletService.generateSolanaWallet(normalized, accountIndex);
                        return solWallet.privateKey;
                    } else if (chainKey === 'eth') {
                        const ethWallet = WalletService.generateEthereumWallet(normalized, accountIndex);
                        return ethWallet.privateKey;
                    } else if (walletKeyStr.startsWith('custom_') && wallet && wallet.customChain) {
                        // For custom chains, generate using Ethereum method (EVM compatible)
                        const ethWallet = WalletService.generateEthereumWallet(normalized, accountIndex);
                        return ethWallet.privateKey;
                    } else {
                        console.warn('Unknown wallet type, using decrypted key as-is');
                        return normalized;
                    }
                } else if (looksHex64 || looksWif || looksB64) {
                    // Already a proper private key
                    return normalized;
                } else {
                    // Fallback: derive from global encrypted seed phrase if available
                    try {
                        const stored = walletData;
                        if (stored && stored.encryptedSeedPhrase) {
                            const seedPhrase = await decryptToken(stored.encryptedSeedPhrase, storedPassword);
                            if (seedPhrase && seedPhrase.includes(' ')) {
                                if (chainKey === 'btc') return WalletService.generateBitcoinWallet(seedPhrase, accountIndex).privateKey;
                                if (chainKey === 'eth') return WalletService.generateEthereumWallet(seedPhrase, accountIndex).privateKey;
                                if (chainKey === 'sol') return WalletService.generateSolanaWallet(seedPhrase, accountIndex).privateKey;
                            }
                        }
                    } catch (_) {}
                    return normalized;
                }
            }
            
            // Check if the wallet has a plain text private key (newer wallets)
            if (wallet && wallet.privateKey) {
                console.log('Found plain text private key for:', walletKeyStr);
                const normalizedPlain = normalizePk(wallet.privateKey);
                // Check if it's a seed phrase masquerading as a private key
                if (normalizedPlain && normalizedPlain.includes && normalizedPlain.includes(' ')) {
                    console.log('Plain text private key appears to be a seed phrase, deriving private key');
                    
                    // Determine wallet type to derive correct private key
                    if (chainKey === 'btc') {
                        const btcWallet = WalletService.generateBitcoinWallet(normalizedPlain, accountIndex);
                        return btcWallet.privateKey;
                    } else if (chainKey === 'eth') {
                        const ethWallet = WalletService.generateEthereumWallet(normalizedPlain, accountIndex);
                        return ethWallet.privateKey;
                    } else if (chainKey === 'sol') {
                        const solWallet = WalletService.generateSolanaWallet(normalizedPlain, accountIndex);
                        return solWallet.privateKey;
                    } else if (walletKeyStr.startsWith('custom_') && wallet.customChain) {
                        // For custom chains, generate using Ethereum method (EVM compatible)
                        const ethWallet = WalletService.generateEthereumWallet(normalizedPlain, accountIndex);
                        return ethWallet.privateKey;
                    } else {
                        return normalizedPlain;
                    }
                } else {
                    return normalizedPlain;
                }
            }
            
            throw new Error(`Private key not found for wallet: ${walletKeyStr}`);
        } catch (error) {
            console.error('Failed to derive private key:', error);
            throw new Error(`Failed to get private key: ${error.message}`);
        }
    };
    
    // DevvE specific state
    const [balance, setBalance] = useState(null);
    const [ownedAssets, setOwnedAssets] = useState([]);
    
    // Multichain assets state
    const [multichainAssets, setMultichainAssets] = useState([]);
    const [realBalances, setRealBalances] = useState({ btc: 0, eth: 0 });
    const [balanceLoading, setBalanceLoading] = useState(false);
    // Price data state (USD prices and 24h change)
    const [priceData, setPriceData] = useState({});
    
    // Balance visibility state
    const [balanceVisible, setBalanceVisible] = useState(true);
    
    // Custom chains state
    const [customChains, setCustomChains] = useState([]);
    const [solSplUsdValue, setSolSplUsdValue] = useState(0);
        // Fetch and cache USD value of SPL tokens for a Solana address
        const fetchSolSplUsdValue = async (address) => {
            try {
                if (!address) { setSolSplUsdValue(0); return; }
                const tokens = await BlockchainAPI.getSolanaTokenAccounts(address);
                let total = 0;
                const symToCg = {
                    USDC: 'usd-coin',
                    USDT: 'tether',
                    DAI: 'dai'
                };
                const details = [];
                (tokens || []).forEach(token => {
                    const amount = typeof token?.balance === 'number' ? token.balance : 0;
                    if (!amount) {
                        // Still record zero balances for visibility
                    }
                    const sym = String(token?.symbol || '').toUpperCase();
                    const id = symToCg[sym];
                    const price = id && priceData && priceData[id] && typeof priceData[id].usd === 'number' ? priceData[id].usd : 0;
                    details.push({
                        mint: token?.address || '',
                        symbol: sym,
                        amount,
                        priceId: id || 'N/A',
                        usdPrice: price,
                        usdValue: amount * (price || 0)
                    });
                    if (price) total += amount * price;
                });
                // Log SPL pricing breakdown for debugging
                try {
                    console.log('SPL tokens raw count:', (tokens || []).length);
                    console.log('SPL tokens raw:', tokens);
                    console.group('Solana SPL tokens pricing');
                    console.table(details);
                    console.log('SPL total USD:', total);
                    console.groupEnd();
                } catch (_) {}
                setSolSplUsdValue(total || 0);
            } catch (e) {
                console.warn('fetchSolSplUsdValue failed:', e?.message || e);
                setSolSplUsdValue(0);
            }
        };

        // Refresh SPL USD value when active Solana wallet or prices change
        useEffect(() => {
            try {
                let keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
                if (!keyStr && typeof activeWalletKey === 'object' && activeWalletKey?.address) {
                    for (const [key, wallet] of Object.entries(wallets || {})) {
                        if (wallet.address === activeWalletKey.address) { keyStr = key; break; }
                    }
                }
                const chainKey = (keyStr || '').split('_')[0];
                const addr = activeWallet?.address || (keyStr && wallets?.[keyStr]?.address) || null;
                if (chainKey === 'sol' && addr) {
                    fetchSolSplUsdValue(addr);
                } else {
                    setSolSplUsdValue(0);
                }
            } catch (_) {
                setSolSplUsdValue(0);
            }
            // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [activeWallet, activeWalletKey, wallets, priceData]);
    
    const [loadingMessage, setLoadingMessage] = useState(null); // Start with null instead of initial message
    const [error, setError] = useState(null);

    // Computed portfolio value using AssetInformation-style balance × price per active wallet
    const [computedPortfolioValue, setComputedPortfolioValue] = useState(null);
    const [activeNativeBalance, setActiveNativeBalance] = useState(null);
    
    // UI Flow States
    const [view, setView] = useState('assets');
    const [showWalletSwitcher, setShowWalletSwitcher] = useState(false);
    const [assetToTransfer, setAssetToTransfer] = useState(null);
    const [creationMode, setCreationMode] = useState(null);
    const [selectedChainReceive, setSelectedChainReceive] = useState(null); // 'mint' or 'define'
    const [selectedReceiveAddress, setSelectedReceiveAddress] = useState(null); // for choosing specific address within a chain
    
    // Transfer Modal States
    const [showTransferModal, setShowTransferModal] = useState(false);
    const [isTransferModalLoading, setIsTransferModalLoading] = useState(false);
    const [selectedAsset, setSelectedAsset] = useState(null);
    const [showAssetInfo, setShowAssetInfo] = useState(false);
    
    // Network switcher state
    const [showNetworkSwitcher, setShowNetworkSwitcher] = useState(false);
    
    
    // Transaction form states
    const [recipientAddress, setRecipientAddress] = useState('');
    const [transferAmount, setTransferAmount] = useState('');
    const [isTransactionLoading, setIsTransactionLoading] = useState(false);
    const [estimatedFee, setEstimatedFee] = useState(null);
    const [feeLoading, setFeeLoading] = useState(false);

    // Helper function to calculate total portfolio value in USD
    const getTotalPortfolioValue = () => {
        if (!activeWallet || !activeWalletKey) return 0;

        // Resolve the active wallet key as a string
        let keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
        if (!keyStr && typeof activeWalletKey === 'object' && activeWalletKey?.address) {
            for (const [key, wallet] of Object.entries(wallets || {})) {
                if (wallet.address === activeWalletKey.address) {
                    keyStr = key;
                    break;
                }
            }
        }

        if (!keyStr) return 0;

        let totalValue = 0;

        // Derive chain and prefixes tied strictly to the active wallet
        const chainKey = keyStr.split('_')[0];
        const prefixes = new Set();
        const nativeIds = [];

        // Base chains: native coinId is the chain key, tokens are prefixed with `${chain}_`
        if (chainKey === 'btc' || chainKey === 'eth' || chainKey === 'sol') {
            nativeIds.push(chainKey);
            prefixes.add(`${chainKey}_`);
        } else if (chainKey === 'devve') {
            // DevvE: values come from ownedAssets rather than multichainAssets
            ownedAssets.forEach(a => {
                const amt = typeof a?.amount === 'number' ? a.amount : 0;
                const price = typeof a?.usdPrice === 'number' ? a.usdPrice : 0;
                if (amt && price) {
                    totalValue += amt * price;
                }
            });
            console.log('getTotalPortfolioValue (DevvE):', { key: keyStr, chain: chainKey, totalValue });
            return totalValue;
        } else if (keyStr.startsWith('custom_') || (wallets?.[keyStr]?.customChain === true)) {
            // Custom EVM chains: strictly scope to the exact wallet key for native and token prefixes
            nativeIds.push(keyStr);
            prefixes.add(`${keyStr}_`);
        } else {
            // Fallback: treat chainKey as both native id and token prefix
            nativeIds.push(chainKey);
            prefixes.add(`${chainKey}_`);
        }

        // Resolve active wallet address for strict native matching on custom chains
        const activeAddr = wallets?.[keyStr]?.address || activeWallet?.address || null;

        // Sum native asset value for the active wallet
        multichainAssets.forEach(asset => {
            if (!asset) return;
            const validAmount = typeof asset.amount === 'number' ? asset.amount : 0;
            const validPrice = typeof asset.usdPrice === 'number' ? asset.usdPrice : 0;
            if (!validAmount || !validPrice) return;
            if (nativeIds.includes(asset.coinId)) {
                // For custom chains, ensure the asset's address matches the active wallet address
                const isCustom = wallets?.[keyStr]?.customChain === true;
                if (isCustom && activeAddr && asset.address && asset.address !== activeAddr) {
                    return;
                }
                totalValue += validAmount * validPrice;
            }
        });

        // Sum token values scoped to the active wallet/chain prefixes
        multichainAssets.forEach(asset => {
            if (!asset) return;
            const cid = asset.coinId || '';
            const amount = typeof asset.amount === 'number' ? asset.amount : 0;
            let price = typeof asset.usdPrice === 'number' ? asset.usdPrice : 0;
            if (!amount) return;
            // Avoid double-counting Solana SPL tokens; handled via solSplUsdValue
            if (chainKey === 'sol' && cid.startsWith('sol_')) return;
            // Resolve price fallback via coingeckoId or common symbol mapping
            if (!price) {
                const cgId = asset && asset.coingeckoId;
                if (cgId && priceData && priceData[cgId] && typeof priceData[cgId].usd === 'number') {
                    price = priceData[cgId].usd;
                } else {
                    const sym = String(asset?.symbol || '').toUpperCase();
                    const symToCg = {
                        USDC: 'usd-coin',
                        USDT: 'tether',
                        DAI: 'dai',
                        WBTC: 'wrapped-bitcoin',
                        WETH: 'ethereum'
                    };
                    const sid = symToCg[sym];
                    if (sid && priceData && priceData[sid] && typeof priceData[sid].usd === 'number') {
                        price = priceData[sid].usd;
                    }
                }
            }
            if (!price) return;
            for (const prefix of prefixes) {
                if (cid.startsWith(prefix)) {
                    totalValue += amount * price;
                    break;
                }
            }
        });

        // Add SPL token USD value for Solana wallets
        if (chainKey === 'sol' && typeof solSplUsdValue === 'number') {
            totalValue += solSplUsdValue || 0;
        }
        console.log('getTotalPortfolioValue:', { key: keyStr, chain: chainKey, totalValue, nativeIds, prefixes: Array.from(prefixes) });
        return totalValue;
    };

    // Compute dynamic gain/loss for the active wallet based on held assets and 24h change
    const getPortfolioGainLoss = () => {
        try {
            if (!activeWallet || !activeWalletKey) return null;

            // Resolve active wallet key string
            let keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
            if (!keyStr && typeof activeWalletKey === 'object' && activeWalletKey?.address) {
                for (const [key, wallet] of Object.entries(wallets || {})) {
                    if (wallet.address === activeWalletKey.address) { keyStr = key; break; }
                }
            }
            if (!keyStr) return null;

            const chainKey = keyStr.split('_')[0];
            let currentTotal = 0;
            let previousTotal = 0;

            // Helper to back out previous price using percent change
            const prevFromChange = (now, pct) => {
                const n = Number(now || 0);
                const p = Number(pct);
                if (!isFinite(n)) return 0;
                if (!isFinite(p) || p === 0) return n;
                const factor = 1 + (p / 100);
                return factor !== 0 ? (n / factor) : n;
            };

            if (chainKey === 'devve') {
                // DevvE holdings from ownedAssets
                (ownedAssets || []).forEach(a => {
                    const amt = typeof a?.amount === 'number' ? a.amount : 0;
                    const priceNow = typeof a?.usdPrice === 'number' ? a.usdPrice : 0;
                    const changePct = typeof a?.price24hChange === 'number' ? a.price24hChange : 0;
                    const pricePrev = prevFromChange(priceNow, changePct);
                    currentTotal += amt * priceNow;
                    previousTotal += amt * pricePrev;
                });
            } else {
                // Native coin
                const { reg, cg } = getRegistryAndCgId(keyStr);
                const nativeAmount = (() => {
                    if (typeof activeNativeBalance === 'number') return activeNativeBalance;
                    const rb = realBalances?.[keyStr];
                    if (typeof rb === 'number') return rb;
                    const a = (multichainAssets || []).find(x => x && (x.coinId === keyStr || x.coinId === chainKey));
                    return typeof a?.amount === 'number' ? a.amount : 0;
                })();
                const nativePriceNow = (priceData?.[cg]?.usd ?? 0) || 0;
                const nativeChangePct = (priceData?.[cg]?.usd_24h_change ?? 0) || 0;
                const nativePricePrev = prevFromChange(nativePriceNow, nativeChangePct);
                currentTotal += nativeAmount * nativePriceNow;
                previousTotal += nativeAmount * nativePricePrev;

                // Token prefixes strictly scoped to active wallet
                const prefixes = new Set();
                if (keyStr.startsWith('custom_') || (wallets?.[keyStr]?.customChain === true)) {
                    prefixes.add(`${keyStr}_`);
                } else {
                    prefixes.add(`${chainKey}_`);
                }
                const activeAddr = wallets?.[keyStr]?.address || activeWallet?.address || null;

                // Sum tokens
                (multichainAssets || []).forEach(asset => {
                    if (!asset) return;
                    const cid = String(asset.coinId || '');
                    const amount = typeof asset.amount === 'number' ? asset.amount : 0;
                    if (!amount) return;
                    // Skip native-like and duplicates
                    const nativeSym = getNativeSymbolForReg(reg);
                    const sym = String(asset.symbol || '').toUpperCase();
                    if (String(asset.type || '').toLowerCase() === 'native') return;
                    if (nativeSym && sym === nativeSym) return;
                    // Avoid double-counting Solana SPL here (we add aggregate later)
                    if (chainKey === 'sol' && cid.startsWith('sol_')) return;
                    // Scope by prefix
                    let matchesPrefix = false;
                    for (const p of prefixes) { if (cid.startsWith(p)) { matchesPrefix = true; break; } }
                    if (!matchesPrefix) return;
                    // For custom chains, ensure asset address matches active wallet
                    const isCustom = wallets?.[keyStr]?.customChain === true;
                    if (isCustom && activeAddr && asset.address && asset.address !== activeAddr) return;

                    // Resolve current price
                    let priceNow = typeof asset.usdPrice === 'number' ? asset.usdPrice : 0;
                    if (!priceNow) {
                        const cgId = asset?.coingeckoId;
                        if (cgId && priceData?.[cgId]?.usd != null) {
                            priceNow = priceData[cgId].usd;
                        } else {
                            const map = { USDC:'usd-coin', USDT:'tether', DAI:'dai', WBTC:'wrapped-bitcoin', WETH:'ethereum' };
                            const sid = map[sym];
                            if (sid && priceData?.[sid]?.usd != null) priceNow = priceData[sid].usd;
                        }
                    }
                    if (!priceNow) return;
                    // Resolve change pct
                    let changePct = typeof asset.price24hChange === 'number' ? asset.price24hChange : null;
                    if (changePct == null) {
                        const cgId = asset?.coingeckoId;
                        if (cgId && priceData?.[cgId]?.usd_24h_change != null) {
                            changePct = priceData[cgId].usd_24h_change;
                        } else {
                            const map = { USDC:'usd-coin', USDT:'tether', DAI:'dai', WBTC:'wrapped-bitcoin', WETH:'ethereum' };
                            const sid = map[sym];
                            if (sid && priceData?.[sid]?.usd_24h_change != null) changePct = priceData[sid].usd_24h_change;
                        }
                    }
                    const pricePrev = prevFromChange(priceNow, changePct ?? 0);
                    currentTotal += amount * priceNow;
                    previousTotal += amount * pricePrev;
                });

                // Add aggregate SPL tokens for Solana (approximate previous as current for stability)
                if (chainKey === 'sol' && typeof solSplUsdValue === 'number') {
                    currentTotal += solSplUsdValue || 0;
                    previousTotal += solSplUsdValue || 0;
                }
            }

            const delta = currentTotal - previousTotal;
            const pct = previousTotal > 0 ? ((delta / previousTotal) * 100) : 0;
            return { deltaUsd: delta, pct, isPositive: delta >= 0 };
        } catch (_) {
            return null;
        }
    };

    // Normalize chain and map to BalanceService registry + CoinGecko ID
    const getRegistryAndCgId = (keyStr) => {
        const chainKey = (keyStr || '').split('_')[0].toLowerCase();
        const knownMap = {
            btc: { reg: 'btc', cg: 'bitcoin' },
            eth: { reg: 'eth', cg: 'ethereum' },
            sol: { reg: 'sol', cg: 'solana' },
            bsc: { reg: 'bsc', cg: 'binancecoin' },
            polygon: { reg: 'polygon', cg: 'matic-network' },
            avalanche: { reg: 'avalanche', cg: 'avalanche-2' },
            arbitrum: { reg: 'arbitrum', cg: 'ethereum' },
            optimism: { reg: 'optimism', cg: 'ethereum' },
            base: { reg: 'base', cg: 'ethereum' },
            zksync: { reg: 'zksync', cg: 'ethereum' },
            linea: { reg: 'linea', cg: 'ethereum' },
            scroll: { reg: 'scroll', cg: 'ethereum' },
            blast: { reg: 'blast', cg: 'ethereum' },
            taiko: { reg: 'taiko', cg: 'ethereum' }
        };
        // For custom_<id> resolve by wallet chainId if present
        if (keyStr?.startsWith('custom_')) {
            const w = wallets?.[keyStr];
            const idMap = {
                56: { reg: 'bsc', cg: 'binancecoin' },
                137: { reg: 'polygon', cg: 'matic-network' },
                43114: { reg: 'avalanche', cg: 'avalanche-2' },
                8453: { reg: 'base', cg: 'ethereum' },
                42161: { reg: 'arbitrum', cg: 'ethereum' },
                10: { reg: 'optimism', cg: 'ethereum' },
                324: { reg: 'zksync', cg: 'ethereum' },
                59144: { reg: 'linea', cg: 'ethereum' },
                534352: { reg: 'scroll', cg: 'ethereum' },
                81457: { reg: 'blast', cg: 'ethereum' },
                167000: { reg: 'taiko', cg: 'ethereum' }
            };
            const mapped = w?.chainId ? idMap[Number(w.chainId)] : null;
            // Also support string chainId names like 'bsc', 'polygon', 'avalanche'
            if (!mapped && typeof w?.chainId === 'string') {
                const name = String(w.chainId).toLowerCase();
                const strMap = {
                    bsc: { reg: 'bsc', cg: 'binancecoin' },
                    binance: { reg: 'bsc', cg: 'binancecoin' },
                    polygon: { reg: 'polygon', cg: 'matic-network' },
                    matic: { reg: 'polygon', cg: 'matic-network' },
                    avalanche: { reg: 'avalanche', cg: 'avalanche-2' },
                    avax: { reg: 'avalanche', cg: 'avalanche-2' },
                    base: { reg: 'base', cg: 'ethereum' },
                    arbitrum: { reg: 'arbitrum', cg: 'ethereum' },
                    optimism: { reg: 'optimism', cg: 'ethereum' }
                };
                const s = strMap[name];
                if (s) return s;
            }
            if (mapped) return mapped;
        }
        return knownMap[chainKey] || { reg: chainKey, cg: chainKey };
    };

    // Map registry id to native symbol for de-duplication (skip native re-count from tokens)
    const getNativeSymbolForReg = (regId) => {
        const map = {
            btc: 'BTC',
            eth: 'ETH',
            sol: 'SOL',
            bsc: 'BNB',
            polygon: 'MATIC',
            avalanche: 'AVAX',
            arbitrum: 'ETH',
            optimism: 'ETH',
            base: 'ETH',
            zksync: 'ETH',
            linea: 'ETH',
            scroll: 'ETH',
            blast: 'ETH',
            taiko: 'ETH'
        };
        return map[String(regId || '').toLowerCase()] || null;
    };

    // Compute portfolio value per active wallet using live balances and USD price
    useEffect(() => {
        const computePortfolio = async () => {
            try {
                if (!activeWallet || !activeWalletKey) {
                    setComputedPortfolioValue(null);
                    setActiveNativeBalance(null);
                    return;
                }

                // Resolve active wallet key string and address
                let keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
                if (!keyStr && typeof activeWalletKey === 'object' && activeWalletKey?.address) {
                    for (const [key, wallet] of Object.entries(wallets || {})) {
                        if (wallet.address === activeWalletKey.address) {
                            keyStr = key;
                            break;
                        }
                    }
                }
                const addr = activeWallet?.address || (keyStr && wallets?.[keyStr]?.address) || null;
                if (!keyStr || !addr) {
                    setComputedPortfolioValue(null);
                    return;
                }

                // DevvE: sum ownedAssets directly
                const chainKey = keyStr.split('_')[0];
                if (chainKey === 'devve') {
                    let total = 0;
                    (ownedAssets || []).forEach(a => {
                        const amt = typeof a?.amount === 'number' ? a.amount : 0;
                        const price = typeof a?.usdPrice === 'number' ? a.usdPrice : 0;
                        if (amt && price) total += amt * price;
                    });
                    console.log('computePortfolio (DevvE):', { keyStr, total });
                    setComputedPortfolioValue(total || 0);
                    setActiveNativeBalance(null);
                    return;
                }

                // Native balance via BalanceService (AssetInformation-style)
                const { reg, cg } = getRegistryAndCgId(keyStr);
                let nativeBalance = 0;
                try {
                    nativeBalance = await BalanceService.getNativeBalance(reg, addr);
                } catch (e) {
                    console.warn('Native balance fetch failed:', e?.message || e);
                }
                setActiveNativeBalance(typeof nativeBalance === 'number' ? nativeBalance : 0);
                const usdPrice = (priceData && priceData[cg] && typeof priceData[cg].usd === 'number') ? priceData[cg].usd : 0;
                let total = (nativeBalance || 0) * (usdPrice || 0);

                // Include wallet-scoped token balances from multichainAssets
                // Avoid double-counting native by excluding native-like entries
                (multichainAssets || []).forEach(asset => {
                    const cid = String(asset?.coinId || '');
                    const amount = typeof asset?.amount === 'number' ? asset.amount : 0;
                    let price = typeof asset?.usdPrice === 'number' ? asset.usdPrice : 0;
                    if (!amount) return;
                    if (!cid.startsWith(`${keyStr}_`)) return; // strictly wallet-scoped tokens only
                    // Skip native duplicates: type marked native or symbol equals chain native
                    const nativeSym = getNativeSymbolForReg(reg);
                    const sym = String(asset?.symbol || '').toUpperCase();
                    if (String(asset?.type || '').toLowerCase() === 'native') return;
                    if (nativeSym && sym === nativeSym) return;
                    // If price not on asset, try to resolve from priceData by coingeckoId or common symbols
                    if (!price) {
                        const cgId = asset && asset.coingeckoId;
                        if (cgId && priceData && priceData[cgId] && typeof priceData[cgId].usd === 'number') {
                            price = priceData[cgId].usd;
                        } else {
                            const symToCg = {
                                USDC: 'usd-coin',
                                USDT: 'tether',
                                DAI: 'dai',
                                WBTC: 'wrapped-bitcoin',
                                WETH: 'ethereum'
                            };
                            const sid = symToCg[sym];
                            if (sid && priceData && priceData[sid] && typeof priceData[sid].usd === 'number') {
                                price = priceData[sid].usd;
                            }
                        }
                    }
                    if (!price) return;
                    // Include
                    total += amount * price;
                });

                // Add SPL token USD value for active Solana wallet to avoid missing USDC/USDT
                if (chainKey === 'sol' && typeof solSplUsdValue === 'number') {
                    total += solSplUsdValue || 0;
                }

                console.log('computePortfolio (Active Wallet):', { keyStr, addr, reg, cg, nativeBalance, usdPrice, total });
                setComputedPortfolioValue(total || 0);
            } catch (e) {
                console.warn('Failed to compute portfolio value:', e?.message || e);
                setComputedPortfolioValue(null);
                setActiveNativeBalance(null);
            }
        };
        computePortfolio();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeWallet, activeWalletKey, wallets, priceData, multichainAssets, ownedAssets, solSplUsdValue]);

    // Helper function to get active wallet balance
    const getActiveWalletBalance = () => {
        if (!activeWallet || !activeWalletKey) return '0.00';
        
        // Handle activeWalletKey as an object
        let keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
        if (!keyStr && typeof activeWalletKey === 'object' && activeWalletKey?.address) {
            // Find the key by address
            for (const [key, wallet] of Object.entries(wallets || {})) {
                if (wallet.address === activeWalletKey.address) {
                    keyStr = key;
                    break;
                }
            }
        }
        
        if (!keyStr) return '0.00';
        
        console.log('Getting balance for wallet key:', keyStr);
        console.log('Real balances:', realBalances);
        console.log('Multichain assets:', multichainAssets);
        
        // Get balance from realBalances first
        const realBalance = realBalances?.[keyStr];
        if (realBalance !== undefined) {
            console.log('Found real balance:', realBalance);
            const n = parseFloat(realBalance);
            return n === 0 ? '0.00' : n.toFixed(6);
        }
        
        // Try to find in multichainAssets
        const asset = multichainAssets.find(a => 
            a.coinId === keyStr || 
            (keyStr === 'btc' && a.coinId === 'btc') || 
            (keyStr === 'eth' && a.coinId === 'eth')
        );
        
        if (asset && typeof asset.amount === 'number') {
            console.log('Found asset balance:', asset.amount);
            return asset.amount === 0 ? '0.00' : asset.amount.toFixed(6);
        }
        
        console.log('No balance found, returning 0');
        return '0.00';
    };

    // Load custom chains from localStorage for use in dashboard
    const loadCustomChains = () => {
        try {
            const stored = localStorage.getItem('customChains');
            const parsed = stored ? JSON.parse(stored) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            console.error('Failed to load custom chains:', e);
            return [];
        }
    };

    // Helper function to get chain display name
    const getChainDisplayName = (chainKey) => {
        if (!chainKey || chainKey === '[object Object]') return 'Unknown';
        const chainNames = {
            btc: 'Bitcoin',
            eth: 'Ethereum',
            sol: 'Solana',
            devve: 'DevvE',
            base: 'Base',
            arbitrum: 'Arbitrum',
            optimism: 'Optimism',
            polygon: 'Polygon',
            avalanche: 'Avalanche',
            bsc: 'BNB Smart Chain',
            zksync: 'zkSync Era',
            linea: 'Linea',
            scroll: 'Scroll',
            blast: 'Blast',
            taiko: 'Taiko'
        };
        let keyStr;
        if (typeof chainKey === 'object') {
            keyStr = chainKey.id || chainKey.chain || chainKey.name || chainKey.symbol || '';
        } else {
            keyStr = String(chainKey);
        }
        if (keyStr.startsWith('custom_')) {
            const id = keyStr.split('_')[1];
            try {
                const local = JSON.parse(localStorage.getItem('customChains') || '[]');
                const found = (local || []).find(c => String(c.chainId) === String(id));
                return found?.chainName || `Custom ${id}`;
            } catch (_) {
                return `Custom ${id}`;
            }
        }
        return chainNames[keyStr.toLowerCase()] || keyStr.toUpperCase();
    };

    // Get all available networks
    const getAvailableNetworks = () => {
        console.log('getAvailableNetworks - wallets:', wallets);
        console.log('getAvailableNetworks - customChains:', customChains);
        const networks = [];

        // DevvE network
        if (accessToken && walletAddress) {
            networks.push({ id: 'devve', name: 'DevvE', symbol: 'DVT', color: '#7b5cff', icon: 'D', isActive: currentChain?.id === 'devve' });
        }

        // Bitcoin network
        if (wallets?.btc) {
            networks.push({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', color: '#f7931a', icon: '₿', isActive: currentChain?.id === 'btc' });
        }

        // Ethereum network
        if (wallets?.eth) {
            networks.push({ id: 'eth', name: 'Ethereum', symbol: 'ETH', color: '#627eea', icon: 'Ξ', isActive: currentChain?.id === 'eth' });
        }

        // Solana network
        if (wallets?.sol) {
            networks.push({ id: 'sol', name: 'Solana', symbol: 'SOL', color: '#14F195', icon: '◎', isActive: currentChain?.id === 'sol' });
        }

        // Custom networks from wallets object
        if (wallets) {
            Object.entries(wallets).forEach(([walletKey, wallet]) => {
                if (wallet.customChain && wallet.address) {
                    networks.push({
                        id: walletKey,
                        name: wallet.chainName || wallet.symbol,
                        symbol: wallet.symbol,
                        color: '#10b981',
                        icon: wallet.symbol?.charAt(0) || 'C',
                        isActive: currentChain?.id === walletKey,
                        isCustom: true,
                        chainId: wallet.chainId
                    });
                }
            });
        }

        // Also check localStorage custom chains if they're not in wallets
        customChains.forEach(customChain => {
            const exists = networks.find(n => n.chainId === customChain.chainId);
            if (!exists && customChain.chainName && customChain.symbol) {
                let walletKey = null;
                if (wallets) {
                    for (const [key, wallet] of Object.entries(wallets)) {
                        if (wallet.customChain && wallet.chainId && wallet.chainId.toString() === customChain.chainId.toString()) {
                            walletKey = key;
                            break;
                        }
                    }
                }
                const chainKey = walletKey || `custom_${customChain.chainId || customChain.symbol.toLowerCase()}`;
                networks.push({
                    id: chainKey,
                    name: customChain.chainName,
                    symbol: customChain.symbol,
                    color: '#10b981',
                    icon: customChain.symbol.charAt(0),
                    isActive: currentChain?.id === chainKey,
                    isCustom: true,
                    chainId: customChain.chainId,
                    rpcUrl: customChain.rpcUrl,
                    blockExplorerUrl: customChain.blockExplorerUrl,
                    hasWallet: !!walletKey
                });
            }
        });

        console.log('getAvailableNetworks - final networks:', networks);
        return networks;
    };
    
    // Handle network switch
    const handleNetworkSwitch = async (networkId) => {
        console.log('Switching to network:', networkId);
        console.log('Available wallets:', wallets);
        console.log('Custom chains:', customChains);
        
        // Find the corresponding wallet for this network
        let targetWallet = null;
        let targetWalletKey = null;
        
        if (networkId === 'devve' && accessToken && walletAddress) {
            // DevvE network - special handling
            targetWallet = { address: walletAddress, isDevvE: true, authenticated: true };
            targetWalletKey = 'devve';
        } else if (networkId === 'btc' && wallets?.btc) {
            targetWallet = wallets.btc;
            targetWalletKey = 'btc';
        } else if (networkId === 'eth' && wallets?.eth) {
            targetWallet = wallets.eth;
            targetWalletKey = 'eth';
        } else if (wallets && wallets[networkId] && wallets[networkId].customChain) {
            // Direct custom chain wallet match
            targetWallet = wallets[networkId];
            targetWalletKey = networkId;
        } else if (networkId.startsWith('custom_')) {
            // Handle custom chains that might not have wallets created yet
            console.log('Looking for custom chain with networkId:', networkId);
            
            // First check if this is already a wallet key
            if (wallets && wallets[networkId] && wallets[networkId].customChain) {
                targetWallet = wallets[networkId];
                targetWalletKey = networkId;
            } else {
                // Try to find a matching custom chain by chainId
                const chainIdFromNetworkId = networkId.replace('custom_', '').split('_')[0];
                console.log('Extracted chainId:', chainIdFromNetworkId);
                
                // Look through wallets for matching custom chain
                let foundWallet = null;
                if (wallets) {
                    for (const [walletKey, wallet] of Object.entries(wallets)) {
                        if (wallet.customChain && wallet.chainId && wallet.chainId.toString() === chainIdFromNetworkId) {
                            console.log('Found matching custom wallet:', walletKey, wallet);
                            foundWallet = { key: walletKey, wallet };
                            break;
                        }
                    }
                }
                
                if (foundWallet) {
                    targetWallet = foundWallet.wallet;
                    targetWalletKey = foundWallet.key;
                } else {
                    console.log('No wallet found for custom chain, need to create one...');
                    
                    // Find the custom chain in localStorage
                    const customChain = customChains.find(chain => 
                        chain.chainId && chain.chainId.toString() === chainIdFromNetworkId
                    );
                    
                    if (customChain) {
                        alert(`Wallet not created for ${customChain.chainName}. Creating wallet now...`);
                        
                        // Try to create wallet for this custom chain
                        try {
                            const password = prompt('Enter your wallet password to create wallet for this custom chain:');
                            if (!password) return;
                            
                            const WalletService = (await import('../utils/walletService.js')).default;
                            await WalletService.addCustomChainWallet(customChain, password);
                            
                            // Reload wallets
                            const updatedWalletData = JSON.parse(localStorage.getItem('crackerWallet') || '{}');
                            if (updatedWalletData.wallets) {
                                setWallets(updatedWalletData.wallets);
                            }
                            
                            alert(`Wallet created successfully for ${customChain.chainName}! Please try switching again.`);
                            return;
                        } catch (error) {
                            console.error('Failed to create custom chain wallet:', error);
                            alert('Failed to create wallet for custom chain: ' + error.message);
                            return;
                        }
                    } else {
                        alert('Custom chain configuration not found. Please re-add the custom chain in Settings.');
                        return;
                    }
                }
            }
        }
        
        console.log('Target wallet found:', targetWallet, 'Key:', targetWalletKey);
        
        if (targetWallet && targetWalletKey) {
            // Switch the active wallet
            if (onWalletSwitch) {
                onWalletSwitch(targetWallet, targetWalletKey);
            }
            
            // Switch the chain if callback exists
            if (onChainSwitch) {
                onChainSwitch({ id: networkId, name: getChainDisplayName(networkId) });
            }
        } else {
            console.log('No wallet found for networkId:', networkId);
            alert('No wallet available for this network. Please create a wallet first.');
        }
        
        setShowNetworkSwitcher(false);
    };
    
    

    // --- Multichain Asset Definitions ---
    const getMultichainAssets = () => {
        const assets = [];
        
        // Handle multichain wallet structure
        if (wallets) {
            // Track which chains we've added to avoid duplicates
            const addedChains = new Set();
            
            // Iterate through all wallets to support multiple wallets per chain
            Object.entries(wallets).forEach(([walletKey, wallet]) => {
                if (!wallet || !wallet.address) return;
                
                // Skip devve wallet
                if (walletKey === 'devve') return;
                
                // Determine chain type and only show active wallet
                let chainType = null;
                let isActiveWallet = false;
                
                // Check if this is the active wallet
                if (activeWalletKey === walletKey) {
                    isActiveWallet = true;
                }
                
                // Determine chain type from wallet key
                if (walletKey === 'btc' || walletKey.startsWith('btc_')) {
                    chainType = 'btc';
                    // Only show if it's the active wallet or if no btc wallet is active yet
                    if (isActiveWallet || (!addedChains.has('btc') && (!activeWalletKey || !activeWalletKey.toString().startsWith('btc')))) {
                        addedChains.add('btc');
                        assets.push({
                            coinId: 'btc',
                            name: 'Bitcoin',
                            symbol: 'BTC',
                            amount: realBalances[walletKey] || 0,
                            isFungible: true,
                            chain: 'Bitcoin',
                            address: wallet.address,
                            icon: '₿',
                            color: '#f7931a',
                            iconUrl: '/btc.svg',
                            usdPrice: priceData.bitcoin?.usd || 0,
                            price24hChange: priceData.bitcoin?.usd_24h_change || 0
                        });
                    }
                } else if (walletKey === 'eth' || walletKey.startsWith('eth_')) {
                    chainType = 'eth';
                    if (isActiveWallet || (!addedChains.has('eth') && (!activeWalletKey || !activeWalletKey.toString().startsWith('eth')))) {
                        addedChains.add('eth');
                        assets.push({
                            coinId: 'eth',
                            name: 'Ethereum',
                            symbol: 'ETH',
                            amount: realBalances[walletKey] || 0,
                            isFungible: true,
                            chain: 'Ethereum',
                            address: wallet.address,
                            icon: 'Ξ',
                            color: '#627eea',
                            iconUrl: '/eth.svg',
                            usdPrice: priceData.ethereum?.usd || 0,
                            price24hChange: priceData.ethereum?.usd_24h_change || 0
                        });
                    }
                } else if (walletKey === 'sol' || walletKey.startsWith('sol_')) {
                    chainType = 'sol';
                    if (isActiveWallet || (!addedChains.has('sol') && (!activeWalletKey || !activeWalletKey.toString().startsWith('sol')))) {
                        addedChains.add('sol');
                        assets.push({
                            coinId: 'sol',
                            name: 'Solana',
                            symbol: 'SOL',
                            amount: realBalances[walletKey] || 0,
                            isFungible: true,
                            chain: 'Solana',
                            address: wallet.address,
                            icon: 'S',
                            color: '#9945ff',
                            iconUrl: '/sol.svg',
                            usdPrice: priceData.solana?.usd || 0,
                            price24hChange: priceData.solana?.usd_24h_change || 0
                        });
                    }
                } else if (wallet.customChain) {
                    // Custom chain wallets
                    // Normalize chain id for known EVM chains so native/custom assets align (e.g., BSC native BNB)
                    let normalizedChain = wallet.chainName;
                    const knownChainIdMap = {
                        56: 'bsc',
                        137: 'polygon',
                        8453: 'base',
                        42161: 'arbitrum',
                        10: 'optimism',
                        43114: 'avalanche'
                    };
                    if (wallet.chainId && knownChainIdMap[Number(wallet.chainId)]) {
                        normalizedChain = knownChainIdMap[Number(wallet.chainId)];
                    }
                    // If chainId is a string name (e.g., 'bsc'), or symbol is BSC, normalize accordingly
                    if (!normalizedChain) {
                        const idStr = String(wallet.chainId || '').toLowerCase();
                        const symStr = String(wallet.symbol || '').toLowerCase();
                        const strMap = { bsc: 'bsc', binance: 'bsc', 'bnb smart chain': 'bsc', polygon: 'polygon', matic: 'polygon', avalanche: 'avalanche', avax: 'avalanche', base: 'base', arbitrum: 'arbitrum', optimism: 'optimism' };
                        normalizedChain = strMap[idStr] || strMap[symStr] || wallet.chainName || 'custom';
                    }
                    // Resolve CoinGecko ID for native price on custom chains
                    let cgId = null;
                    try {
                        const map = {
                            bsc: 'binancecoin',
                            polygon: 'matic-network',
                            avalanche: 'avalanche-2',
                            arbitrum: 'ethereum',
                            optimism: 'ethereum',
                            base: 'ethereum'
                        };
                        const regCg = getRegistryAndCgId(walletKey);
                        if (regCg && regCg.cg) {
                            cgId = regCg.cg;
                        } else {
                            const key = String(normalizedChain || '').toLowerCase();
                            cgId = map[key] || key;
                        }
                        // Fallback using symbol if still unknown
                        if (!cgId) {
                            const sym = String(wallet.symbol || '').toUpperCase();
                            const symMap = { BNB: 'binancecoin', BSC: 'binancecoin', MATIC: 'matic-network', AVAX: 'avalanche-2' };
                            if (symMap[sym]) cgId = symMap[sym];
                        }
                    } catch (_) {}
                    const nativeUsd = (cgId && priceData && priceData[cgId] && typeof priceData[cgId].usd === 'number') ? priceData[cgId].usd : 0;
                    const nativeChange = (cgId && priceData && priceData[cgId] && typeof priceData[cgId].usd_24h_change === 'number') ? priceData[cgId].usd_24h_change : 0;
                    assets.push({
                        coinId: walletKey,
                        name: wallet.chainName || wallet.symbol,
                        symbol: wallet.symbol,
                        amount: realBalances[walletKey] || 0,
                        isFungible: true,
                        chain: normalizedChain,
                        address: wallet.address,
                        icon: wallet.symbol?.charAt(0) || 'C',
                        color: '#10b981', // emerald color for custom chains
                        iconUrl: wallet.iconUrl,
                        customChain: true,
                        chainId: wallet.chainId,
                        rpcUrl: wallet.rpcUrl,
                        blockExplorerUrl: wallet.blockExplorerUrl,
                        usdPrice: nativeUsd,
                        price24hChange: nativeChange
                    });
                }
            });
            
            // Legacy single wallet support (fallback)
            if (!wallets.btc && !wallets.eth && wallets.address) {
                // Determine chain type based on address format
                const isBitcoin = wallets.address.startsWith('bc1') || wallets.address.startsWith('1') || wallets.address.startsWith('3');
                const isEthereum = wallets.address.startsWith('0x');
                
                if (isBitcoin) {
                    assets.push({
                        coinId: 'btc',
                        name: 'Bitcoin',
                        symbol: 'BTC',
                        amount: realBalances.btc || 0,
                        isFungible: true,
                        chain: 'Bitcoin',
                        address: wallets.address,
                        icon: '₿',
                        color: '#f7931a',
                        iconUrl: '/btc.svg',
                        usdPrice: priceData.bitcoin?.usd || 0,
                        price24hChange: priceData.bitcoin?.usd_24h_change || 0
                    });
                } else if (isEthereum) {
                    assets.push({
                        coinId: 'eth',
                        name: 'Ethereum',
                        symbol: 'ETH',
                        amount: realBalances.eth || 0,
                        isFungible: true,
                        chain: 'Ethereum',
                        address: wallets.address,
                        icon: 'Ξ',
                        color: '#627eea',
                        iconUrl: '/eth.svg',
                        usdPrice: priceData.ethereum?.usd || 0,
                        price24hChange: priceData.ethereum?.usd_24h_change || 0
                    });
                }
            }
        }

        // Include any custom assets saved from search
        try {
            const customAssets = JSON.parse(localStorage.getItem('customAssets') || '[]');
            if (Array.isArray(customAssets) && customAssets.length > 0) {
                customAssets.forEach((a) => {
                    const isNative = a.type === 'native';
                    const exists = assets.find(x => {
                        if (x.coinId && a.coinId && x.coinId === a.coinId) return true;
                        if (x.symbol === a.symbol && x.chain === a.chain) {
                            // For native assets, ignore address differences so wallet-row and custom-row collapse
                            if (isNative) return true;
                            return (x.address || '') === (a.address || '');
                        }
                        return false;
                    });
                    if (!exists) {
                        // Enrich with price data if available via CoinGecko ID
                        let usdPrice = 0;
                        let price24hChange = 0;
                        if (a.coingeckoId && priceData && priceData[a.coingeckoId]) {
                            const pd = priceData[a.coingeckoId];
                            usdPrice = typeof pd.usd === 'number' ? pd.usd : 0;
                            price24hChange = typeof pd.usd_24h_change === 'number' ? pd.usd_24h_change : 0;
                        }
                        assets.push({ ...a, usdPrice, price24hChange });
                    }
                });
            }
        } catch (_) {}

        // Note: DevvE assets are handled separately in ownedAssets, not here
        // This prevents duplicate DevvE assets with different balances
        
        return assets;
    };

    // Fetch USD prices for base and custom assets (CoinGecko) with proxy + cache
    const fetchUsdPrices = async () => {
        try {
            // Base CoinGecko IDs
            const baseIds = [
                'bitcoin',
                'ethereum',
                'solana',
                'usd-coin',
                'tether',
                'dai',
                // Add common EVM chain natives
                'binancecoin',       // BSC (BNB)
                'matic-network',     // Polygon (MATIC)
                'avalanche-2'        // Avalanche (AVAX)
            ];
            // Include CoinGecko IDs for any wallets present (especially custom chains)
            const walletCgIds = (() => {
                const set = new Set();
                try {
                    Object.entries(wallets || {}).forEach(([key, w]) => {
                        // Skip devve
                        if (key === 'devve') return;
                        // Resolve mapping
                        const mapped = getRegistryAndCgId(key);
                        if (mapped && mapped.cg) set.add(mapped.cg);
                        // Also account for normalized common names
                        const name = String(w?.chainName || w?.chainId || '').toLowerCase();
                        const altMap = {
                            bsc: 'binancecoin',
                            binance: 'binancecoin',
                            'bnb smart chain': 'binancecoin',
                            polygon: 'matic-network',
                            matic: 'matic-network',
                            avalanche: 'avalanche-2',
                            avax: 'avalanche-2'
                        };
                        if (altMap[name]) set.add(altMap[name]);
                        const sym = String(w?.symbol || '').toUpperCase();
                        const symMap = { BNB: 'binancecoin', BSC: 'binancecoin', MATIC: 'matic-network', AVAX: 'avalanche-2' };
                        if (symMap[sym]) set.add(symMap[sym]);
                    });
                } catch (_) {}
                return Array.from(set);
            })();
            // Collect custom asset CoinGecko IDs from localStorage
            let customIds = [];
            try {
                const stored = JSON.parse(localStorage.getItem('customAssets') || '[]');
                if (Array.isArray(stored)) {
                    const unique = new Set(
                        stored
                            .map(a => a && a.coingeckoId)
                            .filter(Boolean)
                    );
                    customIds = Array.from(unique);
                }
            } catch (_) {}

            // Merge and limit to prevent overly long URLs
            const allIds = Array.from(new Set([...baseIds, ...walletCgIds, ...customIds])).slice(0, 60);
            const key = `usd_prices_${allIds.join(',')}`;
            const now = Date.now();
            // In-memory cache for 3 minutes to avoid 429s
            window.__priceCache = window.__priceCache || {};
            const cached = window.__priceCache[key];
            if (cached && (now - cached.t) < 180000) {
                // Merge to preserve prior entries if any
                setPriceData(prev => ({ ...prev, ...cached.data }));
                return;
            }

            // Build request
            const params = new URLSearchParams({
                ids: allIds.join(','),
                vs_currencies: 'usd',
                include_24hr_change: 'true'
            });
            const url = `/cg/api/v3/simple/price?${params.toString()}`;
            // Small delay to avoid bursts when multiple components mount
            await new Promise(r => setTimeout(r, 120));
            const res = await fetch(url, { headers: { 'x-cg-api-key': 'CG-HtiA3StSo1i6HaNzoo2XxZmc', 'x-cg-pro-api-key': 'CG-HtiA3StSo1i6HaNzoo2XxZmc', Accept: 'application/json' } });
            if (!res.ok) throw new Error(`Price API error: ${res.status}`);
            const data = await res.json();
            window.__priceCache[key] = { t: now, data };
            // Merge into priceData so existing keys remain if subset fetched
            setPriceData(prev => ({ ...prev, ...data }));
        } catch (e) {
            console.error('Failed to fetch USD prices:', e);
        }
    };

    // --- Enhanced Asset Discovery ---
    const fetchRealBalances = async (includeTokens = false) => {
        console.log('fetchRealBalances called with wallets:', wallets, 'includeTokens:', includeTokens);
        
        if (!wallets) {
            console.log('No wallets object provided');
            return;
        }

        setBalanceLoading(true);
        console.log('Fetching real blockchain balances and assets...');

        try {
            const addressesToFetch = [];
            
            // Iterate through all wallets to support multiple wallets per chain
            Object.entries(wallets).forEach(([walletKey, wallet]) => {
                if (!wallet || !wallet.address) return;
                
                // Skip devve wallet
                if (walletKey === 'devve') return;
                
                // Determine chain type from wallet key
                let chainType = null;
                
                if (walletKey === 'btc' || walletKey.startsWith('btc_')) {
                    chainType = 'btc';
                } else if (walletKey === 'eth' || walletKey.startsWith('eth_')) {
                    chainType = 'eth';
                } else if (walletKey === 'sol' || walletKey.startsWith('sol_')) {
                    chainType = 'sol';
                } else if (wallet.customChain && wallet.rpcUrl) {
                    // Custom chain
                    console.log('Adding custom chain wallet:', wallet.chainName, wallet.address);
                    addressesToFetch.push({ 
                        chain: walletKey, 
                        address: wallet.address, 
                        rpcUrl: wallet.rpcUrl, 
                        symbol: wallet.symbol 
                    });
                    return;
                }
                
                if (chainType) {
                    console.log(`Adding ${chainType.toUpperCase()} wallet (${walletKey}):`, wallet.address);
                    addressesToFetch.push({ 
                        chain: chainType, 
                        address: wallet.address,
                        walletKey: walletKey // Pass the actual wallet key for multi-wallet support
                    });
                }
            });

            if (addressesToFetch.length > 0) {
                console.log('Fetching assets for addresses:', addressesToFetch);
                const fetchedData = await BlockchainAPI.getMultipleBalances(addressesToFetch, includeTokens);
                console.log('Real data fetched:', fetchedData);
                
                if (includeTokens) {
                    // Keep numeric balances as-is
                    setRealBalances(fetchedData);

                    // Discover Solana SPL tokens for any Sol wallets
                    const discoveredAssets = [];
                    const solWallets = Object.entries(wallets || {}).filter(([k, w]) => w && w.address && (k === 'sol' || k.startsWith('sol_')));
                    for (const [k, w] of solWallets) {
                        try {
                            const tokens = await BlockchainAPI.getSolanaTokenAccounts(w.address);
                            tokens.forEach(token => {
                                discoveredAssets.push({
                                    coinId: `sol_${token.address}`,
                                    name: token.name,
                                    symbol: token.symbol,
                                    amount: token.balance,
                                    isFungible: true,
                                    chain: 'Solana',
                                    address: token.address,
                                    type: token.type,
                                    decimals: token.decimals,
                                    icon: (token.symbol || 'SPL').charAt(0),
                                    color: '#14F195'
                                });
                            });
                        } catch (e) {
                            console.warn('Solana token discovery failed for', w.address, e?.message || e);
                        }
                    }

                    // Merge discovered assets into current list without duplicates
                    setMultichainAssets(prev => {
                        const byId = new Map((prev || []).map(a => [a.coinId, a]));
                        (discoveredAssets || []).forEach(a => { if (!byId.has(a.coinId)) byId.set(a.coinId, a); });
                        return Array.from(byId.values());
                    });
                } else {
                    // Backward compatibility - just balances
                    const balances = {};
                    Object.entries(fetchedData).forEach(([chain, data]) => {
                        // For custom chains, the data IS the balance number
                        if (chain.startsWith('custom_')) {
                            balances[chain] = typeof data === 'number' ? data : 0;
                        } else {
                            // For BTC/ETH/SOL, extract from structured data
                            balances[chain] = data.balance || (data.native?.balance) || data || 0;
                        }
                    });
                    console.log('Setting balances:', balances);
                    setRealBalances(prevBalances => ({ ...prevBalances, ...balances }));
                }
            }
        } catch (error) {
            console.error('Error fetching real balances:', error);
            setError('Failed to fetch blockchain balances');
        } finally {
            setBalanceLoading(false);
        }
    };

    // Fetch balances for custom-added assets (ERC-20 on Ethereum, SPL on Solana)
    const fetchCustomAssetBalances = async () => {
        try {
            const customAssets = JSON.parse(localStorage.getItem('customAssets') || '[]');
            console.log('fetchCustomAssetBalances: Found custom assets:', customAssets);
            if (!Array.isArray(customAssets) || customAssets.length === 0) {
                console.log('fetchCustomAssetBalances: No custom assets to fetch');
                return;
            }

            const updates = [];
            // Lazy import helpers
            const TransactionSvc = (await import('../api/transactions')).default;
            const { ethers } = await import('ethers');

            for (const asset of customAssets) {
                console.log('fetchCustomAssetBalances: Processing asset:', asset);
                console.log('Asset details - type:', asset.type, 'coinId:', asset.coinId, 'address:', asset.address);
                const coinIdParts = (asset.coinId || '').split('_');
                const chainPrefix = (coinIdParts[0] || asset.chain || '').toLowerCase();

                // Native assets (e.g., BNB on BSC, MATIC on Polygon) - use same canonical RPCs as AssetInformation
                if (asset.type === 'native') {
                    try {
                        let sourceWalletKey = null;
                        let sourceWallet = null;

                        // Direct match by chain prefix (e.g., eth, btc, sol) if such a wallet exists
                        if (wallets && wallets[chainPrefix]?.address) {
                            sourceWalletKey = chainPrefix;
                            sourceWallet = wallets[chainPrefix];
                        }

                        // For EVM custom chains like BSC/Polygon added via Settings, match by chainId
                        if (!sourceWalletKey) {
                            const chainIdMap = {
                                'bsc': 56,
                                'bnb': 56,
                                'polygon': 137,
                                'matic': 137,
                                'base': 8453,
                                'arbitrum': 42161,
                                'optimism': 10,
                                'avalanche': 43114,
                                'avax': 43114
                            };
                            const targetChainId = chainIdMap[chainPrefix];
                            if (targetChainId && wallets) {
                                for (const [key, w] of Object.entries(wallets)) {
                                    if (w?.customChain && Number(w.chainId) === targetChainId) {
                                        sourceWalletKey = key;
                                        sourceWallet = w;
                                        break;
                                    }
                                }
                            }
                        }

                        if (!sourceWalletKey || !sourceWallet) {
                            console.warn('fetchCustomAssetBalances: No source wallet found for native asset on chain:', chainPrefix);
                        } else {
                            // Prefer centralized BalanceService (Moralis for EVM, RPC for SOL, APIs for BTC)
                            let nativeAmount = 0;
                            try {
                                const standardEvm = new Set(['eth','ethereum','bsc','bnb','polygon','matic','base','arbitrum','optimism','avalanche','avax']);
                                const lc = (chainPrefix || '').toLowerCase();
                                if (standardEvm.has(lc) || lc === 'btc' || lc === 'bitcoin' || lc === 'sol' || lc === 'solana') {
                                    nativeAmount = await BalanceService.getNativeBalance(lc, sourceWallet.address);
                                } else {
                                    const meta = getChainById(chainPrefix);
                                    const canonicalRpc = meta?.rpc || sourceWallet.rpcUrl || null;
                                    if (canonicalRpc) {
                                        nativeAmount = await BlockchainAPI.getCustomChainBalance(
                                            sourceWallet.address,
                                            canonicalRpc,
                                            asset.symbol || chainPrefix.toUpperCase()
                                        );
                                    } else {
                                        nativeAmount = typeof realBalances[sourceWalletKey] === 'number' ? realBalances[sourceWalletKey] : 0;
                                    }
                                }
                            } catch (inner) {
                                console.warn('Native asset balance fetch failed, using cached realBalances:', inner?.message || inner);
                                nativeAmount = typeof realBalances[sourceWalletKey] === 'number' ? realBalances[sourceWalletKey] : 0;
                            }

                            console.log('fetchCustomAssetBalances: Mapping native asset', asset.symbol, 'to wallet', sourceWalletKey, 'amount:', nativeAmount);
                            // Include symbol/chain so we can also update the wallet-row asset (custom chain native row)
                            updates.push({ 
                                coinId: asset.coinId, 
                                amount: nativeAmount, 
                                decimals: asset.decimals,
                                symbol: asset.symbol,
                                chain: asset.chain
                            });
                        }
                    } catch (e) {
                        console.warn('Native asset balance mapping failed for', asset.symbol, e?.message || e);
                    }
                }
                
                // ERC-20 tokens (handles all EVM chains: Ethereum, BSC, Polygon, Base, Arbitrum, Optimism, Avalanche, and custom chains)
                if ((asset.type === 'ERC-20' || asset.type === 'erc-20') && asset.address) {
                    try {
                        // Determine which wallet and chain to use
                        let walletAddress = null;
                        let chainId = null;
                        let customRpc = asset.rpcUrl;
                        
                        // Map chain prefix to numeric chain ID
                        const chainIdMap = {
                            'eth': 1,
                            'ethereum': 1,
                            'bsc': 56,
                            'bnb': 56,
                            'polygon': 137,
                            'matic': 137,
                            'base': 8453,
                            'arbitrum': 42161,
                            'optimism': 10,
                            'avalanche': 43114,
                            'avax': 43114,
                        };
                        
                        // Handle custom chains (coinId format: custom_CHAINID_address)
                        if (chainPrefix === 'custom' && coinIdParts.length > 1) {
                            chainId = parseInt(coinIdParts[1]);
                            console.log('fetchCustomAssetBalances: Custom chain detected, chainId:', chainId);
                            
                            // Find wallet for this custom chain
                            for (const [key, wallet] of Object.entries(wallets || {})) {
                                if (wallet?.customChain && wallet?.chainId === chainId) {
                                    walletAddress = wallet.address;
                                    customRpc = customRpc || wallet.rpcUrl;
                                    console.log('fetchCustomAssetBalances: Found custom chain wallet:', key, walletAddress);
                                    break;
                                }
                            }
                        } else {
                            // Standard chain
                            chainId = chainIdMap[chainPrefix];
                            
                            if (!chainId) {
                                console.warn('fetchCustomAssetBalances: Unknown chain prefix:', chainPrefix);
                                continue;
                            }
                            
                            // Determine which wallet to use for this chain
                            // Priority: active wallet of same chain > first wallet of that chain > first wallet with same address format
                            if (activeWallet && activeWalletKey && typeof activeWalletKey === 'string') {
                                const activeChainPrefix = activeWalletKey.split('_')[0];
                                if (activeChainPrefix === chainPrefix) {
                                    walletAddress = activeWallet.address;
                                    console.log('fetchCustomAssetBalances: Using active wallet:', activeWalletKey, walletAddress);
                                }
                            }
                            
                            // Fallback to first wallet of this chain
                            if (!walletAddress && wallets?.[chainPrefix]?.address) {
                                walletAddress = wallets[chainPrefix].address;
                                console.log('fetchCustomAssetBalances: Using first wallet for chain:', chainPrefix, walletAddress);
                            }

                            // Final fallback: for standard chains represented as custom EVM chains, match by chainId
                            if (!walletAddress && wallets && chainId) {
                                for (const [key, w] of Object.entries(wallets)) {
                                    if (w?.customChain && Number(w.chainId) === chainId) {
                                        walletAddress = w.address;
                                        customRpc = customRpc || w.rpcUrl;
                                        console.log('fetchCustomAssetBalances: Using custom EVM wallet for chainId', chainId, 'key:', key, 'address:', walletAddress);
                                        break;
                                    }
                                }
                            }
                        }
                        
                        if (!walletAddress) {
                            console.warn('fetchCustomAssetBalances: No wallet found for chain:', chainPrefix);
                            continue;
                        }
                        
                        console.log('fetchCustomAssetBalances: Fetching ERC-20 balance for:', asset.symbol);
                        console.log('  Chain ID:', chainId, '| Wallet:', walletAddress, '| Contract:', asset.address);

                        const standardEvm = new Set(['eth','ethereum','bsc','bnb','polygon','matic','base','arbitrum','optimism','avalanche','avax']);
                        let amountNum = 0;
                        let decs = asset.decimals || 18;
                        if (standardEvm.has((chainPrefix || '').toLowerCase())) {
                            amountNum = await BalanceService.getERC20TokenBalance(chainPrefix, asset.address, walletAddress);
                        } else {
                            // Fallback to RPC-based service for custom EVM chains
                            const result = await EVMProviderService.getERC20Balance(
                                chainId,
                                asset.address,
                                walletAddress,
                                decs,
                                customRpc
                            );
                            amountNum = result.balance;
                            decs = result.decimals;
                        }

                        console.log('fetchCustomAssetBalances: Balance fetched:', amountNum, asset.symbol);
                        updates.push({ 
                            coinId: asset.coinId, 
                            amount: amountNum, 
                            decimals: decs 
                        });
                    } catch (e) {
                        console.warn('ERC-20 balance fetch failed for', asset.symbol, e?.message || e);
                    }
                }
                
                // SPL on Solana - use active wallet if it's a Solana wallet, otherwise use first sol wallet
                if ((asset.type === 'SPL' || asset.type === 'spl') && asset.coinId && asset.coinId.startsWith('sol_') && asset.address) {
                    try {
                        // Determine which Solana wallet to use
                        let solanaWalletAddress = null;
                        
                        // If active wallet is a Solana wallet, use it
                        if (activeWallet && activeWalletKey && typeof activeWalletKey === 'string' && activeWalletKey.startsWith('sol')) {
                            solanaWalletAddress = activeWallet.address;
                            console.log('Using active Solana wallet:', activeWalletKey, solanaWalletAddress);
                        } else {
                            // Fallback to first sol wallet
                            solanaWalletAddress = wallets?.sol?.address;
                            console.log('Using first Solana wallet:', solanaWalletAddress);
                        }
                        
                        if (!solanaWalletAddress) {
                            console.warn('No Solana wallet found for SPL token');
                            continue;
                        }
                        
                        console.log('fetchCustomAssetBalances: Fetching SPL token balance for:', asset.symbol, 'Wallet:', solanaWalletAddress, 'Mint:', asset.address);
                        const amt = await BlockchainAPI.getSPLTokenBalance(solanaWalletAddress, asset.address);
                        console.log('fetchCustomAssetBalances: SPL balance fetched:', amt, 'for', asset.symbol);
                        updates.push({ coinId: asset.coinId, amount: amt });
                    } catch (e) {
                        console.warn('SPL balance fetch failed for', asset.symbol, e?.message || e);
                    }
                }
            }

            if (updates.length > 0) {
                console.log('fetchCustomAssetBalances: Applying updates:', updates);
                setMultichainAssets(prev => {
                    const updated = prev.map(a => {
                        const u = updates.find(x => 
                            x.coinId === a.coinId || 
                            (x.symbol && x.chain && a.symbol === x.symbol && a.chain === x.chain)
                        );
                        if (u) {
                            console.log('fetchCustomAssetBalances: Updating asset', a.symbol, 'from', a.amount, 'to', u.amount);
                            return { ...a, amount: u.amount, decimals: u.decimals ?? a.decimals };
                        }
                        return a;
                    });
                    console.log('fetchCustomAssetBalances: Updated multichain assets:', updated);
                    return updated;
                });
                // Persist decimals back to localStorage to avoid repeated calls
                try {
                    const current = JSON.parse(localStorage.getItem('customAssets') || '[]');
                    const next = current.map(a => {
                        const u = updates.find(x => x.coinId === a.coinId);
                        return u ? { ...a, amount: u.amount, decimals: u.decimals ?? a.decimals } : a;
                    });
                    localStorage.setItem('customAssets', JSON.stringify(next));
                    console.log('fetchCustomAssetBalances: Updated localStorage customAssets');
                } catch (_) {}
            } else {
                console.log('fetchCustomAssetBalances: No updates to apply');
            }
        } catch (e) {
            console.warn('fetchCustomAssetBalances failed:', e?.message || e);
        }
    };
    
    

    // --- Data Fetching ---
    const fetchWalletData = async () => {
        console.log('fetchWalletData started - accessToken:', accessToken ? 'Present' : 'Not present', 'walletAddress:', walletAddress || 'Not present');
        setLoadingMessage('Fetching balances...');
        setError(null);
        try {
            // 1. Fetch DevvE Balance via adapter if authenticated
            if (accessToken && walletAddress) {
                const devve = getAdapter({ id: 'devve', type: 'DEVVE' }, { accessToken, walletAddress, coinId: TEST_COIN_ID });
                const numericBalance = await devve.getNativeBalance();
                setBalance(numericBalance);

                // 2. Update DevvE owned assets with current balance
                const primaryAsset = { 
                    coinId: TEST_COIN_ID, 
                    name: 'DevvE Test Token',
                    symbol: 'DVT',
                    amount: numericBalance,
                    balance: numericBalance,
                    isFungible: true,
                    chain: 'DevvE',
                    address: walletAddress,
                    icon: 'D',
                    color: '#7b5cff',
                    iconUrl: '/devve.svg',
                    usdPrice: priceData.devve?.usd || 0,
                    price24hChange: priceData.devve?.usd_24h_change || 0
                };
                setOwnedAssets([primaryAsset]);
            }

            // 3. Update multichain assets
            const assets = getMultichainAssets();
            setMultichainAssets(assets); 

        } catch (err) {
            console.error('Error in fetchWalletData:', err);
            setError(`Failed to fetch wallet data: ${err.message}. Check proxy and API key.`);
            setBalance(null);
            setOwnedAssets([]);
        } finally {
            console.log('fetchWalletData finally block - clearing loading message');
            setLoadingMessage(null);
        }
    };

    // Click outside handler for network switcher
    useEffect(() => {
        const handleClickOutside = (event) => {
            // Close network switcher when clicking outside
            if (showNetworkSwitcher && !event.target.closest('.network-switcher')) {
                setShowNetworkSwitcher(false);
            }
        };
        
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [showNetworkSwitcher]);

    // Update displayed wallet when active wallet changes
    useEffect(() => {
        console.log('useEffect triggered - activeWallet changed:', activeWallet, 'activeWalletKey:', activeWalletKey, 'view:', view);
        
        if (activeWallet && activeWalletKey) {
            console.log('Active wallet changed:', activeWalletKey, activeWallet);
            
            // If we're in receive view, force update the receive state
            if (view === 'receive') {
                console.log('In receive view - forcing update');
                setSelectedReceiveAddress(null); // This will force recalculation of target address
                
                // Force update the selected chain to match active wallet
                let chainKey;
                if (typeof activeWalletKey === 'string') {
                    chainKey = activeWalletKey.replace(/_.+$/, ''); // Extract base chain (e.g., 'btc' from 'btc_1')
                } else if (typeof activeWalletKey === 'object' && activeWalletKey.address) {
                    // Find chain by address
                    for (const [key, wallet] of Object.entries(wallets || {})) {
                        if (wallet.address === activeWalletKey.address) {
                            chainKey = key.replace(/_.+$/, '');
                            break;
                        }
                    }
                }
                
                if (chainKey) {
                    console.log('Setting selectedChainReceive to:', chainKey);
                    setSelectedChainReceive(chainKey);
                }
            }
            
            // Optionally trigger balance refresh for active wallet
            if (activeWallet.address) {
                fetchRealBalances();
            }
        }
    }, [activeWallet, activeWalletKey]);

    useEffect(() => {
        console.log('WalletDashboard useEffect triggered');
        console.log('- accessToken:', accessToken ? 'Present' : 'Not present');
        console.log('- walletAddress:', walletAddress || 'Not present');
        console.log('- wallets:', wallets);
        
        // Set initial loading message
        setLoadingMessage('Loading wallet data...');
        
        // Load custom chains
        const chains = loadCustomChains();
        setCustomChains(chains);
        
        // Always fetch multichain assets when wallets change
        if (wallets) {
            console.log('Generating multichain assets...');
            console.log('Wallets structure:', JSON.stringify(wallets, null, 2));
            const assets = getMultichainAssets();
            console.log('Generated assets:', assets);
            setMultichainAssets(assets);
            
            // Fetch real balances and discover tokens for current chain
            if (wallets && wallets.address) {
                console.log('Triggering real balance and token discovery for current wallet...');
                fetchRealBalances(true);
            } else {
                console.log('No wallet address found in wallets object');
            }
        } else {
            console.log('No wallets object provided');
        }

        // Fetch USD prices once on load and when wallets change
        fetchUsdPrices();
        
        // Fetch DevvE data if authenticated
        if (accessToken && walletAddress) {
            console.log('Fetching DevvE wallet data...');
            fetchWalletData();
        } else {
            // Clear loading if no DevvE authentication
            console.log('No DevvE authentication - clearing loading message');
            setLoadingMessage(null);
        }
        // Kick off custom token balance fetch for any added assets
        fetchCustomAssetBalances();
    }, [accessToken, walletAddress, wallets, assetsVersion]);

    // Update assets when real balances change
    useEffect(() => {
        if (wallets) {
            const assets = getMultichainAssets();
            setMultichainAssets(assets);
            // Refresh custom asset balances when base assets change
            fetchCustomAssetBalances();
        }
    }, [realBalances, balance, priceData, assetsVersion]);


    const handleRefresh = () => {
        console.log('Refreshing all wallet data including custom chains...');
        
        // Refresh DevvE data
        if (accessToken && walletAddress) {
            fetchWalletData();
        }
        
        // Refresh real blockchain balances including custom chains and token discovery
        fetchRealBalances(true);
    };

    const handleWalletsUpdated = () => {
        console.log('WalletDashboard: Wallets updated, notifying parent...');
        // Notify parent component (App.jsx) to reload wallets from storage
        if (onWalletsUpdated) {
            onWalletsUpdated();
        }
    };

    const estimateTransactionFee = async (asset, toAddress, amount) => {
        if (!toAddress || !amount || isNaN(amount) || amount <= 0) {
            setEstimatedFee(null);
            return;
        }

        setFeeLoading(true);
        try {
            // Get the correct wallet address for the asset
            let fromAddress;
            
            if (asset.symbol === 'BTC') {
                const btcWallet = activeWalletKey === 'btc' ? activeWallet : wallets.btc;
                fromAddress = btcWallet?.address || wallets.address;
            } else if (asset.symbol === 'ETH' || asset.type === 'ERC-20') {
                const ethWallet = activeWalletKey === 'eth' ? activeWallet : wallets.eth;
                fromAddress = ethWallet?.address || wallets.address;
            } else {
                fromAddress = wallets.address;
            }
            
            let feeData;

            if (asset.symbol === 'BTC') {
                feeData = await TransactionService.estimateBitcoinFee(fromAddress, toAddress, parseFloat(amount));
            } else if (asset.symbol === 'ETH') {
                feeData = await TransactionService.estimateEthereumFee(fromAddress, toAddress, parseFloat(amount));
            } else if (asset.type === 'ERC-20') {
                // ERC-20 token fee estimation
                // Use chain RPC for custom chains when available
                const customRpc = asset.customChain ? (asset.rpcUrl || (() => {
                    try {
                        const m = String(asset.coinId || '').match(/^custom_(\d+)/);
                        if (!m) return null;
                        const cid = Number(m[1]);
                        for (const w of Object.values(wallets || {})) {
                            if (w && w.customChain && Number(w.chainId) === cid) return w.rpcUrl || null;
                        }
                        return null;
                    } catch (_) { return null; }
                })()) : null;

                feeData = await TransactionService.estimateERC20Fee(
                    fromAddress,
                    toAddress,
                    asset.address,
                    parseFloat(amount),
                    asset.decimals,
                    customRpc || undefined
                );
            }

            setEstimatedFee(feeData);
        } catch (error) {
            console.error('Fee estimation failed:', error);
            setError(`Failed to estimate ${asset.symbol} transaction fee`);
        } finally {
            setFeeLoading(false);
        }
    };

    const executeTransaction = async (asset) => {
        // Enhanced validation
        if (!recipientAddress || recipientAddress.trim() === '') {
            setError('Recipient address is required');
            return;
        }
        
        if (!transferAmount || isNaN(transferAmount) || transferAmount <= 0) {
            setError('Please enter a valid amount greater than 0');
            return;
        }
        
        // Address validation based on asset type
        if (asset.symbol === 'BTC') {
            // Basic Bitcoin address validation (simplified)
            if (!recipientAddress.match(/^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/) && 
                !recipientAddress.match(/^bc1[a-z0-9]{39,59}$/)) {
                setError('Invalid Bitcoin address format');
                return;
            }
        } else if (asset.symbol === 'ETH' || asset.type === 'ERC-20') {
            // Ethereum address validation
            if (!recipientAddress.match(/^0x[a-fA-F0-9]{40}$/)) {
                setError('Invalid Ethereum address format');
                return;
            }
        }

        setIsTransactionLoading(true);
        setError(null);

        try {
            // Enhanced wallet and credentials validation
            let fromAddress, privateKey;
            
            if (asset.symbol === 'BTC') {
                const btcWallet = activeWalletKey === 'btc' ? activeWallet : wallets.btc;
                if (!btcWallet) {
                    throw new Error('Bitcoin wallet not found. Please ensure wallet is properly loaded.');
                }
                fromAddress = btcWallet.address;
                privateKey = btcWallet.privateKey;
                
                if (!fromAddress || !privateKey) {
                    throw new Error('Bitcoin wallet credentials incomplete');
                }
            } else if (asset.symbol === 'ETH' || asset.type === 'ERC-20') {
                const ethWallet = activeWalletKey === 'eth' ? activeWallet : wallets.eth;
                if (!ethWallet) {
                    throw new Error('Ethereum wallet not found. Please ensure wallet is properly loaded.');
                }
                fromAddress = ethWallet.address;
                privateKey = ethWallet.privateKey;
                
                if (!fromAddress || !privateKey) {
                    throw new Error('Ethereum wallet credentials incomplete');
                }
            } else if (asset.customChain) {
                // Handle custom chain transactions
                const customWallet = wallets[asset.coinId];
                if (!customWallet) {
                    throw new Error(`Custom chain wallet not found: ${asset.name}`);
                }
                fromAddress = customWallet.address;
                privateKey = customWallet.privateKey;
                
                if (!fromAddress || !privateKey) {
                    throw new Error(`Custom chain wallet credentials incomplete: ${asset.name}`);
                }
            } else {
                throw new Error(`Unsupported asset type: ${asset.symbol}`);
            }
            
            // Validate private key format
            if (!privateKey.match(/^[a-fA-F0-9]{64}$/)) {
                throw new Error('Invalid private key format');
            }
            
            const amount = parseFloat(transferAmount);
            console.log(`Initiating ${asset.symbol} transfer:`, { fromAddress, toAddress: recipientAddress, amount });
            
            let result;
            if (asset.symbol === 'BTC') {
                result = await TransactionService.sendBitcoin({
                    privateKey,
                    fromAddress,
                    toAddress: recipientAddress,
                    amount
                });
            } else if (asset.symbol === 'ETH') {
                result = await TransactionService.sendEthereum({
                    privateKey,
                    fromAddress,
                    toAddress: recipientAddress,
                    amount
                });
            } else if (asset.type === 'ERC-20' || asset.tokenAddress) {
                // ERC-20 token transfer - Fixed parameter order
                result = await TransactionService.sendERC20Token({
                    privateKey,
                    fromAddress,
                    toAddress: recipientAddress,
                    tokenAddress: asset.address || asset.tokenAddress,
                    amount,
                    tokenDecimals: asset.decimals || 18
                });
            } else if (asset.customChain) {
                // Custom chain transaction (EVM compatible)
                result = await TransactionService.sendCustomChain({
                    privateKey,
                    fromAddress,
                    toAddress: recipientAddress,
                    amount,
                    rpcUrl: asset.rpcUrl,
                    chainId: asset.chainId
                });
            }

            if (result && result.success) {
                const txUrl = asset.symbol === 'BTC' 
                    ? `https://blockstream.info/tx/${result.txId}`
                    : `https://etherscan.io/tx/${result.txId}`;
                    
                alert(`✅ Transaction Successful!\n\nTransaction ID: ${result.txId}\nFee: ${result.fee} ${asset.symbol === 'BTC' ? 'BTC' : 'ETH'}\nAmount: ${result.amount} ${asset.symbol}\n\nView on explorer: ${txUrl}`);
                
                // Reset form and refresh balances
                setRecipientAddress('');
                setTransferAmount('');
                setEstimatedFee(null);
                cancelTransaction();
                
                // Refresh balances after a delay to allow network propagation
                setTimeout(() => {
                    console.log('Refreshing balances after successful transaction...');
                    fetchRealBalances();
                }, 5000);
            } else {
                throw new Error(result?.message || 'Transaction failed with unknown error');
            }
        } catch (error) {
            console.error('Transaction failed:', error);
            setError(`Transaction failed: ${error.message}`);
        } finally {
            setIsTransactionLoading(false);
        }
    };

    // Helper function to get all available assets for transfer
    const getAllTransferableAssets = () => {
        console.log('Getting all transferable assets...');
        console.log('ownedAssets:', ownedAssets);
        console.log('multichainAssets:', multichainAssets);
        console.log('wallets prop:', wallets);
        
        const allAssets = [];
        
        // Always include DevvE assets if available
        if (ownedAssets && ownedAssets.length > 0) {
            console.log('Adding DevvE assets:', ownedAssets.length);
            allAssets.push(...ownedAssets);
        }
        
        // Always include multichain assets if available
        if (multichainAssets && multichainAssets.length > 0) {
            console.log('Adding multichain assets:', multichainAssets.length);
            allAssets.push(...multichainAssets);
        } else {
            // If multichainAssets is empty but wallets exist, generate them manually
            console.log('Multichain assets empty, checking wallets directly...');
            if (wallets) {
                // Generate BTC asset if wallet exists
                if (wallets.btc && wallets.btc.address) {
                    console.log('Adding BTC wallet manually');
                    allAssets.push({
                        coinId: 'btc',
                        name: 'Bitcoin',
                        symbol: 'BTC',
                        amount: realBalances.btc || 0,
                        isFungible: true,
                        chain: 'Bitcoin',
                        address: wallets.btc.address,
                        icon: '₿',
                        color: '#f7931a',
                        iconUrl: '/btc.svg'
                    });
                }
                
                // Generate ETH asset if wallet exists
                if (wallets.eth && wallets.eth.address) {
                    console.log('Adding ETH wallet manually');
                    allAssets.push({
                        coinId: 'eth',
                        name: 'Ethereum',
                        symbol: 'ETH',
                        amount: realBalances.eth || 0,
                        isFungible: true,
                        chain: 'Ethereum',
                        address: wallets.eth.address,
                        icon: 'Ξ',
                        color: '#627eea',
                        iconUrl: '/eth.svg'
                    });
                }
                
                // Generate custom chain assets if they exist
                Object.entries(wallets).forEach(([walletKey, wallet]) => {
                    if (wallet.customChain && wallet.address) {
                        console.log('Adding custom chain wallet manually:', walletKey);
                        allAssets.push({
                            coinId: walletKey,
                            name: wallet.chainName || wallet.symbol,
                            symbol: wallet.symbol,
                            amount: realBalances[walletKey] || 0,
                            isFungible: true,
                            chain: wallet.chainName,
                            address: wallet.address,
                            icon: wallet.symbol?.charAt(0) || 'C',
                            color: '#10b981',
                            iconUrl: wallet.iconUrl,
                            customChain: true,
                            chainId: wallet.chainId,
                            rpcUrl: wallet.rpcUrl,
                            blockExplorerUrl: wallet.blockExplorerUrl
                        });
                    }
                });
            }
        }
        
        console.log('Total transferable assets:', allAssets.length, allAssets);
        return allAssets;
    };

    // Helper: filter assets to only those belonging to the active wallet/chain
    const getActiveTransferableAssets = () => {
        const assets = getAllTransferableAssets();
        // Determine currently selected chain from activeWalletKey
        const selectedChainKey = typeof activeWalletKey === 'string'
            ? activeWalletKey.split('_')[0]
            : (activeWalletKey && (activeWalletKey.chain || activeWalletKey.id)) || null;

        if (!selectedChainKey) return assets;

        return assets.filter(asset => {
            const key = selectedChainKey;
            const coinId = String(asset.coinId || '').toLowerCase();
            const chainRaw = String(asset.chain || '').toLowerCase();
            if (key === 'devve') return chainRaw === 'devve' || coinId === String(TEST_COIN_ID);
            if (key === 'btc') return asset.symbol === 'BTC' || coinId === 'btc';
            if (key === 'eth') return asset.symbol === 'ETH' || coinId === 'eth' || asset.type === 'ERC-20';
            if (key === 'sol') return asset.symbol === 'SOL' || coinId.startsWith('sol') || asset.type === 'SPL';
            if (key.startsWith('custom')) return !!asset.customChain;
            return coinId === key || chainRaw.includes(key);
        });
    };

   
    
    const handleTransferFromModal = async (asset, transferData) => {
        console.log('Handling transfer from modal:', {
            asset: asset,
            transferData: transferData,
            assetSymbol: asset?.symbol,
            assetCoinId: asset?.coinId,
            recipient: transferData?.recipient,
            amount: transferData?.amount,
            isCustomChain: asset?.customChain,
            rpcUrl: asset?.rpcUrl
        });
        
        setAssetToTransfer(asset);
        setRecipientAddress(transferData.recipient);
        setTransferAmount(transferData.amount.toString());
        
        try {
            // Execute the transfer based on asset type
            console.log('Executing transfer for asset type:', asset.symbol, 'Custom chain:', asset.customChain);
            const txResult = await executeTransfer(asset, transferData.recipient, transferData.amount);
            return txResult;
        } catch (error) {
            console.error('Transfer execution failed:', error);
            throw error;
        }
    };

    const handleAssetClick = (asset) => {
        try {
            console.log('Asset clicked:', asset?.symbol || asset?.name || asset?.coinId);
            setSelectedAsset(asset);
            setShowAssetInfo(true);
        } catch (e) {
            console.error('Failed to open asset info:', e);
        }
    };

    const handleBackFromAssetInfo = () => {
        setShowAssetInfo(false);
        setSelectedAsset(null);
    };
    
    const executeTransfer = async (asset, recipient, amount) => {
        setIsTransactionLoading(true);
        
        try {
            // Biometric pre-check before signing
            try {
                await requestBiometric('transaction_sign', {
                    chain: String(asset.chain || '').toLowerCase(),
                    symbol: asset.symbol,
                    type: asset.type || (asset.customChain ? 'native' : 'unknown'),
                    amount,
                    recipient
                });
            } catch (_) {
                setIsTransactionLoading(false);
                setError('Biometric verification required');
                notify({ level: 'error', title: 'Biometric Required', message: 'Transaction signing canceled or failed', meta: { symbol: asset.symbol, recipient } });
                return;
            }

            // Use adapters for all transfers
            let transferResult;

            // DevvE managed transfers
            const isDevveAsset = asset && (String(asset.chain).toLowerCase() === 'devve' || asset.symbol === 'DVT' || asset.coinId === TEST_COIN_ID);
            if (isDevveAsset) {
                if (!accessToken || !walletAddress) throw new Error('DevvE authentication required.');
                const devveAdapter = getAdapter({ id: 'devve', type: 'DEVVE' }, { accessToken, walletAddress, coinId: TEST_COIN_ID });
                transferResult = await devveAdapter.sendNative({ toAddress: recipient, amount });
                alert(`DVT transfer successful! Receipt: ${String(transferResult).substring(0, 50)}...`);
                await fetchWalletData();
                return;
            }

            // BTC
            if (asset.symbol === 'BTC' || String(asset.coinId).toLowerCase() === 'btc') {
                const btcAdapter = getAdapter('btc');
                // Choose the correct BTC wallet key: prefer active if it's a BTC key, else match by address, else fallback 'btc'
                let btcWalletKey = 'btc';
                try {
                    if (activeWalletKey && typeof activeWalletKey === 'string' && activeWalletKey.startsWith('btc')) {
                        btcWalletKey = activeWalletKey;
                    } else if (wallets) {
                        for (const [k, w] of Object.entries(wallets)) {
                            if (k.startsWith('btc') && w && w.address && (w.address === (asset.address || ''))) { btcWalletKey = k; break; }
                        }
                    }
                } catch (_) {}

          let privateKey = await getPrivateKeyForWallet(btcWalletKey);

let privateKeyBuffer;

// CASE 1: already a byte array (BEST)
if (Array.isArray(privateKey)) {
  privateKeyBuffer = Buffer.from(privateKey);
  alert('Private key as byte array detected.');
}

// CASE 2: hex string (64 chars)
else if (typeof privateKey === 'string' && /^[0-9a-fA-F]{64}$/.test(privateKey)) {
  privateKeyBuffer = Buffer.from(privateKey, 'hex');
  alert('Private key as hex string detected.');
}

// CASE 3: comma-separated numbers
else if (typeof privateKey === 'string' && privateKey.includes(',')) {
  privateKeyBuffer = Buffer.from(
    privateKey.split(',').map(n => parseInt(n.trim(), 10))
  );
}

// CASE 4: WIF
else if (typeof privateKey === 'string') {
  const ECPair = ECPairFactory(ecc);
  const keyPair = ECPair.fromWIF(privateKey, bitcoin.networks.bitcoin);

  alert(
    'BTC Key Pair Address:',
    bitcoin.payments.p2pkh({ pubkey: keyPair.publicKey }).address
  );
  return;
}

if (privateKeyBuffer.length !== 32) {
  throw new Error(`Invalid private key length: ${privateKeyBuffer.length}`);
}

const ECPair = ECPairFactory(ecc);
const keyPair = ECPair.fromPrivateKey(privateKeyBuffer);

alert(
  'BTC Key Pair Address:',
  bitcoin.payments.p2pkh({ pubkey: keyPair.publicKey }).address
);
                const fromAddress = (wallets && wallets[btcWalletKey] && wallets[btcWalletKey].address) || wallets?.btc?.address || asset.address;
                // Enforce a valid BTC private key shape or derive by address match from seed
               
                const idxParts = String(btcWalletKey).split('_');
                const accountIndex = idxParts.length > 1 && !Number.isNaN(Number(idxParts[1])) ? Number(idxParts[1]) : 0;
                transferResult = await btcAdapter.sendNative({ privateKey, fromAddress, toAddress: recipient, amount, subtractFee: true, accountIndex });
            }
            // Solana native/SPL
            else if (asset.symbol === 'SOL' || asset.type === 'SPL') {
                const solAdapter = getAdapter('sol');
                const solWalletKey = (activeWalletKey && typeof activeWalletKey === 'string' && activeWalletKey.startsWith('sol')) ? activeWalletKey : 'sol';
                const privateKey = await getPrivateKeyForWallet(solWalletKey);
                if (asset.type === 'SPL') {
                    const decimals = asset.decimals ?? 6;
                    transferResult = await solAdapter.sendToken({ privateKey, toAddress: recipient, tokenMint: asset.address, amount, decimals });
                } else {
                    transferResult = await solAdapter.sendNative({ privateKey, toAddress: recipient, amount });
                }
            }
            // EVM native/erc-20 (including custom)
            else {
                const chainRaw = String(asset.chain || '').toLowerCase();
                let evmAdapter = null;
                // Known chains via registry
                const knownIds = ['eth','ethereum','polygon','matic','bsc','bnb','base','arbitrum','optimism','avalanche','avax'];
                const key = knownIds.find(k => chainRaw.includes(k)) || 'eth';
                if (asset.customChain || asset.chainId || asset.rpcUrl) {
                    const chainIdOrKey = asset.chainId || key;
                    evmAdapter = createEvmAdapter(chainIdOrKey, asset.rpcUrl);
                } else {
                    evmAdapter = getAdapter(key);
                }
                // Resolve sender creds (fromAddress + privateKey)
                let privateKey = null;
                let fromAddress = null;

                // Prefer matching custom chain wallet by chainId
                if (asset.customChain && asset.chainId && wallets) {
                    for (const [wKey, w] of Object.entries(wallets)) {
                        if (w?.customChain && Number(w.chainId) === Number(asset.chainId)) {
                            fromAddress = w.address;
                            try { privateKey = await getPrivateKeyForWallet(wKey); } catch (_) {}
                            break;
                        }
                    }
                }

                // If active EVM wallet, use it
                if (!fromAddress && activeWallet && /^0x/i.test(activeWallet.address)) {
                    fromAddress = activeWallet.address;
                    try { privateKey = await getPrivateKeyForWallet(activeWalletKey || 'eth'); } catch (_) {}
                }

                // Final fallback to base Ethereum wallet
                if (!fromAddress && wallets?.eth?.address) {
                    fromAddress = wallets.eth.address;
                    try { privateKey = await getPrivateKeyForWallet('eth'); } catch (_) {}
                }

                if (!privateKey || !fromAddress) throw new Error('EVM wallet credentials unavailable');

                if (asset.type === 'ERC-20' || asset.type === 'erc-20') {
                    const decimals = asset.decimals ?? 18;
                    transferResult = await evmAdapter.sendToken({ privateKey, fromAddress, toAddress: recipient, tokenAddress: asset.address, amount, decimals });
                } else {
                    transferResult = await evmAdapter.sendNative({ privateKey, fromAddress, toAddress: recipient, amount });
                }
            }

            console.log('Transfer result:', transferResult);
            await fetchRealBalances();
            alert(`${asset.symbol} transfer successful! TX: ${transferResult.txHash || transferResult.hash || transferResult || 'Completed'}`);
            notify({ level: 'success', title: 'Transfer Complete', message: `${asset.symbol} sent successfully`, meta: { recipient, amount } });
        } catch (error) {
            console.error('Transfer error:', error);
            alert(`Transfer failed: ${error.message}`);
            notify({ level: 'error', title: 'Transfer Failed', message: error.message || 'Unknown error', meta: { symbol: asset?.symbol, recipient } });
        } finally {
            setIsTransactionLoading(false);
            setAssetToTransfer(null);
            setRecipientAddress('');
            setTransferAmount('');
        }
    };
    
    const handleDevveAuthRequired = () => {
        console.log('DevvE authentication required - redirecting to DevvE login');
        setShowWalletSwitcher(false);
        if (onDevveAuth) {
            onDevveAuth({ id: 'devve' });
            return;
        }
        if (onBackToChainSelection) {
            onBackToChainSelection();
        } else if (onLogout) {
            onLogout();
        }
    };
    
    const handleWalletSwitch = (walletKey, wallet) => {
        console.log('Active wallet changed:', walletKey, wallet);
        
        // Check if switching to DevvE without authentication
        if (walletKey === 'devve' && wallet.isDevvE && !wallet.authenticated && !accessToken) {
            console.log('Switching to DevvE without authentication - redirecting to auth');
            handleDevveAuthRequired();
            return;
        }
        
        // Close wallet switcher when switching
        setShowWalletSwitcher(false);
        setShowNetworkSwitcher(false); // Close network switcher when switching wallets
        
        // If we're in receive view, reset the selected address
        if (view === 'receive') {
            setSelectedReceiveAddress(null);
            // Update the selected chain to match the new active wallet
            const chainKey = typeof walletKey === 'string' ? walletKey.replace(/_.+$/, '') : 
                            (walletKey?.id || walletKey?.chain || 'btc');
            console.log('Updating receive chain to:', chainKey);
            setSelectedChainReceive(chainKey);
        }
        
        // For other wallets or authenticated DevvE, proceed normally
        if (onWalletSwitch) {
            onWalletSwitch(wallet, walletKey);
        }
    };

    const cancelTransaction = () => {
        setAssetToTransfer(null);
        setSelectedChainReceive(null);
        setSelectedReceiveAddress(null); // Reset address selection
        setRecipientAddress('');
        setTransferAmount('');
        setEstimatedFee(null);
        setIsTransactionLoading(false);
        setError(null);
        setView('assets');
        fetchWalletData();
    };
    
    const handleAssetDefined = (newCoinId) => {
        setCreationMode(null);
        setView('assets'); 
        handleRefresh(); 
    };

    const cancelCreation = () => {
        setCreationMode(null);
        setSelectedChainReceive(null);
        setView('assets');
    };


    const renderAssetList = () => {
        // Determine currently selected chain from activeWalletKey
        const selectedChainKey = typeof activeWalletKey === 'string'
            ? activeWalletKey.split('_')[0]
            : (activeWalletKey && (activeWalletKey.chain || activeWalletKey.id)) || null;

        // Filter multichain assets to only those matching selected chain
        const filteredMultichainAssets = (multichainAssets || []).filter(asset => {
            if (!selectedChainKey) return true; // No selection -> show all
            const key = selectedChainKey;
            if (key === 'btc') return asset.coinId === 'btc';
            if (key === 'eth') return asset.coinId === 'eth' || asset.type === 'ERC-20';
            if (key === 'sol') return asset.coinId === 'sol' || asset.symbol === 'SOL' || asset.type === 'SPL';
            // Custom chains: only show assets belonging to the active custom wallet
            if (key.startsWith('custom')) {
                const activeKeyStr = (typeof activeWalletKey === 'string')
                    ? activeWalletKey
                    : ((activeWalletKey && (activeWalletKey.id || activeWalletKey.chain)) || '');
                return !!asset.customChain && asset.coinId === activeKeyStr;
            }
            // Fallback: match by chain name/id
            return (asset.chain && asset.chain.toLowerCase().includes(key.toLowerCase())) || asset.coinId === key;
        });

        // Filter DevvE owned assets only when DevvE selected
        const filteredOwnedAssets = (ownedAssets || []).filter(a => {
            if (!selectedChainKey) return true;
            return selectedChainKey === 'devve';
        });

        // Resolve the correct wallet owner address for an asset card (native, ERC-20, SPL, custom chains)
        const getOwnerAddressForAsset = (asset) => {
            try {
                if (!asset) return null;

                const coinId = String(asset.coinId || '').toLowerCase();
                const parts = coinId.split('_');
                const prefix = parts[0] || '';
                const type = String(asset.type || '').toUpperCase();

                // If the active wallet is on the same chain prefix, prefer its address
                if (typeof activeWalletKey === 'string') {
                    const activePrefix = activeWalletKey.split('_')[0];
                    if (activePrefix === prefix && activeWallet?.address) {
                        return activeWallet.address;
                    }
                }

                // Custom chain wallet assets: key equals wallet key
                if (asset.customChain && wallets && wallets[asset.coinId]?.address) {
                    return wallets[asset.coinId].address;
                }

                // Map common EVM chain names to chainId for custom wallets
                const evmIdMap = { eth:1, ethereum:1, bsc:56, bnb:56, polygon:137, matic:137, base:8453, arbitrum:42161, optimism:10, avalanche:43114, avax:43114 };

                // ERC-20 tokens: owner is the wallet address on the corresponding chain
                if (type === 'ERC-20') {
                    // Prefer active wallet when chain matches
                    if (typeof activeWalletKey === 'string') {
                        const activePrefix = activeWalletKey.split('_')[0];
                        if (activePrefix === prefix && activeWallet?.address) {
                            return activeWallet.address;
                        }
                    }
                    // Direct standard chain wallet
                    if (wallets?.[prefix]?.address) return wallets[prefix].address;
                    // Fallback to matching custom EVM wallet by chainId
                    const targetId = evmIdMap[prefix];
                    if (targetId && wallets) {
                        for (const [key, w] of Object.entries(wallets)) {
                            if (w?.customChain && Number(w.chainId) === targetId && w.address) {
                                return w.address;
                            }
                        }
                    }
                }

                // Native assets: use the wallet address for that chain (standard or custom)
                if (String(asset.type || '').toLowerCase() === 'native') {
                    // Prefer active wallet when chain matches
                    if (typeof activeWalletKey === 'string') {
                        const activePrefix = activeWalletKey.split('_')[0];
                        if (activePrefix === prefix && activeWallet?.address) {
                            return activeWallet.address;
                        }
                    }
                    // Prefer exact wallet for chain
                    if (wallets?.[prefix]?.address) return wallets[prefix].address;
                    // Some native rows may carry the wallet address already
                    if (typeof asset.address === 'string' && asset.address.startsWith('0x')) return asset.address;
                    const targetId = evmIdMap[prefix];
                    if (targetId && wallets) {
                        for (const [key, w] of Object.entries(wallets)) {
                            if (w?.customChain && Number(w.chainId) === targetId && w.address) {
                                return w.address;
                            }
                        }
                    }
                }

                // SPL tokens: owner is any Solana wallet (prefer active)
                if (type === 'SPL') {
                    if (typeof activeWalletKey === 'string' && activeWalletKey.startsWith('sol')) {
                        return activeWallet?.address || null;
                    }
                    return wallets?.sol?.address || null;
                }

                // Fallback to active wallet address
                return activeWallet?.address || null;
            } catch (_) {
                return activeWallet?.address || null;
            }
        };

        return (
        <div className="space-y-4">
            {/* Enhanced Refresh Button for discovering tokens and NFTs */}
           
            {(wallets && wallets.address) && (
                <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-semibold text-white m-0">Blockchain Assets</h3>
                    <button 
                        className="secondary-button text-sm py-2 px-3 disabled:opacity-60 disabled:cursor-not-allowed" 
                        onClick={handleRefresh}
                        disabled={balanceLoading}
                    >
                        {balanceLoading ? '🔄 Refreshing...' : '🔄 Refresh'}
                    </button>
                </div>
            )}
            
            {/* DevvE Assets - Using CryptoCard */}
            <div className="space-y-3">
                {filteredOwnedAssets.length > 0 && filteredOwnedAssets.map((asset, index) => (
                    <CryptoCard
                        key={asset.coinId || asset.assetUri || index}
                        asset={{
                            ...asset,
                            name: asset.isFungible ? asset.name : 'DevvE Token',
                            symbol: asset.symbol || 'DVT',
                            icon: 'D',
                            color: '#7b5cff',
                            iconUrl: '/devve.svg'
                        }}
                        onClick={() => handleAssetClick({
                            ...asset,
                            name: asset.isFungible ? asset.name : 'DevvE Token',
                            symbol: asset.symbol || 'DVT',
                            icon: 'D',
                            color: '#7b5cff',
                            iconUrl: '/devve.svg'
                        })}
                        showSendButton={false}
                    />
                ))}
            </div>
            
            {/* BTC/ETH/Custom Chain Assets - Using CryptoCard */}
            <div className="space-y-3">
                {filteredMultichainAssets.map((asset, index) => {
                    const isLoading = balanceLoading && (asset.coinId === 'btc' || asset.coinId === 'eth' || asset.customChain);
                    
                    return (
                        <CryptoCard
                            key={asset.coinId || asset.address || index}
                            asset={asset}
                            isLoading={isLoading}
                            address={getOwnerAddressForAsset(asset)}
                            onClick={() => handleAssetClick(asset)}
                            showSendButton={false}
                        />
                    );
                })}
            </div>
            
            {filteredMultichainAssets.length === 0 && filteredOwnedAssets.length === 0 && !loadingMessage && (
                <p className="text-muted text-center py-8">No assets found in your wallet.</p>
            )}
        </div>
    );
    };
    
    const renderCreationView = () => {
        if (creationMode === 'define') {
            return (
                <NewAssetDefinition 
                    accessToken={accessToken}
                    onAssetDefined={handleAssetDefined}
                    onCancel={cancelCreation}
                />
            );
        }
        
        if (creationMode === 'mint') {
            return (
                <TransactionForm 
                    accessToken={accessToken} 
                    walletAddress={walletAddress} 
                    type={'create'}
                    assetToTransfer={null} 
                    onTransactionComplete={cancelCreation}
                    onCancel={cancelCreation}
                />
            );
        }

        return (
            <div className="p-6 rounded-2xl bg-gray-900/90 border border-white/10">
                <button className="flex items-center gap-2 text-purple-400 hover:text-purple-300 transition-colors mb-6" onClick={cancelCreation}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
                    </svg>
                    Back to Assets
                </button>
                
                <div className="text-center space-y-6">
                    <div className="space-y-2">
                        <h3 className="text-2xl font-bold text-white">Choose Creation Type</h3>
                        <p className="text-gray-400 text-sm">What kind of token operation would you like to perform?</p>
                    </div>

                    <div className="space-y-4">
                        <button 
                            onClick={() => setCreationMode('define')}
                            className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-4 px-6 rounded-lg transition-all duration-200"
                        >
                            <div className="text-left">
                                <div className="font-bold text-lg">Define New Token</div>
                                <div className="text-sm opacity-80">Create a completely new cryptocurrency</div>
                            </div>
                        </button>
                        
                        <button 
                            onClick={() => setCreationMode('mint')}
                            className="w-full bg-white/10 hover:bg-white/20 border border-white/20 hover:border-white/40 text-white font-semibold py-4 px-6 rounded-lg transition-all duration-200"
                        >
                            <div className="text-left">
                                <div className="font-bold text-lg">Mint Existing Tokens</div>
                                <div className="text-sm opacity-80">Increase supply of {TEST_COIN_ID.substring(0, 8)}...</div>
                            </div>
                        </button>
                    </div>
                </div>
            </div>
        );
    };



    const renderView = () => {
                if (view === 'transactions') {
                    const chainKey = (currentChain && (currentChain.id || currentChain.chain)) ||
                                     (activeWalletKey && (typeof activeWalletKey === 'string' ? activeWalletKey : activeWalletKey?.chain || activeWalletKey?.id)) ||
                                     'eth';

                    // Build separate BTC, EVM and SOL address lists
                    const btcAddresses = [];
                    const evmAddresses = [];
                    const solAddresses = [];
                    const pushByType = (addr) => {
                        if (!addr) return;
                        if (/^(1|3)[a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(addr) || /^bc1[a-z0-9]{39,59}$/.test(addr)) {
                            btcAddresses.push(addr);
                        } else if (/^0x[0-9a-fA-F]{40}$/.test(addr)) {
                            evmAddresses.push(addr);
                        } else if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr)) {
                            solAddresses.push(addr);
                        }
                    };
                    Object.values(wallets || {}).forEach(w => pushByType(w?.address));
                    if (activeWallet?.address) pushByType(activeWallet.address);
                    const addressesAggregated = Array.from(new Set([...btcAddresses, ...evmAddresses, ...solAddresses]));

                    // Unified fetch across both types
                    const fetchHistory = async (_ignoredChain, _addrOrArray) => {
                        // Moralis API key (optional; if not provided, EVM txs won't be fetched)
                        const moralisApiKey = (import.meta && import.meta.env && import.meta.env.VITE_MORALIS_API_KEY) || null;
                        // Build list of EVM chain configs to query across
                        const chainConfigs = [];
                        const pushChain = (cfg) => {
                            if (!cfg) return;
                            const key = `${cfg.chainId || ''}|${cfg.rpcUrl || ''}`;
                            if (!chainConfigs.find(c => `${c.chainId||''}|${c.rpcUrl||''}` === key)) {
                                chainConfigs.push(cfg);
                            }
                        };
                        // Current chain first
                        pushChain(currentChain);
                        // Include any custom chains loaded in state if available
                        if (Array.isArray(customChains)) customChains.forEach(pushChain);
                        // Enrich with core EVM chains present in wallets (ensures chainId/rpc for Moralis)
                        const coreEvm = ['eth','bsc','polygon','base','arbitrum','optimism','avalanche'];
                        coreEvm.forEach(id => {
                            if (wallets?.[id]?.address) {
                                const meta = getChainById(id);
                                if (meta && meta.chainId) {
                                    pushChain({ id, chainId: meta.chainId, rpcUrl: meta.rpc, explorerApi: undefined });
                                    console.log(`[TxHistory Setup] Added ${id} with chainId ${meta.chainId}`);
                                }
                            }
                        });
                        // Lightweight defaults if none present
                        if (chainConfigs.length === 0) {
                            pushChain({ id: 'eth', chainId: 1 });
                        }

                        const results = [];
                        console.log('=== TxHistory MULTI-CHAIN FETCH START ===');
                        console.log('BTC addresses:', btcAddresses);
                        console.log('EVM addresses:', evmAddresses);
                        console.log('SOL addresses:', solAddresses);
                        console.log('ChainConfigs:', chainConfigs.map(c => ({ id: c.id || c.chain, chainId: c.chainId, rpc: c.rpcUrl?.slice(0, 50) })));
                        console.log('Wallets available:', Object.keys(wallets || {}));
                        console.log('Moralis API Key present:', !!moralisApiKey);

                        // Fetch BTC side
                        for (const a of Array.from(new Set(btcAddresses))) {
                            try {
                                const r = await getTxHistory({ chain: 'btc', address: a });
                                console.log('[BTC]', a, '→', r?.length || 0, 'txs', r?.slice(0, 2));
                                results.push(...(r || []).map(tx => ({
                                    ...tx,
                                    chainTag: 'btc',
                                    explorerUrl: tx.explorerUrl || (Array.isArray(tx.explorers) && tx.explorers[0]?.url) || tx.url || tx.link
                                })));
                            } catch (e) {
                                console.warn('BTC history failed for', a, e);
                            }
                        }

                        // Helper to map known chainIds to Etherscan/Blockscout-style explorer API
                        const explorerApiForChainId = (id) => {
                            switch (Number(id)) {
                                case 1: return 'https://api.etherscan.io/api';
                                case 56: return 'https://api.bscscan.com/api';
                                case 137: return 'https://api.polygonscan.com/api';
                                case 8453: return 'https://api.basescan.org/api';
                                case 42161: return 'https://api.arbiscan.io/api';
                                case 10: return 'https://api-optimistic.etherscan.io/api';
                                case 43114: return 'https://api.snowtrace.io/api';
                                default: return undefined;
                            }
                        };

                        // Fetch EVM side across all configured chains (Moralis)
                        for (const cfg of chainConfigs) {
                            const evmChainIdLocal = cfg?.chainId;
                            for (const a of Array.from(new Set(evmAddresses))) {
                                try {
                                    const r = await getTxHistory({ chain: cfg?.id || cfg?.chain || 'evm', address: a, chainId: evmChainIdLocal, moralisApiKey });
                                    console.log(`[EVM chainId=${evmChainIdLocal}]`, a.slice(0, 10), '→', r?.length || 0, 'txs', r?.slice(0, 1).map(t => ({ hash: t.hash?.slice(0, 10), type: t.type, time: t.time })));
                                    results.push(...(r || []).map(tx => ({
                                        ...tx,
                                        chainTag: cfg?.id || cfg?.chain || String(evmChainIdLocal || 'EVM') ,
                                        explorerUrl: tx.explorerUrl || (Array.isArray(tx.explorers) && tx.explorers[0]?.url) || tx.url || tx.link
                                    })));
                                } catch (e) {
                                    console.warn(`[EVM chainId=${evmChainIdLocal}] history failed for ${a.slice(0, 10)}:`, e.message);
                                }
                            }
                        }

                        // Fetch Solana side
                        if (solAddresses.length > 0) {
                            const solRpc = getChainById('sol')?.rpc;
                            for (const a of Array.from(new Set(solAddresses))) {
                                try {
                                    const r = await getTxHistory({ chain: 'sol', address: a, rpcUrl: solRpc });
                                    console.log('[SOL]', a.slice(0, 10), '→', r?.length || 0, 'txs', r?.slice(0, 1).map(t => ({ hash: t.hash?.slice(0, 10), time: t.time })));
                                    results.push(...(r || []).map(tx => ({
                                        ...tx,
                                        chainTag: 'sol',
                                        explorerUrl: tx.explorerUrl || tx.url || tx.link
                                    })));
                                } catch (e) {
                                    console.warn('[SOL]', a.slice(0, 10), 'failed:', e.message);
                                }
                            }
                        }

                        console.log('=== TxHistory FINAL RESULTS ===', results.length, 'total txs');
                        console.log('By chain:', { btc: results.filter(t => t.chainTag === 'btc').length, evm: results.filter(t => t.chainTag?.includes('evm') || t.chainTag?.match(/^(eth|bsc|polygon|base|arbitrum|optimism|avalanche)/i)).length, sol: results.filter(t => t.chainTag === 'sol').length });
                        return results.sort((x, y) => (Number(y.time) || 0) - (Number(x.time) || 0));
                    };

                    return (
                        <TxHistory
                            isOpen={true}
                            onClose={() => setView('assets')}
                            chain={'multi'}
                            address={addressesAggregated[0]}
                            addresses={addressesAggregated}
                            fetchHistory={fetchHistory}
                        />
                    );
                }
        if (error) return (
            <div className="p-6 rounded-2xl bg-gray-900/90 border border-white/10">
                <div className="text-red-400 text-center py-6 space-y-2">
                    <div className="text-lg font-semibold">Error</div>
                    <div className="text-sm">{error}</div>
                </div>
            </div>
        );
        
        if (loadingMessage) return (
            <div className="p-6 rounded-2xl bg-gray-900/90 border border-white/10">
                <div className="text-white text-center py-6 space-y-4">
                    <div className="animate-spin rounded-lg h-8 w-8 border-b-2 border-purple-500 mx-auto"></div>
                    <div className="text-sm">{loadingMessage}</div>
                </div>
            </div>
        );

        if (view === 'transfer') {
            // Handle multichain transfer
            if (assetToTransfer && (assetToTransfer.symbol === 'BTC' || assetToTransfer.symbol === 'ETH')) {
                return (
                    <div className="wallet-card space-y-6">
                        <button className="secondary-button text-left" onClick={cancelTransaction}>
                            ← Back to Assets
                        </button>
                        
                        <h3 className="text-xl font-semibold" style={{color: assetToTransfer.color}}>
                            Send {assetToTransfer.symbol}
                            {assetToTransfer.customChain && (
                                <span className="block text-sm font-normal text-white/70 mt-1">
                                    on {assetToTransfer.chain}
                                </span>
                            )}
                        </h3>
                        
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-muted">Recipient Address</label>
                                <input 
                                    type="text" 
                                    placeholder={`Enter ${assetToTransfer.symbol} address`}
                                    className="input-field"
                                    value={recipientAddress}
                                    onChange={(e) => {
                                        setRecipientAddress(e.target.value);
                                        estimateTransactionFee(assetToTransfer, e.target.value, transferAmount);
                                    }}
                                    disabled={isTransactionLoading}
                                />
                            </div>
                            
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-muted">Amount</label>
                                <div className="flex items-center gap-2">
                                    <input 
                                        type="number" 
                                        placeholder="0.00"
                                        step="0.000001"
                                        min="0"
                                        max={assetToTransfer.amount}
                                        className="input-field flex-1"
                                        value={transferAmount}
                                        onChange={(e) => {
                                            setTransferAmount(e.target.value);
                                            estimateTransactionFee(assetToTransfer, recipientAddress, e.target.value);
                                        }}
                                        disabled={isTransactionLoading}
                                    />
                                    <button 
                                        onClick={() => {
                                            const maxAmount = assetToTransfer.amount || 0;
                                            setTransferAmount(maxAmount.toString());
                                            estimateTransactionFee(assetToTransfer, recipientAddress, maxAmount);
                                        }}
                                        className="secondary-button px-3 py-2 text-sm"
                                        disabled={isTransactionLoading}
                                    >
                                        Max
                                    </button>
                                    <span className="font-semibold text-sm" style={{color: assetToTransfer.color}}>{assetToTransfer.symbol}</span>
                                </div>
                                <p className="text-sm text-muted mt-2">
                                    Available: {assetToTransfer.amount?.toFixed(6) || '0.000000'} {assetToTransfer.symbol}
                                </p>
                            </div>
                            
                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-muted">Network Fee</label>
                                {feeLoading ? (
                                    <p className="text-muted text-sm">Calculating fee...</p>
                                ) : estimatedFee ? (
                                    <div className="text-muted text-sm space-y-1">
                                        {assetToTransfer.symbol === 'BTC' ? (
                                            <>
                                                <p>Slow: {estimatedFee.slow?.toFixed(6)} BTC</p>
                                                <p>Normal: {estimatedFee.normal?.toFixed(6)} BTC (recommended)</p>
                                                <p>Fast: {estimatedFee.fast?.toFixed(6)} BTC</p>
                                            </>
                                        ) : (
                                            <>
                                                <p>Gas Fee: {parseFloat(estimatedFee.fee).toFixed(6)} ETH</p>
                                                <p>Gas Price: {estimatedFee.gasPrice} Gwei</p>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-muted text-sm">
                                        Enter amount to see fee estimate
                                    </p>
                                )}
                            </div>
                            
                            {error && (
                                <div className="bg-danger/20 border border-danger/50 text-danger p-3 rounded-lg text-sm">
                                    {error}
                                </div>
                            )}
                            
                            <div className="flex gap-3 mt-6">
                                <button 
                                    className="secondary-button flex-1" 
                                    onClick={cancelTransaction}
                                    disabled={isTransactionLoading}
                                >
                                    Cancel
                                </button>
                                <button 
                                    className="primary-button flex-1 disabled:opacity-60" 
                                    style={{backgroundColor: assetToTransfer.color}}
                                    onClick={() => executeTransaction(assetToTransfer)}
                                    disabled={isTransactionLoading || !recipientAddress || !transferAmount}
                                >
                                    {isTransactionLoading ? 'Sending...' : `Send ${assetToTransfer.symbol}`}
                                </button>
                            </div>
                            
                            <div style={{marginTop: '1rem', padding: '1rem', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: '8px', border: `1px solid ${assetToTransfer.color}33`}}>
                                <p style={{margin: 0, fontSize: '0.9rem', color: '#ccc'}}>
                                    <strong>Warning:</strong> Double-check the recipient address. {assetToTransfer.symbol} transactions cannot be reversed.
                                </p>
                            </div>
                        </div>
                    </div>
                );
            }
            
            // Handle DevvE transfer (existing)
            return (
                <TransactionForm 
                    accessToken={accessToken} 
                    walletAddress={walletAddress} 
                    type={'transfer'}
                    assetToTransfer={assetToTransfer} 
                    onTransactionComplete={cancelTransaction}
                    onCancel={cancelTransaction}
                />
            );
        }
        
        if (view === 'receive') {
            return <Receive onBack={() => setView('assets')} accessToken={accessToken} walletAddress={walletAddress} />;
        }

        if (view === 'chainswitcher') {
            return (
                <div className="p-6 rounded-2xl bg-gray-900/90 border border-white/10">
                    <button className="flex items-center gap-2 text-purple-400 hover:text-purple-300 transition-colors mb-6" onClick={() => setView('assets')}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
                        </svg>
                        Back to Assets
                    </button>
                    
                    <div className="space-y-6">
                        <div className="text-center space-y-2">
                            <h3 className="text-2xl font-bold text-white">Switch Network</h3>
                            <p className="text-gray-400 text-sm">Select a blockchain network to use</p>
                        </div>

                        <div className="space-y-3">
                            {getAvailableNetworks().map((network) => (
                                <button
                                    key={network.id}
                                    onClick={() => {
                                        handleNetworkSwitch(network.id);
                                        setView('assets');
                                    }}
                                    className={`w-full flex items-center space-x-4 p-4 rounded-lg transition-all duration-200 border ${
                                        network.isActive 
                                            ? 'bg-white/20 border-white/30 shadow-lg' 
                                            : 'bg-white/5 border-white/10 hover:bg-white/10 hover:border-white/20'
                                    }`}
                                >
                                    <div 
                                        className="w-12 h-12 rounded-lg flex items-center justify-center text-white font-bold text-lg shadow-lg"
                                        style={{ backgroundColor: network.color }}
                                    >
                                        {network.icon}
                                    </div>
                                    <div className="flex-1 text-left">
                                        <div className="text-white font-semibold text-lg">{truncateText(network.name, 20)}</div>
                                        <div className="text-gray-400 text-sm">
                                            {network.symbol}
                                            {network.isCustom && network.chainId && (
                                                <span className="ml-2">• Chain ID: {network.chainId}</span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="flex items-center space-x-2">
                                        {network.isActive && (
                                            <div className="flex items-center space-x-1">
                                                <div className="w-3 h-3 bg-green-400 rounded-lg"></div>
                                                <span className="text-green-400 text-sm font-medium">Active</span>
                                            </div>
                                        )}
                                        <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7"/>
                                        </svg>
                                    </div>
                                </button>
                            ))}
                        </div>
                        
                        {getAvailableNetworks().length === 0 && (
                            <div className="text-center py-8">
                                <p className="text-gray-400">No networks available</p>
                                <p className="text-gray-500 text-sm mt-2">Create wallets or authenticate to see available networks</p>
                            </div>
                        )}
                    </div>
                </div>
            );
        }

        if (view === 'notifications') {
            return <Notifications onBack={() => setView('assets')} />;
        }

        if (view === 'settings') {
            return (
                <div className="fixed inset-0 z-50 overflow-y-auto" style={{ backgroundColor: '#0A0022' }}>
                    <WalletSettings 
                        onBack={() => setView('assets')}
                        seedPhrase={seedPhrase}
                        wallets={wallets}
                        currentChain={currentChain}
                        activeWallet={activeWallet}
                        activeWalletKey={activeWalletKey}
                        onWalletSwitch={onWalletSwitch}
                    />
                </div>
            );
        }

        return renderAssetList();
    };


    return (
        <div className="wallet-container pb-40" style={{ backgroundColor: '#0A0022' }}>
            {/* Asset Information Modal */}
            {showAssetInfo && selectedAsset && (
                <div className="fixed inset-0 z-[100]">
                    <AssetInformation 
                        asset={selectedAsset}
                        walletAddress={activeWallet?.address}
                        onBack={handleBackFromAssetInfo}
                        onSend={(payload) => {
                            try {
                                // Close asset info and open transfer modal like dashboard send
                                setShowAssetInfo(false);
                                setShowTransferModal(true);
                            } catch (e) {
                                console.error('Failed to open transfer from AssetInformation:', e);
                            }
                        }}
                        onReceive={(payload) => {
                            try {
                                // Close asset info and navigate to receive view like dashboard
                                setShowAssetInfo(false);
                                setSelectedReceiveAddress(null);
                                // Derive chain key from payload or selectedAsset
                                const chainRaw = String((payload && payload.asset && payload.asset.chain) || (selectedAsset && selectedAsset.chain) || '').toLowerCase();
                                const coinIdRaw = String((payload && payload.asset && payload.asset.coinId) || (selectedAsset && selectedAsset.coinId) || '').toLowerCase();
                                let chainKey = null;
                                // Prefer coinId when it matches known keys
                                if (['btc','eth','sol','bsc','polygon','avalanche','arbitrum','optimism','base'].includes(coinIdRaw)) {
                                    chainKey = coinIdRaw;
                                } else {
                                    // Map common chain names to keys
                                    const map = {
                                        bitcoin: 'btc',
                                        ethereum: 'eth',
                                        solana: 'sol',
                                        binance: 'bsc',
                                        'bnb smart chain': 'bsc',
                                        bsc: 'bsc',
                                        polygon: 'polygon',
                                        matic: 'polygon',
                                        avalanche: 'avalanche',
                                        avax: 'avalanche',
                                        arbitrum: 'arbitrum',
                                        optimism: 'optimism',
                                        base: 'base'
                                    };
                                    chainKey = map[chainRaw] || coinIdRaw || 'btc';
                                }
                                setSelectedChainReceive(chainKey);
                                setView('receive');
                            } catch (e) {
                                console.error('Failed to open receive from AssetInformation:', e);
                            }
                        }}
                    />
                </div>
            )}

            {/* Main wallet content - hidden when asset info is showing */}
            <div className={showAssetInfo ? 'hidden' : ''}>
                {/* Settings Icon - Top Right */}
           
            {/* Profile Card Header */}
            <div className={view !== 'assets' ? 'hidden' : ''}>
    <div className="wallet-main-card mt-0 mb-3 relative z-10">
                {/* Header with profile info and settings */}
                <div className="flex items-center justify-between mb-3 gap-3 -mt-8 -ml-10">
                    {/* Profile Info - Clickable to open dropdown */}
                    <button
                        onClick={() => setShowWalletSwitcher(!showWalletSwitcher)}
                        className="flex items-center gap-3 flex-1 hover:opacity-80 transition-all"
                    >
                        {(() => {
                            const profilePfp = getWalletPfp(activeWallet, activeWalletKey);
                            const walletName = activeWallet?.customName || (() => {
                                const data = JSON.parse(localStorage.getItem('crackerWallet') || '{}');
                                const allWallets = data.wallets || {};
                                const walletIndex = Object.keys(allWallets).filter(k => k !== 'devve').indexOf(activeWalletKey);
                                return getWalletDisplayName(activeWallet, activeWalletKey, walletIndex);
                            })();
                            return (
                                <>
                                    <img src={profilePfp.src} alt="avatar" className="w-12 h-12 rounded-full object-cover shadow-lg" />
                                    <div className="text-left flex items-center gap-2">
                                        <h3 className="text-white font-semibold text-lg mb-1">
                                            {truncateText(walletName, 18)}
                                        </h3>
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-white/60 flex-shrink-0">
                                            <path d="M19 9l-7 7-7-7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                                        </svg>
                                    </div>
                                </>
                            );
                        })()}
                    </button>
                    
                    {/* Search button */}
                    <button 
                        onClick={() => onOpenSearch && onOpenSearch()}
                        className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-all duration-200 flex-shrink-0"
                        title="Search"
                    >
                        <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-4.35-4.35M10 18a8 8 0 100-16 8 8 0 000 16z"/>
                        </svg>
                    </button>
                    {/* Logout button */}
                    <button 
                        onClick={onLogout}
                        className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-all duration-200 flex-shrink-0 -mr-8"
                        title="Logout"
                    >
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" className="text-white">
                            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    </button>

                    {/* Dropdown Menu */}
                    {showWalletSwitcher && (
                        <WalletDropdown
                            activeWalletKey={activeWalletKey}
                            onWalletSwitch={onWalletSwitch}
                            onClose={() => setShowWalletSwitcher(false)}
                            seedPhrase={seedPhrase}
                            accessToken={accessToken}
                            walletAddress={walletAddress}
                            onDevveAuthRequired={handleDevveAuthRequired}
                            onWalletsUpdated={handleWalletsUpdated}
                        />
                    )}
                </div>

                {/* Balance Display - Unified for all chains */}
                <div className=" mb-8">
                    {/* Main Balance Display */}
                    <div className="text-center">
                        {/* Unified main balance display */}
                        {(accessToken && walletAddress && currentChain?.id === 'devve') ? (
                            <>
                                <button 
                                    onClick={() => setBalanceVisible(!balanceVisible)}
                                    className="text-6xl sm:text-5xl font-bold text-white mb-2 whitespace-nowrap hover:opacity-80 transition-opacity cursor-pointer"
                                >
                                    {balanceVisible ? (
                                        (() => {
                                            const n = Number(balance);
                                            if (isNaN(n)) return '0.000';
                                            return `${n.toFixed(1)}\u00A0`;
                                        })()
                                    ) : (
                                        '••••••'
                                    )}
                                </button>
                                <p className="text-xs text-white/60">DevvE Wallet</p>
                            </>
                        ) : activeWallet && activeWalletKey ? (
                            <>
                                <button 
                                    onClick={() => setBalanceVisible(!balanceVisible)}
                                    className="text-6xl sm:text-5xl font-bold text-white mb-2 hover:opacity-80 transition-opacity cursor-pointer"
                                >
                                    {balanceVisible ? (
                                        `$${(computedPortfolioValue ?? getTotalPortfolioValue()).toFixed(2)}`
                                    ) : (
                                        '••••••'
                                    )}
                                </button>
                                {/* Native balance display below USD value */}
                                {balanceVisible && (
                                    <div className="text-white/60 text-sm mb-2">
                                        {getActiveWalletBalance()} {(() => {
                                            const keyStr = typeof activeWalletKey === 'string' ? activeWalletKey : null;
                                            const chainKey = keyStr ? keyStr.split('_')[0] : '';
                                            const symbols = {
                                                btc: 'BTC',
                                                eth: 'ETH',
                                                sol: 'SOL',
                                                bsc: 'BNB',
                                                polygon: 'MATIC',
                                                avalanche: 'AVAX',
                                                arbitrum: 'ETH',
                                                optimism: 'ETH',
                                                base: 'ETH',
                                                zksync: 'ETH',
                                                linea: 'ETH',
                                                scroll: 'ETH',
                                                blast: 'ETH',
                                                taiko: 'ETH'
                                            };
                                            return symbols[chainKey] || chainKey.toUpperCase();
                                        })()}
                                    </div>
                                )}
                                {/* Gain/Loss badges under main balance (dynamic) */}
                                {balanceVisible && (() => {
                                    const gl = getPortfolioGainLoss();
                                    if (!gl) return null;
                                    const sign = gl.isPositive ? '+' : '-';
                                    const deltaText = `${sign} $${Math.abs(gl.deltaUsd).toFixed(2)}`;
                                    const pctText = `${sign} ${Math.abs(gl.pct).toFixed(2)} %`;
                                    return (
                                        <div className="flex items-center justify-center gap-2 mb-1">
                                            <span className={`${gl.isPositive ? 'text-green-400' : 'text-red-400'} font-medium text-sm sm:text-base`}>
                                                {deltaText}
                                            </span>
                                            <span className={`px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-semibeet ${gl.isPositive ? 'bg-green-500/90' : 'bg-red-500/90'} text-black`}>
                                                {pctText}
                                            </span>
                                        </div>
                                    );
                                })()}
                            </>
                        ) : null}
                        
                      
                    </div>
                    
                  
                </div>

                {/* Action Buttons Inside Card */}
                <div className="grid grid-cols-4 gap-[80px] pt-6 border-t border-white/10">
                    <button 
                        className="flex flex-col items-center gap-2 hover:opacity-80 transition-all duration-200"
                        onClick={() => {
                            console.log('Opening transfer modal with assets:', getAllTransferableAssets());
                            setShowTransferModal(true);
                        }}
                    >
                        <div className="w-12 h-12 rounded-lg bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-white">
                                <path d="M12 19V5M5 12l7-7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </div>
                        <span className="text-xs font-medium text-white">Send</span>
                    </button>

                    <button 
                        className="flex flex-col items-center gap-2 hover:opacity-80 transition-all duration-200"
                        onClick={() => {
                            // Reset receive address selection
                            setSelectedReceiveAddress(null);
                            
                            // Determine current chain and set selectedChainReceive accordingly
                            if (currentChain && currentChain.id === 'devve') {
                                // For DevvE chain, don't set selectedChainReceive to show DevvE receive UI
                                setSelectedChainReceive(null);
                            } else if (activeWallet && activeWalletKey) {
                                // Use active wallet's chain - ensure we get a string
                                console.log('Using active wallet chain for receive:', activeWalletKey, activeWallet);
                                let chainKey;
                                if (typeof activeWalletKey === 'string') {
                                    chainKey = activeWalletKey;
                                } else if (typeof activeWalletKey === 'object' && activeWalletKey) {
                                    // Find the actual wallet key from wallets object
                                    const activeWalletAddress = activeWalletKey.address;
                                    let foundKey = null;
                                    for (const [key, wallet] of Object.entries(wallets || {})) {
                                        if (wallet.address === activeWalletAddress) {
                                            foundKey = key;
                                            break;
                                        }
                                    }
                                    chainKey = foundKey || (activeWalletKey?.id || activeWalletKey?.chain || activeWalletKey?.symbol?.toLowerCase() || 'btc');
                                } else {
                                    chainKey = 'btc'; // fallback
                                }
                                setSelectedChainReceive(chainKey);
                            } else if (currentChain && (currentChain.id === 'btc' || currentChain.id === 'eth')) {
                                // Use current chain if it's BTC or ETH
                                console.log('Using current chain:', currentChain.id);
                                setSelectedChainReceive(currentChain.id);
                            } else if (wallets) {
                                // Default to first available wallet in priority order
                                if (wallets.btc && wallets.btc.address) {
                                    console.log('Defaulting to BTC wallet');
                                    setSelectedChainReceive('btc');
                                } else if (wallets.eth && wallets.eth.address) {
                                    console.log('Defaulting to ETH wallet');
                                    setSelectedChainReceive('eth');
                                } else {
                                    console.log('No valid wallets found for receive');
                                    setSelectedChainReceive('btc'); // fallback
                                }
                            }
                            setView('receive');
                        }}
                    >
                        <div className="w-12 h-12 rounded-lg bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-white">
                                <path d="M12 5v14M5 12l7 7 7-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </div>
                        <span className="text-xs font-medium text-white">Receive</span>
                    </button>

                    <button 
                        className="flex flex-col items-center gap-2 hover:opacity-80 transition-all duration-200"
                        onClick={() => {
                            // Handle buy functionality - placeholder for future implementation
                            alert('Buy functionality coming soon!');
                        }}
                    >
                        <div className="w-12 h-12 rounded-lg bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-white">
                                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </div>
                        <span className="text-xs font-medium text-white">Buy</span>
                    </button>

                    <button 
                        className="flex flex-col items-center gap-2 hover:opacity-80 transition-all duration-200"
                        onClick={() => {
                            // Handle swap functionality - placeholder for future implementation
                            alert('Swap functionality coming soon!');
                        }}
                    >
                        <div className="w-12 h-12 rounded-lg bg-white/20 backdrop-blur-sm flex items-center justify-center shadow-lg">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="text-white">
                                <path d="M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </div>
                        <span className="text-xs font-medium text-white">Swap</span>
                    </button>
                </div>
            </div>

            {/* Assets/Transactions Switcher - positioned like Assets/NFTs in reference design */}
            <div className={`-mt-[60px] mx-6 mb-4 relative z-20 ${showWalletSwitcher ? 'hidden' : ''}`}>
                
            <div className="flex rounded-lg border border-white/20 w-[180px] ml-[65px]" style={{ backgroundColor: "#2D1B69" }}>
                <button 
                    className={`flex-1 py-2 px-3 rounded-lg font-medium text-xs transition-all duration-200 ${
                        view === 'assets' 
                            ? 'bg-gradient-to-r from-indigo-500 via-purple-500 to-purple-700 text-white shadow-lg' 
                            : 'text-white/70 hover:text-white hover:bg-white/5'
                    }`}
                    onClick={() => setView('assets')}
                >
                    Coins
                </button>
                <button 
                    className={`flex-1 py-2 px-3 rounded-lg font-medium text-xs transition-all duration-200 ${
                        view === 'transactions' 
                            ? 'bg-gradient-to-r from-indigo-500 via-purple-500 to-purple-700 font-bold text-gray-900 shadow-lg' 
                            : 'text-white/70 hover:text-white hover:bg-white/5'
                    }`}
                    onClick={() => setView('transactions')}
                >
                    Txs
                </button>
            </div>
            </div>
            </div>
          

            {/* Content Area */}
            {renderView()}

            {/* Bottom Navigation Bar - Pixel Perfect Design */}
            <div className={`fixed bottom-0 left-0 right-0 z-50 ${(showWalletSwitcher || showAssetInfo || view === 'settings' || view === 'receive' || view === 'transactions') ? 'hidden' : ''}`}>
                <div className="relative w-full flex items-end justify-center ">
                    {/* Bottom nav background uses external SVG now */}
                    <div
                        className="relative px-8 py-6 flex items-center justify-between overflow-hidden rounded-3xl w-full max-w-md shadow-2xl"
                        style={{
                            backgroundImage: "url('/svgs/navbar.svg')",
                            backgroundRepeat: 'no-repeat',
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                        }}
                    >
                        {/* Left icons */}
                        <div className="flex gap-8 items-center">
                            <button
                                className={`flex flex-col items-center gap-1 text-sm transition-all duration-300 transform active:scale-95 hover:scale-105 ${
                                    view === 'assets' ? "text-white" : "text-purple-300"
                                }`}
                                onClick={() => setView('assets')}
                                
                            >
                                <span className="w-8 h-10 flex items-center justify-center transform transition-transform duration-150 active:scale-110">
                                    <img 
                                        src="/svgs/home-icon.svg" 
                                         alt="Home" 
                                        className="w-full h-full transition-all duration-300"
                                        style={{
                                            filter: view === 'assets' ? 'brightness(0) saturate(100%) invert(100%) sepia(0%) saturate(0%) hue-rotate(93deg) brightness(103%) contrast(103%)' : 'none'
                                        }}
                                    />
                                </span>
                               
                            </button>

                            <button
                                className={`flex flex-col items-center gap-1 text-sm transition-all duration-300 transform active:scale-95 hover:scale-105 ${
                                    view === 'notifications' ? "text-white" : "text-purple-300"
                                }`}
                                onClick={() => setView('notifications')}
                               
                            >
                                <span className="w-8 h-10 flex items-center justify-center transform transition-transform duration-150 active:scale-110">
                                    <img 
                                        src="/svgs/notifcation-icon.svg" 
                                        alt="Notifications" 
                                        className="w-full h-full transition-all duration-300"
                                        style={{
                                            filter: view === 'notifications' ? 'brightness(0) saturate(100%) invert(100%) sepia(0%) saturate(0%) hue-rotate(93deg) brightness(103%) contrast(103%)' : 'none'
                                        }}
                                    />
                                </span>
                                
                            </button>
                        </div>

                        {/* Right icons */}
                        <div className="flex gap-8 items-center">
                            <button
                                className={`flex flex-col items-center gap-1 text-sm transition-all duration-300 transform active:scale-95 hover:scale-105 ${
                                    view === 'transactions' ? "text-white" : "text-purple-300"
                                }`}
                                onClick={() => setView('transactions')}
                               
                            >
                                <span className="w-9 h-10 flex items-center justify-center transform transition-transform duration-150 active:scale-110">
                                      <img 
                                        src="/svgs/history-icon.svg" 
                                        alt="History" 
                                        className="w-full h-full transition-all duration-300"
                                        style={{
                                            filter: view === 'transactions' ? 'brightness(0) saturate(100%) invert(100%) sepia(0%) saturate(0%) hue-rotate(93deg) brightness(103%) contrast(103%)' : 'none'
                                        }}
                                    />
                                </span>
                                
                            </button>

                            <button
                                className={`flex flex-col items-center gap-1 text-sm transition-all duration-300 transform active:scale-95 hover:scale-105 ${
                                    view === 'settings' ? "text-white" : "text-purple-300"
                                }`}
                                onClick={() => setView('settings')}
                                
                            >
                                <span className="w-9 h-10 flex items-center justify-center transform transition-transform duration-150 active:scale-110">
                                    <img 
                                        src="/svgs/setting-icon.svg" 
                                        alt="Settings" 
                                        className="w-full h-full transition-all duration-300"
                                        style={{
                                            filter: view === 'settings' ? 'brightness(0) saturate(100%) invert(100%) sepia(0%) saturate(0%) hue-rotate(93deg) brightness(103%) contrast(103%)' : 'none'
                                        }}
                                    />
                                </span>
                                
                            </button>
                        </div>
                    </div>

                </div>
            </div>

            {/* Add bottom padding to main content to account for fixed navigation */}
            <div className="h-40"></div>

            </div> {/* End main wallet content */}

            {/* Transfer Modal */}
            <TransferModal
                isOpen={showTransferModal}
                onClose={() => setShowTransferModal(false)}
                assets={getActiveTransferableAssets()}
                onSelectAsset={handleTransferFromModal}
                isLoading={isTransferModalLoading}
                activeAddress={activeWallet?.address || null}
                defaultAsset={selectedAsset || null}
            />

        </div>
    );
}

export default WalletDashboard;