// balanceService.js - Centralized balance fetching using free public APIs
// Avoids RPC endpoints that frequently block/rate-limit

/**
 * Centralized service for fetching balances across all chains using free public APIs
 * instead of direct RPC calls which often get blocked/rate-limited
 */

import { MoralisApi, toMoralisChain } from './moralis';

class BalanceService {
  /**
   * Fetch native balance for any chain
   * @param {string} chain - Chain identifier (btc, eth, sol, etc.)
   * @param {string} address - Wallet address
   * @returns {Promise<number>} Balance in native units
   */
  static async getNativeBalance(chain, address) {
    try {
      switch (chain.toLowerCase()) {
        case 'btc':
        case 'bitcoin':
          return await this.getBitcoinBalance(address);
        
        case 'eth':
        case 'ethereum':
          return await this.getEvmNativeByMoralis(1, address);
        
        case 'sol':
        case 'solana':
          return await this.getSolanaBalance(address);
        
        case 'bsc':
        case 'bnb':
          return await this.getEvmNativeByMoralis(56, address);
        
        case 'polygon':
        case 'matic':
          return await this.getEvmNativeByMoralis(137, address);
        
        case 'base':
          return await this.getEvmNativeByMoralis(8453, address);
        
        case 'arbitrum':
          return await this.getEvmNativeByMoralis(42161, address);
        
        case 'optimism':
          return await this.getEvmNativeByMoralis(10, address);
        
        case 'avalanche':
        case 'avax':
          return await this.getEvmNativeByMoralis(43114, address);
        
        default:
          console.warn('Unsupported chain for balance fetch:', chain);
          return 0;
      }
    } catch (error) {
      console.error(`Balance fetch failed for ${chain}:`, error.message);
      return 0;
    }
  }

  /**
   * Fetch EVM native balance via Moralis (wei as string -> float native)
   */
  static async getEvmNativeByMoralis(chainId, address) {
    try {
      const res = await MoralisApi.getNativeBalance(address, chainId);
      const wei = typeof res?.balance === 'string' ? res.balance : String(res?.balance || '0');
      // Convert wei string to ETH using BigInt to avoid float precision or malformed inputs
      let val = 0;
      if (/^\d+$/.test(wei)) {
        try {
          const WAD = 10n ** 18n;
          const w = BigInt(wei);
          const whole = w / WAD;
          const frac = w % WAD;
          const etherStr = `${whole}.${frac.toString().padStart(18, '0')}`;
          val = parseFloat(etherStr);
        } catch (_) {
          val = 0;
        }
      } else {
        // Some APIs might (incorrectly) return decimal strings; best-effort parse
        const n = parseFloat(wei);
        val = isFinite(n) ? n : 0;
      }
      return isFinite(val) ? val : 0;
    } catch (e) {
      console.warn('Moralis native balance failed', { chainId, address, msg: e.message });
      // best-effort fallback to previous implementation per chain if needed
      switch (Number(chainId)) {
        case 1: return await this.getEthereumBalance(address);
        case 56: return await this.getBscBalance(address);
        case 137: return await this.getPolygonBalance(address);
        case 8453: return await this.getBaseBalance(address);
        case 42161: return await this.getArbitrumBalance(address);
        case 10: return await this.getOptimismBalance(address);
        case 43114: return await this.getAvalancheBalance(address);
        default: return 0;
      }
    }
  }

  /**
   * Fetch Bitcoin balance using Blockchain.info API (free, no auth)
   */
  static async getBitcoinBalance(address) {
    try {
      const response = await fetch(`https://blockchain.info/q/addressbalance/${address}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const satoshis = await response.text();
      return parseFloat(satoshis) / 100000000; // Convert satoshis to BTC
    } catch (error) {
      console.warn('Bitcoin balance fetch failed, trying BlockCypher:', error.message);
      try {
        const response = await fetch(`https://api.blockcypher.com/v1/btc/main/addrs/${address}/balance`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        return (data.balance || 0) / 100000000;
      } catch (err) {
        console.error('All Bitcoin balance fetches failed:', err.message);
        return 0;
      }
    }
  }

  /**
   * Fetch Ethereum balance using Blockscout API (free, no auth)
   */
  static async getEthereumBalance(address) {
    try {
      const response = await fetch(`https://eth.blockscout.com/api?module=account&action=balance&address=${address}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18; // Convert wei to ETH
      }
      throw new Error('Invalid response');
    } catch (error) {
      console.warn('Blockscout failed, trying Etherscan:', error.message);
      try {
        const response = await fetch(`https://api.etherscan.io/api?module=account&action=balance&address=${address}&tag=latest`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();
        if (data.status === '1' && data.result) {
          return parseFloat(data.result) / 1e18;
        }
        throw new Error('Invalid response');
      } catch (err) {
        console.error('All Ethereum balance fetches failed:', err.message);
        return 0;
      }
    }
  }

  /**
   * Fetch Solana balance using Solana RPC
   */
  static async getSolanaBalance(address) {
    try {
      // Use Helius RPC
      const rpcUrl = window.location.hostname === 'localhost' 
        ? '/solrpc'
        : 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce';
      
      const response = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getBalance',
          params: [address]
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      
      if (data.error) {
        console.warn('Solana RPC error:', data.error);
        return 0;
      }

      if (data.result?.value !== undefined) {
        return data.result.value / 1e9; // Convert lamports to SOL
      }

      return 0;
    } catch (error) {
      console.error('Solana balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch BNB balance using BscScan API (free, no auth for limited requests)
   */
  static async getBscBalance(address) {
    try {
      const response = await fetch(`https://api.bscscan.com/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18; // Convert wei to BNB
      }
      return 0;
    } catch (error) {
      console.error('BSC balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch Polygon balance using PolygonScan API
   */
  static async getPolygonBalance(address) {
    try {
      const response = await fetch(`https://api.polygonscan.com/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18; // Convert wei to MATIC
      }
      return 0;
    } catch (error) {
      console.error('Polygon balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch Base balance using BaseScan API
   */
  static async getBaseBalance(address) {
    try {
      const response = await fetch(`https://api.basescan.org/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18;
      }
      return 0;
    } catch (error) {
      console.error('Base balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch Arbitrum balance using Arbiscan API
   */
  static async getArbitrumBalance(address) {
    try {
      const response = await fetch(`https://api.arbiscan.io/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18;
      }
      return 0;
    } catch (error) {
      console.error('Arbitrum balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch Optimism balance using Optimistic Etherscan API
   */
  static async getOptimismBalance(address) {
    try {
      const response = await fetch(`https://api-optimistic.etherscan.io/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18;
      }
      return 0;
    } catch (error) {
      console.error('Optimism balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch Avalanche balance using Snowtrace API
   */
  static async getAvalancheBalance(address) {
    try {
      const response = await fetch(`https://api.snowtrace.io/api?module=account&action=balance&address=${address}&tag=latest`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (data.status === '1' && data.result) {
        return parseFloat(data.result) / 1e18;
      }
      return 0;
    } catch (error) {
      console.error('Avalanche balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch SPL token balance on Solana using Solana RPC method
   * @param {string} ownerAddress - Solana wallet address
   * @param {string} mintAddress - SPL token mint address
   * @returns {Promise<number>} Token balance
   */
  static async getSPLTokenBalance(ownerAddress, mintAddress) {
    try {
      console.log('Fetching SPL token balance for mint:', mintAddress);
      console.log('Owner address:', ownerAddress);
      
      // Use Helius RPC
      const rpcUrl = window.location.hostname === 'localhost' 
        ? '/solrpc'
        : 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce';
      
      // First, let's check all token accounts to debug
      const allTokensResponse = await fetch(rpcUrl, {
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

      if (allTokensResponse.ok) {
        const allTokensData = await allTokensResponse.json();
        console.log('All token accounts:', allTokensData);
        
        if (allTokensData.result?.value && Array.isArray(allTokensData.result.value)) {
          console.log('Total token accounts found:', allTokensData.result.value.length);
          
          // Look for our specific mint
          for (const account of allTokensData.result.value) {
            const mint = account.account?.data?.parsed?.info?.mint;
            const tokenAmount = account.account?.data?.parsed?.info?.tokenAmount;
            console.log('Token account - Mint:', mint, 'Amount:', tokenAmount?.uiAmount);
            
            if (mint === mintAddress && tokenAmount?.uiAmount !== undefined) {
              console.log('Found matching token! Balance:', tokenAmount.uiAmount);
              return tokenAmount.uiAmount;
            }
          }
        }
      }
      
      // Fallback to specific mint query
      const response = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getTokenAccountsByOwner',
          params: [
            ownerAddress,
            { mint: mintAddress },
            { encoding: 'jsonParsed' }
          ]
        })
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = await response.json();
      console.log('SPL RPC response (specific mint):', JSON.stringify(data, null, 2));
      
      if (data.error) {
        console.warn('RPC error:', data.error);
        return 0;
      }

      if (data.result?.value && Array.isArray(data.result.value)) {
        console.log('Token accounts found:', data.result.value.length);
        let total = 0;
        for (const account of data.result.value) {
          const tokenAmount = account.account?.data?.parsed?.info?.tokenAmount;
          if (tokenAmount?.uiAmount !== undefined) {
            total += tokenAmount.uiAmount;
          }
        }
        console.log('SPL token balance found:', total);
        return total;
      }

      console.log('No token accounts found');
      return 0;
    } catch (error) {
      console.error('SPL token balance fetch failed:', error.message);
      return 0;
    }
  }

  /**
   * Fetch ERC-20 token balance using explorer APIs
   * @param {string} chain - Chain identifier (eth, bsc, polygon, etc.)
   * @param {string} contractAddress - Token contract address
   * @param {string} walletAddress - Wallet address
   * @returns {Promise<number>} Token balance
   */
  static async getERC20TokenBalance(chain, contractAddress, walletAddress) {
    try {
      const chainIds = { eth: 1, ethereum: 1, bsc: 56, bnb: 56, polygon: 137, matic: 137, base: 8453, arbitrum: 42161, optimism: 10, avalanche: 43114, avax: 43114 };
      const cid = chainIds[chain?.toLowerCase?.()] ?? null;
      if (!cid) {
        console.warn('Moralis ERC20: unknown chain', chain);
        return 0;
      }
      const list = await MoralisApi.getTokenBalances(walletAddress, cid);
      const found = (list || []).find(t => t?.token_address?.toLowerCase() === contractAddress?.toLowerCase());
      if (!found) return 0;
      const raw = String(found.balance || '0');
      const decimals = Number(found.decimals ?? 18) || 18;
      const val = Number(raw) / Math.pow(10, decimals);
      return isFinite(val) ? val : 0;
    } catch (error) {
      console.error(`ERC-20 balance (Moralis) failed for ${chain}:`, error.message);
      return 0;
    }
  }

  /**
   * Batch fetch balances for multiple addresses/chains
   * @param {Array} requests - Array of {chain, address} objects
   * @returns {Promise<Object>} Object with balances keyed by chain
   */
  static async batchFetchBalances(requests) {
    const results = {};
    
    // Fetch in parallel with small delay to avoid rate limits
    const promises = requests.map((req, index) => 
      new Promise(resolve => {
        setTimeout(async () => {
          const balance = await this.getNativeBalance(req.chain, req.address);
          resolve({ chain: req.chain, balance });
        }, index * 100); // 100ms delay between requests
      })
    );

    const settled = await Promise.allSettled(promises);
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        const { chain, balance } = result.value;
        results[chain] = balance;
      } else {
        results[requests[index].chain] = 0;
      }
    });

    return results;
  }
}

export default BalanceService;
