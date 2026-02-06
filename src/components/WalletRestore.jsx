// WalletRestore.jsx - Restore wallet with seed phrase (recovery flow)
import React, { useState } from 'react';
import CrackerLogo from './CrackerLogo';
import { WalletService } from '../utils/walletService';

function WalletRestore({ onRestoreSuccess, onBack }) {
    const [seedPhrase, setSeedPhrase] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [currentStep, setCurrentStep] = useState('seed'); // seed, password
    const [isLoading, setIsLoading] = useState(false);

    const handleSeedSubmit = (e) => {
        e.preventDefault();
        
        const trimmedPhrase = seedPhrase.trim();
        
        if (!WalletService.validateSeedPhrase(trimmedPhrase)) {
            alert('Please enter a valid BIP39 seed phrase.');
            return;
        }
        
        setCurrentStep('password');
    };

    const handlePasswordSubmit = async (e) => {
        e.preventDefault();
        
        if (newPassword.length < 8) {
            alert('Password must be at least 8 characters long.');
            return;
        }
        
        if (newPassword !== confirmPassword) {
            alert('Passwords do not match.');
            return;
        }

        setIsLoading(true);

        try {
            // Clear any existing wallet
            WalletService.clearWalletStorage();
            
            // Small delay for UX
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            onRestoreSuccess({
                seedPhrase: seedPhrase.trim(),
                password: newPassword
            });
        } catch (error) {
            alert('Failed to restore wallet. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    const renderSeedStep = () => (
        <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <CrackerLogo className="mx-auto scale-75" />
                </div>
                <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                <div className="text-center space-y-2">
                    <h2 className="text-2xl font-bold text-white">Restore Your Wallet</h2>
                    <p className="text-muted text-sm">Enter your 12-word seed phrase to restore your wallet.</p>
                </div>
                
                <form onSubmit={handleSeedSubmit} className="space-y-4">
                    <textarea
                        value={seedPhrase}
                        onChange={(e) => setSeedPhrase(e.target.value)}
                        placeholder="Enter your 12-word seed phrase..."
                        className="input-field min-h-24 resize-none"
                        rows={3}
                        required
                        autoFocus
                    />
                    
                    <div className="flex gap-3">
                        <button 
                            type="button"
                            className="secondary-button flex-1" 
                            onClick={onBack}
                        >
                            Back
                        </button>
                        <button 
                            type="submit"
                            className="primary-button flex-1"
                        >
                            Continue
                        </button>
                    </div>
                </form>
            </div>
        </div>
        </div>
    );

    const renderPasswordStep = () => (
        <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <CrackerLogo className="mx-auto scale-75" />
                </div>
                <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                <div className="text-center space-y-2">
                    <h2 className="text-2xl font-bold text-white">Set New Password</h2>
                    <p className="text-muted text-sm">Create a new password to secure your restored wallet.</p>
                </div>
                
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                    <input 
                        type="password" 
                        placeholder="Create New Password (min 8 characters)"
                        className="input-field"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        required
                        autoFocus
                    />
                    
                    <input 
                        type="password" 
                        placeholder="Confirm New Password"
                        className="input-field"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        required
                    />
                    
                    <div className="flex gap-3">
                        <button 
                            type="button"
                            className="secondary-button flex-1" 
                            onClick={() => setCurrentStep('seed')}
                        >
                            Back
                        </button>
                        <button 
                            type="submit"
                            className="primary-button flex-1"
                            disabled={isLoading}
                        >
                            {isLoading ? 'Restoring...' : 'Restore Wallet'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
        </div>
    );

    return currentStep === 'seed' ? renderSeedStep() : renderPasswordStep();
}

export default WalletRestore;