// AssetInformation.jsx - Detailed asset information page with price chart and stats

import React, { useState, useEffect, useRef } from 'react';
import Highcharts from 'highcharts';
import HighchartsMore from 'highcharts/highcharts-more';
import HCExporting from 'highcharts/modules/exporting';
import HCAccessibility from 'highcharts/modules/accessibility';
import Pricechart from './Pricechart';

// CoinGecko API key (provided)
const COINGECKO_API_KEY = 'CG-HtiA3StSo1i6HaNzoo2XxZmc';
const cgHeaders = {
    'x-cg-api-key': COINGECKO_API_KEY,
    'x-cg-pro-api-key': COINGECKO_API_KEY,
    Accept: 'application/json'
};

// Multi-chain asset fetching service
import { getNetworkMode, getRpcForChain, getChainById } from '../config/chainRegistry';
import { getAdapter } from '../adapters/index';
import BalanceService from '../api/balanceService';

class MultiChainAssetService {
    static chainConfigs = {
        ethereum: {
            name: 'Ethereum',
            symbol: 'ETH',
            rpcUrl: 'https://eth-mainnet.public.blastapi.io',
            coingeckoId: 'ethereum',
            explorerUrl: 'https://etherscan.io',
            nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }
        },
        bitcoin: {
            name: 'Bitcoin',
            symbol: 'BTC',
            coingeckoId: 'bitcoin',
            explorerUrl: 'https://blockstream.info',
            nativeCurrency: { name: 'Bitcoin', symbol: 'BTC', decimals: 8 }
        },
        polygon: {
            name: 'Polygon',
            symbol: 'MATIC',
            rpcUrl: 'https://polygon-rpc.com',
            coingeckoId: 'matic-network',
            explorerUrl: 'https://polygonscan.com',
            nativeCurrency: { name: 'MATIC', symbol: 'MATIC', decimals: 18 }
        },
        binance: {
            name: 'BNB Smart Chain',
            symbol: 'BNB',
            rpcUrl: 'https://bsc-dataseed.binance.org',
            coingeckoId: 'binancecoin',
            explorerUrl: 'https://bscscan.com',
            nativeCurrency: { name: 'BNB', symbol: 'BNB', decimals: 18 }
        },
        avalanche: {
            name: 'Avalanche',
            symbol: 'AVAX',
            rpcUrl: 'https://api.avax.network/ext/bc/C/rpc',
            coingeckoId: 'avalanche-2',
            explorerUrl: 'https://snowtrace.io',
            nativeCurrency: { name: 'AVAX', symbol: 'AVAX', decimals: 18 }
        },
        solana: {
            name: 'Solana',
            symbol: 'SOL',
            rpcUrl: 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce',
            coingeckoId: 'solana',
            explorerUrl: 'https://explorer.solana.com',
            nativeCurrency: { name: 'SOL', symbol: 'SOL', decimals: 9 }
        },
        cardano: {
            name: 'Cardano',
            symbol: 'ADA',
            coingeckoId: 'cardano',
            explorerUrl: 'https://cardanoscan.io',
            nativeCurrency: { name: 'ADA', symbol: 'ADA', decimals: 6 }
        },
        arbitrum: {
            name: 'Arbitrum',
            symbol: 'ARB',
            rpcUrl: 'https://arb1.arbitrum.io/rpc',
            coingeckoId: 'arbitrum',
            explorerUrl: 'https://arbiscan.io',
            nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }
        },
        optimism: {
            name: 'Optimism',
            symbol: 'OP',
            rpcUrl: 'https://mainnet.optimism.io',
            coingeckoId: 'optimism',
            explorerUrl: 'https://optimistic.etherscan.io',
            nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 }
        }
    };

    // Popular tokens across chains
    static tokenDatabase = {
        ethereum: {
            'USDT': { address: '0xdAC17F958D2ee523a2206206994597C13D831ec7', coingeckoId: 'tether' },
            'USDC': { address: '0xA0b86a33E6567E85382e91CD7f0d59F1C2b82DC6', coingeckoId: 'usd-coin' },
            'WBTC': { address: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', coingeckoId: 'wrapped-bitcoin' },
            'UNI': { address: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', coingeckoId: 'uniswap' },
            'LINK': { address: '0x514910771AF9Ca656af840dff83E8264EcF986CA', coingeckoId: 'chainlink' }
        },
        polygon: {
            'USDT': { address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', coingeckoId: 'tether' },
            'USDC': { address: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', coingeckoId: 'usd-coin' },
            'WBTC': { address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', coingeckoId: 'wrapped-bitcoin' }
        },
        binance: {
            'USDT': { address: '0x55d398326f99059fF775485246999027B3197955', coingeckoId: 'tether' },
            'USDC': { address: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', coingeckoId: 'usd-coin' },
            'BUSD': { address: '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56', coingeckoId: 'binance-usd' }
        }
    };

    // Fetch comprehensive market data for multiple assets
    static async fetchMarketData(assets = []) {
        try {
            // Build a conservative ID list to avoid 400 errors
            const idSet = new Set();
            const isValidId = (v) => typeof v === 'string' && /^[a-z0-9-]{2,}$/.test(v);

            assets.forEach(asset => {
                // Prefer explicit CoinGecko ID if provided
                if (isValidId(asset.coingeckoId)) {
                    idSet.add(asset.coingeckoId);
                    return; // do not add guesses if we have a good ID
                }
                // Next, try known chain native mapping
                const chainConfig = this.chainConfigs[asset.chain];
                if (isValidId(chainConfig?.coingeckoId)) {
                    idSet.add(chainConfig.coingeckoId);
                    return;
                }
                // Finally, token database by symbol on chain
                const tokenConfig = this.tokenDatabase[asset.chain]?.[asset.symbol];
                if (isValidId(tokenConfig?.coingeckoId)) {
                    idSet.add(tokenConfig.coingeckoId);
                }
            });

            const idsArr = Array.from(idSet);
            if (idsArr.length === 0) {
                return [];
            }
            // Limit batch size and join
            const ids = idsArr.slice(0, 50).join(',');
            // Use a shared in-memory cache and single-flight to reduce calls
            const now = Date.now();
            window.__marketCache = window.__marketCache || {};
            window.__marketInFlight = window.__marketInFlight || {};
            const cached = window.__marketCache[ids];
            // Extend TTL to 5 minutes to avoid frequent refetch
            if (cached && (now - cached.t) < 300000) {
                return cached.data;
            }
            // Global rate-limit guard
            window.__cgRateLimit = window.__cgRateLimit || { until: 0 };
            if (Date.now() < (window.__cgRateLimit.until || 0)) {
                const err = new Error('RATE_LIMITED');
                err.rateLimited = true;
                throw err;
            }
            if (window.__marketInFlight[ids]) {
                return await window.__marketInFlight[ids];
            }
            window.__marketInFlight[ids] = (async () => {
                const response = await fetch(`/cg/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&per_page=250&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d,200d,1y`, { headers: cgHeaders });
                if (!response.ok) {
                    if (response.status === 429) {
                        // Respect Retry-After if present, else back off 60s
                        const ra = parseInt(response.headers.get('retry-after') || '60', 10);
                        window.__cgRateLimit.until = Date.now() + Math.max(ra, 30) * 1000;
                        const err = new Error('RATE_LIMITED');
                        err.rateLimited = true;
                        throw err;
                    }
                    throw new Error(`Market data API error: ${response.status}`);
                }
                const json = await response.json();
                window.__marketCache[ids] = { t: Date.now(), data: json };
                return json;
            })();
            try {
                const res = await window.__marketInFlight[ids];
                return res;
            } finally {
                delete window.__marketInFlight[ids];
            }
        } catch (error) {
            console.error('Error fetching market data:', error);
            return [];
        }
    }

    // Map UI chain keys to registry ids
    static chainToRegistryId(chain) {
        const map = {
            bitcoin: 'btc',
            ethereum: 'eth',
            solana: 'sol',
            polygon: 'polygon',
            binance: 'bsc',
            avalanche: 'avalanche',
            arbitrum: 'arbitrum',
            optimism: 'optimism'
        };
        return map[chain] || chain;
    }

    // Fetch balance via centralized BalanceService (Moralis for EVM), with RPC fallback for custom chains
    static async fetchChainBalance(chain, walletAddress, tokenMint = null) {
        try {
            // If this is a Solana SPL token (tokenMint provided), fetch token balance
            if (chain === 'solana' && tokenMint) {
                return await this.fetchSolanaTokenBalance(walletAddress, tokenMint);
            }
            
            const lc = (chain || '').toLowerCase();
            // Standard chains via BalanceService
            const map = {
                ethereum: 'eth',
                polygon: 'polygon',
                binance: 'bsc',
                avalanche: 'avalanche',
                arbitrum: 'arbitrum',
                optimism: 'optimism',
                solana: 'sol',
                bitcoin: 'btc'
            };
            const regId = map[lc];
            if (regId) {
                return await BalanceService.getNativeBalance(regId, walletAddress);
            }
            // Fallbacks for non-standard/custom chains
            if (lc === 'cardano') {
                return await this.fetchCardanoBalance(walletAddress);
            }
            const chainConfig = this.chainConfigs[chain];
            if (chainConfig?.rpcUrl) {
                return await this.fetchEVMBalance(walletAddress, chainConfig.rpcUrl);
            }
            return 0;
        } catch (error) {
            console.error(`Error fetching ${chain} balance:`, error);
            return 0;
        }
    }

    static async fetchSolanaTokenBalance(ownerAddress, mintAddress) {
        try {
            const rpc = 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce';
            const response = await fetch(rpc, {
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
            if (!response.ok) return 0;
            const data = await response.json();
            if (data.result?.value && Array.isArray(data.result.value)) {
                let total = 0;
                for (const account of data.result.value) {
                    const tokenAmount = account.account?.data?.parsed?.info?.tokenAmount;
                    if (tokenAmount?.uiAmount !== undefined) {
                        total += tokenAmount.uiAmount;
                    }
                }
                return total;
            }
            return 0;
        } catch (e) {
            console.error('Solana token balance fetch failed:', e);
            return 0;
        }
    }

    static async fetchBitcoinBalance(address) {
        // Use dev proxy to avoid CORS; add basic retry and fallback
        const url = `/bc/v1/btc/main/addrs/${address}/balance`;
        let attempts = 0;
        while (attempts < 2) {
            attempts++;
            try {
                const response = await fetch(url);
                if (!response.ok) {
                    // If rate limited or CORS blocked, wait briefly and retry once
                    if (response.status === 429) {
                        await new Promise(r => setTimeout(r, 500));
                        continue;
                    }
                    return 0;
                }
                const data = await response.json();
                return (data.balance || 0) / 100000000;
            } catch (e) {
                await new Promise(r => setTimeout(r, 300));
            }
        }
        return 0;
    }

    static async fetchEVMBalance(address, rpcUrl) {
        const response = await fetch(rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: 'eth_getBalance',
                params: [address, 'latest'],
                id: 1
            })
        });
        if (!response.ok) return 0;
        const data = await response.json();
        const wei = parseInt(data.result, 16) || 0;
        return wei / Math.pow(10, Number(decimals || 18));
    }

    static async fetchSolanaBalance(address) {
        try {
            const mode = getNetworkMode();
            const rpc = getRpcForChain('sol') || (mode === 'testnet' ? 'https://api.devnet.solana.com' : 'https://mainnet.helius-rpc.com/?api-key=afd86e69-c174-4a72-bade-da204f9a03ce');
            const response = await fetch(rpc, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [address] })
            });
            if (!response.ok) return 0;
            const data = await response.json();
            return (data.result?.value || 0) / 1_000_000_000;
        } catch (_) { return 0; }
    }

    static async fetchCardanoBalance(address) {
        // Cardano balance fetching would require Blockfrost API
        // For demo purposes, return 0
        return 0;
    }
}

export default function AssetInformation({ asset, walletAddress, onBack, onSend, onReceive }) {
    const [assetData, setAssetData] = useState(null);
    const [marketData, setMarketData] = useState([]);
    const [balanceData, setBalanceData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [rateLimited, setRateLimited] = useState(false);
    const [selectedPeriod, setSelectedPeriod] = useState('ALL');
    const [resolvedCoinId, setResolvedCoinId] = useState(null);
    const [chartPrices, setChartPrices] = useState([]);
    const [chartTimeSeries, setChartTimeSeries] = useState([]);
    const [chartLoading, setChartLoading] = useState(false);
    const chartCacheRef = useRef({});
    const lastAttemptRef = useRef({});
    const marketCacheRef = useRef({});
    const inFlightChartRef = useRef(null);
    const chartContainerRef = useRef(null);
    const chartInstanceRef = useRef(null);

    // Normalize chain names/ids (e.g., "Ethereum" -> "ethereum", coinId prefixes)
    const normalizeChain = (chain, coinId) => {
        if (!chain && typeof coinId === 'string') {
            if (coinId.startsWith('eth_')) return 'ethereum';
            if (coinId.startsWith('btc_')) return 'bitcoin';
            if (coinId.startsWith('sol_')) return 'solana';
            if (coinId.startsWith('polygon')) return 'polygon';
            if (coinId.startsWith('bsc') || coinId.startsWith('bnb')) return 'binance';
        }
        const s = String(chain || '').toLowerCase();
        if (['ethereum','eth'].includes(s)) return 'ethereum';
        if (['bitcoin','btc'].includes(s)) return 'bitcoin';
        if (['solana','sol'].includes(s)) return 'solana';
        if (['polygon','matic','polygon-pos'].includes(s)) return 'polygon';
        if (['binance','bsc','bnb smart chain','binance-smart-chain'].includes(s)) return 'binance';
        if (['avalanche','avax'].includes(s)) return 'avalanche';
        if (['arbitrum','arb','arbitrum-one'].includes(s)) return 'arbitrum';
        if (['optimism','op','optimistic-ethereum'].includes(s)) return 'optimism';
        return s || 'ethereum';
    };

    // Get asset info from props
    const assetChain = normalizeChain(asset?.chain, asset?.coinId);
    const assetSymbol = asset?.symbol?.toLowerCase() || 'ethereum';
    const assetAddress = asset?.address;
    const isValidIdLocal = (v) => typeof v === 'string' && /^[a-z0-9-]{2,}$/.test(v);

    // Comprehensive multi-chain asset fetching
    useEffect(() => {
        const fetchCompleteAssetData = async () => {
            try {
                setLoading(true);
                
                // Determine which coingecko ID to use
                // Prefer the exact id from Search-added assets; only fallback if missing
                let coingeckoId = asset?.coingeckoId || null;
                const chainConfig = MultiChainAssetService.chainConfigs[assetChain];
                if (!coingeckoId) {
                    const tokenConfig = MultiChainAssetService.tokenDatabase[assetChain]?.[asset?.symbol];
                    if (tokenConfig?.coingeckoId) {
                        coingeckoId = tokenConfig.coingeckoId;
                    } else if (chainConfig?.coingeckoId) {
                        coingeckoId = chainConfig.coingeckoId;
                    } else if (asset?.symbol) {
                        coingeckoId = assetSymbol; // try symbol as id
                    } else if (asset?.name) {
                        // Try a name-based guess for custom chains/tokens
                        coingeckoId = asset.name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
                    }
                }
                setResolvedCoinId(coingeckoId);

                // Fetch comprehensive market data (handle 400s gracefully)
                let marketDataResponse = [];
                try {
                    marketDataResponse = await MultiChainAssetService.fetchMarketData([{
                        chain: assetChain,
                        symbol: asset?.symbol || 'ETH',
                        address: assetAddress,
                        coingeckoId
                    }]);
                } catch (e) {
                    console.warn('Market data fetch failed, will attempt fallbacks:', e?.message || e);
                    if (e?.rateLimited || e?.message === 'RATE_LIMITED' || (window.__cgRateLimit && Date.now() < (window.__cgRateLimit.until || 0))) {
                        setRateLimited(true);
                        setLoading(false);
                        return; // Do not attempt any further remote calls
                    }
                    marketDataResponse = [];
                }

                // Find the specific asset data — do NOT fall back to [0]
                const specificAssetData = marketDataResponse.find(item => 
                    item.id === coingeckoId || 
                    item.symbol?.toLowerCase() === assetSymbol ||
                    (asset?.name && item.name?.toLowerCase() === asset.name.toLowerCase())
                );

                if (specificAssetData) {
                    setAssetData(specificAssetData);
                    setMarketData(marketDataResponse);
                } else if (isValidIdLocal(coingeckoId)) {
                    // Fallback 1: simple price endpoint using resolved id only
                    try {
                        const fallbackResponse = await fetch(
                            `/cg/api/v3/simple/price?ids=${coingeckoId}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true`,
                            { headers: { ...cgHeaders, Accept: 'application/json' } }
                        );
                        if (fallbackResponse.status === 429) {
                            const ra = parseInt(fallbackResponse.headers.get('retry-after') || '60', 10);
                            window.__cgRateLimit = window.__cgRateLimit || { until: 0 };
                            window.__cgRateLimit.until = Date.now() + Math.max(ra, 30) * 1000;
                            setRateLimited(true);
                            setLoading(false);
                            return;
                        }
                        if (fallbackResponse.ok) {
                            const fallbackData = await fallbackResponse.json();
                            const coinData = fallbackData[coingeckoId];
                            if (coinData) {
                                setAssetData({
                                    id: coingeckoId,
                                    symbol: asset?.symbol || assetSymbol.toUpperCase(),
                                    name: chainConfig?.name || asset?.name || coingeckoId,
                                    current_price: coinData.usd,
                                    price_change_24h: 0,
                                    price_change_percentage_24h: coinData.usd_24h_change || 0,
                                    market_cap: coinData.usd_market_cap || 0,
                                    total_volume: coinData.usd_24h_vol || 0,
                                    sparkline_in_7d: { price: [] }
                                });
                            }
                        } else if (fallbackResponse.status === 400 || fallbackResponse.status === 404) {
                            // Fallback 2: single coin endpoint with sparkline
                            const coinResp = await fetch(
                                `/cg/api/v3/coins/${coingeckoId}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=true`,
                                { headers: cgHeaders }
                            );
                            if (coinResp.status === 429) {
                                const ra = parseInt(coinResp.headers.get('retry-after') || '60', 10);
                                window.__cgRateLimit = window.__cgRateLimit || { until: 0 };
                                window.__cgRateLimit.until = Date.now() + Math.max(ra, 30) * 1000;
                                setRateLimited(true);
                                setLoading(false);
                                return;
                                const chainConfig = this.chainConfigs[chain];
                                // Prefer registry RPC if available
                                try {
                                    const regIdGuess = MultiChainAssetService.chainToRegistryId(chain);
                                    const rpcFromRegistry = getRpcForChain(regIdGuess);
                                    if (rpcFromRegistry) {
                                        const decimals = (chainConfig?.nativeCurrency?.decimals) || 18;
                                        return await this.fetchEVMBalance(walletAddress, rpcFromRegistry, decimals);
                                    }
                                } catch (_) {}
                                if (chainConfig?.rpcUrl) {
                                    const decimals = (chainConfig?.nativeCurrency?.decimals) || 18;
                                    return await this.fetchEVMBalance(walletAddress, chainConfig.rpcUrl, decimals);
                                }
                                setAssetData({
                                    id: coingeckoId,
                                    symbol: (asset?.symbol || dj?.symbol || assetSymbol || '').toUpperCase(),
                                    name: dj?.name || chainConfig?.name || asset?.name || coingeckoId,
                                    current_price: md?.current_price?.usd || 0,
                                    price_change_24h: md?.price_change_24h_in_currency?.usd || 0,
                                    price_change_percentage_24h: md?.price_change_percentage_24h || 0,
                                    market_cap: md?.market_cap?.usd || 0,
                                    total_volume: md?.total_volume?.usd || 0,
                                    sparkline_in_7d: { price: md?.sparkline_7d?.price || [] }
                                });
                            }
                        }
                    } catch (_) {}
                }

                // Fetch balance if address provided
                if (assetAddress || walletAddress) {
                    // For SPL tokens, use walletAddress (owner) + assetAddress (mint)
                    // For native assets, use walletAddress as the balance address
                    const balanceAddr = walletAddress || assetAddress;
                    const balance = await MultiChainAssetService.fetchChainBalance(assetChain, balanceAddr, assetAddress);
                    setBalanceData({ balance, chain: assetChain });
                }
                
            } catch (err) {
                console.error('Error fetching comprehensive asset data:', err);
                setError(err.message);
            } finally {
                setLoading(false);
            }
        };

        fetchCompleteAssetData();
    }, [assetChain, assetSymbol, assetAddress, asset]);

    // Reset chart data when asset or coin id changes to avoid stale series
    useEffect(() => {
        setChartPrices([]);
        if (chartInstanceRef.current && chartInstanceRef.current.series && chartInstanceRef.current.series[0]) {
            try { chartInstanceRef.current.series[0].setData([], false); } catch (_) {}
        }
    }, [asset?.coinId, asset?.symbol, resolvedCoinId]);

    // Calculate portfolio value
    const calculatePortfolioValue = () => {
        if (!assetData || !balanceData) return 0;
        return (balanceData.balance * assetData.current_price) || 0;
    };

    // Use comprehensive asset data
    // Mode-aware explorer URLs for core chains
    const mode = getNetworkMode();
    const baseExplorer = MultiChainAssetService.chainConfigs[assetChain]?.explorerUrl;
    const explorerUrl = (() => {
        if (assetChain === 'solana') return `${baseExplorer}${mode === 'testnet' ? '/?cluster=devnet' : ''}`;
        if (assetChain === 'bitcoin') return `${baseExplorer}${mode === 'testnet' ? '/testnet' : ''}`;
        return baseExplorer;
    })();

    const currentAsset = assetData ? {
        name: assetData.name,
        symbol: assetData.symbol?.toUpperCase(),
        current_price: Number(assetData.current_price) || 0,
        price_change_24h: Number(assetData.price_change_24h_in_currency || assetData.price_change_24h || 0),
        price_change_percentage_24h: Number(assetData.price_change_percentage_24h || 0),
        price_change_percentage_7d: assetData.price_change_percentage_7d || 0,
        price_change_percentage_30d: assetData.price_change_percentage_30d || 0,
        price_change_percentage_200d: assetData.price_change_percentage_200d || 0,
        price_change_percentage_1y: assetData.price_change_percentage_1y || 0,
        market_cap: assetData.market_cap || 0,
        total_volume: assetData.total_volume || 0,
        circulating_supply: assetData.circulating_supply || 0,
        max_supply: assetData.max_supply || 0,
        ath: assetData.ath || 0,
        atl: assetData.atl || 0,
        ath_change_percentage: assetData.ath_change_percentage || 0,
        atl_change_percentage: assetData.atl_change_percentage || 0,
        balance: balanceData?.balance || asset?.balance || 0,
        value: calculatePortfolioValue() || asset?.value || 0,
        return_24h: asset?.return_24h || 0,
        chain: assetChain,
        chainName: MultiChainAssetService.chainConfigs[assetChain]?.name || assetChain,
        explorerUrl
    } : asset || {
        name: 'Unknown Asset',
        symbol: 'UNK',
        current_price: 0,
        price_change_24h: 0,
        price_change_percentage_24h: 0,
        balance: 0,
        value: 0,
        return_24h: 0,
        chain: assetChain
    };

    const periods = [
        { id: '1H', label: '1H' },
        { id: '1D', label: '1D' },
        { id: '1W', label: '1W' },
        { id: '1M', label: '1M' },
        { id: 'YTD', label: 'YTD' },
        { id: 'ALL', label: 'ALL' }
    ];

    const actions = [
        { id: 'send', label: 'Send', icon: '↗' },
        { id: 'receive', label: 'Receive', icon: '↓' },
        { id: 'buy', label: 'Buy', icon: '$' },
        { id: 'swap', label: 'Swap', icon: '⇄' }
    ];

    // Smooth prices using a simple moving average to reduce jitter
    const smoothPrices = (arr, windowSize = 7) => {
        if (!arr || arr.length === 0) return [];
        const w = Math.max(1, Math.min(windowSize, Math.floor(arr.length / 20)));
        const out = [];
        let sum = 0;
        for (let i = 0; i < arr.length; i++) {
            sum += arr[i];
            if (i >= w) sum -= arr[i - w];
            out.push(i >= w - 1 ? sum / w : arr[i]);
        }
        return out;
    };

    // Map period to CoinGecko chart endpoint and params
    const buildCgChartUrl = (id, period) => {
        const base = '/cg/api/v3/coins';
        const nowSec = Math.floor(Date.now() / 1000);
        const oneHour = 3600;
        const oneDay = 86400;
        if (period === '1H') {
            const from = nowSec - oneHour;
            const to = nowSec;
            return `${base}/${id}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`;
        }
        if (period === '1D') {
            const from = nowSec - oneDay;
            const to = nowSec;
            return `${base}/${id}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`;
        }
        if (period === '1W') {
            return `${base}/${id}/market_chart?vs_currency=usd&days=7&interval=hourly`;
        }
        if (period === '1M') {
            return `${base}/${id}/market_chart?vs_currency=usd&days=30&interval=daily`;
        }
        if (period === 'YTD') {
            const d = new Date();
            const yStart = new Date(d.getFullYear(), 0, 1, 0, 0, 0);
            const from = Math.floor(yStart.getTime() / 1000);
            const to = nowSec;
            return `${base}/${id}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`;
        }
        // ALL
        return `${base}/${id}/market_chart?vs_currency=usd&days=max&interval=daily`;
    };

    // Fetch chart data based on selected period
    const fetchChartForPeriod = async (period) => {
        if (rateLimited) {
            setChartPrices([]);
            setChartTimeSeries([]);
            return;
        }
        // Prefer CoinGecko historical endpoints; fallback to sparkline/sample
        try {
            setChartLoading(true);
            const key = `${resolvedCoinId || 'unknown'}:${period}`;
            const nowMs = Date.now();
            const cached = chartCacheRef.current[key];
            if (cached && (nowMs - cached.t) < 300000) {
                setChartTimeSeries(cached.series || []);
                setChartPrices((cached.series || []).map(p => Number(p[1])));
                setChartLoading(false);
                return;
            }

            let series = [];
            if (resolvedCoinId) {
                const url = buildCgChartUrl(resolvedCoinId, period);
                const resp = await fetch(url, { headers: cgHeaders });
                if (resp.status === 429) {
                    const ra = parseInt(resp.headers.get('retry-after') || '60', 10);
                    window.__cgRateLimit = window.__cgRateLimit || { until: 0 };
                    window.__cgRateLimit.until = Date.now() + Math.max(ra, 30) * 1000;
                    setRateLimited(true);
                    setChartLoading(false);
                    return;
                }
                if (resp.ok) {
                    const data = await resp.json();
                    const points = Array.isArray(data?.prices) ? data.prices : [];
                    series = points.filter(p => Array.isArray(p) && p.length >= 2);
                }
            }

            // Fallback to sparkline if CG historical not available
            if ((!series || series.length === 0) && Array.isArray(assetData?.sparkline_in_7d?.price)) {
                const spark = assetData.sparkline_in_7d.price;
                const sm = smoothPrices(spark, 9);
                const now = Date.now();
                const stepMs = period === '1H' ? 60 * 1000 : 5 * 60 * 1000;
                const start = now - stepMs * sm.length;
                series = sm.map((v, i) => [start + i * stepMs, Number(v)]);
            }

            chartCacheRef.current[key] = { t: nowMs, series };
            setChartTimeSeries(series);
            setChartPrices(series.map(p => Number(p[1])));
        } catch (e) {
            console.error('Failed to build chart data:', e);
            const fallback = computeFallbackPrices(period);
            const now = Date.now();
            const stepMs = period === '1H' ? 60 * 1000 : 5 * 60 * 1000;
            const start = now - stepMs * fallback.length;
            const series = fallback.map((v, i) => [start + i * stepMs, Number(v)]);
            setChartTimeSeries(series);
            setChartPrices(fallback);
        } finally {
            setChartLoading(false);
            inFlightChartRef.current = null;
        }
    };

    // Refetch chart when period or coin changes
    useEffect(() => {
        const handle = setTimeout(() => {
            if (resolvedCoinId) {
                fetchChartForPeriod(selectedPeriod);
            } else {
                setChartPrices(computeFallbackPrices(selectedPeriod));
            }
        }, 200);
        return () => clearTimeout(handle);
    }, [selectedPeriod, resolvedCoinId]);

    // Initialize Highcharts and update series when data changes
    useEffect(() => {
        const container = chartContainerRef.current;
        const hasData = (chartTimeSeries && chartTimeSeries.length > 0) || (assetData?.sparkline_in_7d?.price?.length > 0);
        const sourceSeries = (chartTimeSeries && chartTimeSeries.length > 0) ? chartTimeSeries : [];

        // Log price data for debugging
        console.log('AssetInformation price series:', sourceSeries && sourceSeries.length > 0 ? sourceSeries.slice(0, 5) : 'Price data unavailable');

        if (!container) return;

        if (!chartInstanceRef.current && container) {
            // Initialize Highcharts modules once
            try {
                HighchartsMore(Highcharts);
                HCExporting(Highcharts);
                HCAccessibility(Highcharts);
            } catch (_) {}

            chartInstanceRef.current = Highcharts.chart(container, {
                chart: {
                    backgroundColor: 'transparent',
                    zoomType: 'x',
                    spacing: [10, 10, 10, 10],
                },
                title: { text: null },
                xAxis: {
                    type: 'datetime',
                    lineColor: 'rgba(255,255,255,0.2)',
                    tickColor: 'rgba(255,255,255,0.2)',
                    labels: { style: { color: '#ffffff' } },
                },
                yAxis: {
                    title: { text: null },
                    gridLineColor: 'rgba(255,255,255,0.1)',
                    labels: { style: { color: '#ffffff' } },
                },
                legend: { enabled: false },
                tooltip: {
                    shared: true,
                    backgroundColor: 'rgba(0,0,0,0.7)',
                    borderColor: 'rgba(255,255,255,0.2)',
                    style: { color: '#fff' },
                    valueDecimals: 2,
                    pointFormat: '<span style="color:#39FF8E">●</span> Price: <b>${point.y:.2f}</b><br/>'
                },
                plotOptions: {
                    series: {
                        animation: false,
                        marker: { enabled: false },
                    },
                    spline: {
                        lineWidth: 2,
                        color: '#39FF8E',
                    }
                },
                series: [{
                    type: 'spline',
                    name: 'Price',
                    data: [],
                }],
                credits: { enabled: false },
            });
        }

        if (!hasData || !chartInstanceRef.current) {
            return;
        }

        // Use real timestamps when available
        let hcData = sourceSeries;
        if (!hcData || hcData.length === 0) {
            const baseSpark = assetData?.sparkline_in_7d?.price || [];
            const smoothed = smoothPrices(baseSpark, 9);
            const now = Date.now();
            const stepMs = 60 * 1000; // 1-minute steps
            const start = now - stepMs * smoothed.length;
            hcData = smoothed.map((p, i) => [start + i * stepMs, Number(p)]);
        }
        chartInstanceRef.current.series[0].setData(hcData, true, false, false);
    }, [chartPrices, assetData]);

    // Periodic refresh every 5 minutes while on the page
    useEffect(() => {
        if (!resolvedCoinId) return;
        const interval = setInterval(() => {
            fetchChartForPeriod(selectedPeriod);
        }, 300000);
        return () => clearInterval(interval);
    }, [resolvedCoinId, selectedPeriod]);

    // Fallback chart generation when remote data isn't available
    const computeFallbackPrices = (period) => {
        const basePrices = assetData?.sparkline_in_7d?.price || [];
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
        const mobile = vw < 640;
        const targetPointsByPeriod = mobile ? {
            '1H': 45,
            '1D': 180,
            '1W': 380,
            '1M': 520,
            'YTD': 750,
            'ALL': 900
        } : {
            '1H': 60,
            '1D': 300,
            '1W': 700,
            '1M': 900,
            'YTD': 1200,
            'ALL': 1400
        };
        const target = targetPointsByPeriod[period] || (mobile ? 380 : 700);

        if (basePrices.length > 0) {
            // Resample sparkline to desired number of points
            const sampled = [];
            const step = Math.max(1, Math.floor(basePrices.length / Math.min(basePrices.length, target)));
            for (let i = Math.max(0, basePrices.length - target * step); i < basePrices.length; i += step) {
                sampled.push(basePrices[i]);
                if (sampled.length >= target) break;
            }
            return sampled;
        }

        // Synthetic generation based on current price and 24h trend
        const current = currentAsset.current_price || 1;
        const trendPct = (currentAsset.price_change_percentage_24h || 0) / 100;
        const arr = [];
        let price = current;
        for (let i = 0; i < target; i++) {
            const drift = trendPct * (i / target) * current * 0.05; // gentle drift
            const noise = (Math.sin(i * 0.15) * 0.01 * current) + ((Math.random() - 0.5) * 0.01 * current);
            price = Math.max(0.0001, price + drift + noise);
            arr.push(price);
        }
        return arr;
    };

    const formatPrice = (price) => {
        const validPrice = Number(price || 0);
        try {
            return new Intl.NumberFormat('en-US', {
                style: 'currency',
                currency: 'USD',
                maximumFractionDigits: validPrice < 1 ? 6 : 2
            }).format(validPrice);
        } catch (_) {
            return `$${validPrice.toFixed(validPrice < 1 ? 6 : 2)}`;
        }
    };

    const formatLargeNumber = (num) => {
        const validNum = Number(num || 0);
        try {
            if (validNum >= 1_000_000_000) return `${(validNum / 1_000_000_000).toFixed(1)}B`;
            if (validNum >= 1_000_000) return `${(validNum / 1_000_000).toFixed(1)}M`;
            if (validNum >= 1_000) return `${(validNum / 1_000).toFixed(1)}K`;
            return validNum.toFixed(2);
        } catch (_) {
            return (validNum || 0).toFixed(2);
        }
    };

    // Compute change amount and percent based on selected period and chart data
    const periodChange = React.useMemo(() => {
        try {
            const prices = (chartPrices && chartPrices.length > 1)
                ? chartPrices
                : (assetData?.sparkline_in_7d?.price || []);
            if (!prices || prices.length < 2) {
                const amt = Number(assetData?.price_change_24h_in_currency || assetData?.price_change_24h || 0);
                const pct = Number(assetData?.price_change_percentage_24h || 0);
                return { amount: amt, percent: pct };
            }
            const first = Number(prices[0]) || 0;
            const last = Number(prices[prices.length - 1]) || 0;
            const amount = last - first;
            const percent = first > 0 ? (amount / first) * 100 : 0;
            return { amount, percent };
        } catch (_) {
            const amt = Number(assetData?.price_change_24h_in_currency || assetData?.price_change_24h || 0);
            const pct = Number(assetData?.price_change_percentage_24h || 0);
            return { amount: amt, percent: pct };
        }
    }, [selectedPeriod, chartPrices, assetData]);

    useEffect(() => {
        // Simulate loading for demo purposes when we have asset data
        if (assetData) {
            setTimeout(() => {
                setLoading(false);
            }, 500);
        }
    }, [assetData]);

    if (loading) {
        return (
            <div className="h-screen bg-gradient-to-b from-[#4A1D8D] via-[#2D1B69] to-[#1A1340] flex items-center justify-center">
                <div className="text-white text-lg">Loading asset data...</div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="h-screen bg-gradient-to-b from-[#4A1D8D] via-[#2D1B69] to-[#1A1340] flex items-center justify-center">
                <div className="text-center">
                    <div className="text-red-400 text-lg mb-4">Error loading data</div>
                    <div className="text-white text-sm">{error}</div>
                    <button 
                        onClick={onBack}
                        className="mt-4 bg-purple-600 text-white px-6 py-2 rounded-lg"
                    >
                        Go Back
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="h-screen bg-gradient-to-b from-[#4A1D8D] via-[#2D1B69] to-[#1A1340] text-white flex flex-col">
            {/* Header - Pixel perfect */}
            <div className="flex items-center justify-between px-4 py-3 sticky top-0 bg-gradient-to-b from-[#4A1D8D] via-[#2D1B69] to-transparent z-10 backdrop-blur-sm flex-shrink-0">
                <button onClick={onBack} className="text-white p-2 hover:bg-white/10 rounded-lg transition-colors">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                </button>
                <h1 className="text-base font-semibold tracking-wide uppercase">{currentAsset.name || 'DEVEE'}</h1>
                <button className="text-white p-2 hover:bg-white/10 rounded-lg transition-colors">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                </button>
            </div>

            {/* Scrollable Content - Responsive */}
            <div 
                className="flex-1 overflow-y-scroll px-4 sm:px-6 lg:px-8 pb-6 max-w-6xl mx-auto w-full"
                style={{ 
                    maxHeight: 'calc(100vh - 80px)',
                    minHeight: '0',
                    overflowY: 'scroll',
                    WebkitOverflowScrolling: 'touch'
                }}
            >
                {/* All content goes here */}
                {/* Price Section - Pixel perfect */}
                <div className="text-center mb-6">
                    {rateLimited ? (
                        <div className="flex flex-col items-center gap-2">
                            <div className="text-[28px] font-bold tracking-wide mb-1">Rate limited</div>
                            <div className="px-3 py-1 rounded-md text-xs font-bold bg-yellow-400/20 text-yellow-300">Please try again shortly</div>
                        </div>
                    ) : (
                        <>
                            <div className="text-[48px] font-bold tracking-wide mb-2">{`$ ${(currentAsset.current_price || 0).toFixed(3)}`}</div>
                            <div className="flex items-center justify-center gap-3">
                                <span className={`text-base font-semibold ${
                                    (periodChange.percent || 0) >= 0 ? 'text-green-400' : 'text-red-400'
                                }`}>
                                    {(periodChange.amount || 0) >= 0 ? '+' : ''}${Math.abs(periodChange.amount || 0).toFixed(2)}
                                </span>
                                <span className={`px-2.5 py-1 rounded-md text-xs font-bold whitespace-nowrap ${
                                    (periodChange.percent || 0) >= 0 
                                        ? 'bg-green-500 text-black' 
                                        : 'bg-red-500 text-black'
                                }`}>
                                    {(periodChange.percent || 0) >= 0 ? '+' : ''}{Math.abs(periodChange.percent || 0).toFixed(2)}%
                                </span>
                            </div>
                        </>
                    )}
                </div>

                {/* Chart - Pricechart component with price data */}
                <div className="mb-6">
                    {rateLimited ? (
                        <div className="w-full h-56 rounded-3xl bg-white/5 backdrop-blur-sm flex items-center justify-center text-yellow-300 text-sm">Rate limited — chart unavailable</div>
                    ) : (
                        <>
                            {((chartPrices && chartPrices.length > 0) || (assetData?.sparkline_in_7d?.price?.length > 0)) ? (
                                <Pricechart 
                                    data={(() => {
                                        const sourcePrices = (chartPrices && chartPrices.length > 0) ? chartPrices : (assetData?.sparkline_in_7d?.price || []);
                                        return sourcePrices.map(price => ({ v: price }));
                                    })()}
                                    mode={(() => {
                                        const sourcePrices = (chartPrices && chartPrices.length > 0) ? chartPrices : (assetData?.sparkline_in_7d?.price || []);
                                        if (sourcePrices.length < 2) return 'green';
                                        const firstPrice = sourcePrices[0];
                                        const lastPrice = sourcePrices[sourcePrices.length - 1];
                                        return lastPrice >= firstPrice ? 'green' : 'red';
                                    })()}
                                />
                            ) : (
                                <div className="w-full h-56 rounded-3xl bg-white/5 backdrop-blur-sm flex items-center justify-center text-white/80 text-sm">Price data unavailable right now</div>
                            )}
                        </>
                    )}
                </div>

                {/* Time Period Buttons - Pixel perfect */}
                <div className="flex flex-wrap justify-center gap-4 mb-8">
                    {periods.map((period) => (
                        <button
                            key={period.id}
                            onClick={() => setSelectedPeriod(period.id)}
                            className={`text-xs font-medium px-2 py-1 transition-colors min-w-[32px] ${
                                selectedPeriod === period.id 
                                    ? 'text-white border-b-2 border-white' 
                                    : 'text-white/60 hover:text-white/80'
                            }`}
                        >
                            {period.label}
                        </button>
                    ))}
                </div>

                {/* Action Buttons - Pixel perfect */}
                <div className="grid grid-cols-4 gap-4 mb-10">
                    {actions.map((action) => (
                        <div key={action.id} className="text-center">
                            <button
                                className="w-12 h-12 bg-[#3A3152] rounded-xl flex items-center justify-center mb-2 hover:bg-[#4A3A67] transition-colors mx-auto shadow-inner"
                                onClick={() => {
                                    try {
                                        const payload = {
                                            asset: currentAsset,
                                            rawAsset: asset,
                                            chain: currentAsset.chain,
                                            coinId: resolvedCoinId,
                                            walletAddress
                                        };
                                        if (action.id === 'send') {
                                            if (typeof onSend === 'function') onSend(payload);
                                        } else if (action.id === 'receive') {
                                            if (typeof onReceive === 'function') onReceive(payload);
                                        } else if (action.id === 'buy') {
                                            // Placeholder: can be wired later
                                            console.warn('Buy action not implemented');
                                        } else if (action.id === 'swap') {
                                            // Placeholder: can be wired later
                                            console.warn('Swap action not implemented');
                                        }
                                    } catch (e) {
                                        console.error('Action handler failed:', e);
                                    }
                                }}
                            >
                                <span className="text-lg sm:text-xl lg:text-2xl">{action.icon}</span>
                            </button>
                            <span className="text-[11px] text-white/80">{action.label}</span>
                        </div>
                    ))}
                </div>

                {/* Your Position Section - Pixel perfect per mock */}
                <div className="mb-6">
                    <div className="text-white/70 text-xs mb-2">Your Position</div>
                    <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-[#2A2246] border border-white/10 p-4">
                            <div className="text-white/50 text-xs mb-1">Balance</div>
                            <div className="text-white text-2xl font-semibold tracking-tight">{(currentAsset.balance || 0).toFixed(4)}</div>
                        </div>
                        <div className="rounded-2xl bg-[#2A2246] border border-white/10 p-4">
                            <div className="text-white/50 text-xs mb-1">Value</div>
                            <div className="text-white text-2xl font-semibold tracking-tight">{`$ ${formatLargeNumber(currentAsset.value || 0)}`}</div>
                        </div>
                    </div>
                </div>

               

                {/* Info list styled like mock */}
                <div className="mb-6">
                    <div className="text-white/70 text-xs mb-2">Info</div>
                    <div className="space-y-2">
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Name</span>
                            <span className="text-white text-sm font-medium">{currentAsset.name || '—'}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Symbol</span>
                            <span className="text-white text-sm font-medium">{currentAsset.symbol || '—'}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Network</span>
                            <span className="text-white text-sm font-medium">{currentAsset.chainName || '—'}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Mint</span>
                            <span className="text-white text-sm font-medium truncate max-w-[50%]">{asset?.address ? `${asset.address.slice(0,6)}...${asset.address.slice(-4)}` : '—'}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Total Supply</span>
                            <span className="text-white text-sm font-medium">{formatLargeNumber(currentAsset.max_supply || currentAsset.circulating_supply || 0)}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Circulating Supply</span>
                            <span className="text-white text-sm font-medium">{formatLargeNumber(currentAsset.circulating_supply || 0)} {currentAsset.symbol}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Holders</span>
                            <span className="text-white text-sm font-medium">{asset?.holders ? formatLargeNumber(asset.holders) : '—'}</span>
                        </div>
                        <div className="bg-[#2A2246] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                            <span className="text-white/60 text-sm">Created</span>
                            <span className="text-white text-sm font-medium">{asset?.created ? new Date(asset.created).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</span>
                        </div>
                    </div>
                </div>

                

                {/* Bottom Action Buttons - Pixel perfect like mock */}
                <div className="pb-8">
                    <div className="flex gap-3">
                        <button className="flex-1 bg-gradient-to-r from-[#7C3AED] to-[#A78BFA] text-white py-4 rounded-3xl font-semibold text-lg shadow-lg" onClick={() => alert("coming soon")}>Buy</button>
                        <button className="flex-1 bg-white/10 text-white py-4 rounded-3xl font-semibold text-lg" onClick={() => alert("coming soon")}>Sell</button>
                    </div>
                </div>
            </div>
        </div>
    );
}