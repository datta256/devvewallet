// walletService.js - Production multichain wallet generation
import * as bip39 from 'bip39';
import { ethers } from 'ethers';
import * as bitcoin from 'bitcoinjs-lib';
import { BIP32Factory } from 'bip32';
import * as ecc from 'tiny-secp256k1';
import { Keypair, PublicKey } from '@solana/web3.js';
import { derivePath } from 'ed25519-hd-key';
import { getNetworkMode, getChainById } from '../config/chainRegistry';

// Initialize BIP32 with the elliptic curve library
const bip32 = BIP32Factory(ecc);

/**
 * Production wallet service for multichain support
 * Generates real BTC and ETH wallets from seed phrases
 */
export class WalletService {
    
    /**
     * Generate a new 12-word BIP39 mnemonic
     * @returns {string} 12-word seed phrase
     */
    static generateSeedPhrase() {
        try {
            console.log('WalletService: Generating seed phrase...');
            const mnemonic = bip39.generateMnemonic();
            console.log('WalletService: Generated mnemonic:', mnemonic ? 'Success' : 'Failed');
            return mnemonic;
        } catch (error) {
            console.error('WalletService: Error in generateEthereumWallet:', error);
            throw new Error(`Ethereum wallet generation failed: ${error.message}`);
        }
    }

    /**
     * Generate Solana wallet from seed phrase
     * @param {string} mnemonic - BIP39 seed phrase
     * @param {number} accountIndex - Account index (default 0)
     * @returns {Object} Solana wallet object
     */
    static generateSolanaWallet(mnemonic, accountIndex = 0) {
        try {
            console.log('WalletService: Generating Solana wallet with account index:', accountIndex);
            
            // Generate seed from mnemonic
            const seed = bip39.mnemonicToSeedSync(mnemonic);
            
            // Derive Solana wallet using standard derivation path
            // m/44'/501'/0'/0' - 501 is Solana's coin type
            const derivationPath = `m/44'/501'/${accountIndex}'/0'`;
            const derived = derivePath(derivationPath, seed.toString('hex'));
            
            // Create Solana keypair from derived key
            const keypair = Keypair.fromSeed(derived.key);
            
            const solChain = getChainById('sol');
            const wallet = {
                address: keypair.publicKey.toString(),
                publicKey: keypair.publicKey.toString(),
                privateKey: Buffer.from(keypair.secretKey).toString('hex'),
                type: 'solana',
                chainId: solChain?.chainId || 'mainnet-beta',
                derivationPath: derivationPath,
                accountIndex: accountIndex
            };
            
            console.log('WalletService: Generated Solana wallet:', wallet.address);
            return wallet;
            
        } catch (error) {
            console.error('WalletService: Error in generateSolanaWallet:', error);
            throw new Error(`Solana wallet generation failed: ${error.message}`);
        }
    }

    /**
     * Validate a BIP39 mnemonic
     * @param {string} mnemonic - The seed phrase to validate
     * @returns {boolean} True if valid
     */
    static validateSeedPhrase(mnemonic) {
        return bip39.validateMnemonic(mnemonic);
    }

    /**
     * Generate Bitcoin wallet from seed phrase
     * @param {string} mnemonic - BIP39 seed phrase
     * @param {number} accountIndex - Account index (default 0)
     * @returns {Object} Bitcoin wallet object
     */
    static generateBitcoinWallet(mnemonic, accountIndex = 0) {
        try {
            // Generate seed from mnemonic
            const seed = bip39.mnemonicToSeedSync(mnemonic);
            
            // Create root key using BIP32
            const root = bip32.fromSeed(seed);
            
            // Derive path: m/84'/coinType'/0'/0/accountIndex (BIP84 - Native SegWit)
            const mode = getNetworkMode();
            const coinType = mode === 'testnet' ? 1 : 0;
            const path = `m/84'/${coinType}'/0'/0/${accountIndex}`;
            const child = root.derivePath(path);
            
            // Generate P2WPKH address (Native SegWit)
            const { address } = bitcoin.payments.p2wpkh({ 
                pubkey: child.publicKey,
                network: mode === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin 
            });
            
            return {
                address,
                privateKey: child.privateKey.toString('hex'),
                publicKey: child.publicKey.toString('hex'),
                path,
                network: mode === 'testnet' ? 'testnet' : 'mainnet',
                type: 'P2WPKH'
            };
        } catch (error) {
            throw new Error(`Failed to generate Bitcoin wallet: ${error.message}`);
        }
    }

    /**
     * Generate Ethereum wallet from seed phrase
     * @param {string} mnemonic - BIP39 seed phrase
     * @param {number} accountIndex - Account index (default 0)
     * @returns {Object} Ethereum wallet object
     */
    static generateEthereumWallet(mnemonic, accountIndex = 0) {
        try {
            // Create wallet from mnemonic
            const wallet = ethers.Wallet.fromPhrase(mnemonic);
            
            // For HD derivation, we need to derive from the master seed
            const path = `m/44'/60'/0'/0/${accountIndex}`;
            
            // Create HD node from mnemonic and derive path
            const hdNode = ethers.HDNodeWallet.fromMnemonic(
                ethers.Mnemonic.fromPhrase(mnemonic),
                path
            );
            
            return {
                address: hdNode.address,
                privateKey: hdNode.privateKey,
                publicKey: hdNode.publicKey,
                path,
                network: getNetworkMode() === 'testnet' ? 'testnet' : 'mainnet',
                type: 'EOA' // Externally Owned Account
            };
        } catch (error) {
            throw new Error(`Failed to generate Ethereum wallet: ${error.message}`);
        }
    }

    /**
     * Generate wallets for all supported chains
     * @param {string} mnemonic - BIP39 seed phrase
     * @returns {Object} Object containing wallets for all chains
     */
    static generateMultiChainWallets(mnemonic) {
        if (!this.validateSeedPhrase(mnemonic)) {
            throw new Error('Invalid seed phrase provided');
        }

        try {
            const wallets = {};
            
            // Generate Bitcoin wallet
            wallets.btc = this.generateBitcoinWallet(mnemonic);
            wallets.btc.chainId = 'bitcoin';
            wallets.btc.symbol = 'BTC';
            wallets.btc.balance = '0';
            
            // Generate Ethereum wallet
            wallets.eth = this.generateEthereumWallet(mnemonic);
            wallets.eth.chainId = 'ethereum';
            wallets.eth.symbol = 'ETH';
            wallets.eth.balance = '0';
            
            // Generate Solana wallet
            wallets.sol = this.generateSolanaWallet(mnemonic);
            // chainId already set via registry
            wallets.sol.symbol = 'SOL';
            wallets.sol.balance = '0';
            
            // DevvE wallet (requires separate authentication)
            wallets.devve = {
                address: null,
                authenticated: false,
                chainId: 'devve',
                symbol: 'DVT',
                type: 'devve',
                requiresAuth: true
            };

            return wallets;
        } catch (error) {
            throw new Error(`Failed to generate multichain wallets: ${error.message}`);
        }
    }

    /**
     * Save encrypted wallets to localStorage
     * @param {Object} wallets - Wallet objects
     * @param {string} encryptedKeys - Encrypted private keys
     * @param {string} encryptedSeedPhrase - Encrypted seed phrase
     */
    static saveWalletsToStorage(wallets, encryptedKeys, encryptedSeedPhrase) {
        try {
            console.log('WalletService: Saving wallets to storage...');
            const walletData = {
                wallets: {
                    btc: {
                        address: wallets.btc.address,
                        chainId: wallets.btc.chainId,
                        symbol: wallets.btc.symbol,
                        type: wallets.btc.type,
                        encrypted: true
                    },
                    eth: {
                        address: wallets.eth.address,
                        chainId: wallets.eth.chainId,
                        symbol: wallets.eth.symbol,
                        type: wallets.eth.type,
                        encrypted: true
                    },
                    sol: {
                        address: wallets.sol.address,
                        chainId: wallets.sol.chainId,
                        symbol: wallets.sol.symbol,
                        type: wallets.sol.type,
                        encrypted: true
                    },
                    devve: wallets.devve
                },
                encryptedKeys: encryptedKeys,
                encryptedSeedPhrase: encryptedSeedPhrase,
                timestamp: Date.now(),
                version: '1.0'
            };

            console.log('WalletService: Wallet data to save:', {
                walletsCount: Object.keys(walletData.wallets).length,
                hasEncryptedKeys: !!encryptedKeys,
                hasEncryptedSeedPhrase: !!encryptedSeedPhrase
            });

            localStorage.setItem('crackerWallet', JSON.stringify(walletData));
            console.log('WalletService: Successfully saved to localStorage');
            
            // Verify the save worked
            const savedData = localStorage.getItem('crackerWallet');
            console.log('WalletService: Verification - data in localStorage:', savedData ? 'Found' : 'Not found');
            if (savedData) {
                const parsed = JSON.parse(savedData);
                console.log('WalletService: Verification - parsed data has encryptedSeedPhrase:', !!parsed.encryptedSeedPhrase);
            }
        } catch (error) {
            console.error('WalletService: Failed to save wallets:', error);
            throw new Error(`Failed to save wallets to storage: ${error.message}`);
        }
    }

    /**
     * Load wallet data from localStorage
     * @returns {Object|null} Wallet data or null if not found
     */
    static loadWalletsFromStorage() {
        try {
            console.log('WalletService: Loading wallet data from localStorage...');
            const data = localStorage.getItem('crackerWallet');
            console.log('WalletService: Raw data from localStorage:', data ? 'Found' : 'Not found');
            
            if (data) {
                const parsed = JSON.parse(data);
                console.log('WalletService: Parsed wallet data keys:', Object.keys(parsed));
                return parsed;
            }
            return null;
        } catch (error) {
            console.error('Failed to load wallets from storage:', error);
            return null;
        }
    }

    /**
     * Check if wallet exists in storage
     * @returns {boolean} True if wallet exists
     */
    static walletExists() {
        const data = localStorage.getItem('crackerWallet');
        console.log('WalletService: walletExists check - data found:', data ? 'Yes' : 'No');
        return !!data;
    }

    /**
     * Clear wallet data from storage
     */
    static clearWalletStorage() {
        localStorage.removeItem('crackerWallet');
        sessionStorage.clear();
    }

    /**
     * Verify password against stored wallet
     * @param {string} password - Password to verify
     * @returns {boolean} True if password is correct
     */
    static async verifyPassword(password, encryptModule) {
        try {
            console.log('WalletService: Verifying password...');
            const walletData = this.loadWalletsFromStorage();
            
            if (!walletData) {
                console.log('WalletService: No wallet data found');
                return false;
            }
            
            if (!walletData.encryptedSeedPhrase) {
                console.log('WalletService: No encrypted seed phrase found');
                return false;
            }

            console.log('WalletService: Attempting to decrypt seed phrase...');
            const { decryptToken } = encryptModule;
            
            // Try to decrypt the seed phrase to verify password
            const decryptedSeedPhrase = await decryptToken(walletData.encryptedSeedPhrase, password);
            console.log('WalletService: Decryption successful:', decryptedSeedPhrase ? 'Yes' : 'No');
            
            return !!decryptedSeedPhrase;
        } catch (error) {
            console.log('WalletService: Password verification failed:', error.message);
            return false;
        }
    }

    /**
     * Load decrypted seed phrase using password
     * @param {string} password - User password
     * @param {Object} encryptModule - Encryption module
     * @returns {string} Decrypted seed phrase
     */
    static async loadSeedPhrase(password, encryptModule) {
        try {
            const walletData = this.loadWalletsFromStorage();
            if (!walletData || !walletData.encryptedSeedPhrase) {
                throw new Error('No wallet found');
            }

            const { decryptToken } = encryptModule;
            return await decryptToken(walletData.encryptedSeedPhrase, password);
        } catch (error) {
            throw new Error(`Failed to decrypt seed phrase: ${error.message}`);
        }
    }

    /**
     * Add a new wallet to storage
     * @param {string} chainId - Chain identifier (btc, eth, etc.)
     * @param {Object} walletData - Wallet data to store
     * @returns {boolean} Success status
     */
    static addWalletToStorage(chainId, walletData) {
        try {
            console.log('WalletService: Adding wallet to storage:', chainId);
            
            // Load existing data
            const existingData = this.loadWalletsFromStorage() || {};
            
            // Initialize wallets object if it doesn't exist
            if (!existingData.wallets) {
                existingData.wallets = {};
            }

            // Find next available key for this chain
            let walletKey = chainId;
            let counter = 1;
            
            // Check if base chainId already exists
            if (existingData.wallets[chainId]) {
                // Find next available numbered key (btc_1, btc_2, etc.)
                while (existingData.wallets[`${chainId}_${counter}`]) {
                    counter++;
                }
                walletKey = `${chainId}_${counter}`;
            }
            
            console.log('WalletService: Using wallet key:', walletKey);
            
            // Add the new wallet with unique key
            existingData.wallets[walletKey] = walletData;
            
            // Save back to storage
            localStorage.setItem('crackerWallet', JSON.stringify(existingData));
            console.log('WalletService: Successfully added wallet for key:', walletKey);
            
            return true;
        } catch (error) {
            console.error('WalletService: Failed to add wallet to storage:', error);
            return false;
        }
    }

    /**
     * Generate wallet for a specific chain
     * @param {string} chainId - Chain identifier (btc, eth)
     * @param {string} seedPhrase - BIP39 seed phrase
     * @param {number} accountIndex - Account index (default 0)
     * @returns {Object|null} Generated wallet data
     */
    static generateWallet(chainId, seedPhrase, accountIndex = 0) {
        try {
            console.log('WalletService: Generating wallet for chain:', chainId);
            
            switch (chainId) {
                case 'btc':
                    return this.generateBitcoinWallet(seedPhrase, accountIndex);
                case 'eth':
                case 'bsc':
                case 'base':
                case 'polygon':
                case 'avalanche':
                case 'arbitrum':
                case 'optimism':
                    return this.generateEthereumWallet(seedPhrase, accountIndex);
                case 'sol':
                case 'solana':
                    return this.generateSolanaWallet(seedPhrase, accountIndex);
                default:
                    console.error('WalletService: Unsupported chain:', chainId);
                    return null;
            }
        } catch (error) {
            console.error('WalletService: Failed to generate wallet:', error);
            return null;
        }
    }

    /**
     * Generate wallet for custom EVM chain
     * @param {string} mnemonic - BIP39 seed phrase
     * @param {Object} customChain - Custom chain configuration
     * @param {number} accountIndex - Account index (default 0)
     * @returns {Object} Custom chain wallet object
     */
    static generateCustomChainWallet(mnemonic, customChain, accountIndex = 0) {
        try {
            // For now, all custom chains are assumed to be EVM compatible
            // Generate the same way as Ethereum but with custom chain info
            const wallet = this.generateEthereumWallet(mnemonic, accountIndex);
            
            return {
                ...wallet,
                chainId: customChain.chainId,
                chainName: customChain.name,
                symbol: customChain.symbol,
                nickname: customChain.nickname || '',
                rpcUrl: customChain.rpcUrl,
                blockExplorerUrl: customChain.blockExplorerUrl,
                iconUrl: customChain.iconUrl,
                balance: '0',
                type: 'custom',
                customChain: true
            };
        } catch (error) {
            throw new Error(`Failed to generate custom chain wallet: ${error.message}`);
        }
    }

    /**
     * Add custom chain wallet to existing wallet data
     * @param {Object} customChain - Custom chain configuration
     * @param {string} password - User password for encryption
     * @returns {Promise<boolean>} Success status
     */
    static async addCustomChainWallet(customChain, password) {
        try {
            // Get existing wallet data
            const walletData = JSON.parse(localStorage.getItem('crackerWallet') || '{}');
            
            if (!walletData.encryptedSeedPhrase) {
                throw new Error('No wallet found. Please create a wallet first.');
            }

            // Import and use encryption utilities
            const { useEncryption } = await import('../hooks/useEncryption.js');
            const { decryptToken, encryptToken } = useEncryption();
            
            // Decrypt the seed phrase
            const seedPhrase = await decryptToken(walletData.encryptedSeedPhrase, password);
            
            // Generate wallet for custom chain
            const customWallet = this.generateCustomChainWallet(seedPhrase, customChain);
            
            // Create wallet key
            const walletKey = `custom_${customChain.chainId}_${Date.now()}`;
            
            // Add to wallets object
            walletData.wallets = walletData.wallets || {};
            walletData.wallets[walletKey] = {
                address: customWallet.address,
                chainId: customChain.chainId,
                chainName: customChain.name,
                symbol: customChain.symbol,
                type: 'custom',
                customChain: true,
                rpcUrl: customChain.rpcUrl,
                blockExplorerUrl: customChain.blockExplorerUrl,
                iconUrl: customChain.iconUrl,
                nickname: customChain.nickname || '',
                balance: '0',
                encrypted: true
            };
            
            // Encrypt and add private key
            walletData.encryptedKeys = walletData.encryptedKeys || {};
            walletData.encryptedKeys[walletKey] = await encryptToken(customWallet.privateKey, password);
            
            // Save updated wallet data
            localStorage.setItem('crackerWallet', JSON.stringify(walletData));
            
            return true;
        } catch (error) {
            console.error('Failed to add custom chain wallet:', error);
            throw error;
        }
    }
}