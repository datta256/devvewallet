// transactions.js - Blockchain transaction handling
import * as bitcoin from 'bitcoinjs-lib';
import ECPairFactory from 'ecpair';
import * as ecc from 'tiny-secp256k1';
import { ethers } from 'ethers';
import { getNetworkMode, getRpcForChain } from '../config/chainRegistry';
import * as bip39 from 'bip39';
import { WalletService } from '../utils/walletService';

const ECPair = ECPairFactory(ecc);

class TransactionService {
    constructor() {
        // Bitcoin network configuration (mode-aware)
        this.mode = getNetworkMode();
        this.bitcoinNetwork = this.mode === 'testnet' ? bitcoin.networks.testnet : bitcoin.networks.bitcoin;
        
        // Use local proxy for Ethereum JSON-RPC to avoid CORS and rotation
        // Convert relative path to full URL for ethers provider
        const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        this.ethProviders = isLocalhost 
            ? [`${window.location.protocol}//${window.location.host}/ethrpc`]
            : ['https://ethereum.publicnode.com'];
        this.currentProviderIndex = 0;
        this.ethProvider = this.createEthereumProvider();
        
        // For testing on Sepolia testnet:
        // this.ethProvider = new ethers.JsonRpcProvider('https://rpc.sepolia.org');
        
        // ERC-20 standard ABI for token transfers
        this.erc20ABI = [
            'function transfer(address to, uint256 amount) returns (bool)',
            'function balanceOf(address owner) view returns (uint256)',
            'function decimals() view returns (uint8)',
            'function symbol() view returns (string)',
            'function name() view returns (string)'
        ];
    }

    // Simulate transfer readiness across chains and token types
    async simulateTransfer({ asset, fromAddress, toAddress, amount }) {
        try {
            if (!asset || !fromAddress || !toAddress || typeof amount !== 'number') {
                throw new Error('Missing parameters for transfer simulation');
            }

            // Normalize by type and chain
            const type = asset.type || (asset.isFungible === false ? 'NFT' : 'native');
            const chain = (asset.chain || '').toLowerCase();

            if (chain === 'sol') {
                const { Connection, PublicKey } = await import('@solana/web3.js');
                const { getAssociatedTokenAddress } = await import('@solana/spl-token');
                const solRpc = getRpcForChain('sol') || '/solrpc';
                const connection = new Connection(solRpc, 'confirmed');

                // Native SOL transfer simulation
                if (type === 'native') {
                    const lamports = await connection.getBalance(new PublicKey(fromAddress));
                    const needed = Math.floor(amount * 1_000_000_000);
                    const hasFunds = lamports > needed;
                    return { canSend: hasFunds, reason: hasFunds ? null : 'Insufficient SOL balance' };
                }

                // SPL token transfer simulation
                if (type === 'SPL' && asset.mintAddress) {
                    const mint = new PublicKey(asset.mintAddress);
                    const ownerPk = new PublicKey(fromAddress);
                    const toPk = new PublicKey(toAddress);

                    const senderAta = await getAssociatedTokenAddress(mint, ownerPk);
                    const recipientAta = await getAssociatedTokenAddress(mint, toPk);

                    // Check sender token balance via parsed accounts
                    const resp = await connection.getParsedAccountInfo(senderAta);
                    let senderTokenUi = 0;
                    let decimals = asset.decimals ?? 6;
                    if (resp.value?.data?.parsed?.info?.tokenAmount) {
                        const info = resp.value.data.parsed.info;
                        senderTokenUi = info.tokenAmount.uiAmount || 0;
                        if (typeof info.tokenAmount.decimals === 'number') decimals = info.tokenAmount.decimals;
                    }

                    const neededUi = amount;
                    if (senderTokenUi < neededUi) {
                        return { canSend: false, reason: `Insufficient token balance (${senderTokenUi} < ${neededUi})` };
                    }

                    // Check if recipient ATA exists; if not, estimate rent
                    const recipientInfo = await connection.getAccountInfo(recipientAta);
                    if (!recipientInfo) {
                        const rent = await connection.getMinimumBalanceForRentExemption(165); // SPL token account size
                        const solBal = await connection.getBalance(new PublicKey(fromAddress));
                        if (solBal < rent) {
                            return { canSend: false, reason: `Recipient ATA missing; need ~${(rent/1_000_000_000).toFixed(4)} SOL for rent` };
                        }
                        return { canSend: true, needsAtaCreation: true, rentLamports: rent };
                    }

                    return { canSend: true, needsAtaCreation: false };
                }

                return { canSend: false, reason: 'Unsupported Solana asset type' };
            }

            // EVM native transfer simulation (ETH or custom EVM chains)
            if (chain === 'eth' || asset.rpcUrl) {
                const { ethers } = await import('ethers');
                const rpc = asset.rpcUrl || '/ethrpc';
                const provider = new ethers.JsonRpcProvider(rpc);

                const fromBalWei = await provider.getBalance(fromAddress);
                const feeData = await provider.getFeeData();
                const gasLimit = await provider.estimateGas({ to: toAddress, value: ethers.parseEther(amount.toString()), from: fromAddress });
                const totalFeeWei = gasLimit * (feeData.gasPrice || 0n);
                const totalNeededWei = ethers.parseEther(amount.toString()) + totalFeeWei;

                const canSend = fromBalWei >= totalNeededWei;
                if (!canSend) {
                    const deficitEth = Number(ethers.formatEther(totalNeededWei - fromBalWei));
                    return { canSend: false, reason: `Insufficient funds by ~${deficitEth.toFixed(6)} ETH` };
                }
                return { canSend: true };
            }

            // ERC-20 token transfer simulation on EVM
            if (type === 'ERC-20' && asset.address) {
                const { ethers } = await import('ethers');
                const rpc = asset.rpcUrl || '/ethrpc';
                const provider = new ethers.JsonRpcProvider(rpc);
                const erc20 = new ethers.Contract(asset.address, this.erc20ABI, provider);
                const decimals = asset.decimals ?? await erc20.decimals().catch(() => 18);
                const tokenBal = await erc20.balanceOf(fromAddress);
                const needed = ethers.parseUnits(amount.toString(), decimals);
                if (tokenBal < needed) {
                    return { canSend: false, reason: 'Insufficient token balance' };
                }
                const feeData = await provider.getFeeData();
                const gasLimit = await erc20.transfer.estimateGas(toAddress, needed);
                const ethBal = await provider.getBalance(fromAddress);
                const feeWei = gasLimit * (feeData.gasPrice || 0n);
                if (ethBal < feeWei) {
                    return { canSend: false, reason: 'Insufficient ETH for gas' };
                }
                return { canSend: true };
            }

            // BTC simulation via UTXO check
            if (chain === 'btc') {
                // Minimal simulation: require amount > dust and non-zero UTXOs
                if (amount * 100_000_000 < 546) {
                    return { canSend: false, reason: 'Amount below dust threshold' };
                }
                try {
                    const utxos = await this.getBitcoinUTXOs(fromAddress);
                    const total = utxos.reduce((s, u) => s + u.value, 0);
                    const needed = Math.floor(amount * 100_000_000);
                    return { canSend: total >= needed, reason: total >= needed ? null : 'Insufficient UTXOs' };
                } catch (e) {
                    return { canSend: false, reason: 'UTXO fetch failed' };
                }
            }

            return { canSend: false, reason: 'Unsupported chain/type for simulation' };
        } catch (error) {
            return { canSend: false, reason: error.message };
        }
    }
    
    // Create Ethereum provider with fallback support
    createEthereumProvider() {
        const provider = new ethers.JsonRpcProvider(this.ethProviders[this.currentProviderIndex]);
        return provider;
    }
    
    // Switch to next available provider
    async switchToNextProvider() {
        // With a single proxied provider, just recreate once
        console.log(`Reinitializing Ethereum provider: ${this.ethProviders[this.currentProviderIndex]}`);
        this.ethProvider = this.createEthereumProvider();
    }

    // Bitcoin transaction creation and broadcasting
    async sendBitcoin({ privateKey, fromAddress, toAddress, amount, feeRate = 10 }) {
        try {
            // Input validation
            if (!privateKey || !fromAddress || !toAddress || !amount) {
                throw new Error('Missing required parameters for Bitcoin transaction');
            }
            
            if (amount <= 0) {
                throw new Error('Amount must be greater than 0');
            }
            
            // Validate Bitcoin addresses
            try {
                bitcoin.address.toOutputScript(fromAddress, this.bitcoinNetwork);
                bitcoin.address.toOutputScript(toAddress, this.bitcoinNetwork);
            } catch (error) {
                throw new Error('Invalid Bitcoin address format');
            }
            
            console.log('Creating Bitcoin transaction:', { fromAddress, toAddress, amount, feeRate });

            // Convert amount from BTC to satoshis
            const satoshis = Math.floor(amount * 100000000);
            
            if (satoshis < 546) { // Bitcoin dust limit
                throw new Error('Amount too small (below dust threshold of 546 satoshis)');
            }
            
            // Enforce P2WPKH (bech32) sender for compatibility with witnessUtxo flow
            try {
                const decoded = bitcoin.address.fromBech32(fromAddress);
                if (!decoded || decoded.version !== 0) {
                    throw new Error('Invalid Bech32 v0');
                }
            } catch (_) {
                throw new Error('Only Bech32 v0 (bc1q/tb1q) P2WPKH addresses are supported for sending');
            }

            // Fetch UTXOs for the address
            const utxos = await this.getBitcoinUTXOs(fromAddress);
            if (utxos.length === 0) {
                throw new Error('No UTXOs found for this address');
            }

            // Sort UTXOs ascending to minimize change
            const sorted = [...utxos].sort((a, b) => a.value - b.value);

            // SegWit P2WPKH typical weight-based vbytes
            const vbytes = (inputs, outputs) => {
                // Approximate: base 10 + 68 vB per input + 31 vB per output
                return 10 + (68 * inputs) + (31 * outputs);
            };

            const dust = 546;
            let selected = [];
            let inputTotal = 0;
            let inputs = 0;
            let outputs = 1; // at least recipient
            let fee = 0;

            for (const utxo of sorted) {
                selected.push(utxo);
                inputTotal += utxo.value;
                inputs += 1;
                // assume change exists if there's room
                outputs = 1; // recipient only by default
                let size = vbytes(inputs, outputs);
                fee = Math.ceil(size * feeRate);
                let change = inputTotal - satoshis - fee;
                if (change > dust) {
                    outputs = 2; // add change output
                    size = vbytes(inputs, outputs);
                    fee = Math.ceil(size * feeRate);
                    change = inputTotal - satoshis - fee;
                }
                if (inputTotal >= satoshis + fee && (change <= 0 || change > dust)) {
                    break;
                }
            }

            if (inputTotal < satoshis + fee) {
                const totalAvailable = utxos.reduce((sum, u) => sum + u.value, 0);
                throw new Error(`Insufficient funds. Needed ~${satoshis + fee} sats including fee, available ${totalAvailable}`);
            }

            // Recompute final change after selection
            const finalSize = vbytes(inputs, (inputTotal - satoshis - fee) > dust ? 2 : 1);
            fee = Math.ceil(finalSize * feeRate);
            let change = inputTotal - satoshis - fee;

            // Build PSBT
            const psbt = new bitcoin.Psbt({ network: this.bitcoinNetwork });

            for (const utxo of selected) {
                psbt.addInput({
                    hash: utxo.txid,
                    index: utxo.vout,
                    sequence: 0xfffffffd, // RBF enabled
                    witnessUtxo: {
                        script: Uint8Array.from(bitcoin.address.toOutputScript(fromAddress, this.bitcoinNetwork)),
                        value: BigInt(utxo.value)
                    }
                });
            }

            // Recipient output
            psbt.addOutput({ address: toAddress, value: BigInt(satoshis) });

            // Optional change output
            if (change > dust) {
                psbt.addOutput({ address: fromAddress, value: BigInt(change) });
            }

            // Sign transaction
            // Normalize private key: support raw hex (with/without 0x) and WIF formats
            let keyPair;
            try {
                // Safe key shape debug (no secrets)
                try {
                    const shape = typeof privateKey === 'string'
                        ? { type: 'string', len: privateKey.length }
                        : privateKey && typeof privateKey === 'object' && typeof privateKey.length === 'number'
                            ? { type: 'bytes', len: privateKey.length }
                            : { type: typeof privateKey };
                    console.debug('BTC key shape:', shape);
                } catch (_) {}
                if (typeof privateKey === 'string') {
                    let pk = privateKey.trim();
                    pk = pk.replace(/\r\n|\n|\r/g, ' ').replace(/\s+/g, ' ').trim();
                    // Strip surrounding quotes if present
                    if ((pk.startsWith('"') && pk.endsWith('"')) || (pk.startsWith("'") && pk.endsWith("'"))) {
                        try { pk = JSON.parse(pk); } catch (_) { pk = pk.slice(1, -1); }
                    }
                    // If a mnemonic is passed, derive the correct child by matching fromAddress
                    if (pk.includes(' ') && bip39.validateMnemonic(pk)) {
                        const isTestnet = this.mode === 'testnet';
                        // Try index range to find matching address
                        for (let i = 0; i < 100; i++) {
                            try {
                                const w = WalletService.generateBitcoinWallet(pk, i);
                                if (w && w.address && w.address === fromAddress) {
                                    keyPair = ECPair.fromPrivateKey(Buffer.from(w.privateKey, 'hex'), { compressed: true });
                                    break;
                                }
                            } catch (_) {}
                        }
                        if (!keyPair) {
                            throw new Error('Mnemonic provided but could not match any derived address to fromAddress');
                        }
                    } else {
                    const isWifMain = /^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
                    const isWifTest = /^[9c][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(pk);
                    if (isWifMain || isWifTest) {
                        keyPair = ECPair.fromWIF(pk, this.bitcoinNetwork);
                    } else {
                        // Try hex (with or without 0x)
                        let hex = pk.startsWith('0x') || pk.startsWith('0X') ? pk.slice(2) : pk;
                        const hexOk = /^[a-fA-F0-9]+$/.test(hex) && (hex.length === 64);
                        if (hexOk) {
                            keyPair = ECPair.fromPrivateKey(Buffer.from(hex, 'hex'), { compressed: true });
                        } else {
                            // Try base64
                            try {
                                const buf = Buffer.from(pk, 'base64');
                                if (buf.length === 32) {
                                    keyPair = ECPair.fromPrivateKey(buf, { compressed: true });
                                }
                            } catch (_) {}
                        }
                        if (!keyPair) {
                            // Try JSON structure
                            try {
                                // If shape looks like array string, ensure valid JSON
                                const jsonCandidate = pk.replace(/(\s*)([\[\]\{\}])(\s*)/g, '$2');
                                const obj = JSON.parse(jsonCandidate);
                                let candidate = null;
                                if (obj && typeof obj.privateKey === 'string') candidate = obj.privateKey;
                                else if (obj && typeof obj.secretKey === 'string') candidate = obj.secretKey;
                                else if (Array.isArray(obj)) {
                                    const arr = Uint8Array.from(obj);
                                    if (arr.length === 32) {
                                        keyPair = ECPair.fromPrivateKey(arr, { compressed: true });
                                    }
                                }
                                if (!keyPair && candidate) {
                                    let c = String(candidate).trim();
                                    if (/^0x/i.test(c)) c = c.slice(2);
                                    if (/^[a-fA-F0-9]{64}$/.test(c)) {
                                        keyPair = ECPair.fromPrivateKey(Buffer.from(c, 'hex'), { compressed: true });
                                    } else {
                                        // try base64 in candidate
                                        try {
                                            const buf2 = Buffer.from(c, 'base64');
                                            if (buf2.length === 32) keyPair = ECPair.fromPrivateKey(buf2, { compressed: true });
                                        } catch (_) {}
                                    }
                                }
                            } catch (_) {}
                        }
                        if (!keyPair) {
                            throw new Error('Invalid private key format for Bitcoin (expected 64-hex, WIF, or base64-32)');
                        }
                    }
                    }
                } else if (privateKey && privateKey.length === 32) {
                    // Uint8Array(32)
                    keyPair = ECPair.fromPrivateKey(privateKey, { compressed: true });
                } else {
                    throw new Error('Unsupported private key type for Bitcoin signing');
                }
            } catch (e) {
                console.error('Failed to normalize Bitcoin private key:', e);
                throw e;
            }
            psbt.signAllInputs(keyPair);
            psbt.finalizeAllInputs();

            // Get transaction hex
            const txHex = psbt.extractTransaction().toHex();
            
            // Broadcast transaction
            const txId = await this.broadcastBitcoinTransaction(txHex);
            
            return txId;

        } catch (error) {
            console.error('Bitcoin transaction failed:', error);
            throw error;
        }
    }

    // Ethereum transaction creation and broadcasting
    async sendEthereum({ privateKey, fromAddress, toAddress, amount, provider }) {
        let retryCount = 0;
        // Use provided provider URL or default to this.ethProvider
        const ethProvider = provider ? new ethers.JsonRpcProvider(provider) : this.ethProvider;

        const maxRetries = 3;
        
        while (retryCount < maxRetries) {
            try {
                // Input validation
                if (!privateKey || !fromAddress || !toAddress || !amount) {
                    throw new Error('Missing required parameters for Ethereum transaction');
                }
                
                if (amount <= 0) {
                    throw new Error('Amount must be greater than 0');
                }
                
                // Validate Ethereum addresses
                if (!ethers.isAddress(fromAddress) || !ethers.isAddress(toAddress)) {
                    throw new Error('Invalid Ethereum address format');
                }
                
                console.log(`Creating Ethereum transaction (attempt ${retryCount + 1}):`, { fromAddress, toAddress, amount });

            // Create wallet from private key
            const wallet = new ethers.Wallet(privateKey, ethProvider);
            
            // Get current gas price and nonce
            const [gasPrice, nonce] = await Promise.all([
                ethProvider.getFeeData(),
                ethProvider.getTransactionCount(fromAddress)
            ]);

            // Estimate gas limit
            const gasLimit = await ethProvider.estimateGas({
                to: toAddress,
                value: ethers.parseEther(amount.toString()),
                from: fromAddress
            });

            // Calculate total fee
            const totalGas = gasLimit * gasPrice.gasPrice;
            const totalGasEth = ethers.formatEther(totalGas);

            // Check balance
            const balance = await ethProvider.getBalance(fromAddress);
            const balanceEth = ethers.formatEther(balance);
            const totalNeeded = amount + parseFloat(totalGasEth);

            if (parseFloat(balanceEth) < totalNeeded) {
                throw new Error(`Insufficient funds. Need ${totalNeeded} ETH, have ${balanceEth} ETH`);
            }


            // Create and send transaction
            const tx = await wallet.sendTransaction({
                to: toAddress,
                value: ethers.parseEther(amount.toString()),
                gasLimit: gasLimit,
                gasPrice: gasPrice.gasPrice,
                nonce: nonce
            });

                // Wait for transaction to be mined with timeout
                const receipt = await Promise.race([
                    tx.wait(),
                    new Promise((_, reject) => 
                        setTimeout(() => reject(new Error('Transaction timeout after 60 seconds')), 60000)
                    )
                ]);
                
                return receipt.hash;

            } catch (error) {
                console.error(`Ethereum transaction failed (attempt ${retryCount + 1}):`, error);
                
                const respStatus = (error && error.info && String(error.info.responseStatus || '').trim()) || '';
                const respBody = (error && error.info && error.info.responseBody) || '';
                const msg = String(error && error.message || '');
                // Surface clearer message for 401/403 and API key issues
                if (respStatus.startsWith('401') || respStatus.startsWith('403') || /API key disabled|403|401/i.test(respBody) || /API key disabled/i.test(msg)) {
                    throw new Error('Your Ethereum RPC endpoint rejected the request (401/403). Please configure a working RPC URL (e.g., Cloudflare, PublicNode, Infura, Alchemy) in your app settings and try again.');
                }

                // If provider error, try switching providers
                if (msg.includes('network') || msg.includes('timeout') || error.code === 'NETWORK_ERROR') {
                    if (retryCount < maxRetries - 1) {
                        console.log('Network error detected, retrying...');
                        retryCount++;
                        continue;
                    }
                }
                
                throw error;
            }
        }
        
        throw new Error('Ethereum transaction failed after all retry attempts');
    }    // ERC-20 Token transaction creation and broadcasting
    async sendERC20Token({ privateKey, fromAddress, toAddress, tokenAddress, amount, decimals = 18, provider }) {
        let retryCount = 0;
        const maxRetries = 3;
        // Use provided provider URL or default to this.ethProvider
        const ethProvider = provider ? new ethers.JsonRpcProvider(provider) : this.ethProvider;
        
        while (retryCount < maxRetries) {
            try {
                // Input validation
                if (!privateKey || !fromAddress || !toAddress || !tokenAddress || !amount) {
                    throw new Error('Missing required parameters for ERC-20 token transaction');
                }
                
                if (amount <= 0) {
                    throw new Error('Amount must be greater than 0');
                }
                
                // Validate Ethereum addresses
                if (!ethers.isAddress(fromAddress) || !ethers.isAddress(toAddress) || !ethers.isAddress(tokenAddress)) {
                    throw new Error('Invalid Ethereum address format');
                }
                
                console.log(`Creating ERC-20 token transaction (attempt ${retryCount + 1}):`, { 
                    fromAddress, 
                    toAddress, 
                    tokenAddress, 
                    amount, 
                    decimals 
                });

                // Create wallet from private key
                const wallet = new ethers.Wallet(privateKey, ethProvider);
            
            // Create token contract instance
            const tokenContract = new ethers.Contract(tokenAddress, this.erc20ABI, wallet);
            
            // Convert amount to proper units based on token decimals
            const tokenAmount = ethers.parseUnits(amount.toString(), decimals);
            
            // Check token balance
            const tokenBalance = await tokenContract.balanceOf(fromAddress);
            if (tokenBalance < tokenAmount) {
                throw new Error(`Insufficient token balance. Need ${amount}, have ${ethers.formatUnits(tokenBalance, decimals)}`);
            }
            
            // Get current gas price and nonce
            const [gasPrice, nonce] = await Promise.all([
                ethProvider.getFeeData(),
                ethProvider.getTransactionCount(fromAddress)
            ]);

            // Estimate gas limit for token transfer
            const gasLimit = await tokenContract.transfer.estimateGas(toAddress, tokenAmount);
            
            // Calculate total fee in ETH
            const totalGas = gasLimit * gasPrice.gasPrice;
            const totalGasEth = ethers.formatEther(totalGas);

            // Check ETH balance for gas
            const ethBalance = await ethProvider.getBalance(fromAddress);
            const ethBalanceFormatted = ethers.formatEther(ethBalance);
            
            if (parseFloat(ethBalanceFormatted) < parseFloat(totalGasEth)) {
                throw new Error(`Insufficient ETH for gas. Need ${totalGasEth} ETH, have ${ethBalanceFormatted} ETH`);
            }

            // Execute token transfer
            const tx = await tokenContract.transfer(toAddress, tokenAmount, {
                gasLimit: gasLimit,
                gasPrice: gasPrice.gasPrice,
                nonce: nonce
            });

            // Wait for transaction to be mined with timeout
            const receipt = await Promise.race([
                tx.wait(),
                new Promise((_, reject) => 
                    setTimeout(() => reject(new Error('Transaction timeout after 60 seconds')), 60000)
                )
            ]);
            
            return receipt.hash;

        } catch (error) {
            console.error(`ERC-20 token transaction failed (attempt ${retryCount + 1}):`, error);
            
            const respStatus = (error && error.info && String(error.info.responseStatus || '').trim()) || '';
            const respBody = (error && error.info && error.info.responseBody) || '';
            const msg = String(error && error.message || '');
            if (respStatus.startsWith('401') || respStatus.startsWith('403') || /API key disabled|403|401/i.test(respBody) || /API key disabled/i.test(msg)) {
                throw new Error('Your Ethereum RPC endpoint rejected the request (401/403). Please set a valid RPC URL (Cloudflare, PublicNode, Infura, Alchemy) and try again.');
            }

            // If provider error, try switching providers
            if (msg.includes('network') || msg.includes('timeout') || error.code === 'NETWORK_ERROR') {
                if (retryCount < maxRetries - 1) {
                    console.log('Network error detected, retrying...');
                    retryCount++;
                    continue;
                }
            }
            
            throw error;
        }
    }
    
    throw new Error('ERC-20 token transaction failed after all retry attempts');
}

    // Get token information
    async getTokenInfo(tokenAddress) {
        try {
            const tokenContract = new ethers.Contract(tokenAddress, this.erc20ABI, this.ethProvider);
            
            const [name, symbol, decimals] = await Promise.all([
                tokenContract.name(),
                tokenContract.symbol(), 
                tokenContract.decimals()
            ]);
            
            return { name, symbol, decimals: Number(decimals) };
        } catch (error) {
            console.error('Failed to get token info:', error);
            throw error;
        }
    }

    // Estimate ERC-20 token transfer fee
    async estimateERC20Fee(fromAddress, toAddress, tokenAddress, amount, tokenDecimals = 18, provider) {
        try {
            const prov = provider ? new ethers.JsonRpcProvider(provider) : this.ethProvider;
            const tokenContract = new ethers.Contract(tokenAddress, this.erc20ABI, prov);
            const tokenAmount = ethers.parseUnits(amount.toString(), tokenDecimals);
            
            const [gasPrice, gasLimit] = await Promise.all([
                prov.getFeeData(),
                tokenContract.transfer.estimateGas(toAddress, tokenAmount)
            ]);

            const totalGas = gasLimit * gasPrice.gasPrice;
            return {
                fee: ethers.formatEther(totalGas),
                gasPrice: ethers.formatUnits(gasPrice.gasPrice, 'gwei'),
                gasLimit: gasLimit.toString()
            };
        } catch (error) {
            console.error('ERC-20 fee estimation failed:', error);
            return { fee: '0.002', gasPrice: '20', gasLimit: '65000' };
        }
    }

    // Get Bitcoin UTXOs with multiple API fallbacks
    async getBitcoinUTXOs(address) {
        const isTestnet = this.mode === 'testnet';
        const apis = [
            {
                name: 'BlockCypher',
                url: `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/addrs/${address}?unspentOnly=true`,
                transform: (data) => (data.txrefs || []).map(utxo => ({
                    txid: utxo.tx_hash,
                    vout: utxo.tx_output_n,
                    value: utxo.value
                }))
            },
            {
                name: 'Blockstream',
                url: `https://blockstream.info/${isTestnet ? 'testnet/' : ''}api/address/${address}/utxo`,
                transform: (data) => data.map(utxo => ({
                    txid: utxo.txid,
                    vout: utxo.vout,
                    value: utxo.value
                }))
            }
        ];
        
        for (const api of apis) {
            try {
                console.log(`Fetching UTXOs from ${api.name}...`);
                const response = await fetch(api.url);
                
                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }
                
                const data = await response.json();
                
                if (data.error) {
                    throw new Error(data.error);
                }
                
                const utxos = api.transform(data);
                console.log(`Found ${utxos.length} UTXOs from ${api.name}`);
                return utxos;
                
            } catch (error) {
                console.warn(`${api.name} API failed:`, error.message);
                continue;
            }
        }
        
        throw new Error('All Bitcoin UTXO APIs failed');
    }

    // Broadcast Bitcoin transaction with multiple API fallbacks
    async broadcastBitcoinTransaction(txHex) {
        const isTestnet = this.mode === 'testnet';
        const apis = [
            {
                name: 'BlockCypher',
                url: `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}/txs/push`,
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ tx: txHex }),
                transform: (data) => data.tx.hash
            },
            {
                name: 'Blockstream',
                url: `https://blockstream.info/${isTestnet ? 'testnet/' : ''}api/tx`,
                method: 'POST',
                headers: { 'Content-Type': 'text/plain' },
                body: txHex,
                transform: (data) => data // Returns txid directly as text
            }
        ];
        
        for (const api of apis) {
            try {
                console.log(`Broadcasting transaction via ${api.name}...`);
                const response = await fetch(api.url, {
                    method: api.method,
                    headers: api.headers,
                    body: api.body
                });

                if (!response.ok) {
                    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
                }

                const data = api.name === 'Blockstream' ? await response.text() : await response.json();
                
                if (api.name === 'BlockCypher' && data.error) {
                    throw new Error(data.error);
                }

                const txId = api.transform(data);
                console.log(`Transaction broadcast successful via ${api.name}: ${txId}`);
                return txId;
                
            } catch (error) {
                console.warn(`${api.name} broadcast failed:`, error.message);
                continue;
            }
        }
        
        throw new Error('All Bitcoin broadcast APIs failed');
    }

    // Estimate Bitcoin fees with enhanced accuracy
    async estimateBitcoinFee(fromAddress, toAddress, amount) {
        try {
            const utxos = await this.getBitcoinUTXOs(fromAddress);
            
            if (utxos.length === 0) {
                console.warn('No UTXOs found, using default fee estimates');
                return { slow: 0.0001, normal: 0.0002, fast: 0.0005 };
            }
            
            // More accurate transaction size calculation
            const satoshis = Math.floor(amount * 100000000);
            let inputTotal = 0;
            let inputCount = 0;
            
            // Calculate how many inputs we'll need
            for (const utxo of utxos) {
                if (inputTotal >= satoshis) break;
                inputTotal += utxo.value;
                inputCount++;
            }
            
            // Calculate transaction size more accurately
            // Base size + (inputs * input_size) + (outputs * output_size)
            const baseSize = 10; // version, locktime, input/output counts
            const inputSize = 148; // average input size (compressed pubkey)
            const outputSize = 34; // P2PKH output size
            const outputCount = inputTotal - satoshis > 546 ? 2 : 1; // change output if above dust
            
            const estimatedSize = baseSize + (inputCount * inputSize) + (outputCount * outputSize);
            
            // Get current fee rates (satoshis per byte)
            const feeRates = await this.getBitcoinFeeRates();
            
            return {
                slow: (estimatedSize * feeRates.slow) / 100000000,
                normal: (estimatedSize * feeRates.normal) / 100000000,
                fast: (estimatedSize * feeRates.fast) / 100000000,
                estimatedSize
            };
        } catch (error) {
            console.error('Bitcoin fee estimation failed:', error);
            return { slow: 0.0001, normal: 0.0002, fast: 0.0005 };
        }
    }

    // Get current Bitcoin fee rates from multiple sources
    async getBitcoinFeeRates() {
        const isTestnet = this.mode === 'testnet';
        const apis = [
            {
                name: 'BlockCypher',
                url: `https://api.blockcypher.com/v1/${isTestnet ? 'btc/test3' : 'btc/main'}`,
                transform: (data) => ({
                    slow: Math.max(data.low_fee_per_kb / 1000, 1),
                    normal: Math.max(data.medium_fee_per_kb / 1000, 5),
                    fast: Math.max(data.high_fee_per_kb / 1000, 10)
                })
            },
            {
                name: 'Blockstream',
                url: `https://blockstream.info/${isTestnet ? 'testnet/' : ''}api/fee-estimates`,
                transform: (data) => ({
                    slow: Math.max(data['144'] || 1, 1),
                    normal: Math.max(data['6'] || 5, 5),
                    fast: Math.max(data['2'] || 10, 10)
                })
            }
        ];
        
        for (const api of apis) {
            try {
                const response = await fetch(api.url);
                if (!response.ok) continue;
                
                const data = await response.json();
                const feeRates = api.transform(data);
                
                console.log(`Got fee rates from ${api.name}:`, feeRates);
                return feeRates;
                
            } catch (error) {
                console.warn(`Fee rate API ${api.name} failed:`, error.message);
                continue;
            }
        }
        
        // Fallback fee rates
        return { slow: 1, normal: 5, fast: 10 };
    }
    async estimateEthereumFee(fromAddress, toAddress, amount) {
        let retryCount = 0;
        const maxRetries = 3;
        
        while (retryCount < maxRetries) {
            try {
                // Validate inputs
                if (!ethers.isAddress(fromAddress) || !ethers.isAddress(toAddress)) {
                    throw new Error('Invalid Ethereum address format');
                }
                
                if (amount <= 0) {
                    throw new Error('Amount must be greater than 0');
                }
                
                const [gasPrice, gasLimit] = await Promise.all([
                    this.ethProvider.getFeeData(),
                    this.ethProvider.estimateGas({
                        to: toAddress,
                        value: ethers.parseEther(amount.toString()),
                        from: fromAddress
                    })
                ]);

                const totalGas = gasLimit * gasPrice.gasPrice;
                return {
                    fee: ethers.formatEther(totalGas),
                    gasPrice: ethers.formatUnits(gasPrice.gasPrice, 'gwei'),
                    gasLimit: gasLimit.toString(),
                    maxFeePerGas: gasPrice.maxFeePerGas ? ethers.formatUnits(gasPrice.maxFeePerGas, 'gwei') : null,
                    maxPriorityFeePerGas: gasPrice.maxPriorityFeePerGas ? ethers.formatUnits(gasPrice.maxPriorityFeePerGas, 'gwei') : null
                };
                
            } catch (error) {
                console.error(`Ethereum fee estimation failed (attempt ${retryCount + 1}):`, error);
                
                if (error.message.includes('network') || error.code === 'NETWORK_ERROR') {
                    if (retryCount < maxRetries - 1) {
                        await this.switchToNextProvider();
                        retryCount++;
                        continue;
                    }
                }
                
                // Return fallback values
                return { fee: '0.001', gasPrice: '20', gasLimit: '21000' };
            }
        }
        
        return { fee: '0.001', gasPrice: '20', gasLimit: '21000' };
    }
    
    /**
     * Send transaction on custom EVM-compatible chain
     * @param {Object} params - Transaction parameters
     * @param {string} params.privateKey - Private key for signing
     * @param {string} params.fromAddress - Sender address
     * @param {string} params.toAddress - Recipient address
     * @param {number} params.amount - Amount to send in native units
     * @param {string} params.rpcUrl - Custom chain RPC URL
     * @param {number} params.chainId - Custom chain ID
     * @returns {Promise<Object>} Transaction result
     */
    async sendCustomChain({ privateKey, fromAddress, toAddress, amount, rpcUrl, chainId }) {
        try {
            console.log(`Initiating custom chain transaction on chain ${chainId}:`, {
                from: fromAddress,
                to: toAddress,
                amount,
                rpcUrl
            });

            // Create provider for custom chain
            const customProvider = new ethers.JsonRpcProvider(rpcUrl);
            
            // Create wallet instance
            const wallet = new ethers.Wallet(privateKey, customProvider);
            
            // Get current gas price
            const gasPrice = await customProvider.getFeeData();
            
            // Estimate gas limit
            const gasLimit = await customProvider.estimateGas({
                to: toAddress,
                value: ethers.parseEther(amount.toString()),
                from: fromAddress
            });
            
            // Create transaction
            const transaction = {
                to: toAddress,
                value: ethers.parseEther(amount.toString()),
                gasLimit: gasLimit,
                gasPrice: gasPrice.gasPrice,
                chainId: chainId
            };
            
            console.log('Custom chain transaction details:', transaction);
            
            // Send transaction
            const txResponse = await wallet.sendTransaction(transaction);
            console.log('Custom chain transaction sent:', txResponse.hash);
            
            // Wait for confirmation
            const receipt = await txResponse.wait();
            console.log('Custom chain transaction confirmed:', receipt);
            
            if (receipt.status === 1) {
                // Calculate actual fee paid
                const actualFee = Number(ethers.formatEther(receipt.gasUsed * receipt.gasPrice));
                
                return receipt.hash;
            } else {
                throw new Error('Transaction failed - status 0');
            }
            
        } catch (error) {
            console.error('Custom chain transaction failed:', error);
            
            let errorMessage = 'Custom chain transaction failed';
            if (error.code === 'INSUFFICIENT_FUNDS') {
                errorMessage = 'Insufficient funds for transaction';
            } else if (error.code === 'NETWORK_ERROR') {
                errorMessage = 'Network error - check RPC URL';
            } else if (error.reason) {
                errorMessage = error.reason;
            } else if (error.message) {
                errorMessage = error.message;
            }
            
            return {
                success: false,
                error: errorMessage,
                details: error
            };
        }
    }
    
    /**
     * Send native SOL tokens on Solana network
     * @param {Object} params - Transaction parameters
     * @param {string} params.privateKey - Private key for signing (64-char hex)
     * @param {string} params.toAddress - Recipient address
     * @param {number} params.amount - Amount to send in SOL
     * @returns {Promise<string>} Transaction signature
     */
    async sendSolana({ privateKey, toAddress, amount }) {
        try {
            // Dynamically import Solana Web3.js
            const { Connection, PublicKey, Keypair, Transaction, SystemProgram, sendAndConfirmTransaction } = await import('@solana/web3.js');

            console.log('Creating Solana transaction:', { toAddress, amount });

            // Initialize connection to Solana cluster (mode-aware)
            const solRpc = getRpcForChain('sol') || '/solrpc';
            const connection = new Connection(solRpc, 'confirmed');

            // Convert private key hex to Solana keypair
            const keypair = Keypair.fromSecretKey(Buffer.from(privateKey, 'hex'));
            const senderAddress = keypair.publicKey.toString();

            console.log('Solana sender address:', senderAddress);

            // Get latest blockhash
            const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();

            // Create transaction
            const transaction = new Transaction({
                recentBlockhash: blockhash,
                feePayer: keypair.publicKey
            });

            // Add transfer instruction
            transaction.add(
                SystemProgram.transfer({
                    fromPubkey: keypair.publicKey,
                    toPubkey: new PublicKey(toAddress),
                    lamports: Math.floor(amount * 1000000000) // Convert SOL to lamports
                })
            );

            // Sign transaction
            transaction.sign(keypair);

            // Send transaction
            const signature = await connection.sendTransaction(transaction, [keypair]);

            console.log('Solana transaction sent:', signature);

            // Wait for confirmation with timeout
            await Promise.race([
                connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }),
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('Solana confirmation timeout')), 30000)
                )
            ]);

            console.log('Solana transaction confirmed:', signature);

            return signature;

        } catch (error) {
            console.error('Solana transaction failed:', error);
            throw new Error(`Solana transfer failed: ${error.message}`);
        }
    }

    /**
     * Send SPL tokens on Solana network
     * @param {Object} params - Transaction parameters
     * @param {string} params.privateKey - Private key for signing (64-char hex)
     * @param {string} params.toAddress - Recipient's token account or wallet address
     * @param {string} params.tokenMint - SPL token mint address
     * @param {number} params.amount - Amount to send in token units
     * @param {number} params.decimals - Token decimals
     * @returns {Promise<string>} Transaction signature
     */
    async sendSPLToken({ privateKey, toAddress, tokenMint, amount, decimals = 6 }) {
        try {
            // Dynamically import Solana Web3.js and SPL Token helpers
            const { Connection, PublicKey, Keypair, Transaction } = await import('@solana/web3.js');
            const { createTransferInstruction, getAssociatedTokenAddress, createAssociatedTokenAccountInstruction } = await import('@solana/spl-token');

            console.log('Creating SPL token transfer:', { toAddress, tokenMint, amount, decimals });

            // Initialize connection to Solana cluster (mode-aware)
            const solRpc = getRpcForChain('sol') || '/solrpc';
            const connection = new Connection(solRpc, 'confirmed');

            // Convert private key hex to Solana keypair
            const keypair = Keypair.fromSecretKey(Buffer.from(privateKey, 'hex'));
            const senderAddress = keypair.publicKey.toString();

            console.log('Solana SPL token sender:', senderAddress);

            // Get latest blockhash
            const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();

            // Mint and token accounts
            const mintPubkey = new PublicKey(tokenMint);

            // Determine sender source token account by querying existing accounts for this mint
            let senderTokenAccount = null;
            try {
                const senderParsed = await connection.getParsedTokenAccountsByOwner(keypair.publicKey, { mint: mintPubkey });
                if (senderParsed?.value?.length) {
                    // Prefer account with a positive balance
                    const withBalance = senderParsed.value.find(v => {
                        const ui = v.account?.data?.parsed?.info?.tokenAmount?.uiAmount;
                        return typeof ui === 'number' && ui > 0;
                    });
                    const anyAccount = withBalance || senderParsed.value[0];
                    senderTokenAccount = new PublicKey(anyAccount.pubkey);
                    const balInfo = anyAccount.account?.data?.parsed?.info?.tokenAmount;
                    console.log('Selected sender token account:', anyAccount.pubkey, 'balance:', balInfo?.uiAmount, balInfo);
                }
            } catch (e) {
                console.warn('Failed to query sender token accounts:', e?.message || e);
            }

            // Fallback to ATA if no parsed accounts returned
            if (!senderTokenAccount) {
                const ata = await getAssociatedTokenAddress(mintPubkey, keypair.publicKey);
                senderTokenAccount = ata;
                console.log('No existing token account found; using ATA as source:', ata.toBase58());
            }

            // Recipient: assume wallet address and create/use ATA
            const recipientOwner = new PublicKey(toAddress);
            const recipientTokenAccount = await getAssociatedTokenAddress(mintPubkey, recipientOwner);

            // Create transaction
            const transaction = new Transaction({
                recentBlockhash: blockhash,
                feePayer: keypair.publicKey
            });

            // Ensure sender token account exists (either legacy token account or ATA)
            const senderInfo = await connection.getAccountInfo(senderTokenAccount);
            if (!senderInfo) {
                throw new Error('Sender token account does not exist for this mint');
            }

            // If recipient token account doesn't exist, add instruction to create it
            const recipientInfo = await connection.getAccountInfo(recipientTokenAccount);
            if (!recipientInfo) {
                console.log('Recipient token account missing, adding createAssociatedTokenAccount instruction');
                transaction.add(
                    createAssociatedTokenAccountInstruction(
                        keypair.publicKey, // payer
                        recipientTokenAccount,
                        recipientOwner,
                        mintPubkey
                    )
                );
            }

            // Add transfer instruction
            const rawAmount = BigInt(Math.floor(amount * Math.pow(10, decimals)));
            transaction.add(
                createTransferInstruction(
                    senderTokenAccount,
                    recipientTokenAccount,
                    keypair.publicKey,
                    rawAmount
                )
            );

            // Before sending: check sender token account balance
            try {
                const senderBalanceResp = await connection.getTokenAccountBalance(senderTokenAccount).catch(() => null);
                const senderBalance = senderBalanceResp?.value?.uiAmount || 0;
                console.log('Sender token account balance:', senderBalance, 'requested:', amount);
                if (senderBalance < amount) {
                    throw new Error(`Insufficient token balance: have ${senderBalance}, need ${amount}`);
                }
            } catch (balErr) {
                console.error('Token balance check failed:', balErr?.message || balErr);
                throw balErr;
            }

            // Sign transaction (required for simulation and sending)
            transaction.sign(keypair);

            // Simulate transaction to capture exact logs/errors before broadcasting
            try {
                const simulated = await connection.simulateTransaction(transaction);
                console.log('Simulation result:', simulated);
                if (simulated && simulated.value && simulated.value.err) {
                    const simLogs = simulated.value.logs || simulated.value.err?.logs || simulated.value.err?.toString();
                    console.error('Transaction simulation failed:', simulated.value.err, simLogs);
                    throw new Error(`Transaction simulation failed: ${JSON.stringify(simulated.value.err)} Logs: ${JSON.stringify(simLogs)}`);
                }
            } catch (simErr) {
                console.error('Simulation error:', simErr?.message || simErr);
                throw simErr;
            }

            // Send raw transaction (already signed)
            let signature;
            try {
                const raw = transaction.serialize();
                signature = await connection.sendRawTransaction(raw);
            } catch (err) {
                console.error('Error sending SPL transaction:', err);
                // If SendTransactionError with logs, surface them
                try {
                    if (typeof err.getLogs === 'function') {
                        const logs = await err.getLogs();
                        console.error('SendTransactionError logs:', logs);
                    } else if (err.logs) {
                        console.error('SendTransactionError logs:', err.logs);
                    }
                } catch (logsErr) {
                    console.warn('Failed to fetch SendTransactionError logs:', logsErr?.message || logsErr);
                }
                throw err;
            }

            console.log('SPL token transaction sent:', signature);

            // Wait for confirmation with timeout
            await Promise.race([
                connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }),
                new Promise((_, reject) =>
                    setTimeout(() => reject(new Error('SPL token confirmation timeout')), 30000)
                )
            ]);

            console.log('SPL token transaction confirmed:', signature);

            return signature;

        } catch (error) {
            console.error('SPL token transaction failed:', error);
            // If underlying error has logs, include them in thrown message
            let extra = '';
            try {
                if (error && typeof error.getLogs === 'function') {
                    const logs = await error.getLogs();
                    extra = ` Logs: ${JSON.stringify(logs)}`;
                } else if (error && error.logs) {
                    extra = ` Logs: ${JSON.stringify(error.logs)}`;
                }
            } catch (_) {}
            throw new Error(`SPL token transfer failed: ${error.message || error}${extra}`);
        }
    }
}

export default new TransactionService();