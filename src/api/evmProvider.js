// evmProvider.js - Unified EVM provider management for all EVM chains
import { ethers } from 'ethers';
import { getChainById } from '../config/chainRegistry';

/**
 * Centralized EVM provider service
 * Handles provider creation for all EVM chains (Ethereum, BSC, Polygon, Base, Arbitrum, etc.)
 */
class EVMProviderService {
    constructor() {
        this.providers = new Map(); // Cache providers by chain ID
        this.isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        this.baseUrl = this.isLocalhost ? `${window.location.protocol}//${window.location.host}` : '';
    }

    /**
     * Get RPC URL for a chain with proxy support in development
     */
    getRpcUrl(chainId, customRpc = null) {
        // If custom RPC provided, use it directly
        if (customRpc) {
            return customRpc;
        }

        // In production, use public RPCs directly
        if (!this.isLocalhost) {
            return this.getPublicRpc(chainId);
        }

        // In development, use Vite proxy for Ethereum mainnet to avoid CORS
        if (chainId === 1) {
            return `${this.baseUrl}/ethrpc`;
        }

        // For other chains in development, use public RPCs (most don't have CORS issues)
        return this.getPublicRpc(chainId);
    }

    /**
     * Get public RPC URL for a chain with fallbacks
     */
    getPublicRpc(chainId) {
        const rpcMap = {
            1: [ // Ethereum - multiple reliable fallbacks
                'https://rpc.ankr.com/eth',
                'https://eth.llamarpc.com',
                'https://cloudflare-eth.com',
                'https://ethereum.publicnode.com',
                'https://eth-mainnet.public.blastapi.io'
            ],
            56: [ // BSC
                'https://bsc-dataseed.binance.org',
                'https://bsc-dataseed1.binance.org',
                'https://rpc.ankr.com/bsc'
            ],
            137: [ // Polygon
                'https://polygon-rpc.com',
                'https://rpc.ankr.com/polygon',
                'https://polygon-mainnet.public.blastapi.io'
            ],
            8453: [ // Base
                'https://base.llamarpc.com',
                'https://base-mainnet.public.blastapi.io',
                'https://mainnet.base.org'
            ],
            42161: [ // Arbitrum
                'https://arb1.arbitrum.io/rpc',
                'https://rpc.ankr.com/arbitrum'
            ],
            10: [ // Optimism
                'https://mainnet.optimism.io',
                'https://rpc.ankr.com/optimism'
            ],
            43114: [ // Avalanche
                'https://api.avax.network/ext/bc/C/rpc',
                'https://rpc.ankr.com/avalanche'
            ],
            // Testnets
            11155111: ['https://rpc.sepolia.org', 'https://rpc2.sepolia.org'], // Sepolia
        };

        const rpcs = rpcMap[chainId];
        return rpcs ? rpcs[0] : null; // Return first RPC, fallbacks handled by tryMultipleRpcs
    }

    /**
     * Get all RPC fallbacks for a chain
     */
    getRpcFallbacks(chainId) {
        const rpcMap = {
            1: [ // Ethereum
                'https://rpc.ankr.com/eth',
                'https://eth.llamarpc.com',
                'https://cloudflare-eth.com',
                'https://ethereum.publicnode.com',
                'https://eth-mainnet.public.blastapi.io'
            ],
            56: [ // BSC
                'https://bsc-dataseed.binance.org',
                'https://bsc-dataseed1.binance.org',
                'https://rpc.ankr.com/bsc'
            ],
            137: [ // Polygon
                'https://polygon-rpc.com',
                'https://rpc.ankr.com/polygon',
                'https://polygon-mainnet.public.blastapi.io'
            ],
            8453: [ // Base
                'https://base.llamarpc.com',
                'https://base-mainnet.public.blastapi.io',
                'https://mainnet.base.org'
            ],
            42161: [ // Arbitrum
                'https://arb1.arbitrum.io/rpc',
                'https://rpc.ankr.com/arbitrum'
            ],
            10: [ // Optimism
                'https://mainnet.optimism.io',
                'https://rpc.ankr.com/optimism'
            ],
            43114: [ // Avalanche
                'https://api.avax.network/ext/bc/C/rpc',
                'https://rpc.ankr.com/avalanche'
            ],
            11155111: ['https://rpc.sepolia.org', 'https://rpc2.sepolia.org'],
        };

        return rpcMap[chainId] || [];
    }

    /**
     * Get or create a provider for a specific chain
     */
    getProvider(chainId, customRpc = null) {
        const cacheKey = customRpc || chainId;
        
        // Return cached provider if exists
        if (this.providers.has(cacheKey)) {
            return this.providers.get(cacheKey);
        }

        // Get RPC URL
        const rpcUrl = this.getRpcUrl(chainId, customRpc);
        
        if (!rpcUrl) {
            throw new Error(`No RPC URL available for chain ID ${chainId}`);
        }

        // Create new provider
        const provider = new ethers.JsonRpcProvider(rpcUrl);
        
        // Cache it
        this.providers.set(cacheKey, provider);
        
        return provider;
    }

    /**
     * Get provider for a chain by its identifier (eth, bsc, polygon, etc.)
     */
    getProviderByChainId(chainIdOrIdentifier, customRpc = null) {
        // If it's a number, use it directly
        if (typeof chainIdOrIdentifier === 'number') {
            return this.getProvider(chainIdOrIdentifier, customRpc);
        }

        // Map chain identifiers to chain IDs
        const chainMap = {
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

        const numericChainId = chainMap[chainIdOrIdentifier?.toLowerCase()];
        
        if (!numericChainId) {
            throw new Error(`Unknown chain identifier: ${chainIdOrIdentifier}`);
        }

        return this.getProvider(numericChainId, customRpc);
    }

    /**
     * Fetch ERC-20 token balance with automatic RPC fallback
     */
    async getERC20Balance(chainId, tokenAddress, walletAddress, decimals = 18, customRpc = null) {
        try {
            const erc20ABI = [
                'function balanceOf(address owner) view returns (uint256)',
                'function decimals() view returns (uint8)'
            ];
            
            // Try custom RPC first if provided
            if (customRpc) {
                try {
                    console.log(`Trying custom RPC: ${customRpc}`);
                    const network = ethers.Network.from(chainId);
                    const provider = new ethers.JsonRpcProvider(customRpc, network, { staticNetwork: network });
                    const contract = new ethers.Contract(tokenAddress, erc20ABI, provider);
                    
                    let tokenDecimals = decimals;
                    if (decimals === 18) {
                        try {
                            tokenDecimals = await contract.decimals();
                        } catch (err) {
                            console.warn('Could not fetch decimals, using default (18)');
                        }
                    }
                    
                    const balance = await contract.balanceOf(walletAddress);
                    const formattedBalance = parseFloat(ethers.formatUnits(balance, tokenDecimals));
                    
                    console.log(`Successfully fetched balance from custom RPC`);
                    return { balance: formattedBalance, decimals: tokenDecimals };
                } catch (err) {
                    console.warn('Custom RPC failed, trying fallbacks:', err.message);
                }
            }
            
            // Try multiple RPCs with fallback
            const rpcs = this.getRpcFallbacks(chainId);
            
            // In localhost, prepend the proxy URL for Ethereum
            if (this.isLocalhost && chainId === 1) {
                rpcs.unshift(`${this.baseUrl}/ethrpc`);
            }
            
            let lastError = null;
            
            for (let i = 0; i < rpcs.length; i++) {
                const rpc = rpcs[i];
                try {
                    console.log(`Trying RPC ${i + 1}/${rpcs.length}: ${rpc.substring(0, 50)}...`);
                    
                    // Create network object to bypass detection
                    const network = ethers.Network.from(chainId);
                    const provider = new ethers.JsonRpcProvider(rpc, network, { staticNetwork: network });
                    
                    const contract = new ethers.Contract(tokenAddress, erc20ABI, provider);
                    
                    // Try to get balance first (main goal)
                    const balance = await Promise.race([
                        contract.balanceOf(walletAddress),
                        new Promise((_, reject) => 
                            setTimeout(() => reject(new Error('Timeout')), 8000)
                        )
                    ]);
                    
                    // Get decimals if needed
                    let tokenDecimals = decimals;
                    if (decimals === 18) {
                        try {
                            tokenDecimals = await Promise.race([
                                contract.decimals(),
                                new Promise((_, reject) => 
                                    setTimeout(() => reject(new Error('Timeout')), 3000)
                                )
                            ]);
                        } catch (err) {
                            console.warn('Could not fetch decimals, using default (18)');
                            tokenDecimals = 18;
                        }
                    }
                    
                    const formattedBalance = parseFloat(ethers.formatUnits(balance, tokenDecimals));
                    
                    console.log(`✓ Success with RPC ${i + 1}: Balance = ${formattedBalance}`);
                    return { balance: formattedBalance, decimals: tokenDecimals };
                } catch (err) {
                    console.warn(`✗ RPC ${i + 1} failed:`, err.message);
                    lastError = err;
                    
                    // Small delay before trying next RPC to avoid hammering
                    if (i < rpcs.length - 1) {
                        await new Promise(resolve => setTimeout(resolve, 300));
                    }
                    continue;
                }
            }
            
            throw lastError || new Error('All RPC endpoints failed');
        } catch (error) {
            console.error(`ERC-20 balance fetch failed for chain ${chainId}:`, error.message);
            throw error;
        }
    }

    /**
     * Fetch native balance (ETH, BNB, MATIC, etc.)
     */
    async getNativeBalance(chainId, walletAddress, customRpc = null) {
        try {
            const provider = this.getProvider(chainId, customRpc);
            const balance = await provider.getBalance(walletAddress);
            return parseFloat(ethers.formatEther(balance));
        } catch (error) {
            console.error(`Native balance fetch failed for chain ${chainId}:`, error.message);
            throw error;
        }
    }

    /**
     * Get token info (name, symbol, decimals)
     */
    async getTokenInfo(chainId, tokenAddress, customRpc = null) {
        try {
            const provider = this.getProvider(chainId, customRpc);
            
            const erc20ABI = [
                'function name() view returns (string)',
                'function symbol() view returns (string)',
                'function decimals() view returns (uint8)'
            ];
            
            const contract = new ethers.Contract(tokenAddress, erc20ABI, provider);
            
            const [name, symbol, decimals] = await Promise.all([
                contract.name().catch(() => 'Unknown'),
                contract.symbol().catch(() => 'UNK'),
                contract.decimals().catch(() => 18)
            ]);
            
            return { name, symbol, decimals };
        } catch (error) {
            console.error(`Token info fetch failed for chain ${chainId}:`, error.message);
            throw error;
        }
    }

    /**
     * Clear cached provider (useful when switching networks or on error)
     */
    clearProvider(chainId, customRpc = null) {
        const cacheKey = customRpc || chainId;
        this.providers.delete(cacheKey);
    }

    /**
     * Clear all cached providers
     */
    clearAllProviders() {
        this.providers.clear();
    }
}

// Export singleton instance
const evmProviderService = new EVMProviderService();
export default evmProviderService;
