// TransactionForm.jsx

import React, { useState } from 'react';
import { apiCall, generateChecksum, TEST_COIN_ID } from '../api/devve';
import { getAdapter } from '../adapters';

function TransactionForm({ accessToken, walletAddress, type, assetToTransfer, onTransactionComplete, onCancel }) {
    const [amount, setAmount] = useState(assetToTransfer ? assetToTransfer.amount : '');
    const [recipient, setRecipient] = useState(''); 
    const [status, setStatus] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const isTransfer = type === 'transfer';
    const isMinting = type === 'create';
    const isAssetTransfer = isTransfer && assetToTransfer && assetToTransfer.assetUri;
    
    const endpoint = isAssetTransfer ? "/core/nft/send" : (isTransfer ? "/core/transactions/send" : "/core/asset/create");
    
    const formTitle = isAssetTransfer ? 'Transfer Unique Asset' : (isTransfer ? 'Transfer Fungible Tokens' : 'Fungible Token Minting');
    const buttonText = isAssetTransfer ? `Send Unique Asset` : (isTransfer ? 'Send Tokens' : 'Mint New Tokens');
    
    const amountDisabled = isAssetTransfer; 

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setStatus('');

        const txAmount = parseInt(amount);
        if (isNaN(txAmount) || txAmount <= 0) {
            setStatus('Amount must be a positive number.');
            setIsLoading(false);
            return;
        }

        if (isTransfer && !isAssetTransfer && (!recipient || recipient.length !== 66)) {
             setStatus('Recipient address must be 66 characters (public key format).');
             setIsLoading(false);
             return;
        }
        
        if (isAssetTransfer && (!recipient || recipient.length !== 66)) {
             setStatus('Recipient address is required for asset transfer.');
             setIsLoading(false);
             return;
        }


        try {
            // Use DevvE adapter for scalable, consistent calls
            const adapter = getAdapter({ id: 'devve', type: 'DEVVE' }, { accessToken, walletAddress, coinId: TEST_COIN_ID });

            setStatus(`Submitting transaction to ${endpoint}...`);

            if (isAssetTransfer) {
                const receipt = await adapter.sendNft({ nftUri: assetToTransfer.assetUri, recipientAddr: recipient });
                setStatus(`✅ Success! NFT transfer complete. Receipt: ${String(receipt).substring(0, 50)}...`);
            } else if (isTransfer) {
                const receipt = await adapter.sendNative({ toAddress: recipient, amount: txAmount, comment: 'Transfer from DevvE Wallet' });
                setStatus(`✅ Success! Transaction complete. Receipt: ${String(receipt).substring(0, 50)}...`);
            } else if (isMinting) {
                const receipt = await adapter.mint({ amount: txAmount });
                setStatus(`✅ Success! Minting complete. Receipt: ${String(receipt).substring(0, 50)}...`);
            }

            setAmount('');
            setRecipient('');
            onTransactionComplete();
        } catch (error) {
            setStatus(`❌ Transaction Failed: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="glass-card p-6 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10">
            <button className="flex items-center gap-2 text-purple-400 hover:text-purple-300 transition-colors mb-6" onClick={onCancel}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
                </svg>
                Back
            </button>
            
            <div className="text-center space-y-6">
                <div className="space-y-2">
                    <h3 className="text-2xl font-bold text-white">{formTitle}</h3>
                </div>
            
                <form onSubmit={handleSubmit} className="space-y-4">
                    
                    {(isTransfer || isAssetTransfer) && (
                        <input 
                            type="text" 
                            placeholder="Recipient Address (pub key)"
                            className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                            value={recipient} 
                            onChange={(e) => setRecipient(e.target.value)} 
                            required
                        />
                    )}
                    
                    <input 
                        type="number" 
                        placeholder={isMinting ? "Amount to Mint" : "Amount to Transfer"}
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent disabled:opacity-50"
                        value={amount} 
                        onChange={(e) => setAmount(e.target.value)} 
                        required
                        min="1"
                        disabled={amountDisabled}
                    />
                    
                    {isMinting && (
                        <div className="bg-green-500/20 border border-green-500/30 rounded-xl p-3">
                            <div className="text-green-400 text-sm font-medium">
                                Minting for Coin ID: **{TEST_COIN_ID}**
                            </div>
                        </div>
                    )}

                    <button 
                        type="submit" 
                        className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200 disabled:opacity-50" 
                        disabled={isLoading || !amount || (isTransfer && !recipient)}
                    >
                        {isLoading ? 'Processing...' : buttonText}
                    </button>
                    
                    {status && (
                        <div className={`text-center text-sm p-3 rounded-xl ${
                            status.startsWith('✅') ? 'bg-green-500/20 border border-green-500/30 text-green-400' : 
                            status.startsWith('❌') ? 'bg-red-500/20 border border-red-500/30 text-red-400' : 
                            'bg-blue-500/20 border border-blue-500/30 text-blue-400'
                        }`}>
                            {status}
                        </div>
                    )}
                </form>
            </div>
        </div>
    );
}

export default TransactionForm;