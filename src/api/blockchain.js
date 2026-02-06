// blockchain.js - Adapter-based API service for fetching blockchain data

/**
 * Blockchain API service for fetching balances and transaction data
 * Uses centralized BalanceService for reliable API-based balance fetching
 */
import { getChainById } from '../config/chainRegistry';
import { getAdapter } from '../adapters/index';
import BalanceService from './balanceService';

export class BlockchainAPI {
    
    /**
     * Fetch Bitcoin balance for an address
     * Uses BalanceService with API-based fetching
     * @param {string} address - Bitcoin address
     * @returns {Promise<number>} Balance in BTC
     */
    static async getBitcoinBalance(address) {
        try {
            return await BalanceService.getNativeBalance('btc', address);
        } catch (error) {
            console.error('Error fetching Bitcoin balance:', error);
            return 0;
        }
    }
    
    /**
     * Fetch Ethereum balance for an address
     * Uses BalanceService with API-based fetching
     * @param {string} address - Ethereum address
     * @returns {Promise<number>} Balance in ETH
     */
    static async getEthereumBalance(address) {
        try {
            return await BalanceService.getNativeBalance('eth', address);
        } catch (error) {
            console.error('Error fetching Ethereum balance:', error);
            return 0;
        }
    }
    
    /**
     * Fetch Solana balance for an address (in SOL)
     * Uses BalanceService with API-based fetching
     * @param {string} address - Solana wallet address
     * @returns {Promise<number>} Balance in SOL
     */
    static async getSolanaBalance(address) {
        try {
            return await BalanceService.getNativeBalance('sol', address);
        } catch (error) {
            console.error('Error fetching Solana balance:', error);
            return 0;
        }
    }
    
    /**
     * Fetch balance for multiple addresses at once
     * @param {Array} addresses - Array of {chain, address, walletKey} objects
     * @returns {Promise<Object>} Object with balances keyed by walletKey or chain
     */
    static async getMultipleBalances(addresses) {
        console.log('Fetching multiple balances:', addresses);
        
        const balancePromises = addresses.map(async ({ chain, address, rpcUrl, symbol, walletKey }) => {
            let balance = 0;

            try {
                const standardChains = new Set([
                    'btc','bitcoin','sol','solana','eth','ethereum','bsc','bnb','polygon','matic','base','arbitrum','optimism','avalanche','avax'
                ]);
                const chainKey = (chain || '').toString().toLowerCase();

                if (standardChains.has(chainKey)) {
                    // Prefer centralized BalanceService (Moralis for EVM; APIs for BTC/SOL)
                    balance = await BalanceService.getNativeBalance(chainKey, address);
                } else if (rpcUrl) {
                    // Explicit custom chain via provided RPC
                    const meta = getChainById(chain);
                    balance = await this.getCustomChainBalance(address, rpcUrl, symbol || meta?.symbol || chain);
                } else {
                    // As a last resort, try adapter if resolvable (may hit public RPCs)
                    const meta = getChainById(chain);
                    const adapter = meta ? getAdapter(meta) : null;
                    if (adapter && typeof adapter.getNativeBalance === 'function') {
                        balance = await adapter.getNativeBalance(address);
                    } else {
                        console.warn(`Unsupported chain or missing data for: ${chain}`);
                    }
                }
            } catch (error) {
                console.error(`Error fetching ${chain} balance:`, error);
            }

            const key = walletKey || chain;
            return { chain: key, balance };
        });
        
        const results = await Promise.allSettled(balancePromises);
        const balances = {};
        
        results.forEach((result, index) => {
            const { walletKey, chain } = addresses[index];
            const key = walletKey || chain;
            if (result.status === 'fulfilled') {
                balances[key] = result.value.balance;
                console.log(`Balance for ${key}:`, result.value.balance);
            } else {
                console.error(`Failed to fetch ${key} balance:`, result.reason);
                balances[key] = 0;
            }
        });
        
        console.log('All balances fetched:', balances);
        return balances;
    }

    /**
     * List SPL token accounts for a Solana owner address using RPC
     * Returns array of { address: mint, balance: uiAmount, decimals, symbol, type }
     */
    static async getSolanaTokenAccounts(ownerAddress) {
        try {
            // Prefer dev proxy in localhost; otherwise hit Helius directly, then public RPC fallback
            const endpoints = (typeof window !== 'undefined' && window.location.hostname === 'localhost')
                ? ['/solrpc', 'https://rpc.helius.xyz/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce', 'https://api.mainnet-beta.solana.com']
                : ['https://rpc.helius.xyz/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce', 'https://api.mainnet-beta.solana.com'];

            let data = null;
            let lastErr = null;
            for (const rpcUrl of endpoints) {
                try {
                    const response = await fetch(rpcUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            jsonrpc: '2.0',
                            id: 1,
                            method: 'getTokenAccountsByOwner',
                            params: [
                                ownerAddress,
                                { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
                                { encoding: 'jsonParsed' }
                            ]
                        })
                    });
                    if (!response.ok) {
                        lastErr = new Error(`HTTP ${response.status}`);
                        continue;
                    }
                    data = await response.json();
                    if (data && data.result) break; // success
                } catch (e) {
                    lastErr = e;
                    // try next endpoint
                }
            }
            if (!data || !data.result) {
                throw lastErr || new Error('All Solana RPC endpoints failed');
            }
            const accounts = (data?.result?.value || []).map(acc => {
                const info = acc?.account?.data?.parsed?.info;
                const mint = info?.mint;
                const tokenAmount = info?.tokenAmount;
                const uiAmount = tokenAmount?.uiAmount ?? 0;
                const decimals = tokenAmount?.decimals ?? 0;
                // Best-effort symbol mapping for common tokens
                const known = {
                        // USDC (new + legacy mints)
                        'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v': { symbol: 'USDC' },
                        'EPjFWdd5AufqSSqeM2qK1cGqNdMC1pA1g3D4R1JMJQn': { symbol: 'USDC' },
                        // USDT
                        'Es9vMFrzaCERZz8f6YQqXnYfsoJYExZNDSSG9CbhQf': { symbol: 'USDT' },
                        // wSOL (wrapped SOL mint) — usually zero unless actively wrapped
                        'So11111111111111111111111111111111111111112': { symbol: 'SOL' }
                }[mint] || null;

                return {
                    address: mint,
                    name: known?.symbol || (mint ? mint.slice(0, 6) + '…' : 'SPL'),
                    symbol: known?.symbol || 'SPL',
                    balance: uiAmount || 0,
                    decimals: decimals,
                    type: 'SPL'
                };
            });

            return accounts.filter(t => t.address);
        } catch (error) {
            console.error('Solana token account listing failed:', error?.message || error);
            return [];
        }
    }

    /**
     * Fetch SPL token balance by owner and mint
     * Uses BalanceService with Solscan API
     * @param {string} ownerAddress - Solana wallet address
     * @param {string} mintAddress - SPL token mint address
     * @returns {Promise<number>} Token balance as uiAmount (decimal adjusted)
     */
    static async getSPLTokenBalance(ownerAddress, mintAddress) {
        try {
            return await BalanceService.getSPLTokenBalance(ownerAddress, mintAddress);
        } catch (error) {
            console.error('Error fetching SPL token balance:', error);
            return 0;
        }
    }
    
    /**
     * Get transaction history for an address
     * @param {string} chain - blockchain identifier (btc, eth)
     * @param {string} address - wallet address
     * @returns {Promise<Array>} Array of transaction objects
     */
    static async getTransactionHistory(chain, address) {
        try {
            console.log(`Fetching ${chain} transaction history for:`, address);
            
            switch (chain) {
                case 'btc':
                    return await this.getBitcoinTransactions(address);
                case 'eth':
                    return await this.getEthereumTransactions(address);
                default:
                    console.warn(`Transaction history not supported for chain: ${chain}`);
                    return [];
            }
        } catch (error) {
            console.error(`Error fetching ${chain} transaction history:`, error);
            return [];
        }
    }
    
    /**
     * Get Bitcoin transaction history
     * @param {string} address - Bitcoin address
     * @returns {Promise<Array>} Array of transaction objects
     */
    static async getBitcoinTransactions(address) {
        try {
            const response = await fetch(`https://api.blockcypher.com/v1/btc/main/addrs/${address}/full?limit=10`);
            
            if (!response.ok) {
                throw new Error(`Bitcoin transaction API error: ${response.status}`);
            }
            
            const data = await response.json();
            const transactions = (data.txs || []).map(tx => ({
                hash: tx.hash,
                timestamp: new Date(tx.confirmed || tx.received),
                amount: this.calculateBitcoinAmount(tx, address),
                type: this.getBitcoinTransactionType(tx, address),
                confirmations: tx.confirmations || 0
            }));
            
            return transactions;
        } catch (error) {
            console.error('Error fetching Bitcoin transactions:', error);
            return [];
        }
    }
    
    /**
     * Get Ethereum transaction history
     * @param {string} address - Ethereum address
     * @returns {Promise<Array>} Array of transaction objects
     */
    static async getEthereumTransactions(address) {
        try {
            const response = await fetch(
                `https://api.etherscan.io/api?module=account&action=txlist&address=${address}&startblock=0&endblock=99999999&page=1&offset=10&sort=desc&apikey=YourApiKeyToken`
            );
            
            if (!response.ok) {
                throw new Error(`Ethereum transaction API error: ${response.status}`);
            }
            
            const data = await response.json();
            
            if (data.status !== "1") {
                throw new Error(`Etherscan transaction API error: ${data.message}`);
            }
            
            const transactions = (data.result || []).map(tx => ({
                hash: tx.hash,
                timestamp: new Date(parseInt(tx.timeStamp) * 1000),
                amount: parseFloat(tx.value) / Math.pow(10, 18),
                type: tx.from.toLowerCase() === address.toLowerCase() ? 'sent' : 'received',
                from: tx.from,
                to: tx.to,
                gasUsed: parseInt(tx.gasUsed),
                gasPrice: parseInt(tx.gasPrice)
            }));
            
            return transactions;
        } catch (error) {
            console.error('Error fetching Ethereum transactions:', error);
            return [];
        }
    }
    
    /**
     * Helper method to calculate Bitcoin transaction amount for a specific address
     */
    static calculateBitcoinAmount(tx, address) {
        // This is a simplified calculation
        // In a real implementation, you'd need to properly calculate input/output amounts
        const outputs = tx.outputs || [];
        const inputs = tx.inputs || [];
        
        let amount = 0;
        let isReceived = false;
        
        // Check if address is in outputs (received)
        outputs.forEach(output => {
            if (output.addresses && output.addresses.includes(address)) {
                amount += output.value || 0;
                isReceived = true;
            }
        });
        
        // Convert from satoshis to BTC
        return (amount / 100000000) * (isReceived ? 1 : -1);
    }
    
    /**
     * Helper method to determine Bitcoin transaction type
     */
    static getBitcoinTransactionType(tx, address) {
        const outputs = tx.outputs || [];
        const hasOutput = outputs.some(output => 
            output.addresses && output.addresses.includes(address)
        );
        return hasOutput ? 'received' : 'sent';
    }
    
    /**
     * Fetch balance for custom EVM-compatible chain
     * @param {string} address - Wallet address
     * @param {string} rpcUrl - Custom chain RPC URL
     * @param {string} symbol - Chain symbol for logging
     * @returns {Promise<number>} Balance in native units
     */
    static async getCustomChainBalance(address, rpcUrl, symbol = 'CUSTOM') {
        try {
            console.log(`Fetching ${symbol} balance for:`, address, 'RPC:', rpcUrl);
            
            // Import ethers dynamically to avoid circular dependencies
            const { ethers } = await import('ethers');
            
            // Create provider for custom chain
            const provider = new ethers.JsonRpcProvider(rpcUrl);
            
            // Get balance in wei
            const balanceWei = await provider.getBalance(address);
            
            // Convert to native units (same as ETH)
            const balanceInNativeUnits = parseFloat(ethers.formatEther(balanceWei));
            
            console.log(`${symbol} balance fetched:`, balanceInNativeUnits);
            return balanceInNativeUnits;
            
        } catch (error) {
            console.error(`Error fetching ${symbol} balance:`, error);
            return 0; // Return 0 on error
        }
    }
}