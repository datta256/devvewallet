// WalletSettings.jsx - Comprehensive wallet management and settings
import React, { useState, useEffect } from 'react';
import { WalletService } from '../utils/walletService';
import { useEncryption } from '../hooks/useEncryption';
import { notify } from '../utils/eventBridge';

import { getNetworkMode as getChainNetworkMode, setNetworkMode as setChainNetworkMode } from '../config/chainRegistry';

function WalletSettings({ 
    seedPhrase, 
    onBack, 
    activeWallet, 
    activeWalletKey, 
    onWalletSwitch 
}) {
    const [view, setView] = useState('main'); // main, security, exportKey, changePassword, changeDevvePassword, customChains, addChain, customTokens, addToken
    const [devveOldPassword, setDevveOldPassword] = useState('');
    const [devveNewPassword, setDevveNewPassword] = useState('');
    const [devveConfirmPassword, setDevveConfirmPassword] = useState('');
    const [isChangingDevvePassword, setIsChangingDevvePassword] = useState(false);
    const [autoLockSeconds, setAutoLockSeconds] = useState(() => {
        const v = parseInt(localStorage.getItem('autoLockSeconds') || '30', 10);
        return isNaN(v) ? 30 : v;
    });
    const [password, setPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [currentPassword, setCurrentPassword] = useState('');
    const [showPrivateKey, setShowPrivateKey] = useState(false);
    const [isVerifying, setIsVerifying] = useState(false);
    const [isChangingPassword, setIsChangingPassword] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    const [networkMode, setNetworkModeState] = useState(() => {
        try { return getChainNetworkMode(); } catch (_) { return 'mainnet'; }
    });
    const [biometricEnabled, setBiometricEnabled] = useState(() => {
        try {
            const ls = (typeof window !== 'undefined') ? localStorage.getItem('biometricBypass') : null;
            const ss = (typeof window !== 'undefined') ? sessionStorage.getItem('biometricBypass') : null;
            const bypass = (ls && ls.toLowerCase() === 'true') || (ss && ss.toLowerCase() === 'true') || (typeof window !== 'undefined' && window.__BIOMETRICS_BYPASS === true);
            return !bypass; // enabled when not bypassing
        } catch (_) { return true; }
    });
    
    // Custom chain states
    const [customChains, setCustomChains] = useState([]);
    const [chainForm, setChainForm] = useState({
        name: '',
        symbol: '',
        rpcUrl: '',
        chainId: '',
        blockExplorerUrl: '',
        iconUrl: ''
    });
    const [isTestingRpc, setIsTestingRpc] = useState(false);
    const [isAddingChain, setIsAddingChain] = useState(false);
    
    // Custom tokens state
    const [customTokens, setCustomTokens] = useState([]);
    const [isAddingToken, setIsAddingToken] = useState(false);
    const [tokenForm, setTokenForm] = useState({
        standard: 'ERC-20', // 'ERC-20' | 'SPL'
        chain: 'eth', // for ERC-20: eth, bsc, polygon, base, arbitrum, optimism, avalanche, custom
        customChainId: '', // for ERC-20 when chain = custom
        rpcUrl: '', // optional custom rpc
        address: '', // contract (ERC-20) or mint (SPL)
        name: '',
        symbol: '',
        decimals: ''
    });
    
    // Predefined popular chains
    const predefinedChains = [
        {
            id: 'polygon_amoy',
            name: 'Polygon Amoy Testnet',
            symbol: 'MATIC',
            rpcUrl: 'https://rpc-amoy.polygon.technology',
            chainId: 80002,
            blockExplorerUrl: 'https://amoy.polygonscan.com',
            iconUrl: 'https://cryptologos.cc/logos/polygon-matic-logo.png',
            isPredefined: true,
            description: 'Polygon Amoy testnet for development'
        }
    ];
    
    const { decryptToken, encryptToken, decryptTokenWithBiometrics, encryptTokenWithBiometrics } = useEncryption();

    // Load wallet data on component mount
    useEffect(() => {
        // We only need to handle the active wallet now
        if (activeWallet && activeWalletKey) {
            console.log('WalletSettings: Active wallet loaded:', activeWalletKey);
        }
        
        // Load custom chains from storage
        loadCustomChains();
        // Load custom tokens from storage
        loadCustomTokens();
    }, [activeWallet, activeWalletKey]);

    // Persist autolock changes
    useEffect(() => {
        try {
            localStorage.setItem('autoLockSeconds', String(autoLockSeconds));
        } catch (_) {}
        // If currently unlocked, immediately update unlock window to reflect new setting
        try {
            const pwd = sessionStorage.getItem('tempWalletPassword');
            if (pwd) {
                const seconds = Number.isFinite(autoLockSeconds) ? autoLockSeconds : 30;
                localStorage.setItem('unlockedPassword', pwd);
                localStorage.setItem('unlockUntil', String(Date.now() + (seconds === 0 ? 24*60*60*1000 : seconds * 1000)));
                console.log('WalletSettings: Updated autolock window to', seconds, 'seconds');
            }
        } catch (e) {
            console.warn('WalletSettings: Failed to update autolock window:', e?.message || e);
        }
    }, [autoLockSeconds]);

    // Reset form states when changing views
    useEffect(() => {
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setCurrentPassword('');
        setShowPrivateKey(false);
        setError('');
        setSuccess('');
        
        // Reset chain form when leaving add chain view
        if (view !== 'addChain') {
            setChainForm({
                name: '',
                symbol: '',
                rpcUrl: '',
                chainId: '',
                blockExplorerUrl: '',
                iconUrl: ''
            });
        }
    }, [view]);

    const toggleBiometrics = () => {
        try {
            const nextEnabled = !biometricEnabled;
            const bypass = !nextEnabled;
            if (typeof window !== 'undefined') {
                localStorage.setItem('biometricBypass', bypass ? 'true' : 'false');
                sessionStorage.setItem('biometricBypass', bypass ? 'true' : 'false');
                window.__BIOMETRICS_BYPASS = bypass;
            }
            setBiometricEnabled(nextEnabled);
            notify({ level: 'info', title: 'Biometrics', message: nextEnabled ? 'Biometric checks enabled' : 'Biometrics disabled for web testing' });
            setSuccess(nextEnabled ? 'Biometric checks enabled' : 'Biometrics disabled');
            setTimeout(() => setSuccess(''), 2000);
        } catch (e) {
            setError('Failed to update biometric setting');
            setTimeout(() => setError(''), 2000);
        }
    };

    // Load custom chains from localStorage
    const loadCustomChains = () => {
        try {
            const stored = localStorage.getItem('customChains');
            if (stored) {
                setCustomChains(JSON.parse(stored));
            }
        } catch (error) {
            console.error('Failed to load custom chains:', error);
        }
    };

    // Save custom chains to localStorage
    const saveCustomChains = (chains) => {
        try {
            localStorage.setItem('customChains', JSON.stringify(chains));
            setCustomChains(chains);
        } catch (error) {
            console.error('Failed to save custom chains:', error);
            setError('Failed to save custom chain');
        }
    };

    // Load custom tokens from localStorage
    const loadCustomTokens = () => {
        try {
            const stored = JSON.parse(localStorage.getItem('customAssets') || '[]');
            setCustomTokens(Array.isArray(stored) ? stored : []);
        } catch (e) {
            console.warn('Failed to load custom tokens:', e?.message || e);
            setCustomTokens([]);
        }
    };

    // Save custom tokens to localStorage
    const saveCustomTokens = (tokens) => {
        try {
            localStorage.setItem('customAssets', JSON.stringify(tokens));
            setCustomTokens(tokens);
            // Signal dashboard to refresh
            localStorage.setItem('customAssetsUpdated', String(Date.now()));
        } catch (e) {
            console.warn('Failed to save custom tokens:', e?.message || e);
            setError('Failed to save custom token');
        }
    };

    // Change Devve account password
    const changeDevvePassword = async () => {
        setError('');
        setSuccess('');
        
        // Validation
        if (!devveOldPassword || !devveNewPassword || !devveConfirmPassword) {
            setError('Please fill in all fields');
            return;
        }
        
        if (devveNewPassword !== devveConfirmPassword) {
            setError('New passwords do not match');
            return;
        }
        
        if (devveNewPassword.length < 8) {
            setError('New password must be at least 8 characters');
            return;
        }
        
        try {
            setIsChangingDevvePassword(true);
            
            // Get Devve credentials from localStorage
            const accessToken = localStorage.getItem('devveAccessToken');
            let username = localStorage.getItem('devveUsername') || activeWallet?.username;
            let email = localStorage.getItem('devveEmail') || activeWallet?.email;
            
            if (!accessToken) {
                setError('Not logged in to Devve. Please log in first.');
                return;
            }
            
            if (!username) {
                setError('Devve username not found. Please log in again.');
                return;
            }
            
            // If email is not in localStorage, try to get it from the user info API or use a placeholder
            if (!email) {
                console.warn('Email not found in localStorage, attempting to fetch from API');
                try {
                    const { apiCall } = await import('../api/devve');
                    // Try to get user info which should include email
                    const userInfo = await apiCall('/auth/user', { apikey: '8f4f6afa-372f-4488-b62e-2faf3a2b51cf' }, accessToken);
                    if (userInfo && userInfo.email) {
                        email = userInfo.email;
                        localStorage.setItem('devveEmail', email); // Store for future use
                    }
                } catch (err) {
                    console.error('Failed to fetch user info:', err);
                }
                
                // If still no email, show error
                if (!email) {
                    setError('Email not found. Please log out and log in again to update your session.');
                    return;
                }
            }
            
            // Import apiCall from devve API
            const { apiCall } = await import('../api/devve');
            
            const payload = {
                user: username,
                email: email,
                oldPass: devveOldPassword,
                newPass: devveNewPassword,
                apikey: '8f4f6afa-372f-4488-b62e-2faf3a2b51cf' // API key from config
            };
            
            // Make API call with Bearer token
            const result = await apiCall('/auth/password/update', payload, accessToken);
            
            // Check for error codes in response
            if (result.code && result.code !== 4030) {
                throw new Error(result.message || 'Failed to change password');
            }
            
            setSuccess('Devve password changed successfully!');
            setDevveOldPassword('');
            setDevveNewPassword('');
            setDevveConfirmPassword('');
            
            setTimeout(() => {
                setView('security');
                setSuccess('');
            }, 2000);
        } catch (error) {
            console.error('Failed to change Devve password:', error);
            setError(error.message || 'Failed to change Devve password. Please check your current password.');
        } finally {
            setIsChangingDevvePassword(false);
        }
    };

    // Test RPC connection
    const testRpcConnection = async (rpcUrl, chainId) => {
        setIsTestingRpc(true);
        setError('');
        
        try {
            // Basic RPC call to test connection
            const response = await fetch(rpcUrl, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    method: 'eth_chainId',
                    params: [],
                    id: 1
                })
            });
            
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            
            if (data.error) {
                throw new Error(data.error.message || 'RPC Error');
            }
            
            // Verify chain ID matches
            const returnedChainId = parseInt(data.result, 16);
            const expectedChainId = parseInt(chainId);
            
            if (returnedChainId !== expectedChainId) {
                throw new Error(`Chain ID mismatch. Expected: ${expectedChainId}, Got: ${returnedChainId}`);
            }
            
            setSuccess('RPC connection successful!');
            return true;
        } catch (error) {
            console.error('RPC test failed:', error);
            setError(`RPC test failed: ${error.message}`);
            return false;
        } finally {
            setIsTestingRpc(false);
        }
    };

    // Add custom chain
    const addCustomChain = async () => {
        const { name, symbol, rpcUrl, chainId, blockExplorerUrl, iconUrl } = chainForm;
        
        // Validation
        if (!name || !symbol || !rpcUrl || !chainId) {
            setError('Name, Symbol, RPC URL, and Chain ID are required');
            return;
        }
        
        if (!rpcUrl.startsWith('http://') && !rpcUrl.startsWith('https://')) {
            setError('RPC URL must start with http:// or https://');
            return;
        }
        
        if (isNaN(parseInt(chainId))) {
            setError('Chain ID must be a valid number');
            return;
        }
        
        // Check if chain already exists
        const exists = customChains.some(chain => 
            chain.chainId === parseInt(chainId) || 
            chain.symbol.toLowerCase() === symbol.toLowerCase()
        );
        
        if (exists) {
            setError('A chain with this ID or symbol already exists');
            return;
        }
        
        setIsAddingChain(true);
        setError('');
        
        try {
            // Test RPC connection first
            const rpcWorking = await testRpcConnection(rpcUrl, chainId);
            
            if (!rpcWorking) {
                return; // Error already set by testRpcConnection
            }
            
            // Create new chain object
            const newChain = {
                id: `custom_${Date.now()}`,
                name,
                symbol: symbol.toUpperCase(),
                rpcUrl,
                chainId: parseInt(chainId),
                blockExplorerUrl: blockExplorerUrl || '',
                iconUrl: iconUrl || '',
                isCustom: true,
                dateAdded: new Date().toISOString()
            };
            
            // Save to storage
            const updatedChains = [...customChains, newChain];
            saveCustomChains(updatedChains);
            
            // Now create a wallet for this custom chain
            try {
                // Get wallet password for wallet creation
                const storedPassword = sessionStorage.getItem('tempWalletPassword');
                if (storedPassword) {
                    await WalletService.addCustomChainWallet(newChain, storedPassword);
                    console.log('Created wallet for custom chain:', newChain.name);
                }
            } catch (walletError) {
                console.warn('Failed to create wallet for custom chain:', walletError);
                // Continue anyway - the chain is still added, user can create wallet later
            }
            
            setSuccess(`${name} chain added successfully!`);
            
            // Reset form and go back
            setTimeout(() => {
                setView('customChains');
                setSuccess('');
            }, 2000);
            
        } catch (error) {
            console.error('Failed to add custom chain:', error);
            setError('Failed to add custom chain');
        } finally {
            setIsAddingChain(false);
        }
    };

    // Quick add predefined chain
    const addPredefinedChain = async (chainData) => {
        // Check if chain already exists
        const existingChain = customChains.find(chain => 
            chain.chainId === chainData.chainId || 
            chain.symbol.toLowerCase() === chainData.symbol.toLowerCase()
        );
        
        if (existingChain) {
            setError(`${chainData.name} is already added to your wallet`);
            return;
        }
        
        setIsAddingChain(true);
        setError('');
        
        try {
            // Test RPC connection first
            const rpcWorking = await testRpcConnection(chainData.rpcUrl, chainData.chainId.toString());
            
            if (!rpcWorking) {
                return; // Error already set by testRpcConnection
            }
            
            // Create new chain object
            const newChain = {
                ...chainData,
                id: `predefined_${chainData.id}_${Date.now()}`,
                isCustom: true,
                dateAdded: new Date().toISOString()
            };
            
            // Save to storage
            const updatedChains = [...customChains, newChain];
            setCustomChains(updatedChains);
            saveCustomChains(updatedChains);
            
            // Create wallet for this custom chain
            try {
                const storedPassword = sessionStorage.getItem('tempWalletPassword');
                if (storedPassword) {
                    await WalletService.addCustomChainWallet(newChain, storedPassword);
                    console.log('Created wallet for predefined chain:', newChain.name);
                }
            } catch (walletError) {
                console.warn('Failed to create wallet for predefined chain:', walletError);
            }
            
            setSuccess(`${chainData.name} added successfully!`);
            
            // Clear success message after delay
            setTimeout(() => {
                setSuccess('');
            }, 3000);
            
        } catch (error) {
            console.error('Failed to add predefined chain:', error);
            setError(`Failed to add ${chainData.name}: ${error.message}`);
        } finally {
            setIsAddingChain(false);
        }
    };

    // Validate and fetch token metadata
    const validateAndFetchToken = async () => {
        setError('');
        setSuccess('');
        const { standard, chain, customChainId, rpcUrl, address } = tokenForm;
        if (!address) { setError('Enter a contract/mint address'); return null; }
        if (standard === 'ERC-20') {
            // Basic 0x address validation
            if (!/^0x[a-fA-F0-9]{40}$/.test(address.trim())) {
                setError('Invalid ERC-20 contract address');
                return null;
            }
            // Determine numeric chain id
            const map = { eth: 1, ethereum: 1, bsc: 56, bnb: 56, polygon: 137, matic: 137, base: 8453, arbitrum: 42161, optimism: 10, avalanche: 43114, avax: 43114 };
            const cid = chain === 'custom' ? parseInt(customChainId, 10) : map[chain];
            if (!cid || Number.isNaN(cid)) { setError('Select a network or enter Chain ID'); return null; }
            try {
                setIsAddingToken(true);
                const { default: EVMProviderService } = await import('../api/evmProvider');
                const info = await EVMProviderService.getTokenInfo(cid, address.trim(), rpcUrl || null);
                const name = tokenForm.name || info?.name || 'Token';
                const symbol = (tokenForm.symbol || info?.symbol || 'TKN').toUpperCase();
                const decimals = Number(tokenForm.decimals || info?.decimals || 18);
                setTokenForm(prev => ({ ...prev, name, symbol, decimals: String(decimals) }));
                setSuccess('Token metadata fetched');
                return { name, symbol, decimals, chainId: cid };
            } catch (e) {
                console.warn('Token metadata fetch failed, you can enter manually:', e?.message || e);
                setError('Unable to fetch token metadata. Enter details manually.');
                return null;
            } finally {
                setIsAddingToken(false);
            }
        } else {
            // SPL mint validation (base58-ish length 32-44)
            if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim())) {
                setError('Invalid SPL mint address');
                return null;
            }
            // Try to infer decimals via BalanceService owner-agnostic fetch isn't available; leave manual
            setSuccess('SPL mint looks valid');
            return { name: tokenForm.name || address.slice(0,6)+"…", symbol: (tokenForm.symbol || 'SPL').toUpperCase(), decimals: Number(tokenForm.decimals || 0) };
        }
    };

    // Add custom token to storage
    const addCustomToken = async () => {
        setError('');
        const { standard, chain, customChainId, rpcUrl, address, name, symbol, decimals } = tokenForm;
        if (!address) { setError('Enter a contract/mint address'); return; }
        let asset = null;
        if (standard === 'ERC-20') {
            const map = { eth: 1, ethereum: 1, bsc: 56, bnb: 56, polygon: 137, matic: 137, base: 8453, arbitrum: 42161, optimism: 10, avalanche: 43114, avax: 43114 };
            const cid = chain === 'custom' ? parseInt(customChainId, 10) : map[chain];
            if (!cid || Number.isNaN(cid)) { setError('Select a network or enter Chain ID'); return; }
            const chainPrefix = chain === 'custom' ? 'custom' : (chain === 'ethereum' ? 'eth' : chain);
            const coinId = chain === 'custom' ? `custom_${cid}_${address.trim()}` : `${chainPrefix}_${address.trim()}`;
            asset = {
                coinId,
                name: name || 'Token',
                symbol: (symbol || 'TKN').toUpperCase(),
                amount: 0,
                isFungible: true,
                chain: chainPrefix,
                address: address.trim(),
                type: 'ERC-20',
                rpcUrl: rpcUrl || null,
                icon: (symbol || 'T')[0].toUpperCase(),
                color: '#7b5cff',
                decimals: decimals ? Number(decimals) : undefined
            };
        } else {
            const mint = address.trim();
            const coinId = `sol_${mint}`;
            asset = {
                coinId,
                name: name || mint.slice(0,6)+"…",
                symbol: (symbol || 'SPL').toUpperCase(),
                amount: 0,
                isFungible: true,
                chain: 'sol',
                address: mint,
                type: 'SPL',
                icon: (symbol || 'S')[0].toUpperCase(),
                color: '#14F195',
                decimals: decimals ? Number(decimals) : undefined
            };
        }
        try {
            setIsAddingToken(true);
            const prev = JSON.parse(localStorage.getItem('customAssets') || '[]');
            const exists = Array.isArray(prev) && prev.find(a => a.coinId === asset.coinId);
            const next = exists ? prev.map(a => a.coinId === asset.coinId ? { ...a, ...asset } : a) : [...(Array.isArray(prev) ? prev : []), asset];
            saveCustomTokens(next);
            setSuccess('Token added to dashboard');
            // reset minimal
            setTimeout(() => {
                setView('customTokens');
                setSuccess('');
            }, 1200);
        } catch (e) {
            console.error('Failed to add custom token:', e);
            setError('Failed to add token');
        } finally {
            setIsAddingToken(false);
        }
    };

    const removeCustomToken = (coinId) => {
        try {
            const current = JSON.parse(localStorage.getItem('customAssets') || '[]');
            const next = (current || []).filter(a => a.coinId !== coinId);
            saveCustomTokens(next);
            setSuccess('Token removed');
            setTimeout(() => setSuccess(''), 1500);
        } catch (e) {
            setError('Failed to remove token');
        }
    };

    // Remove custom chain
    const removeCustomChain = (chainId) => {
        const updatedChains = customChains.filter(chain => chain.id !== chainId);
        saveCustomChains(updatedChains);
        setSuccess('Chain removed successfully!');
        setTimeout(() => setSuccess(''), 2000);
    };

    const changeWalletPassword = async () => {
        if (!currentPassword || !newPassword || !confirmPassword) {
            setError('Please fill in all password fields');
            return;
        }

        if (newPassword !== confirmPassword) {
            setError('New passwords do not match');
            return;
        }

        if (newPassword.length < 6) {
            setError('New password must be at least 6 characters long');
            return;
        }

        setIsChangingPassword(true);
        setError('');
        setSuccess('');

        try {
            // Verify current password by trying to decrypt the seed phrase
            const walletData = WalletService.loadWalletsFromStorage();
            if (!walletData || !walletData.encryptedSeedPhrase) {
                setError('No wallet data found');
                setIsChangingPassword(false);
                return;
            }

            // Test password with biometric by attempting to decrypt the seed phrase
            try {
                await decryptTokenWithBiometrics(walletData.encryptedSeedPhrase, currentPassword, 'wallet_password', { action: 'verify' });
            } catch (decryptError) {
                setError('Current password is incorrect');
                setIsChangingPassword(false);
                return;
            }

            // Re-encrypt all encrypted keys with new password
            const newEncryptedKeys = {};
            if (walletData.encryptedKeys) {
                for (const [key, encryptedKey] of Object.entries(walletData.encryptedKeys)) {
                    try {
                        // Decrypt with current password
                        const decryptedKey = await decryptTokenWithBiometrics(encryptedKey, currentPassword, 'wallet_password', { walletKey: key });
                        // Re-encrypt with new password (biometric-gated)
                        newEncryptedKeys[key] = await encryptTokenWithBiometrics(decryptedKey, newPassword, 'wallet_password', { walletKey: key });
                    } catch (error) {
                        console.error(`Failed to re-encrypt key ${key}:`, error);
                        setError(`Failed to re-encrypt wallet: ${key}`);
                        setIsChangingPassword(false);
                        return;
                    }
                }
            }

            // Re-encrypt seed phrase if it exists
            let newEncryptedSeedPhrase = walletData.encryptedSeedPhrase;
            if (walletData.encryptedSeedPhrase) {
                try {
                    const decryptedSeed = await decryptTokenWithBiometrics(walletData.encryptedSeedPhrase, currentPassword, 'wallet_password', { action: 'seed_reencrypt' });
                    newEncryptedSeedPhrase = await encryptTokenWithBiometrics(decryptedSeed, newPassword, 'wallet_password', { action: 'seed_reencrypt' });
                } catch (error) {
                    console.error('Failed to re-encrypt seed phrase:', error);
                    setError('Failed to re-encrypt seed phrase');
                    setIsChangingPassword(false);
                    return;
                }
            }

            // Save updated wallet data
            const updatedWalletData = {
                ...walletData,
                encryptedKeys: newEncryptedKeys,
                encryptedSeedPhrase: newEncryptedSeedPhrase
            };

            localStorage.setItem('crackerWallet', JSON.stringify(updatedWalletData));
            sessionStorage.setItem('tempWalletPassword', newPassword);

            setSuccess('Password changed successfully!');
            notify({ level: 'success', title: 'Password Changed', message: 'Wallet password updated and keys re-encrypted' });
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
            
            // Auto-redirect after success
            setTimeout(() => {
                setView('security');
                setSuccess('');
            }, 2000);

        } catch (error) {
            console.error('Failed to change password:', error);
            setError('Failed to change password. Please try again.');
            notify({ level: 'error', title: 'Password Change Failed', message: error.message || 'Unknown error' });
        } finally {
            setIsChangingPassword(false);
        }
    };

    const exportActiveWalletKey = async () => {
        if (!password) {
            setError('Please enter your password');
            return;
        }

        if (!activeWallet || !activeWalletKey) {
            setError('No active wallet found');
            return;
        }

        setIsVerifying(true);
        setError('');

        try {
            // Get encrypted private key for active wallet
            const walletData = WalletService.loadWalletsFromStorage();
            
            if (!walletData) {
                setError('No wallet data found');
                setIsVerifying(false);
                return;
            }

            // Verify password with biometric by attempting to decrypt the seed phrase
            if (walletData.encryptedSeedPhrase) {
                try {
                    await decryptTokenWithBiometrics(walletData.encryptedSeedPhrase, password, 'danger_action', { action: 'export_key_verify' });
                } catch (decryptError) {
                    setError('Incorrect password');
                    setIsVerifying(false);
                    return;
                }
            } else {
                // Fallback to session storage if no encrypted seed phrase
                const storedPassword = sessionStorage.getItem('tempWalletPassword');
                if (password !== storedPassword) {
                    setError('Incorrect password');
                    setIsVerifying(false);
                    return;
                }
            }
            
            // Handle case where activeWalletKey might be an object instead of string
            let walletKeyStr = null;
            if (typeof activeWalletKey === 'string') {
                walletKeyStr = activeWalletKey;
            } else if (typeof activeWalletKey === 'object' && activeWalletKey && activeWalletKey.address) {
                // Find the actual key by matching the address
                const wallets = walletData?.wallets || {};
                for (const [key, wallet] of Object.entries(wallets)) {
                    if (wallet.address === activeWalletKey.address) {
                        walletKeyStr = key;
                        break;
                    }
                }
            }
            
            console.log('WalletSettings: Looking for private key with walletKey:', walletKeyStr);
            console.log('WalletSettings: Available encrypted keys:', Object.keys(walletData?.encryptedKeys || {}));
            
            if (!walletKeyStr) {
                setError('Could not determine active wallet key');
                setIsVerifying(false);
                return;
            }
            
            const encryptedKey = walletData?.encryptedKeys?.[walletKeyStr];
            
            // Check if the wallet has a plain text private key (newer wallets)
            const wallet = walletData?.wallets?.[walletKeyStr];
            if (wallet && wallet.privateKey && !encryptedKey) {
                console.log('WalletSettings: Found plain text private key for:', walletKeyStr);
                setShowPrivateKey(wallet.privateKey);
                setPassword('');
                setIsVerifying(false);
                return;
            }
            
            if (!encryptedKey) {
                setError(`Private key not found for wallet: ${walletKeyStr}`);
                setIsVerifying(false);
                return;
            }

            // Decrypt the private key
            const decryptedKey = await decryptTokenWithBiometrics(encryptedKey, password, 'danger_action', { walletKey: walletKeyStr });
            setShowPrivateKey(decryptedKey);
            setPassword('');
            notify({ level: 'success', title: 'Private Key Revealed', message: `Key for ${walletKeyStr} decrypted` });
        } catch (error) {
            console.error('Failed to decrypt private key:', error);
            setError('Failed to decrypt private key. Please check your password.');
            notify({ level: 'error', title: 'Export Failed', message: error.message || 'Unable to decrypt key' });
        } finally {
            setIsVerifying(false);
        }
    };

    const [showSeed, setShowSeed] = useState(false);
    const [showRevealPrompt, setShowRevealPrompt] = useState(false);
    const [revealPassword, setRevealPassword] = useState('');
    const [revealLoading, setRevealLoading] = useState(false);
    const [revealError, setRevealError] = useState('');
    const [displaySeedPhrase, setDisplaySeedPhrase] = useState(null);

    if (view === 'seedPhrase') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                {/* Phone frame */}
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen  shadow-2xl overflow-hidden flex flex-col text-white">
                    {/* Header - Fixed */}
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('security')}
                                className="w-9 h-9 flex items-center justify-center rounded-lg bg-white/5 border border-white/10"
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    className="w-4 h-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">
                                Recovery Seed Phrase
                            </h1>
                        </div>
                    </div>

                    {/* Content - Scrollable */}
                    <div className="flex-1 overflow-y-auto px-6 pb-24">
                        <div className="space-y-6">
                            {/* Warning */}
                            <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4">
                                <div className="flex items-center gap-2 mb-2">
                                    <svg className="w-5 h-5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.464 0L4.35 18.5c-.77.833.192 2.5 1.732 2.5z"/>
                                    </svg>
                                    <h3 className="text-red-300 font-semibold text-sm">Important Security Warning</h3>
                                </div>
                                <p className="text-red-200 text-xs leading-relaxed">
                                    Never share your seed phrase with anyone. Anyone with access to your seed phrase can access all your wallets and funds. Store it securely offline.
                                </p>
                            </div>

                            {/* Seed Phrase Display */}
                            <div className="space-y-4">
                                <div className="text-center">
                                    <h2 className="text-lg font-semibold mb-2">Your 12-Word Recovery Phrase</h2>
                                    <p className="text-xs text-white/60 leading-relaxed">
                                        Write down these words in order and store them safely. You'll need them to recover your wallet.
                                    </p>
                                </div>

                                {(displaySeedPhrase || seedPhrase) && (
                                    <div className="bg-white/5 border border-white/10 rounded-2xl p-6">
                                        <div className="grid grid-cols-3 gap-4">
                                            {(displaySeedPhrase || seedPhrase).split(' ').map((word, index) => (
                                                <div key={index} className="h-16 bg-white/5 border border-white/10 rounded-2xl px-4 flex flex-col items-center justify-center text-center">
                                                    <div className="text-[11px] text-white/50 mb-1">{index + 1}</div>
                                                    <div className="text-sm font-semibold tracking-wide">
                                                        {showSeed ? word : '••••••••'}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                        {!showSeed && (
                                            <p className="mt-4 text-center text-xs text-white/50">Tap "Reveal recovery phrase" to view your words.</p>
                                        )}
                                        {showSeed && (
                                            <div className="mt-6 flex gap-3">
                                                <button
                                                    onClick={() => navigator.clipboard.writeText(displaySeedPhrase || seedPhrase)}
                                                    className="flex-1 h-12 rounded-xl bg-white/10 border border-white/20 font-semibold text-[13px] hover:bg-white/15 transition-colors flex items-center justify-center gap-2"
                                                >
                                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                                                    </svg>
                                                    Copy to Clipboard
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {!seedPhrase && (
                                    <div className="bg-white/5 border border-white/10 rounded-lg p-6 text-center">
                                        <p className="text-white/60">No seed phrase available</p>
                                    </div>
                                )}
                            </div>

                            {/* Security Tips */}
                            <div className="bg-blue-500/20 border border-blue-500/30 rounded-xl p-4">
                                <h3 className="text-blue-300 font-semibold text-sm mb-2">Security Best Practices</h3>
                                <ul className="text-blue-200 text-xs space-y-1">
                                    <li>• Write down your seed phrase on paper</li>
                                    <li>• Store multiple copies in different secure locations</li>
                                    <li>• Never store it digitally or take screenshots</li>
                                    <li>• Never share it with anyone</li>
                                    <li>• Verify your backup by testing wallet recovery</li>
                                </ul>
                            </div>
                        </div>
                    </div>
                    {/* Bottom sticky reveal button */}
                    <div className="absolute left-0 right-0 bottom-0 px-6 pb-6 pt-4 bg-gradient-to-t from-[#0A0726] to-transparent">
                        <button
                            onClick={() => {
                                if (showSeed) {
                                    setShowSeed(false);
                                } else {
                                    setRevealPassword('');
                                    setRevealError('');
                                    setShowRevealPrompt(true);
                                }
                            }}
                            className="w-full h-12 rounded-2xl bg-[#5C3BFF] font-semibold text-[13px] shadow-[0_10px_30px_rgba(0,0,0,0.6)] hover:bg-[#6B46FF] transition-colors"
                        >
                            {showSeed ? 'Hide recovery phrase' : 'Reveal recovery phrase'}
                        </button>
                    </div>
                    {showRevealPrompt && (
                        <div className="absolute inset-0 z-50 flex items-center justify-center">
                            <div className="absolute inset-0 bg-black/60" onClick={() => !revealLoading && setShowRevealPrompt(false)}></div>
                            <div className="relative w-[320px] rounded-2xl bg-[#0E0A29] border border-white/10 p-5 text-white shadow-2xl">
                                <h3 className="text-sm font-semibold mb-3">Enter password to reveal</h3>
                                <input
                                    type="password"
                                    value={revealPassword}
                                    onChange={(e)=>setRevealPassword(e.target.value)}
                                    placeholder="Password"
                                    className="w-full h-11 rounded-lg bg-white/5 border border-white/10 px-3 text-sm mb-2 focus:outline-none"
                                    disabled={revealLoading}
                                />
                                {revealError && <div className="text-red-400 text-xs mb-2">{revealError}</div>}
                                <div className="flex gap-2 mt-2">
                                    <button
                                        className="flex-1 h-10 rounded-lg bg-white/10 border border-white/20 text-sm hover:bg-white/15"
                                        onClick={() => setShowRevealPrompt(false)}
                                        disabled={revealLoading}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        className="flex-1 h-10 rounded-lg bg-[#5C3BFF] text-sm font-semibold hover:bg-[#6B46FF]"
                                        onClick={async () => {
                                            if (!revealPassword) { setRevealError('Password is required'); return; }
                                            setRevealLoading(true);
                                            setRevealError('');
                                            try {
                                                const stored = WalletService.loadWalletsFromStorage();
                                                if (!stored || !stored.encryptedSeedPhrase) throw new Error('No wallet found');
                                                const decrypted = await decryptTokenWithBiometrics(stored.encryptedSeedPhrase, revealPassword, 'danger_action', { action: 'seed_reveal' });
                                                if (!decrypted || decrypted.split(' ').length < 12) throw new Error('Invalid password');
                                                setDisplaySeedPhrase(decrypted);
                                                setShowSeed(true);
                                                setShowRevealPrompt(false);
                                                notify({ level: 'success', title: 'Seed Revealed', message: 'Recovery phrase decrypted' });
                                            } catch (e) {
                                                setRevealError(e.message || 'Failed to verify password');
                                                notify({ level: 'error', title: 'Seed Reveal Failed', message: e.message || 'Unable to decrypt seed' });
                                            } finally {
                                                setRevealLoading(false);
                                            }
                                        }}
                                        disabled={revealLoading}
                                    >
                                        {revealLoading ? 'Verifying…' : 'Reveal'}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (view === 'security') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                {/* Phone frame */}
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen  shadow-2xl overflow-hidden flex flex-col text-white">
                    {/* Header - Fixed */}
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('main')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    className="w-4 h-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">
                                Security &amp; Privacy
                            </h1>
                        </div>
                    </div>

                    {/* Content - Scrollable */}
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-8 text-sm">
                        {/* Protect your wallet */}
                        <section>
                            <h2 className="text-[15px] font-semibold mb-2">Protect your wallet</h2>
                            <p className="text-xs text-white/60 leading-relaxed mb-4">
                                Protect your wallet by saving your seed phrase in various places like on a
                                piece of paper, password manager and/or the cloud
                            </p>

                            <div className="flex gap-3">
                                <button className="flex-1 h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors">
                                    Backup
                                </button>
                                <button 
                                    onClick={() => setView('seedPhrase')}
                                    className="flex-1 h-12 rounded-lg bg-[#5C3BFF] font-semibold text-[13px] shadow-[0_10px_30px_rgba(0,0,0,0.6)] hover:bg-[#6B46FF] transition-colors"
                                >
                                    Reveal Seed Phrase
                                </button>
                            </div>
                        </section>

                        {/* Password */}
                        <section>
                            <h2 className="text-[15px] font-semibold mb-2">Password</h2>
                            <p className="text-xs text-white/60 leading-relaxed mb-4">
                                Choose a strong password to unlock app on your device. If you lose this
                                password, you will need your seed phrase to re-import your wallet
                            </p>
                            <div className="space-y-2">
                                <button 
                                    onClick={() => setView('changePassword')}
                                    className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                                >
                                    Change Wallet Password
                                </button>
                                <button 
                                    onClick={() => setView('changeDevvePassword')}
                                    className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                                >
                                    Change Devve Account Password
                                </button>
                            </div>
                        </section>

                        {/* Auto-lock */}
                        <section>
                            <h2 className="text-[15px] font-semibold mb-2">Auto-lock</h2>
                            <p className="text-xs text-white/60 leading-relaxed mb-4">
                                Choose the amount of time before the application automatically locks
                            </p>
                            <div className="w-full h-12 rounded-lg bg-white/5 border border-white/10 px-4 flex items-center justify-between text-[13px] font-semibold">
                                <span>
                                    {autoLockSeconds === 0 ? 'Never auto-lock' : `After ${autoLockSeconds >= 60 ? `${Math.round(autoLockSeconds/60)} minute${autoLockSeconds>=120?'s':''}` : `${autoLockSeconds} second${autoLockSeconds!==1?'s':''}`}`}
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                      className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/15"
                                      onClick={() => {
                                        // Cycle presets: 30s → 60s → 300s → 900s → Never(0)
                                        const presets = [30, 60, 300, 900, 0];
                                        const idx = presets.indexOf(autoLockSeconds);
                                        const next = presets[(idx + 1) % presets.length];
                                        setAutoLockSeconds(next);
                                      }}
                                    >
                                      Change
                                    </button>
                                </div>
                            </div>
                        </section>

                        {/* Biometrics */}
                        <section>
                            <h2 className="text-[15px] font-semibold mb-2">Biometric Authentication</h2>
                            <p className="text-xs text-white/60 leading-relaxed mb-4">
                                Require biometrics for sensitive actions (transfers, exports, password changes). Disable for web testing.
                            </p>
                            <div className="w-full h-12 rounded-lg bg-white/5 border border-white/10 px-4 flex items-center justify-between text-[13px] font-semibold">
                                <span>
                                    {biometricEnabled ? 'Enabled' : 'Disabled'}
                                </span>
                                <div className="flex items-center gap-2">
                                    <button
                                        className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/15"
                                        onClick={toggleBiometrics}
                                    >
                                        {biometricEnabled ? 'Disable' : 'Enable'}
                                    </button>
                                </div>
                            </div>
                        </section>

                                                {/* Network Mode */}
                                                <section>
                                                        <h2 className="text-[15px] font-semibold mb-2">Network Mode</h2>
                                                        <p className="text-xs text-white/60 leading-relaxed mb-4">
                                                                Switch between mainnet and testnet for BTC, ETH, and Solana. Testnet is for development; funds have no real value.
                                                        </p>
                                                        <div className="w-full h-12 rounded-lg bg-white/5 border border-white/10 px-4 flex items-center justify-between text-[13px] font-semibold">
                                                                <span>
                                                                        {networkMode === 'testnet' ? 'Testnet (Sepolia / Devnet / BTC testnet)' : 'Mainnet'}
                                                                </span>
                                                                <div className="flex items-center gap-2">
                                                                        <button
                                                                            className="px-3 py-1 rounded-md bg-white/10 hover:bg-white/15"
                                                                            onClick={() => {
                                                                                try {
                                                                                    const next = networkMode === 'testnet' ? 'mainnet' : 'testnet';
                                                                                    const applied = setChainNetworkMode(next);
                                                                                    setNetworkModeState(applied);
                                                                                    setSuccess(`Switched to ${applied} mode`);
                                                                                    setTimeout(() => setSuccess(''), 2000);
                                                                                } catch (e) {
                                                                                    setError('Failed to switch network mode');
                                                                                }
                                                                            }}
                                                                        >
                                                                            {networkMode === 'testnet' ? 'Switch to Mainnet' : 'Switch to Testnet'}
                                                                        </button>
                                                                </div>
                                                        </div>
                                                </section>

                        {/* Additional Security Options */}
                        <section>
                            <h2 className="text-[15px] font-semibold mb-4">Additional Security</h2>
                            <div className="space-y-3">
                                {/* Biometrics toggle moved to section above */}
                                <button 
                                    onClick={() => setView('exportKey')}
                                    className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                                >
                                    Export Private Keys
                                </button>
                                <button className="w-full h-12 rounded-lg bg-red-600/20 border border-red-500/30 font-semibold text-[13px] text-red-400 hover:bg-red-600/30 transition-colors">
                                    Reset Wallet
                                </button>
                            </div>
                        </section>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'exportKey') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                {/* Phone frame */}
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen shadow-2xl overflow-hidden flex flex-col text-white">
                    {/* Header - Fixed */}
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('security')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    className="w-4 h-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">
                                Export Private Key
                            </h1>
                        </div>
                    </div>

                    {/* Content - Scrollable */}
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-6">
                            <div className="space-y-4">
                    <p className="text-gray-300 text-sm">
                        Export the private key for your currently active wallet: <span className="font-medium text-purple-300">{typeof activeWalletKey === 'string' ? activeWalletKey : (activeWalletKey?.name || 'Unknown wallet')}</span>
                    </p>
                    
                    {!showPrivateKey ? (
                        <div className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-2">
                                    Enter your password to decrypt private key
                                </label>
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                    placeholder="Enter wallet password"
                                />
                            </div>
                            <button
                                onClick={exportActiveWalletKey}
                                disabled={!password || isVerifying || !activeWalletKey}
                                className="w-full py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-xl transition-colors"
                            >
                                {isVerifying ? 'Decrypting...' : 'Export Private Key'}
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            <div className="bg-yellow-500/20 border border-yellow-500/30 rounded-xl p-4">
                                <p className="text-yellow-300 text-sm font-medium mb-2">⚠️ Warning</p>
                                <p className="text-yellow-200 text-xs">
                                    Keep your private key secure. Anyone with this key can access your wallet.
                                </p>
                            </div>
                            
                            <div className="bg-black/50 rounded-lg p-3">
                                <p className="text-gray-300 text-xs font-mono break-all">
                                    {showPrivateKey}
                                </p>
                                <button
                                    onClick={() => navigator.clipboard.writeText(showPrivateKey)}
                                    className="mt-2 px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-xs rounded transition-colors"
                                >
                                    Copy to Clipboard
                                </button>
                            </div>
                            
                            <button
                                onClick={() => setShowPrivateKey(false)}
                                className="w-full py-2 bg-gray-600 hover:bg-gray-700 text-white rounded-lg transition-colors"
                            >
                                Hide Private Key
                            </button>
                        </div>
                    )}
                </div>
                
                            {error && (
                                <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4">
                                    <p className="text-red-300">{error}</p>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'changePassword') {
        return (
            <div className="p-6 space-y-6 text-white">
                {/* Drag Handle */}
                <div className="flex justify-center mb-2">
                    <div className="w-12 h-1 bg-gray-400 rounded-full"></div>
                </div>
                
                {/* Header with Back Button */}
                <div className="flex items-center space-x-4 mb-6">
                    <button 
                        onClick={() => setView('security')}
                        className="p-2 hover:bg-gray-700/50 rounded-xl transition-colors"
                    >
                        <svg className="w-6 h-6 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7"/>
                        </svg>
                    </button>
                    <h2 className="text-xl font-bold text-white">Change Password</h2>
                </div>
                
                <div className="space-y-4">
                    <p className="text-gray-300 text-sm">
                        Update the password for all your existing wallets. This will re-encrypt all your private keys.
                    </p>
                    
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Current Password
                            </label>
                            <input
                                type="password"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="Enter current password"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                New Password
                            </label>
                            <input
                                type="password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="Enter new password (min. 6 characters)"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Confirm New Password
                            </label>
                            <input
                                type="password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="Confirm new password"
                            />
                        </div>
                        
                        <button
                            onClick={changeWalletPassword}
                            disabled={!currentPassword || !newPassword || !confirmPassword || isChangingPassword}
                            className="w-full py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl transition-colors"
                        >
                            {isChangingPassword ? 'Changing Password...' : 'Change Password'}
                        </button>
                    </div>
                </div>
                
                {success && (
                    <div className="bg-green-500/20 border border-green-500/30 rounded-xl p-4">
                        <p className="text-green-300">{success}</p>
                    </div>
                )}
                
                {error && (
                    <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4">
                        <p className="text-red-300">{error}</p>
                    </div>
                )}
            </div>
        );
    }

    if (view === 'changeDevvePassword') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen shadow-2xl overflow-hidden flex flex-col text-white">
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('security')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h2 className="text-xl font-bold text-white">Change Devve Password</h2>
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-6">
                            {error && (
                                <div className="p-4 rounded-xl bg-red-500/20 border border-red-500/30 text-red-400 text-sm">
                                    {error}
                                </div>
                            )}
                            {success && (
                                <div className="p-4 rounded-xl bg-green-500/20 border border-green-500/30 text-green-400 text-sm">
                                    {success}
                                </div>
                            )}

                            <p className="text-sm text-white/60">
                                Change the password for your Devve account. This is different from your wallet unlock password.
                            </p>

                            <div className="space-y-4">
                                <div>
                                    <label className="text-sm text-white/80 mb-2 block">Current Password</label>
                                    <input
                                        type="password"
                                        value={devveOldPassword}
                                        onChange={(e) => setDevveOldPassword(e.target.value)}
                                        placeholder="Enter current password"
                                        className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white placeholder-white/40 focus:outline-none focus:border-purple-400"
                                    />
                                </div>

                                <div>
                                    <label className="text-sm text-white/80 mb-2 block">New Password</label>
                                    <input
                                        type="password"
                                        value={devveNewPassword}
                                        onChange={(e) => setDevveNewPassword(e.target.value)}
                                        placeholder="Enter new password (min 8 characters)"
                                        className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white placeholder-white/40 focus:outline-none focus:border-purple-400"
                                    />
                                </div>

                                <div>
                                    <label className="text-sm text-white/80 mb-2 block">Confirm New Password</label>
                                    <input
                                        type="password"
                                        value={devveConfirmPassword}
                                        onChange={(e) => setDevveConfirmPassword(e.target.value)}
                                        placeholder="Confirm new password"
                                        className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white placeholder-white/40 focus:outline-none focus:border-purple-400"
                                    />
                                </div>
                            </div>

                            <button
                                onClick={changeDevvePassword}
                                disabled={isChangingDevvePassword}
                                className="w-full h-12 rounded-xl bg-gradient-to-r from-purple-600 to-blue-600 font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:from-purple-700 hover:to-blue-700 transition-all"
                            >
                                {isChangingDevvePassword ? 'Changing Password...' : 'Change Devve Password'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'customChains') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                {/* Phone frame */}
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen  shadow-2xl overflow-hidden flex flex-col text-white">
                    {/* Header - Fixed */}
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('main')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    className="w-4 h-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">
                                Custom Chains
                            </h1>
                        </div>
                    </div>

                    {/* Content - Scrollable */}
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-6">
                    <div className="flex justify-between items-center">
                        <p className="text-gray-300 text-sm">
                            Manage your custom blockchain networks
                        </p>
                        <button
                            onClick={() => setView('addChain')}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-sm"
                        >
                            Add Custom RPC
                        </button>
                    </div>
                    
                    {/* Predefined Popular Chains */}
                    <div className="space-y-3">
                        <h4 className="text-white font-medium text-sm">Popular Networks</h4>
                        <div className="space-y-2">
                            {predefinedChains.map((chain) => {
                                const isAlreadyAdded = customChains.some(c => 
                                    c.chainId === chain.chainId || c.symbol.toLowerCase() === chain.symbol.toLowerCase()
                                );
                                
                                return (
                                    <div key={chain.id} className="bg-white/5 border border-white/10 rounded-xl p-4">
                                        <div className="flex justify-between items-start">
                                            <div className="flex-1">
                                                <div className="flex items-center gap-3 mb-2">
                                                    {chain.iconUrl ? (
                                                        <img src={chain.iconUrl} alt={chain.symbol} className="w-8 h-8 rounded-full" onError={(e) => e.target.style.display = 'none'} />
                                                    ) : (
                                                        <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                                                            {chain.symbol.charAt(0)}
                                                        </div>
                                                    )}
                                                    <div>
                                                        <h4 className="text-white font-semibold">{chain.name}</h4>
                                                        <p className="text-gray-400 text-sm">{chain.symbol}</p>
                                                        <p className="text-gray-500 text-xs">{chain.description}</p>
                                                    </div>
                                                </div>
                                                <div className="space-y-1 text-sm">
                                                    <p className="text-gray-400">
                                                        <span className="text-gray-500">Chain ID:</span> {chain.chainId}
                                                    </p>
                                                    <p className="text-gray-400 font-mono break-all">
                                                        <span className="text-gray-500">RPC:</span> {chain.rpcUrl}
                                                    </p>
                                                    {chain.blockExplorerUrl && (
                                                        <p className="text-gray-400">
                                                            <span className="text-gray-500">Explorer:</span> 
                                                            <a href={chain.blockExplorerUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:text-emerald-300 ml-1">
                                                                {new URL(chain.blockExplorerUrl).hostname}
                                                            </a>
                                                        </p>
                                                    )}
                                                </div>
                                            </div>
                                            <button
                                                onClick={() => addPredefinedChain(chain)}
                                                disabled={isAlreadyAdded || isAddingChain}
                                                className={`ml-4 px-4 py-2 rounded-lg font-medium text-sm transition-colors ${
                                                    isAlreadyAdded 
                                                        ? 'bg-gray-600 text-gray-400 cursor-not-allowed'
                                                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                }`}
                                            >
                                                {isAlreadyAdded ? 'Added' : isAddingChain ? 'Adding...' : 'Add Network'}
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                    
                    {/* Added Custom Chains */}
                    {customChains.length > 0 && (
                        <div className="space-y-3">
                            <h4 className="text-white font-medium text-sm">Your Custom Networks</h4>
                            <div className="space-y-3">
                            {customChains.map((chain) => (
                                <div key={chain.id} className="bg-white/5 border border-white/10 rounded-xl p-4">
                                    <div className="flex justify-between items-start">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-3 mb-2">
                                                {chain.iconUrl ? (
                                                    <img src={chain.iconUrl} alt={chain.symbol} className="w-8 h-8 rounded-full" />
                                                ) : (
                                                    <div className="w-8 h-8 bg-emerald-500 rounded-full flex items-center justify-center text-white font-bold text-sm">
                                                        {chain.symbol.charAt(0)}
                                                    </div>
                                                )}
                                                <div>
                                                    <h4 className="text-white font-semibold">{chain.name}</h4>
                                                    <p className="text-gray-400 text-sm">{chain.symbol}</p>
                                                </div>
                                            </div>
                                            <div className="space-y-1 text-sm">
                                                <p className="text-gray-400">
                                                    <span className="text-gray-500">Chain ID:</span> {chain.chainId}
                                                </p>
                                                <p className="text-gray-400 font-mono break-all">
                                                    <span className="text-gray-500">RPC:</span> {chain.rpcUrl}
                                                </p>
                                                {chain.blockExplorerUrl && (
                                                    <p className="text-gray-400">
                                                        <span className="text-gray-500">Explorer:</span> 
                                                        <a href={chain.blockExplorerUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:text-emerald-300 ml-1">
                                                            {new URL(chain.blockExplorerUrl).hostname}
                                                        </a>
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => {
                                                if (window.confirm(`Remove ${chain.name} chain?`)) {
                                                    removeCustomChain(chain.id);
                                                }
                                            }}
                                            className="ml-4 p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors"
                                        >
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/>
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                            ))}
                            </div>
                        </div>
                    )}
                    
                    {/* Empty state only shows when no custom chains are added */}
                    {customChains.length === 0 && (
                        <div className="text-center py-6 mt-4">
                            <div className="w-12 h-12 bg-gray-500/20 rounded-full flex items-center justify-center mx-auto mb-3">
                                <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/>
                                </svg>
                            </div>
                            <p className="text-gray-400 font-medium mb-1">No custom networks added yet</p>
                            <p className="text-gray-500 text-sm">Add popular networks above or create custom RPC connections</p>
                        </div>
                    )}
                </div>
                
                {success && (
                    <div className="bg-green-500/20 border border-green-500/30 rounded-xl p-4">
                        <p className="text-green-300">{success}</p>
                    </div>
                )}
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'customTokens') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen  shadow-2xl overflow-hidden flex flex-col text-white">
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('main')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">Custom Tokens</h1>
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="flex justify-between items-center mb-4">
                            <p className="text-gray-300 text-sm">Manage ERC-20 and SPL tokens you've added</p>
                            <button
                                onClick={() => setView('addToken')}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-sm"
                            >Add Token</button>
                        </div>
                        {customTokens.length === 0 && (
                            <div className="text-center py-8 text-gray-400">No custom tokens yet</div>
                        )}
                        <div className="space-y-3">
                            {customTokens.map(tok => (
                                <div key={tok.coinId} className="bg-white/5 border border-white/10 rounded-xl p-4">
                                    <div className="flex justify-between items-start">
                                        <div className="flex-1">
                                            <div className="flex items-center gap-3 mb-2">
                                                <div className="w-8 h-8 bg-white/10 rounded-full flex items-center justify-center text-white font-bold text-sm">
                                                    {(tok.symbol || '?').charAt(0)}
                                                </div>
                                                <div>
                                                    <h4 className="text-white font-semibold">{tok.name || tok.symbol || 'Token'}</h4>
                                                    <p className="text-gray-400 text-sm">{(tok.symbol || '').toUpperCase()} · {tok.type}</p>
                                                </div>
                                            </div>
                                            <div className="space-y-1 text-sm">
                                                <p className="text-gray-400"><span className="text-gray-500">Chain:</span> {tok.chain}{tok.coinId?.startsWith('custom_') && (()=>{try{const m=tok.coinId.match(/^custom_(\d+)/);return m?` (#${m[1]})`:''}catch(_){return ''}})()}</p>
                                                {tok.address && (<p className="text-gray-400 font-mono break-all"><span className="text-gray-500">Address:</span> {tok.address}</p>)}
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => { if (window.confirm('Remove this token?')) removeCustomToken(tok.coinId); }}
                                            className="ml-4 p-2 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors"
                                        >
                                            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {success && (<div className="mt-4 bg-green-500/20 border border-green-500/30 rounded-xl p-4"><p className="text-green-300">{success}</p></div>)}
                        {error && (<div className="mt-4 bg-red-500/20 border border-red-500/30 rounded-xl p-4"><p className="text-red-300">{error}</p></div>)}
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'addToken') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen bg-gradient-to-b from-[#262163] via-[#171633] to-[#050315] shadow-2xl overflow-hidden flex flex-col text-white">
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('customTokens')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">Add Custom Token</h1>
                        </div>
                    </div>
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-6">
                            <p className="text-gray-300 text-sm">Add an ERC-20 (EVM) or SPL (Solana) token by contract/mint address.</p>
                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Token Standard</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        <button onClick={() => setTokenForm(prev => ({...prev, standard: 'ERC-20'}))} className={`h-10 rounded-lg border ${tokenForm.standard==='ERC-20'?'bg-white/15 border-white/30':'bg-white/5 border-white/10'}`}>ERC-20</button>
                                        <button onClick={() => setTokenForm(prev => ({...prev, standard: 'SPL'}))} className={`h-10 rounded-lg border ${tokenForm.standard==='SPL'?'bg-white/15 border-white/30':'bg-white/5 border-white/10'}`}>SPL</button>
                                    </div>
                                </div>

                                {tokenForm.standard === 'ERC-20' && (
                                    <>
                                        <div>
                                            <label className="block text-sm font-medium text-gray-300 mb-2">Network</label>
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                {[
                                                    { key: 'eth', label: 'Ethereum' },
                                                    { key: 'bsc', label: 'BSC' },
                                                    { key: 'polygon', label: 'Polygon' },
                                                    { key: 'base', label: 'Base' },
                                                    { key: 'arbitrum', label: 'Arbitrum' },
                                                    { key: 'optimism', label: 'Optimism' },
                                                    { key: 'avalanche', label: 'Avalanche' }
                                                ].map(opt => (
                                                    <button
                                                        key={opt.key}
                                                        type="button"
                                                        onClick={() => setTokenForm(prev => ({ ...prev, chain: opt.key, customChainId: '', rpcUrl: '' }))}
                                                        className={`h-10 rounded-lg border text-sm px-3 flex items-center justify-center ${tokenForm.chain===opt.key ? 'bg-white/15 border-white/30 text-white' : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'}`}
                                                    >{opt.label}</button>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={() => setTokenForm(prev => ({ ...prev, chain: 'custom' }))}
                                                    className={`h-10 rounded-lg border text-sm px-3 flex items-center justify-center ${tokenForm.chain==='custom' ? 'bg-white/15 border-white/30 text-white' : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'}`}
                                                >Custom</button>
                                            </div>
                                        </div>
                                        {tokenForm.chain === 'custom' && (
                                            <div className="grid grid-cols-1 gap-3">
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-300 mb-2">Chain ID *</label>
                                                    <input type="number" value={tokenForm.customChainId} onChange={(e)=>setTokenForm(prev=>({...prev, customChainId: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="e.g., 8453 for Base" />
                                                </div>
                                                <div>
                                                    <label className="block text-sm font-medium text-gray-300 mb-2">RPC URL (optional)</label>
                                                    <input type="url" value={tokenForm.rpcUrl} onChange={(e)=>setTokenForm(prev=>({...prev, rpcUrl: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="https://..." />
                                                </div>
                                            </div>
                                        )}
                                        <div>
                                            <label className="block text-sm font-medium text-gray-300 mb-2">Contract Address *</label>
                                            <input type="text" value={tokenForm.address} onChange={(e)=>setTokenForm(prev=>({...prev, address: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="0x..." />
                                        </div>
                                    </>
                                )}

                                {tokenForm.standard === 'SPL' && (
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-2">Mint Address *</label>
                                        <input type="text" value={tokenForm.address} onChange={(e)=>setTokenForm(prev=>({...prev, address: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="Mint address" />
                                    </div>
                                )}

                                <div className="grid grid-cols-3 gap-3">
                                    <div className="col-span-2">
                                        <label className="block text-sm font-medium text-gray-300 mb-2">Name</label>
                                        <input type="text" value={tokenForm.name} onChange={(e)=>setTokenForm(prev=>({...prev, name: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="Token name" />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium text-gray-300 mb-2">Symbol</label>
                                        <input type="text" value={tokenForm.symbol} onChange={(e)=>setTokenForm(prev=>({...prev, symbol: e.target.value.toUpperCase()}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder="TKN" />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-2">Decimals</label>
                                    <input type="number" value={tokenForm.decimals} onChange={(e)=>setTokenForm(prev=>({...prev, decimals: e.target.value}))} className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white" placeholder={tokenForm.standard==='SPL'?'0':'18'} />
                                </div>

                                <div className="flex gap-3">
                                    <button onClick={validateAndFetchToken} disabled={isAddingToken} className="flex-1 h-12 rounded-lg bg-white/10 border border-white/20 font-semibold text-[13px] hover:bg-white/15 transition-colors">Validate</button>
                                    <button onClick={addCustomToken} disabled={isAddingToken || !tokenForm.address} className="flex-1 h-12 rounded-lg bg-emerald-600 hover:bg-emerald-700 font-semibold text-[13px] disabled:opacity-50">{isAddingToken ? 'Adding…' : 'Add Token'}</button>
                                </div>
                            </div>

                            {success && (<div className="bg-green-500/20 border border-green-500/30 rounded-xl p-4"><p className="text-green-300">{success}</p></div>)}
                            {error && (<div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4"><p className="text-red-300">{error}</p></div>)}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (view === 'addChain') {
        return (
            <div className="min-h-screen flex items-center justify-center" style={{
                backgroundImage: "url('/bg-4.png')",
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}>
                {/* Phone frame */}
                <div className="relative w-[430px] h-[932px] max-w-full max-h-screen bg-gradient-to-b from-[#262163] via-[#171633] to-[#050315] shadow-2xl overflow-hidden flex flex-col text-white">
                    {/* Header - Fixed */}
                    <div className="flex-shrink-0 px-6 pt-12 pb-4">
                        <div className="flex items-center gap-4">
                            <button 
                                onClick={() => setView('customChains')}
                                className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                            >
                                <svg
                                    viewBox="0 0 24 24"
                                    className="w-4 h-4"
                                    fill="none"
                                    stroke="currentColor"
                                    strokeWidth="2"
                                >
                                    <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                            </button>
                            <h1 className="text-lg font-semibold tracking-wide">
                                Add Custom RPC Network
                            </h1>
                        </div>
                    </div>

                    {/* Content - Scrollable */}
                    <div className="flex-1 overflow-y-auto px-6 pb-10">
                        <div className="space-y-6">
                    <p className="text-gray-300 text-sm">
                        Add a custom RPC network that's not in our popular networks list. Ensure the RPC endpoint is reliable and secure.
                    </p>
                    
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Network Name *
                            </label>
                            <input
                                type="text"
                                value={chainForm.name}
                                onChange={(e) => setChainForm(prev => ({ ...prev, name: e.target.value }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="e.g., Polygon Mainnet"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Currency Symbol *
                            </label>
                            <input
                                type="text"
                                value={chainForm.symbol}
                                onChange={(e) => setChainForm(prev => ({ ...prev, symbol: e.target.value.toUpperCase() }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="e.g., MATIC"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                RPC URL *
                            </label>
                            <input
                                type="url"
                                value={chainForm.rpcUrl}
                                onChange={(e) => setChainForm(prev => ({ ...prev, rpcUrl: e.target.value }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="https://polygon-rpc.com"
                            />
                            <button
                                onClick={() => testRpcConnection(chainForm.rpcUrl, chainForm.chainId)}
                                disabled={!chainForm.rpcUrl || !chainForm.chainId || isTestingRpc}
                                className="mt-2 px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm rounded-lg transition-colors"
                            >
                                {isTestingRpc ? 'Testing...' : 'Test Connection'}
                            </button>
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Chain ID *
                            </label>
                            <input
                                type="number"
                                value={chainForm.chainId}
                                onChange={(e) => setChainForm(prev => ({ ...prev, chainId: e.target.value }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="137"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Block Explorer URL (Optional)
                            </label>
                            <input
                                type="url"
                                value={chainForm.blockExplorerUrl}
                                onChange={(e) => setChainForm(prev => ({ ...prev, blockExplorerUrl: e.target.value }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="https://polygonscan.com"
                            />
                        </div>
                        
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">
                                Icon URL (Optional)
                            </label>
                            <input
                                type="url"
                                value={chainForm.iconUrl}
                                onChange={(e) => setChainForm(prev => ({ ...prev, iconUrl: e.target.value }))}
                                className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400"
                                placeholder="https://example.com/icon.png"
                            />
                        </div>
                        
                        <button
                            onClick={addCustomChain}
                            disabled={!chainForm.name || !chainForm.symbol || !chainForm.rpcUrl || !chainForm.chainId || isAddingChain}
                            className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl transition-colors"
                        >
                            {isAddingChain ? 'Adding Chain...' : 'Add Chain'}
                        </button>
                    </div>
                </div>
                
                            {success && (
                                <div className="bg-green-500/20 border border-green-500/30 rounded-xl p-4">
                                    <p className="text-green-300">{success}</p>
                                </div>
                            )}
                            
                            {error && (
                                <div className="bg-red-500/20 border border-red-500/30 rounded-xl p-4">
                                    <p className="text-red-300">{error}</p>
                                </div>
                            )}
                            
                            <div className="bg-yellow-500/20 border border-yellow-500/30 rounded-xl p-4">
                                <p className="text-yellow-300 text-sm font-medium mb-2">⚠️ Security Warning</p>
                                <p className="text-yellow-200 text-xs">
                                    Only add chains from trusted sources. Malicious RPC endpoints can steal your data or funds.
                                </p>
                            </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#0A0022' }}>
            {/* Phone frame */}
            <div className="relative w-[430px] h-[932px] max-w-full max-h-screen shadow-2xl overflow-hidden flex flex-col text-white" style={{ backgroundColor: '#0A0022' }}>
                {/* Header - Fixed */}
                <div className="flex-shrink-0 px-6 pt-12 pb-4">
                    <div className="flex items-center gap-4">
                        <button 
                            onClick={onBack}
                            className="w-9 h-9 flex items-center justify-center rounded-full bg-white/5 border border-white/10"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                            >
                                <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                        <h1 className="text-lg font-semibold tracking-wide">
                            Settings
                        </h1>
                    </div>
                </div>

                {/* Content - Scrollable */}
                <div className="flex-1 overflow-y-auto px-6 pb-10">
                    <div className="space-y-8 text-sm">
                    {/* Security & Privacy */}
                    <section>
                        <h2 className="text-[15px] font-semibold mb-4">Security & Privacy</h2>
                        <div className="space-y-3">
                            <button 
                                onClick={() => setView('security')}
                                className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                            >
                                Security & Keys
                            </button>
                            
                            <button 
                                onClick={() => setView('changePassword')}
                                className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                            >
                                Change Password
                            </button>
                        </div>
                    </section>

                   

                    {/* General */}
                    <section>
                        <h2 className="text-[15px] font-semibold mb-4">General</h2>
                        <div className="space-y-3">
                            <button className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors">
                                Help & Support
                            </button>
                            
                            <button className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors">
                                Feedback
                            </button>
                            
                            <button className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors">
                                Preferences
                            </button>
                        </div>
                    </section>

                    {/* Assets */}
                    <section>
                        <h2 className="text-[15px] font-semibold mb-4">Assets</h2>
                        <div className="space-y-3">
                            <button 
                                onClick={() => setView('customTokens')}
                                className="w-full h-12 rounded-lg bg-white/5 border border-white/10 font-semibold text-[13px] hover:bg-white/10 transition-colors"
                            >
                                Custom Tokens
                            </button>
                        </div>
                    </section>

                  
                    </div>
                </div>
            </div>
        </div>
    );
}

// Component to display private keys
function PrivateKeyDisplay({ walletKey, wallet, encryptedKey, password }) {
    const [privateKey, setPrivateKey] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [showKey, setShowKey] = useState(false);
    const { decryptToken } = useEncryption();
    
    useEffect(() => {
        const decryptKey = async () => {
            try {
                const decrypted = await decryptToken(encryptedKey, password);
                setPrivateKey(decrypted);
            } catch (error) {
                console.error('Failed to decrypt private key:', error);
            } finally {
                setIsLoading(false);
            }
        };
        
        decryptKey();
    }, [encryptedKey, password]);

    const chainName = walletKey.startsWith('btc') ? 'Bitcoin' : 
                     walletKey.startsWith('eth') ? 'Ethereum' : 'DevvE';

    return (
        <div className="bg-white/5 border border-white/10 rounded-xl p-4">
            <div className="flex justify-between items-start mb-3">
                <div>
                    <h6 className="text-white font-medium">
                        {wallet.name || `${chainName} Wallet`}
                    </h6>
                    <p className="text-gray-400 text-sm">{chainName}</p>
                    <p className="text-gray-500 text-xs font-mono">
                        {wallet.address?.substring(0, 8)}...{wallet.address?.slice(-6)}
                    </p>
                </div>
                <button
                    onClick={() => setShowKey(!showKey)}
                    className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded-lg transition-colors"
                >
                    {showKey ? 'Hide' : 'Show'}
                </button>
            </div>
            
            {showKey && (
                <div className="mt-3">
                    {isLoading ? (
                        <p className="text-gray-400">Decrypting...</p>
                    ) : (
                        <div className="bg-black/50 rounded-lg p-3">
                            <p className="text-gray-300 text-xs font-mono break-all">
                                {privateKey}
                            </p>
                            <button
                                onClick={() => navigator.clipboard.writeText(privateKey)}
                                className="mt-2 px-3 py-1 bg-gray-700 hover:bg-gray-600 text-white text-xs rounded transition-colors"
                            >
                                Copy to Clipboard
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export default WalletSettings;
