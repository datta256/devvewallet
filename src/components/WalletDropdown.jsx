import React, { useState, useEffect } from 'react';
import { WalletService } from '../utils/walletService';
import { defaultProfileImages, pfpImages, getWalletPfp, saveWalletProfile, saveWalletName, getWalletDisplayName } from '../utils/profileImages';

function WalletDropdown({ 
    activeWalletKey, 
    onWalletSwitch, 
    onClose,
    seedPhrase,
    accessToken,
    walletAddress,
    onDevveAuthRequired,
    onWalletsUpdated
}) {
    const [wallets, setWallets] = useState({});
    const [error, setError] = useState('');
    const [showAddModal, setShowAddModal] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingWalletKey, setEditingWalletKey] = useState(null);
    const [editWalletName, setEditWalletName] = useState('');
    const [selectedProfileImage, setSelectedProfileImage] = useState(null);
    const [customChain, setCustomChain] = useState({ name: '', symbol: '', chainId: '', rpcUrl: '', blockExplorerUrl: '', iconUrl: '', nickname: '' });
    const [isAdding, setIsAdding] = useState(false);
    const [open, setOpen] = useState(false);

    // Load wallets on component mount
    useEffect(() => {
        loadWallets();
        // start slide-in animation
        const t = setTimeout(() => setOpen(true), 0);
        return () => clearTimeout(t);
    }, [accessToken, walletAddress]);

    const handleClose = () => {
        // animate out then close
        setOpen(false);
        setTimeout(() => onClose && onClose(), 250);
    };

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
        } catch (error) {
            console.error('Failed to load wallets:', error);
            setError('Failed to load wallets');
        }
    };

    const handleWalletClick = (walletKey, wallet) => {
        console.log('WalletDropdown: Switching to wallet:', walletKey);
        
        if (walletKey === 'devve' && wallet.isDevvE && !wallet.authenticated && !accessToken) {
            if (onDevveAuthRequired) {
                onDevveAuthRequired();
            }
            handleClose();
            return;
        }
        
        // Save to localStorage
        localStorage.setItem('activeWallet', JSON.stringify(wallet));
        localStorage.setItem('activeWalletKey', walletKey);
        
        // Call parent handler
        if (onWalletSwitch) {
            onWalletSwitch(wallet, walletKey);
        }
        
        // Close dropdown
        setTimeout(() => handleClose(), 100);
    };

    const handleEditWallet = (key, wallet) => {
        setEditingWalletKey(key);
        setEditWalletName(wallet.customName || '');
        const pfp = getWalletPfp(wallet, key);
        setSelectedProfileImage(wallet.profileImage ?? pfp.id);
        setShowEditModal(true);
    };

    const handleSaveEdit = () => {
        if (!editingWalletKey) return;
        
        try {
            // Save custom name
            if (editWalletName.trim()) {
                saveWalletName(editingWalletKey, editWalletName.trim());
            }
            
            // Save profile image
            if (selectedProfileImage) {
                saveWalletProfile(editingWalletKey, selectedProfileImage);
            }
            
            // Reload wallets
            loadWallets();
            setShowEditModal(false);
            setEditingWalletKey(null);
            setEditWalletName('');
            setSelectedProfileImage(null);
            
            if (onWalletsUpdated) onWalletsUpdated();
        } catch (error) {
            console.error('Failed to update wallet:', error);
            setError('Failed to update wallet');
        }
    };

    const getWalletDisplayNameOld = (key) => {
        if (key === 'devve') return 'DevvE';
        const parts = key.split('_');
        const chainName = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
        const number = parts[1] ? ` #${parts[1]}` : '';
        return `${chainName}${number}`;
    };

    const getWalletAddress = (wallet) => {
        if (wallet?.address) {
            return `${wallet.address.substring(0, 6)}...${wallet.address.slice(-4)}`;
        }
        return 'No address';
    };

    const getChainIcon = (key) => {
        const iconMap = {
            'btc': '₿',
            'eth': 'Ξ',
            'sol': '◎',
            'devve': 'D'
        };
        return iconMap[key?.split('_')[0]] || '🪙';
    };

    const decryptSeedPhrase = async () => {
        try {
            const stored = WalletService.loadWalletsFromStorage();
            if (!stored || !stored.encryptedSeedPhrase) throw new Error('No wallet found');
            const { useEncryption } = await import('../hooks/useEncryption.js');
            const { decryptToken } = useEncryption();
            const password = localStorage.getItem('unlockedPassword') || sessionStorage.getItem('tempWalletPassword');
            if (!password) throw new Error('Wallet is locked. Unlock to add wallets.');
            const phrase = await decryptToken(stored.encryptedSeedPhrase, password);
            if (!phrase) throw new Error('Failed to decrypt seed');
            return phrase;
        } catch (e) {
            setError(e.message || 'Failed to decrypt seed');
            throw e;
        }
    };

    const addStandardWallet = async (chainId) => {
        try {
            setIsAdding(true);
            const phrase = await decryptSeedPhrase();

            // Load existing wallets to determine next HD account index
            const data = WalletService.loadWalletsFromStorage() || {};
            data.wallets = data.wallets || {};

            // Collect used indices for this chain
            const usedIndices = new Set();
            // Base key indicates index 0 in use
            if (data.wallets[chainId]) usedIndices.add(0);
            // Parse numbered keys like btc_1, eth_2, sol_3
            Object.keys(data.wallets).forEach(k => {
                if (k.startsWith(`${chainId}_`)) {
                    const n = parseInt(k.split('_')[1], 10);
                    if (!isNaN(n)) usedIndices.add(n);
                }
            });

            // Find next available index
            let nextIndex = 0;
            while (usedIndices.has(nextIndex)) nextIndex++;

            // Derive wallet with unique account index
            const newWallet = WalletService.generateWallet(chainId, phrase, nextIndex);
            if (!newWallet) throw new Error('Failed to generate wallet');

            // Determine storage key based on index
            const walletKey = nextIndex === 0 ? chainId : `${chainId}_${nextIndex}`;

            // Encrypt private key
            const { useEncryption } = await import('../hooks/useEncryption.js');
            const { encryptToken } = useEncryption();
            const password = localStorage.getItem('unlockedPassword') || sessionStorage.getItem('tempWalletPassword');
            if (!password) throw new Error('Wallet is locked. Unlock to add wallets.');
            data.encryptedKeys = data.encryptedKeys || {};
            data.encryptedKeys[walletKey] = await encryptToken(newWallet.privateKey, password);

            // Store wallet metadata (no plaintext private key)
            const chainIdMap = {
                'btc': 'bitcoin',
                'eth': 'ethereum',
                'sol': 'mainnet-beta',
                'bsc': 'bsc',
                'base': 'base',
                'polygon': 'polygon',
                'avalanche': 'avalanche',
                'arbitrum': 'arbitrum',
                'optimism': 'optimism'
            };
            
            const typeMap = {
                'btc': newWallet.type,
                'eth': 'EOA',
                'sol': 'solana',
                'bsc': 'EOA',
                'base': 'EOA',
                'polygon': 'EOA',
                'avalanche': 'EOA',
                'arbitrum': 'EOA',
                'optimism': 'EOA'
            };
            
            const baseMeta = {
                address: newWallet.address,
                chainId: chainIdMap[chainId] || chainId,
                symbol: chainId.toUpperCase(),
                type: typeMap[chainId] || 'wallet',
                encrypted: true
            };
            data.wallets[walletKey] = baseMeta;

            localStorage.setItem('crackerWallet', JSON.stringify(data));

            // Refresh list
            loadWallets();
            setShowAddModal(false);
            setIsAdding(false);
            setError('');
            if (onWalletsUpdated) onWalletsUpdated();
        } catch (e) {
            console.error('Add wallet failed:', e);
            setError(e.message || 'Failed to add wallet');
            setIsAdding(false);
        }
    };

    const addCustomEvmWallet = async () => {
        try {
            setIsAdding(true);
            const password = localStorage.getItem('unlockedPassword') || sessionStorage.getItem('tempWalletPassword');
            if (!password) throw new Error('Wallet is locked. Unlock to add wallets.');

            const cfg = {
                name: customChain.name || 'Custom EVM',
                symbol: customChain.symbol || 'CUST',
                chainId: Number(customChain.chainId),
                rpcUrl: customChain.rpcUrl,
                blockExplorerUrl: customChain.blockExplorerUrl || '',
                iconUrl: customChain.iconUrl || '',
                nickname: customChain.nickname || ''
            };
            if (!cfg.chainId || !cfg.rpcUrl) throw new Error('Chain ID and RPC URL are required');

            // Quick RPC validation: ensure URL is a JSON-RPC endpoint, not an explorer
            try {
                const res = await fetch(cfg.rpcUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_chainId', params: [], id: 1 })
                });
                if (!res.ok) {
                    throw new Error(`RPC unreachable (HTTP ${res.status}).`);
                }
                const data = await res.json();
                if (!data || (!data.result && !data.id)) {
                    throw new Error('URL did not respond as JSON-RPC. Use a node RPC, not an explorer domain.');
                }
            } catch (e) {
                throw new Error(`RPC validation failed: ${e.message}. For Base Sepolia use a JSON-RPC like https://sepolia.base.org or a provider (Infura/Alchemy).`);
            }

            await WalletService.addCustomChainWallet(cfg, password);

            loadWallets();
            setShowAddModal(false);
            setIsAdding(false);
            setCustomChain({ name: '', symbol: '', chainId: '', rpcUrl: '', blockExplorerUrl: '', iconUrl: '', nickname: '' });
            setError('');
            if (onWalletsUpdated) onWalletsUpdated();
        } catch (e) {
            console.error('Add custom chain wallet failed:', e);
            setError(e.message || 'Failed to add custom chain wallet');
            setIsAdding(false);
        }
    };

    return (
        <>
            {/* Backdrop */}
            <div 
                className={`fixed inset-0 bg-black/60 z-[9999] transition-opacity duration-200 ${open ? 'opacity-100' : 'opacity-0'}`}
                onClick={handleClose}
            />

            {/* Sidebar Drawer */}
            <aside 
                className={`fixed inset-y-0 left-0 z-[10000] w-full sm:w-[420px] max-w-[90vw] transform transition-transform duration-300 ${open ? 'translate-x-0' : '-translate-x-full'}`}
                onClick={(e) => e.stopPropagation()}
            >
                {/* Panel container */}
                <div className="h-full flex flex-col bg-[#0A001A] border-r border-white/10 shadow-2xl">
                    {/* Header */}
                    <div className="flex items-center justify-between px-6 pt-6 pb-4">
                        <h2 className="text-2xl font-bold text-white">Your Accounts</h2>
                        <button onClick={handleClose} aria-label="Close" className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <line x1="18" y1="6" x2="6" y2="18" />
                                <line x1="6" y1="6" x2="18" y2="18" />
                            </svg>
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto px-4 sm:px-6 space-y-4">
                        {/* Accounts list */}
                        {Object.entries(wallets).filter(([k]) => k !== 'devve').map(([key, wallet], idx) => {
                            const isActive = activeWalletKey === key;
                            const displayName = getWalletDisplayName(wallet, key, idx);
                            const baseKey = (key || '').split('_')[0] || 'wallet';
                            const chainTag = (wallet?.symbol || baseKey).toString().toUpperCase();
                            const profilePfp = getWalletPfp(wallet, key);
                            return (
                                <div key={key} className={`w-full rounded-3xl flex items-center justify-between p-4 sm:p-5 border transition-all ${
                                    isActive ? 'bg-white/10 border-white/25' : 'bg-white/5 border-white/10'
                                }`}>
                                    <button
                                        onClick={() => handleWalletClick(key, wallet)}
                                        type="button"
                                        className="flex items-center gap-4 flex-1"
                                    >
                                        <div className="relative">
                                            <img src={profilePfp.src} alt="avatar" className="w-14 h-14 rounded-2xl object-cover shadow-lg" />
                                            {isActive && <span className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-green-400 border-2 border-[#0A001A]"></span>}
                                        </div>
                                        <div className="text-left">
                                            <div className="text-white text-xl font-semibold capitalize">{displayName}</div>
                                            <div className="text-white/60 text-sm font-mono">{getWalletAddress(wallet)}</div>
                                        </div>
                                    </button>
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-1 rounded-md text-[10px] bg-white/10 border border-white/15 text-white/80">{chainTag}</span>
                                        {isActive && <span className="px-2 py-1 rounded-md text-[10px] bg-green-400 text-black font-semibold">Active</span>}
                                        <button 
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleEditWallet(key, wallet);
                                            }}
                                            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors"
                                            title="Edit wallet"
                                        >
                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}

                        {/* DevvE Section */}
                        {wallets.devve && (
                            <div className="rounded-3xl p-4 sm:p-5 border bg-white/5 border-white/10">
                                <div className="flex items-center gap-4">
                                    <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-700 flex items-center justify-center text-white text-xl font-bold">e</div>
                                    <div className="flex-1">
                                        <div className="text-white text-xl font-semibold">Devve</div>
                                        <div className="text-white/50 text-sm">DEVVE</div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        {wallets.devve.authenticated && (
                                            <div className="flex items-center gap-1 text-green-400 text-sm">
                                                <span className="w-2.5 h-2.5 bg-green-400 rounded-full"></span>
                                                Connected
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="mt-4 rounded-2xl bg-black/30 border border-white/10 p-4 flex items-center justify-between">
                                    <div className="text-white/70 text-sm">
                                        {wallets.devve.authenticated ? (
                                            <>
                                                <div>Welcome back!</div>
                                                <div className="text-white/50">You're logged in using your Devve credentials.</div>
                                            </>
                                        ) : (
                                            <>
                                                <div className="text-white">Sign in to use Devve</div>
                                                <div className="text-white/50">Access Devve assets and history.</div>
                                            </>
                                        )}
                                    </div>
                                    <button
                                        onClick={() => handleWalletClick('devve', wallets.devve)}
                                        className={`min-w-[112px] px-4 py-2 rounded-2xl text-white font-semibold ${wallets.devve.authenticated ? 'bg-red-600/90 hover:bg-red-600' : 'bg-gradient-to-r from-indigo-500 to-purple-600 hover:from-indigo-400 hover:to-purple-500'}`}
                                    >
                                        {wallets.devve.authenticated ? 'Use Devve' : 'Login'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Footer */}
                    <div className="p-5 border-t border-white/10 bg-[#0A001A]">
                        <button
                            onClick={() => setShowAddModal(true)}
                            className="w-full h-14 rounded-[32px] bg-white/10 hover:bg-white/20 text-white font-semibold"
                            type="button"
                        >
                            Add Account
                        </button>
                    </div>
                </div>
            </aside>

            {/* Add Wallet Modal */}
            {showAddModal && (
                <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60" onClick={() => setShowAddModal(false)}></div>
                    <div className="relative rounded-2xl overflow-hidden w-full max-w-md">
                        <div className="bg-gradient-to-r from-[#7C3AED] to-[#A78BFA] p-5">
                            <h3 className="text-white font-semibold text-lg">Add New Wallet</h3>
                        </div>
                        <div className="bg-[#1D1434] p-6 border-t border-white/10">
                        <h3 className="text-white font-semibold text-lg mb-3">Add New Wallet</h3>
                        {error && <div className="text-red-400 text-sm mb-2">{error}</div>}
                        <div className="grid grid-cols-3 gap-2 mb-4">
                            <button disabled={isAdding} onClick={() => addStandardWallet('btc')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">BTC</button>
                            <button disabled={isAdding} onClick={() => addStandardWallet('eth')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">ETH</button>
                            <button disabled={isAdding} onClick={() => addStandardWallet('sol')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">SOL</button>
                            <button disabled={isAdding} onClick={() => addStandardWallet('bsc')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">BNB</button>
                            <button disabled={isAdding} onClick={() => addStandardWallet('base')} className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white">Base</button>
                        </div>
                        <div className="border-t border-white/10 my-3"></div>
                        <div className="space-y-2">
                            <div className="text-white/70 text-sm">Custom EVM Chain</div>
                            <input className="input-field" placeholder="Name" value={customChain.name} onChange={(e)=>setCustomChain(c=>({...c,name:e.target.value}))} />
                            <input className="input-field" placeholder="Nickname (optional)" value={customChain.nickname} onChange={(e)=>setCustomChain(c=>({...c,nickname:e.target.value}))} />
                            <input className="input-field" placeholder="Symbol" value={customChain.symbol} onChange={(e)=>setCustomChain(c=>({...c,symbol:e.target.value}))} />
                            <input className="input-field" placeholder="Chain ID (number)" value={customChain.chainId} onChange={(e)=>setCustomChain(c=>({...c,chainId:e.target.value}))} />
                            <input className="input-field" placeholder="RPC URL" value={customChain.rpcUrl} onChange={(e)=>setCustomChain(c=>({...c,rpcUrl:e.target.value}))} />
                            <input className="input-field" placeholder="Block Explorer URL (optional)" value={customChain.blockExplorerUrl} onChange={(e)=>setCustomChain(c=>({...c,blockExplorerUrl:e.target.value}))} />
                            <input className="input-field" placeholder="Icon URL (optional)" value={customChain.iconUrl} onChange={(e)=>setCustomChain(c=>({...c,iconUrl:e.target.value}))} />
                        </div>
                        <div className="flex items-center gap-2 mt-4">
                            <button disabled={isAdding} onClick={addCustomEvmWallet} className="flex-1 bg-gradient-to-r from-[#7C3AED] to-[#A78BFA] text-white py-2 rounded-2xl font-semibold">{isAdding ? 'Adding...' : 'Add Custom EVM'}</button>
                            <button disabled={isAdding} onClick={()=>setShowAddModal(false)} className="px-4 py-2 rounded-2xl bg-white/10 text-white">Cancel</button>
                        </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Edit Wallet Modal */}
            {showEditModal && (
                <div className="fixed inset-0 z-[10001] flex items-center justify-center p-4">
                    <div className="absolute inset-0 bg-black/60" onClick={() => setShowEditModal(false)}></div>
                    <div className="relative rounded-2xl overflow-hidden w-full max-w-md max-h-[90vh] overflow-y-auto">
                        <div className="bg-gradient-to-r from-[#7C3AED] to-[#A78BFA] p-5">
                            <h3 className="text-white font-semibold text-lg">Edit Wallet</h3>
                        </div>
                        <div className="bg-[#1D1434] p-6 border-t border-white/10">
                            {/* Wallet Name */}
                            <div className="mb-6">
                                <label className="text-white/70 text-sm mb-2 block">Wallet Name</label>
                                <input 
                                    type="text"
                                    className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-white/40 focus:outline-none focus:border-purple-400"
                                    placeholder="My Wallet"
                                    value={editWalletName}
                                    onChange={(e) => setEditWalletName(e.target.value)}
                                />
                            </div>

                            {/* Profile Image Selection */}
                            <div className="mb-6">
                                <label className="text-white/70 text-sm mb-3 block">Profile Image</label>
                                <div className="grid grid-cols-4 gap-3 max-h-[300px] overflow-y-auto p-2">
                                    {pfpImages.map((p) => (
                                        <button
                                            key={p.id}
                                            onClick={() => setSelectedProfileImage(p.id)}
                                            className={`w-full aspect-square rounded-xl overflow-hidden transition-all ${
                                                selectedProfileImage === p.id 
                                                    ? 'ring-4 ring-purple-400 scale-105' 
                                                    : 'hover:scale-105 opacity-90 hover:opacity-100'
                                            }`}
                                        >
                                            <img src={p.src} alt={`pfp-${p.id}`} className="w-full h-full object-cover" />
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex items-center gap-2">
                                <button 
                                    onClick={handleSaveEdit}
                                    className="flex-1 bg-gradient-to-r from-[#7C3AED] to-[#A78BFA] text-white py-3 rounded-2xl font-semibold hover:shadow-lg transition-shadow"
                                >
                                    Save Changes
                                </button>
                                <button 
                                    onClick={() => setShowEditModal(false)}
                                    className="px-6 py-3 rounded-2xl bg-white/10 text-white hover:bg-white/20 transition-colors"
                                >
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default WalletDropdown;

