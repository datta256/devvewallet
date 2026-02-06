// NewAssetDefinition.jsx

import React, { useState } from 'react';
// Import only necessary utilities
import { apiCall } from '../api/devve'; 

function NewAssetDefinition({ accessToken, onAssetDefined, onCancel }) {
    const [name, setName] = useState('New Custom Token');
    const [symbol, setSymbol] = useState('NCT');
    const [supply, setSupply] = useState(1000000); 
    const [decimals, setDecimals] = useState(8); 
    const [status, setStatus] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    
    // NOTE: Transaction fields (checksum, coinId, amount) are intentionally excluded.

    const handleDefine = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setStatus('');

        const txSupply = parseInt(supply);
        const txDecimals = parseInt(decimals);

        if (isNaN(txSupply) || txSupply <= 0) {
            setStatus('Total Supply must be a positive number.');
            setIsLoading(false);
            return;
        }

        // --- REQUIRED ENDPOINT ---
        const endpoint = "/core/asset/create"; 
        const clientId = crypto.randomUUID();
        
        // --- FINAL PAYLOAD: DEFINITION FIELDS ONLY ---
        // We are testing if the *presence* of transaction fields (coinId, amount, checksum)
        // is what triggers the error that rejects the definition fields.
        const data = { 
            clientId: String(clientId), 

            // ASSET DEFINITION FIELDS (All Stringified for strict compliance)
            assetName: String(name), 
            symbol: String(symbol).toUpperCase(),
            initialSupply: String(txSupply),
            decimals: String(txDecimals),
            assetType: String(1), // Fungible Token
            description: String(`New asset definition attempt: ${name} (${symbol})`),
        };

        try {
            setStatus(`Submitting definition to ${endpoint} with minimal payload...`);
            const result = await apiCall(endpoint, data, accessToken); 
            
            const newCoinId = result.coinId || result.assetId; 
            
            setStatus(`✅ New Asset Defined! Coin ID: ${newCoinId}.`);
            setTimeout(() => onAssetDefined(newCoinId), 2000); 

        } catch (error) {
            // If the error 1010 persists, the server simply does not support asset definition
            // on this endpoint in this environment, regardless of payload structure.
            setStatus(`❌ Definition Failed: ${error.message}`);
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
                    <h3 className="text-2xl font-bold text-white">Define New Fungible Token Type</h3>
                    <div className="bg-blue-500/20 border border-blue-500/30 rounded-xl p-3">
                        <div className="text-blue-400 text-sm">
                            Targeting **`/core/asset/create`** with **minimal definition fields**.
                        </div>
                    </div>
                </div>
                
                <form onSubmit={handleDefine} className="space-y-4">
                    
                    <input 
                        type="text" 
                        placeholder="Token Name"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={name} 
                        onChange={(e) => setName(e.target.value)} 
                        required
                    />
                    
                    <input 
                        type="text" 
                        placeholder="Token Symbol"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={symbol} 
                        onChange={(e) => setSymbol(e.target.value.substring(0, 5))} 
                        required 
                        maxLength={5}
                    />
                    
                    <input 
                        type="number" 
                        placeholder="Initial Total Supply"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={supply} 
                        onChange={(e) => setSupply(e.target.value)} 
                        min="1" 
                        required
                    />
                    
                    <input 
                        type="number" 
                        placeholder="Decimals (e.g., 8)"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={decimals} 
                        onChange={(e) => setDecimals(e.target.value)} 
                        min="0" 
                        max="18" 
                        required
                    />

                    <button 
                        type="submit" 
                        className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200 disabled:opacity-50" 
                        disabled={isLoading || !name || !symbol || supply <= 0}
                    >
                        {isLoading ? 'Defining Asset...' : 'Define New Asset Type'}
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

export default NewAssetDefinition;