// profileImages.js - Profile image generation and library

/**
 * Default profile image library with gradient combinations
 */
// Legacy gradient/emoji set retained for fallback or other UIs
export const defaultProfileImages = [
    { id: 1, gradient: 'from-purple-500 to-pink-500', emoji: '🦄' },
    { id: 2, gradient: 'from-blue-500 to-cyan-500', emoji: '🐋' },
    { id: 3, gradient: 'from-green-500 to-teal-500', emoji: '🌲' },
    { id: 4, gradient: 'from-yellow-500 to-orange-500', emoji: '☀️' },
    { id: 5, gradient: 'from-red-500 to-pink-500', emoji: '🔥' },
    { id: 6, gradient: 'from-indigo-500 to-purple-700', emoji: '🎮' },
    { id: 7, gradient: 'from-cyan-500 to-blue-600', emoji: '🌊' },
    { id: 8, gradient: 'from-emerald-500 to-green-600', emoji: '🍀' },
    { id: 9, gradient: 'from-orange-500 to-red-500', emoji: '🦊' },
    { id: 10, gradient: 'from-pink-500 to-purple-600', emoji: '🦋' },
    { id: 11, gradient: 'from-teal-500 to-emerald-500', emoji: '🐢' },
    { id: 12, gradient: 'from-violet-500 to-purple-700', emoji: '🎨' },
    { id: 13, gradient: 'from-sky-500 to-blue-500', emoji: '✈️' },
    { id: 14, gradient: 'from-lime-500 to-green-600', emoji: '🌿' },
    { id: 15, gradient: 'from-amber-500 to-orange-600', emoji: '⚡' },
    { id: 16, gradient: 'from-rose-500 to-red-600', emoji: '🌹' },
    { id: 17, gradient: 'from-fuchsia-500 to-pink-600', emoji: '💎' },
    { id: 18, gradient: 'from-blue-400 to-indigo-600', emoji: '🌌' },
    { id: 19, gradient: 'from-green-400 to-cyan-500', emoji: '🍃' },
    { id: 20, gradient: 'from-yellow-400 to-amber-500', emoji: '🌟' },
    { id: 21, gradient: 'from-red-400 to-rose-600', emoji: '🎯' },
    { id: 22, gradient: 'from-purple-400 to-violet-600', emoji: '🎭' },
    { id: 23, gradient: 'from-cyan-400 to-teal-500', emoji: '🐠' },
    { id: 24, gradient: 'from-orange-400 to-yellow-500', emoji: '🍊' },
];

/**
 * Public pfps (avatar images) available under /public/pfps
 * Ids are 0..11 mapping to actual files.
 */
export const pfpImages = [
    { id: 0, src: '/pfps/sprite.png' },
    { id: 1, src: '/pfps/sprite (1).png' },
    { id: 2, src: '/pfps/sprite (2).png' },
    { id: 3, src: '/pfps/sprite (3).png' },
    { id: 4, src: '/pfps/sprite (4).png' },
    { id: 5, src: '/pfps/sprite (5).png' },
    { id: 6, src: '/pfps/sprite (6).png' },
    { id: 7, src: '/pfps/sprite (7).png' },
    { id: 8, src: '/pfps/sprite (8).png' },
    { id: 9, src: '/pfps/sprite (9).png' },
    { id: 10, src: '/pfps/sprite (10).png' },
    { id: 11, src: '/pfps/sprite (11).png' },
];

/**
 * Generate a deterministic profile image based on wallet address
 * @param {string} address - Wallet address
 * @returns {Object} Profile image configuration
 */
export const generateProfileFromAddress = (address) => {
    if (!address) {
        return defaultProfileImages[0];
    }
    
    // Use address hash to deterministically select a profile image
    let hash = 0;
    for (let i = 0; i < address.length; i++) {
        hash = ((hash << 5) - hash) + address.charCodeAt(i);
        hash = hash & hash; // Convert to 32bit integer
    }
    
    const index = Math.abs(hash) % defaultProfileImages.length;
    return defaultProfileImages[index];
};

/**
 * Get profile image for a wallet
 * @param {Object} wallet - Wallet object
 * @param {string} walletKey - Wallet key
 * @returns {Object} Profile image configuration
 */
export const getWalletProfile = (wallet, walletKey) => {
    // Check if wallet has custom profile image
    if (wallet?.profileImage) {
        const found = defaultProfileImages.find(p => p.id === wallet.profileImage);
        if (found) return found;
    }
    
    // Generate from address
    return generateProfileFromAddress(wallet?.address || walletKey);
};

/**
 * Resolve a PFP image for a wallet (for UI avatars)
 * Falls back to a deterministic selection from `pfpImages`.
 */
export const getWalletPfp = (wallet, walletKey) => {
    // If a custom profileImage id exists, try to map to pfps list by cycling
    if (typeof wallet?.profileImage === 'number') {
        const idx = Math.abs(wallet.profileImage) % pfpImages.length;
        return pfpImages[idx];
    }

    // Deterministic selection based on address or key
    const base = wallet?.address || walletKey || '';
    let hash = 0;
    for (let i = 0; i < base.length; i++) {
        hash = ((hash << 5) - hash) + base.charCodeAt(i);
        hash = hash & hash;
    }
    const index = Math.abs(hash) % pfpImages.length;
    return pfpImages[index];
};

/**
 * Save wallet profile image selection
 * @param {string} walletKey - Wallet key
 * @param {number} profileImageId - Selected profile image ID
 */
export const saveWalletProfile = (walletKey, profileImageId) => {
    try {
        const data = JSON.parse(localStorage.getItem('crackerWallet') || '{}');
        if (!data.wallets || !data.wallets[walletKey]) {
            throw new Error('Wallet not found');
        }
        
        data.wallets[walletKey].profileImage = profileImageId;
        localStorage.setItem('crackerWallet', JSON.stringify(data));
        return true;
    } catch (error) {
        console.error('Failed to save wallet profile:', error);
        return false;
    }
};

/**
 * Save wallet custom name
 * @param {string} walletKey - Wallet key
 * @param {string} customName - Custom wallet name
 */
export const saveWalletName = (walletKey, customName) => {
    try {
        const data = JSON.parse(localStorage.getItem('crackerWallet') || '{}');
        if (!data.wallets || !data.wallets[walletKey]) {
            throw new Error('Wallet not found');
        }
        
        data.wallets[walletKey].customName = customName;
        localStorage.setItem('crackerWallet', JSON.stringify(data));
        return true;
    } catch (error) {
        console.error('Failed to save wallet name:', error);
        return false;
    }
};

/**
 * Get wallet display name
 * @param {Object} wallet - Wallet object
 * @param {string} walletKey - Wallet key
 * @param {number} index - Wallet index in list
 * @returns {string} Display name
 */
export const getWalletDisplayName = (wallet, walletKey, index) => {
    if (wallet?.customName) {
        return wallet.customName;
    }
    return `wallet-${index + 1}`;
};
