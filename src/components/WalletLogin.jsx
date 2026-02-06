// WalletLogin.jsx - MetaMask-style password-only login
import React, { useState } from 'react';
import CrackerLogo from './CrackerLogo';
import { useEncryption } from '../hooks/useEncryption';
import { WalletService } from '../utils/walletService';

function WalletLogin({ onLoginSuccess, onCreateNew, onRestoreWallet }) {
    const [password, setPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [showRestoreOptions, setShowRestoreOptions] = useState(false);
    const { encryptToken, decryptToken } = useEncryption();

    const handleLogin = async (e) => {
        e.preventDefault();
        if (!password) {
            alert('Please enter your password.');
            return;
        }

        setIsLoading(true);

        try {
            console.log('Login: Starting password verification...');
            console.log('Login: Checking localStorage before verification...');
            const rawData = localStorage.getItem('crackerWallet');
            console.log('Login: Raw localStorage data:', rawData ? 'Found' : 'Not found');
            
            // Verify password against stored wallet
            const isValidPassword = await WalletService.verifyPassword(password, { decryptToken });
            
            console.log('Login: Password verification result:', isValidPassword);
            
            if (!isValidPassword) {
                throw new Error('Incorrect password.');
            }

            console.log('Login: Loading seed phrase...');
            // Load encrypted seed phrase and decrypt it
            const seedPhrase = await WalletService.loadSeedPhrase(password, { decryptToken });
            console.log('Login: Seed phrase loaded successfully');

            onLoginSuccess({
                seedPhrase: seedPhrase,
                password: password
            });

        } catch (error) {
            console.error('Login error:', error);
            alert(`Login failed: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    if (showRestoreOptions) {
        return (
            <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo className="mx-auto scale-75" />
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                    <div className="text-center space-y-2">
                        <h2 className="text-2xl font-bold text-white">Restore Wallet</h2>
                        <p className="text-muted text-sm">Choose how you want to restore your wallet</p>
                    </div>
                    
                    <div className="space-y-3">
                        <button 
                            className="primary-button w-full" 
                            onClick={onRestoreWallet}
                        >
                            Restore with Seed Phrase
                        </button>
                        
                        <button 
                            className="secondary-button w-full" 
                            onClick={() => setShowRestoreOptions(false)}
                        >
                            Back to Login
                        </button>
                    </div>
                    
                    <div className="text-center">
                        <span className="text-muted text-sm">Don't have a wallet? </span>
                        <button 
                            type="button"
                            className="text-accent-purple hover:text-accent-purple/80 transition-colors text-sm font-medium"
                            onClick={onCreateNew}
                        >
                            Create New Wallet
                        </button>
                    </div>
                </div>
            </div>
        </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <CrackerLogo className="mx-auto scale-75" />
                </div>
                <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                <div className="text-center space-y-2">
                    <h2 className="text-2xl font-bold text-white">Welcome Back</h2>
                    <p className="text-muted text-sm">Enter your password to unlock your wallet</p>
                </div>
                
                <form onSubmit={handleLogin} className="space-y-4">
                    <input 
                        type="password" 
                        placeholder="Enter Your Password"
                        className="input-field"
                        value={password} 
                        onChange={(e) => setPassword(e.target.value)} 
                        required
                        autoFocus
                    />
                    
                    <button type="submit" className="primary-button w-full" disabled={isLoading}>
                        {isLoading ? 'Unlocking...' : 'Unlock Wallet'}
                    </button>
                    
                    <div className="text-center">
                        <button 
                            type="button"
                            className="text-accent-purple hover:text-accent-purple/80 transition-colors text-sm font-medium"
                            onClick={(e) => { e.preventDefault(); setShowRestoreOptions(true); }}
                        >
                            Forgot Password / Restore Wallet
                        </button>
                    </div>
                    
                    <div className="text-center">
                        <span className="text-muted text-sm">Don't have a wallet? </span>
                        <button 
                            type="button"
                            className="text-accent-purple hover:text-accent-purple/80 transition-colors text-sm font-medium"
                            onClick={onCreateNew}
                        >
                            Create New Wallet
                        </button>
                    </div>
                </form>
            </div>
        </div>
        </div>
    );
}

export default WalletLogin;