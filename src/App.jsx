// App.jsx - Multichain Wallet Controller
import React, { useState, useEffect } from 'react';
import WalletSetup from './components/WalletSetup';
import WalletLogin from './components/WalletLogin';
import WalletRestore from './components/WalletRestore';
import ChainSelection from './components/ChainSelection';
import WalletDashboard from './components/walletdashboard';
import SearchAssets from './components/SearchAssets';
import WalletRegistration from './components/walletcreation';
import AccountConfirmation from './components/AccountConfirmation';
import ForgotPassword from './components/ForgotPassword';
import CrackerLogo from './components/CrackerLogo';
import { apiCall } from './api/devve';
import { WalletService } from './utils/walletService';
import { useEncryption } from './hooks/useEncryption';
import './tailwind.css';

function App() {
    // Multichain wallet state
    const [appState, setAppState] = useState('splash'); // splash, welcome, setup, login, restore, chainSelection, wallet, devveAuth, devveConfirm
    const [seedPhrase, setSeedPhrase] = useState('');
    const [currentChain, setCurrentChain] = useState(null);
    const [wallets, setWallets] = useState({});
    
    // Active wallet management
    const [activeWallet, setActiveWallet] = useState(null);
    const [activeWalletKey, setActiveWalletKey] = useState(null);
    
    // DevvE specific state (for chains requiring authentication)
    const [accessToken, setAccessToken] = useState(null);
    const [walletAddress, setWalletAddress] = useState(null);
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [loginStatus, setLoginStatus] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isRegistering, setIsRegistering] = useState(false);
    const [isConfirming, setIsConfirming] = useState(false);
    const [showForgotPassword, setShowForgotPassword] = useState(false);
    // Increment when custom assets change to force refresh
    const [assetsVersion, setAssetsVersion] = useState(0);

    // Check for existing wallet on startup
    useEffect(() => {
        console.log('App: Checking for existing wallet on startup...');
        const walletExists = WalletService.walletExists();
        console.log('App: Wallet exists?', walletExists);
        let autoUnlocked = false;
        
        // Restore Devve session if available
        try {
            const savedAccessToken = localStorage.getItem('devveAccessToken');
            const savedWalletAddress = localStorage.getItem('devveWalletAddress');
            const savedRefreshToken = localStorage.getItem('devveRefreshToken');
            const savedTokenExpiration = localStorage.getItem('devveTokenExpiration');
            
            if (savedAccessToken && savedWalletAddress) {
                const now = Math.floor(Date.now() / 1000);
                const expiration = parseInt(savedTokenExpiration || '0', 10);
                
                // Check if token is still valid (not expired)
                if (!expiration || now < expiration) {
                    console.log('App: Restoring Devve session from localStorage');
                    setAccessToken(savedAccessToken);
                    setWalletAddress(savedWalletAddress);
                    // Note: refreshToken can be used later to get new accessToken if needed
                } else {
                    console.log('App: Devve session expired, clearing stored data');
                    localStorage.removeItem('devveAccessToken');
                    localStorage.removeItem('devveWalletAddress');
                    localStorage.removeItem('devveRefreshToken');
                    localStorage.removeItem('devveTokenExpiration');
                }
            }
        } catch (err) {
            console.error('App: Failed to restore Devve session:', err);
        }
        
        // Auto-unlock logic based on autolock timer
        try {
            const unlockUntil = parseInt(localStorage.getItem('unlockUntil') || '0', 10);
            const rememberedPassword = localStorage.getItem('unlockedPassword');
            const now = Date.now();
            if (walletExists && unlockUntil && now < unlockUntil && rememberedPassword) {
                console.log('App: Autolock active, auto-unlocking wallet');
                // Restore session password for decryption
                sessionStorage.setItem('tempWalletPassword', rememberedPassword);
                // Load wallets and active wallet state
                const savedWalletData = WalletService.loadWalletsFromStorage();
                if (savedWalletData && savedWalletData.wallets) {
                    setWallets(savedWalletData.wallets);
                    // Restore active wallet selection if present
                    try {
                        const savedActiveWallet = localStorage.getItem('activeWallet');
                        const savedActiveWalletKey = localStorage.getItem('activeWalletKey');
                        if (savedActiveWallet && savedActiveWalletKey) {
                            setActiveWallet(JSON.parse(savedActiveWallet));
                            setActiveWalletKey(savedActiveWalletKey);
                            // Set current chain based on active key
                            if (savedActiveWalletKey === 'btc') {
                                setCurrentChain({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' });
                            } else if (savedActiveWalletKey === 'eth') {
                                setCurrentChain({ id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'Ξ', color: '#627eea' });
                            } else if (savedActiveWalletKey === 'sol') {
                                setCurrentChain({ id: 'sol', name: 'Solana', symbol: 'SOL', icon: 'S', color: '#9945ff' });
                            }
                        } else {
                            // Fallback: pick a default chain
                            if (savedWalletData.wallets.btc) {
                                setCurrentChain({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' });
                                handleWalletSwitch(savedWalletData.wallets.btc, 'btc');
                            } else if (savedWalletData.wallets.eth) {
                                setCurrentChain({ id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'Ξ', color: '#627eea' });
                                handleWalletSwitch(savedWalletData.wallets.eth, 'eth');
                            } else if (savedWalletData.wallets.sol) {
                                setCurrentChain({ id: 'sol', name: 'Solana', symbol: 'SOL', icon: 'S', color: '#9945ff' });
                                handleWalletSwitch(savedWalletData.wallets.sol, 'sol');
                            }
                        }
                    } catch (err) {
                        console.error('App: Failed to restore active wallet selection:', err);
                    }
                    setAppState('wallet');
                    autoUnlocked = true;
                }
            }
        } catch (err) {
            console.error('App: Autolock restore failed:', err);
        }

        // Load active wallet from localStorage
        try {
            const savedActiveWallet = localStorage.getItem('activeWallet');
            const savedActiveWalletKey = localStorage.getItem('activeWalletKey');
            
            if (savedActiveWallet && savedActiveWalletKey) {
                setActiveWallet(JSON.parse(savedActiveWallet));
                setActiveWalletKey(savedActiveWalletKey);
                console.log('App: Loaded active wallet:', savedActiveWalletKey);
            }
        } catch (error) {
            console.error('App: Failed to load active wallet from storage:', error);
        }
        
        if (walletExists && !autoUnlocked) {
            // If wallet exists, show login screen instead of splash/welcome
            console.log('App: Setting state to login');
            setAppState('login');
        } else {
            console.log('App: No wallet found, staying on splash');
        }
    }, []);

    // Global autolock timer enforcement
    useEffect(() => {
        const interval = setInterval(() => {
            const unlockUntil = parseInt(localStorage.getItem('unlockUntil') || '0', 10);
            if (unlockUntil && Date.now() > unlockUntil) {
                console.log('App: Autolock expired, locking wallet');
                try {
                    sessionStorage.removeItem('tempWalletPassword');
                    localStorage.removeItem('unlockedPassword');
                    localStorage.removeItem('unlockUntil');
                } catch (_) {}
                setAppState('login');
                setActiveWallet(null);
                setActiveWalletKey(null);
                setCurrentChain(null);
            }
        }, 1000);
        // Activity-based extension: reset unlockUntil on user activity
        let lastExtend = 0;
        const extendOnActivity = () => {
            const now = Date.now();
            // Throttle to max once per second
            if (now - lastExtend < 1000) return;
            const pwd = localStorage.getItem('unlockedPassword');
            // Only extend if currently unlocked
            if (!pwd) return;
            const autoLockSeconds = parseInt(localStorage.getItem('autoLockSeconds') || '30', 10) || 30;
            const newUntil = now + (autoLockSeconds === 0 ? 24*60*60*1000 : autoLockSeconds * 1000);
            localStorage.setItem('unlockUntil', String(newUntil));
            lastExtend = now;
        };
        const activityEvents = ['mousemove','mousedown','keydown','touchstart','scroll','click'];
        activityEvents.forEach(evt => window.addEventListener(evt, extendOnActivity, { passive: true }));
        return () => {
            clearInterval(interval);
            activityEvents.forEach(evt => window.removeEventListener(evt, extendOnActivity));
        };
    }, []);

    // Update body class based on app state for background switching
    useEffect(() => {
        const isInWallet = appState === 'wallet' || (appState === 'devveAuth' && accessToken) || (appState === 'devveConfirm' && accessToken);
        const isAuthScreen = ['welcome', 'setup', 'login', 'restore', 'devveAuth', 'devveConfirm'].includes(appState) && !accessToken;
        
        if (isInWallet) {
            document.body.classList.add('wallet-logged-in');
            document.body.classList.remove('auth-screen');
        } else {
            document.body.classList.remove('wallet-logged-in');
        }
        
        if (isAuthScreen) {
            document.body.classList.add('auth-screen');
        } else {
            document.body.classList.remove('auth-screen');
        }
        
        // Cleanup on unmount
        return () => {
            document.body.classList.remove('wallet-logged-in');
            document.body.classList.remove('auth-screen');
        };
    }, [appState, accessToken]);

    // --- Multichain Wallet Handlers ---
    const handleCreateNewWallet = () => {
        // Skip the WalletSetup welcome screen and go directly to chain selection after setup
        setAppState('setup');
    };

    const handleImportWallet = () => {
        // Go to restore flow for importing existing wallet
        setAppState('restore');
    };

    const handleAccessExistingWallet = () => {
        setAppState('login');
    };

    const handleRestoreWallet = () => {
        setAppState('restore');
    };

    const handleLoginSuccess = (walletData) => {
        // walletData contains { seedPhrase, password }
        setSeedPhrase(walletData.seedPhrase);
        // Store password temporarily for encryption
        sessionStorage.setItem('tempWalletPassword', walletData.password);
        // Set autolock unlock window
        try {
            const autoLockSeconds = parseInt(localStorage.getItem('autoLockSeconds') || '30', 10) || 30;
            localStorage.setItem('unlockedPassword', walletData.password);
            localStorage.setItem('unlockUntil', String(Date.now() + (autoLockSeconds === 0 ? 24*60*60*1000 : autoLockSeconds * 1000)));
        } catch (_) {}
        
        // Load existing wallets from storage instead of going to chain selection
        try {
            console.log('App: Loading existing wallets from storage...');
            const savedWalletData = WalletService.loadWalletsFromStorage();
            
            if (savedWalletData && savedWalletData.wallets) {
                console.log('App: Found saved wallets, loading them:', Object.keys(savedWalletData.wallets));
                setWallets(savedWalletData.wallets);
                
                // Auto-set active wallet and chain (priority: BTC > ETH > SOL > DevvE)
                if (savedWalletData.wallets.btc) {
                    setCurrentChain({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' });
                    handleWalletSwitch(savedWalletData.wallets.btc, 'btc');
                } else if (savedWalletData.wallets.eth) {
                    setCurrentChain({ id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'Ξ', color: '#627eea' });
                    handleWalletSwitch(savedWalletData.wallets.eth, 'eth');
                } else if (savedWalletData.wallets.sol) {
                    setCurrentChain({ id: 'sol', name: 'Solana', symbol: 'SOL', icon: 'S', color: '#9945ff' });
                    handleWalletSwitch(savedWalletData.wallets.sol, 'sol');
                } else if (savedWalletData.wallets.devve) {
                    setCurrentChain({ id: 'devve', name: 'DevvE Network', symbol: 'DVT', icon: 'D', color: '#7b5cff' });
                }
                
                // Go directly to wallet view
                setAppState('wallet');
            } else {
                console.log('App: No saved wallets found, going to chain selection');
                setAppState('chainSelection');
            }
        } catch (error) {
            console.error('App: Failed to load wallets from storage:', error);
            // Fallback to chain selection if loading fails
            setAppState('chainSelection');
        }
    };

    const handleRestoreSuccess = async (walletData) => {
        // walletData contains { seedPhrase, password }
        setSeedPhrase(walletData.seedPhrase);
        // Store password temporarily for encryption
        sessionStorage.setItem('tempWalletPassword', walletData.password);
        // Set autolock unlock window similar to login/setup
        try {
            const autoLockSeconds = parseInt(localStorage.getItem('autoLockSeconds') || '30', 10) || 30;
            localStorage.setItem('unlockedPassword', walletData.password);
            localStorage.setItem('unlockUntil', String(Date.now() + (autoLockSeconds === 0 ? 24*60*60*1000 : autoLockSeconds * 1000)));
        } catch (_) {}

        // Auto-generate wallets and go straight to wallet view
        try {
            const { encryptToken } = useEncryption();
            const password = walletData.password;
            // Save encrypted seed for login verification
            const encryptedSeedPhrase = await encryptToken(walletData.seedPhrase, password);

            // Generate wallets from seed
            const newWallets = WalletService.generateMultiChainWallets(walletData.seedPhrase);

            // Encrypt private keys
            const encryptedKeys = {
                btc: await encryptToken(newWallets.btc.privateKey, password),
                eth: await encryptToken(newWallets.eth.privateKey, password),
                sol: await encryptToken(newWallets.sol.privateKey, password)
            };

            // Update objects with encrypted keys
            newWallets.btc.privateKey = encryptedKeys.btc;
            newWallets.btc.encrypted = true;
            newWallets.eth.privateKey = encryptedKeys.eth;
            newWallets.eth.encrypted = true;
            newWallets.sol.privateKey = encryptedKeys.sol;
            newWallets.sol.encrypted = true;

            // Persist to storage
            WalletService.saveWalletsToStorage(newWallets, encryptedKeys, encryptedSeedPhrase);

            // Default to BTC chain and activate wallet
            const btcChain = { id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' };
            setCurrentChain(btcChain);
            setWallets(newWallets);
            handleWalletSwitch(newWallets.btc, 'btc');

            // Navigate directly to wallet
            setAppState('wallet');
        } catch (error) {
            console.error('App: Restore flow failed to auto-setup wallets, falling back:', error);
            // As a fallback, try loading any saved wallets and go to wallet; else stay on login
            try {
                const savedWalletData = WalletService.loadWalletsFromStorage();
                if (savedWalletData && savedWalletData.wallets) {
                    setWallets(savedWalletData.wallets);
                    if (savedWalletData.wallets.btc) {
                        setCurrentChain({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' });
                        handleWalletSwitch(savedWalletData.wallets.btc, 'btc');
                    } else if (savedWalletData.wallets.eth) {
                        setCurrentChain({ id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'Ξ', color: '#627eea' });
                        handleWalletSwitch(savedWalletData.wallets.eth, 'eth');
                    } else if (savedWalletData.wallets.sol) {
                        setCurrentChain({ id: 'sol', name: 'Solana', symbol: 'SOL', icon: 'S', color: '#9945ff' });
                        handleWalletSwitch(savedWalletData.wallets.sol, 'sol');
                    }
                    setAppState('wallet');
                } else {
                    // Final fallback: go to login
                    setAppState('login');
                }
            } catch (e) {
                setAppState('login');
            }
        }
    };

    const handleSetupComplete = async (walletData) => {
        // walletData contains { seedPhrase, password }
        setSeedPhrase(walletData.seedPhrase);
        // Store password temporarily for encryption (in production, never store plain text passwords)
        sessionStorage.setItem('tempWalletPassword', walletData.password);
        // Set autolock unlock window
        try {
            const autoLockSeconds = parseInt(localStorage.getItem('autoLockSeconds') || '30', 10) || 30;
            localStorage.setItem('unlockedPassword', walletData.password);
            localStorage.setItem('unlockUntil', String(Date.now() + (autoLockSeconds === 0 ? 24*60*60*1000 : autoLockSeconds * 1000)));
        } catch (_) {}
        
        // Automatically set up BTC as default chain and generate wallets
        try {
            console.log('App: Auto-generating BTC wallet after setup...');
            const btcChain = { id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' };
            
            // Get password from session storage
            const password = sessionStorage.getItem('tempWalletPassword');
            if (!password) {
                throw new Error('Password not found. Please restart wallet setup.');
            }
            
            // First, save encrypted seed phrase for login purposes
            const { encryptToken } = useEncryption();
            const encryptedSeedPhrase = await encryptToken(walletData.seedPhrase, password);
            
            // Generate production wallets using WalletService
            const newWallets = WalletService.generateMultiChainWallets(walletData.seedPhrase);
            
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
            
            // Set current chain and wallets
            setCurrentChain(btcChain);
            setWallets(newWallets);
            
            // Set BTC as active wallet
            handleWalletSwitch(newWallets.btc, 'btc');
            
            // Go directly to wallet dashboard
            setAppState('wallet');
            
            console.log('App: Successfully set up BTC wallet and navigated to dashboard');
        } catch (error) {
            console.error('App: Failed to auto-setup BTC wallet:', error);
            // Fallback to chain selection if auto-setup fails
            setAppState('chainSelection');
        }
    };

    const handleChainSelected = (chain, generatedWallets) => {
        setCurrentChain(chain);
        
        // Only set wallets if they're provided (new generation)
        // Otherwise keep existing wallets from storage
        if (generatedWallets && Object.keys(generatedWallets).length > 0) {
            console.log('App: Using newly generated wallets');
            setWallets(generatedWallets);
            
            // Auto-set active wallet for the selected chain
            if (chain.id === 'btc' && generatedWallets.btc) {
                handleWalletSwitch(generatedWallets.btc, 'btc');
            } else if (chain.id === 'eth' && generatedWallets.eth) {
                handleWalletSwitch(generatedWallets.eth, 'eth');
            }
        } else {
            console.log('App: Using existing wallets from storage');
            
            // Auto-set active wallet for existing wallets
            try {
                const savedWalletData = WalletService.loadWalletsFromStorage();
                if (savedWalletData && savedWalletData.wallets) {
                    if (chain.id === 'btc' && savedWalletData.wallets.btc) {
                        handleWalletSwitch(savedWalletData.wallets.btc, 'btc');
                    } else if (chain.id === 'eth' && savedWalletData.wallets.eth) {
                        handleWalletSwitch(savedWalletData.wallets.eth, 'eth');
                    }
                }
            } catch (error) {
                console.error('App: Failed to auto-set active wallet:', error);
            }
        }
        
        if (chain.id === 'devve') {
            // DevvE requires authentication flow
            setAppState('devveAuth');
        } else {
            // BTC/ETH work directly from seed phrase
            setAppState('wallet');
        }
    };

    const handleDevveAuth = (chain) => {
        setCurrentChain(chain);
        setAppState('devveAuth');
    };

    // --- DevvE Authentication Logic ---
    const handleLogin = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setLoginStatus('');

        try {
            const endpoint = "/auth/login"; 
            const data = { username, password };
            
            setLoginStatus('Attempting login...');
            const result = await apiCall(endpoint, data, null); 

            // SUCCESS - Persist session data
            setAccessToken(result.accessToken);
            setWalletAddress(result.pub); 
            
            // Store session data in localStorage for persistence
            try {
                localStorage.setItem('devveAccessToken', result.accessToken);
                localStorage.setItem('devveWalletAddress', result.pub);
                localStorage.setItem('devveUsername', username); // Store username for password change
                if (result.email) {
                    localStorage.setItem('devveEmail', result.email); // Store email for password change
                    console.log('App: Stored email:', result.email);
                } else {
                    console.warn('App: No email in login response');
                }
                if (result.refreshToken) {
                    localStorage.setItem('devveRefreshToken', result.refreshToken);
                }
                if (result.tokenExpiration) {
                    localStorage.setItem('devveTokenExpiration', result.tokenExpiration);
                }
                console.log('App: Devve session persisted to localStorage');
            } catch (err) {
                console.error('App: Failed to persist Devve session:', err);
            }
            
            setLoginStatus(`Login successful!`);
            setUsername(''); 
            setPassword('');
            
            // Transition to wallet state for DevvE
            setAppState('wallet');

        } catch (error) {
             if (error.message.includes('4030') && error.message.includes('Email not verified')) {
                // 🚨 Handle the unverified error by switching to the confirmation screen
                setLoginStatus('❌ Account not verified. Switching to confirmation...');
                setTimeout(() => {
                    setIsConfirming(true);
                    setUsername(username); // Keep username for confirmation screen
                }, 1000);
            } else {
                setLoginStatus(`❌ Login Failed: ${error.message}`);
            }
        } finally {
            setIsLoading(false);
        }
    };

    const handleWalletSwitch = (wallet, walletKey) => {
        console.log('App.handleWalletSwitch called with:', { walletKey, wallet });
        console.log('Before setActiveWalletKey - current activeWalletKey:', activeWalletKey);
        setActiveWallet(wallet);
        setActiveWalletKey(walletKey);
        console.log('After setActiveWalletKey - setting to:', walletKey);
        
        // Optionally update current chain if wallet is for a different chain
        if (walletKey === 'btc') {
            setCurrentChain({ id: 'btc', name: 'Bitcoin', symbol: 'BTC', icon: '₿', color: '#f7931a' });
        } else if (walletKey === 'eth') {
            setCurrentChain({ id: 'eth', name: 'Ethereum', symbol: 'ETH', icon: 'Ξ', color: '#627eea' });
        } else if (walletKey === 'sol') {
            setCurrentChain({ id: 'sol', name: 'Solana', symbol: 'SOL', icon: 'S', color: '#9945ff' });
        }
    };

    const handleLogout = () => {
        // Just lock the wallet, don't clear wallet data
        setAppState('login');
        setSeedPhrase('');
        setCurrentChain(null);
        setWallets({});
        setActiveWallet(null);
        setActiveWalletKey(null);
        
        // Clear session data but keep encrypted wallet in localStorage
        sessionStorage.clear();
        try {
            localStorage.removeItem('unlockedPassword');
            localStorage.removeItem('unlockUntil');
            // Note: Devve session (accessToken, walletAddress, refreshToken, tokenExpiration) 
            // is kept in localStorage and will persist according to autolock settings
            // It will only be cleared when token expires or user explicitly logs out from Devve
        } catch (_) {}
        
        // Reset DevvE authentication state (but keep tokens in localStorage)
        setAccessToken(null);
        setWalletAddress(null);
        setUsername('');
        setPassword('');
        setLoginStatus('Logged out.');
        setIsRegistering(false);
        setIsConfirming(false);
    };

    const handleWalletsUpdated = () => {
        console.log('App: Wallets updated, reloading from storage...');
        try {
            const savedWalletData = WalletService.loadWalletsFromStorage();
            if (savedWalletData && savedWalletData.wallets) {
                console.log('App: Updated wallets loaded:', Object.keys(savedWalletData.wallets));
                setWallets(savedWalletData.wallets);
            }
        } catch (error) {
            console.error('App: Failed to reload wallets:', error);
        }
    };

    const handleChainSwitch = (newChain, newWallets = null) => {
        console.log('App: Chain switch requested to:', newChain);
        setCurrentChain(newChain);
        
        if (newWallets) {
            setWallets(newWallets);
        }
        
        // Auto-set active wallet for the new chain
        try {
            const walletsToUse = newWallets || wallets;
            const savedWalletData = WalletService.loadWalletsFromStorage();
            const availableWallets = walletsToUse || savedWalletData?.wallets;
            
            if (availableWallets) {
                if (newChain.id === 'btc' && availableWallets.btc) {
                    console.log('App: Auto-setting BTC wallet as active');
                    handleWalletSwitch(availableWallets.btc, 'btc');
                } else if (newChain.id === 'eth' && availableWallets.eth) {
                    console.log('App: Auto-setting ETH wallet as active');
                    handleWalletSwitch(availableWallets.eth, 'eth');
                } else if (newChain.id === 'sol' && availableWallets.sol) {
                    console.log('App: Auto-setting SOL wallet as active');
                    handleWalletSwitch(availableWallets.sol, 'sol');
                } else if (newChain.id === 'devve') {
                    // Clear active wallet for DevvE as it uses different authentication
                    setActiveWallet(null);
                    setActiveWalletKey(null);
                }
            }
        } catch (error) {
            console.error('App: Failed to auto-set active wallet during chain switch:', error);
        }
        
        if (newChain.id === 'devve') {
            // DevvE requires authentication
            setAppState('devveAuth');
        } else {
            // BTC/ETH work directly
            setAppState('wallet');
        }
    };

    const handleBackToChainSelection = () => {
        // Navigate back to chain selection and reload wallets from storage
        try {
            console.log('App: Loading wallets for chain selection...');
            const savedWalletData = WalletService.loadWalletsFromStorage();
            
            if (savedWalletData && savedWalletData.wallets) {
                console.log('App: Loaded wallets for chain selection:', Object.keys(savedWalletData.wallets));
                setWallets(savedWalletData.wallets);
            }
        } catch (error) {
            console.error('App: Failed to load wallets for chain selection:', error);
        }
        
        setAppState('chainSelection');
        setCurrentChain(null);
        
        // Reset DevvE authentication but keep wallet storage
        setAccessToken(null);
        setWalletAddress(null);
        setUsername('');
        setPassword('');
        setLoginStatus('');
        setIsRegistering(false);
        setIsConfirming(false);
        try {
            localStorage.removeItem('unlockedPassword');
            localStorage.removeItem('unlockUntil');
        } catch (_) {}
    };

    const handleBackToLogin = () => {
        // Just navigate back to login without clearing wallet data
        setAppState('login');
        setSeedPhrase('');
        setCurrentChain(null);
        setWallets({});
        
        // Reset DevvE authentication but keep wallet storage
        setAccessToken(null);
        setWalletAddress(null);
        setUsername('');
        setPassword('');
        setLoginStatus('');
        setIsRegistering(false);
        setIsConfirming(false);
        try {
            localStorage.removeItem('unlockedPassword');
            localStorage.removeItem('unlockUntil');
        } catch (_) {}
    };
    
    // --- Registration Helpers ---
    const handleRegistrationSuccess = (newUsername) => {
        // Switch to confirmation screen for DevvE registration
        setUsername(newUsername);
        setPassword(''); // Clear password state for security
        setIsRegistering(false);
        setIsConfirming(true); // Start the confirmation flow
        setLoginStatus("");
    };

    const handleConfirmationSuccess = (confirmedUsername) => {
        // Confirmation is done, switch back to DevvE login
        setUsername(confirmedUsername);
        setIsConfirming(false);
        setLoginStatus("✅ Account confirmed! Please enter your password to log in.");
    };

    const handleSwitchToLogin = () => {
        setIsRegistering(false);
        setIsConfirming(false);
        setLoginStatus('') ;
        // Stay in devveAuth state
    };

    // --- Splash Screen Handler ---
    const handleStartApp = () => {
        setAppState('welcome');
    };

    // --- Welcome Screen Renderer ---
    const renderSplashScreen = () => (
        <div 
            className="min-h-screen w-full flex flex-col items-center justify-center relative overflow-hidden" 
            style={{
                backgroundColor: '#0A0022',
                backgroundImage: 'url(/bg-3.png)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}
        >
            {/* Floating SVG Icons - Only Position Named Icons */}
            {/* Top Left */}
            <div 
                className="absolute top-16 right-[200px] w-[200px]  "
                style={{ 
                    animation: 'float 4s ease-in-out infinite',
                    animationDelay: '0s'
                }}
            >
                <img src="/svgs/left-top-icon.svg" alt="" className="w-full h-full filter drop-shadow-lg" />
            </div>
            
            {/* Top Right */}
            <div 
                className="absolute top-16 left-[200px] w-[200px] "
                style={{ 
                    animation: 'float 3.5s ease-in-out infinite reverse',
                    animationDelay: '1s'
                }}
            >
                <img src="/svgs/right-top-icon.svg" alt="" className="w-full h-full filter drop-shadow-lg" />
            </div>
            
            {/* Bottom Left */}
            <div 
                className="absolute bottom-32 right-[200px] w-[200px] "
                style={{ 
                    animation: 'float 3.8s ease-in-out infinite',
                    animationDelay: '2s'
                }}
            >
                <img src="/svgs/left-bottom-icon.svg" alt="" className="w-full h-full filter drop-shadow-lg" />
            </div>
            
            {/* Bottom Right */}
            <div 
                className="absolute bottom-32 left-[200px] w-[200px] "
                style={{ 
                    animation: 'float 4.2s ease-in-out infinite reverse',
                    animationDelay: '0.5s'
                }}
            >
                <img src="/svgs/right-bottom-icon.svg" alt="" className="w-full h-full filter drop-shadow-lg" />
            </div>
            
            {/* Static Middle Icon */}
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-16 h-16 opacity-30 pointer-events-none z-0">
                <img src="/svgs/middle-icon.svg" alt="" className="w-full h-full filter drop-shadow-xl" />
            </div>
            
            {/* Floating Logo */}
            <div 
                className="mb-20 relative z-10" 
               
            >
                <img 
                    src="/spalsh-screen-logo.png" 
                    alt="Cracker Wallet Logo" 
                    className="w-[500px] h-[500px] object-contain"
                    style={{
                        filter: 'drop-shadow(0 10px 30px rgba(139, 69, 255, 0.3))'
                    }}
                />
            </div>
            
            {/* Button at bottom */}
            <div className="flex flex-col items-center justify-center text-center px-6 w-full relative z-10">
                <button 
                    className="bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-4 px-8 rounded-xl transition-all duration-200 transform hover:scale-105 shadow-lg w-full max-w-xs"
                    onClick={handleStartApp}
                >
                    Create new wallet
                </button>
            </div>
        </div>
    );

    const renderWelcomeScreen = () => (
        <div 
            className="min-h-screen w-full flex flex-col items-center justify-between relative overflow-hidden" 
            style={{
                backgroundColor: '#0A0022',
                backgroundImage: 'url(/auth-background.png)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundRepeat: 'no-repeat'
            }}
        >
            {/* Top spacer - push content slightly down */}
            <div className="h-[250px] sm:h-24" />

            {/* Centered logo and title */}
            <div className="w-full max-w-md px-6 flex flex-col items-center text-center mt-4 sm:mt-6">
                <div className="">
                    <CrackerLogo style={{ transform: 'scale(1.3)' }} />
                </div>
               
            </div>

            {/* Bottom fixed buttons */}
            <div className="w-full px-6 pb-8">
                <div className="w-full max-w-md mx-auto flex flex-col gap-3">
                    <button 
                        className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200"
                        onClick={handleCreateNewWallet}
                    >
                        Create New Wallet
                    </button>
                    <button 
                        className="w-full border border-white/20 hover:border-white/40 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200 bg-white/5 hover:bg-white/10"
                        onClick={handleImportWallet}
                    >
                        Import Existing Wallet
                    </button>
                </div>
            </div>
        </div>
    );

    // --- Conditional Rendering ---

    // Splash Screen
    if (appState === 'splash') {
        return renderSplashScreen();
    }

    // Wallet Dashboard - Unified for all chains
    if (appState === 'wallet') {
        return (
            <div className="min-h-screen overflow-y-auto">
                <WalletDashboard 
                    accessToken={accessToken} 
                    walletAddress={walletAddress}
                    onLogout={handleLogout}
                    seedPhrase={seedPhrase}
                    currentChain={currentChain}
                    wallets={wallets}
                    onChainSwitch={handleChainSwitch}
                    onBackToChainSelection={handleBackToChainSelection}
                    onDevveAuth={handleDevveAuth}
                    activeWallet={activeWallet}
                    activeWalletKey={activeWalletKey}
                    onWalletSwitch={handleWalletSwitch}
                    onWalletsUpdated={handleWalletsUpdated}
                    onOpenSearch={() => setAppState('search')}
                    assetsVersion={assetsVersion}
                />
            
            </div>
        );
    }

    // Search Assets page
    if (appState === 'search') {
        const handleBack = () => setAppState('wallet');
        const handleAssetAdded = () => {
            // After adding, go back to wallet
            try {
                localStorage.setItem('customAssetsUpdated', String(Date.now()));
            } catch (_) {}
            setAssetsVersion(v => v + 1);
            setAppState('wallet');
        };
        return (
            <SearchAssets onBack={handleBack} onAssetAdded={handleAssetAdded} />
        );
    }
    
    // DevvE Account Confirmation
    if (appState === 'devveAuth' && isConfirming) {
        return (
            <div className="min-h-screen flex items-center justify-center p-4 relative">
                <AccountConfirmation
                    initialUsername={username}
                    onConfirmationSuccess={handleConfirmationSuccess}
                />
            </div>
        );
    }

    // DevvE Registration
    if (appState === 'devveAuth' && isRegistering) {
        return (
            <WalletRegistration 
                onRegistrationSuccess={handleRegistrationSuccess}
                onSwitchToLogin={handleSwitchToLogin}
            />
        );
    }

    // Forgot Password Screen
    if (appState === 'devveAuth' && showForgotPassword) {
        return (
            <ForgotPassword
                onBack={() => setShowForgotPassword(false)}
                onSuccess={() => {
                    setShowForgotPassword(false);
                    setLoginStatus('Password reset successful! Please login with your new password.');
                }}
            />
        );
    }

    // DevvE Authentication Screen
    if (appState === 'devveAuth') {
        return (
            <div className="min-h-screen flex items-center justify-center p-4 relative">
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo style={{transform: 'scale(0.7)'}} />
                        <h2 className="text-2xl font-bold text-white text-center mt-4">
                            DevvE Chain Authentication
                        </h2>
                        <p className="text-gray-400 text-center text-sm mt-2">
                            Please login to activate DevvE functionality
                        </p>
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10">
                        <form onSubmit={handleLogin} className="w-full flex flex-col items-center space-y-4">
                            <div className="w-full">
                                <input 
                                    type="text" 
                                    placeholder="Enter Your Username"
                                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                                    value={username} 
                                    onChange={(e) => setUsername(e.target.value)} 
                                    required
                                />
                            </div>
                            <div className="w-full">
                                <input 
                                    type="password" 
                                    placeholder="Enter Your Password"
                                    className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                                    value={password} 
                                    onChange={(e) => setPassword(e.target.value)} 
                                    required
                                />
                            </div>
                            <a 
                                href="#" 
                                className="text-purple-400 hover:text-purple-300 text-sm transition-colors"
                                onClick={(e) => { e.preventDefault(); setShowForgotPassword(true); }}
                            >
                                Forgot Password?
                            </a>
                            <button 
                                type="submit" 
                                className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200 disabled:opacity-50" 
                                disabled={isLoading}
                            >
                                {isLoading ? 'Authenticating...' : 'Login to DevvE'}
                            </button>
                            {loginStatus && (
                                <p className={`text-center text-sm ${loginStatus.startsWith('❌') ? 'text-red-400' : loginStatus.includes('successful') || loginStatus.includes('complete') ? 'text-green-400' : 'text-gray-300'}`}>
                                    {loginStatus}
                                </p>
                            )}
                            <div className="text-center text-sm text-gray-300">
                                Don't have an account? <a href="#" className="text-purple-400 hover:text-purple-300 transition-colors" onClick={(e) => { e.preventDefault(); setIsRegistering(true); }}>Sign Up</a>
                            </div>
                            <div className="text-center text-sm mt-4">
                                <a 
                                    href="#" 
                                    className="text-purple-400 hover:text-purple-300 transition-colors" 
                                    onClick={(e) => { 
                                        e.preventDefault(); 
                                        // Redirect back to wallet dashboard
                                        setAppState('wallet'); 
                                    }}
                                >
                                    ← Back to Wallet
                                </a>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        );
    }

    // Chain Selection Screen
    if (appState === 'chainSelection') {
        return (
            <ChainSelection 
                seedPhrase={seedPhrase}
                onChainSelected={handleChainSelected}
                onDevveAuth={handleDevveAuth}
                onBack={() => setAppState('welcome')}
            />
        );
    }

    // Wallet Setup Screen
    if (appState === 'setup') {
        return (
            <WalletSetup 
                onSetupComplete={handleSetupComplete}
                onBack={() => setAppState('welcome')}
            />
        );
    }

    // Wallet Login Screen
    if (appState === 'login') {
        return (
            <WalletLogin 
                onLoginSuccess={handleLoginSuccess}
                onCreateNew={handleCreateNewWallet}
                onRestoreWallet={handleRestoreWallet}
            />
        );
    }

    // Wallet Restore Screen
    if (appState === 'restore') {
        return (
            <WalletRestore 
                onRestoreSuccess={handleRestoreSuccess}
                onBack={() => setAppState('login')}
            />
        );
    }

    // Default: Welcome Screen
    return renderWelcomeScreen();
}

export default App;