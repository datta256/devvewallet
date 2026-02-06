// WalletSetup.jsx - Initial wallet creation with seed phrase
import React, { useState, useEffect } from 'react';
import CrackerLogo from './CrackerLogo';
import { WalletService } from '../utils/walletService';

function WalletSetup({ onSetupComplete, onBack }) {
    const [currentStep, setCurrentStep] = useState('create'); // create, confirm, password
    const [seedPhrase, setSeedPhrase] = useState('');
    const [confirmationPhrase, setConfirmationPhrase] = useState('');
    const [walletPassword, setWalletPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    // Generate production BIP39 seed phrase
    const generateSeedPhrase = () => {
        try {
            console.log('Attempting to generate seed phrase...');
            const phrase = WalletService.generateSeedPhrase();
            console.log('Generated seed phrase successfully:', phrase ? 'Yes' : 'No');
            setSeedPhrase(phrase);
        } catch (error) {
            console.error('Error generating seed phrase:', error);
            alert(`Failed to generate seed phrase: ${error.message || 'Unknown error'}. Please try again.`);
        }
    };

    // Auto-generate seed phrase on component mount
    useEffect(() => {
        generateSeedPhrase();
    }, []);

    // Validate confirmation matches original
    const validateConfirmation = () => {
        const normalizedOriginal = seedPhrase.trim().toLowerCase();
        const normalizedConfirmation = confirmationPhrase.trim().toLowerCase();
        
        if (normalizedOriginal === normalizedConfirmation) {
            setCurrentStep('password');
        } else {
            alert('Seed phrase confirmation does not match. Please try again.');
        }
    };

    // Handle password setup and wallet completion
    const handlePasswordSetup = async () => {
        if (walletPassword.length < 8) {
            alert('Password must be at least 8 characters long.');
            return;
        }
        if (walletPassword !== confirmPassword) {
            alert('Passwords do not match. Please try again.');
            return;
        }

        setIsLoading(true);
        
        try {
            // Small delay for UX
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            onSetupComplete({
                seedPhrase: seedPhrase,
                password: walletPassword
            });
        } catch (error) {
            alert('Failed to create wallet. Please try again.');
        } finally {
            setIsLoading(false);
        }
    };

    // Copy seed phrase to clipboard
    const copySeedPhrase = async () => {
        try {
            await navigator.clipboard.writeText(seedPhrase);
            alert('Seed phrase copied to clipboard!');
        } catch (error) {
            // Fallback for browsers that don't support clipboard API
            const textArea = document.createElement('textarea');
            textArea.value = seedPhrase;
            document.body.appendChild(textArea);
            textArea.select();
            document.execCommand('copy');
            document.body.removeChild(textArea);
            alert('Seed phrase copied to clipboard!');
        }
    };

    if (currentStep === 'create') {
        return (
            <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo className="mx-auto scale-75" />
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                        <div className="text-center space-y-2">
                            <h2 className="text-2xl font-bold text-white">Secure Your Wallet</h2>
                            <p className="text-muted text-sm">Write down these 12 words in order and store them safely. You'll need them to recover your wallet.</p>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-3 p-4 bg-white/5 rounded-xl border border-white/10">
                            {seedPhrase.split(' ').map((word, index) => (
                                <div key={index} className="flex items-center gap-2 p-3 bg-white/5 rounded-lg border border-white/10">
                                    <span className="text-muted text-xs font-mono w-6 text-center">{index + 1}</span>
                                    <span className="text-white font-medium">{word}</span>
                                </div>
                            ))}
                        </div>
                        
                        <button 
                            className="secondary-button w-full flex items-center justify-center gap-2" 
                            onClick={copySeedPhrase}
                        >
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>
                            </svg>
                            Copy Seed Phrase
                        </button>
                        
                        <div className="flex gap-3">
                            <button 
                                className="secondary-button flex-1" 
                                onClick={onBack}
                            >
                                Back to Menu
                            </button>
                            <button 
                                className="primary-button flex-1" 
                                onClick={() => setCurrentStep('confirm')}
                            >
                                Continue
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (currentStep === 'confirm') {
        return (
            <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo className="mx-auto scale-75" />
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                        <div className="text-center space-y-2">
                            <h2 className="text-2xl font-bold text-white">Confirm Seed Phrase</h2>
                            <p className="text-muted text-sm">Enter your 12-word seed phrase to confirm you've saved it correctly.</p>
                        </div>
                        
                        <textarea
                            value={confirmationPhrase}
                            onChange={(e) => setConfirmationPhrase(e.target.value)}
                            placeholder="Enter your 12-word seed phrase..."
                            className="input-field min-h-24 resize-none"
                            rows={3}
                        />
                        
                        <div className="flex gap-3">
                            <button 
                                className="secondary-button flex-1" 
                                onClick={() => setCurrentStep('create')}
                            >
                                Back
                            </button>
                            <button 
                                className="primary-button flex-1" 
                                onClick={validateConfirmation}
                            >
                                Create Wallet
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (currentStep === 'password') {
        return (
            <div className="min-h-screen flex items-center justify-center p-4" style={{backgroundImage: 'url(/auth-background.png)', backgroundSize: 'cover', backgroundPosition: 'center'}}>
                <div className="w-full max-w-md">
                    <div className="text-center mb-8">
                        <CrackerLogo className="mx-auto scale-75" />
                    </div>
                    <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                        <div className="text-center space-y-2">
                            <h2 className="text-2xl font-bold text-white">Secure Your Wallet</h2>
                            <p className="text-muted text-sm">Create a password to encrypt your wallet. You'll need this to access your funds.</p>
                        </div>
                        
                        <div className="space-y-4">
                            <input 
                                type="password" 
                                placeholder="Create Password (min 8 characters)"
                                className="input-field"
                                value={walletPassword}
                                onChange={(e) => setWalletPassword(e.target.value)}
                                autoComplete="new-password"
                            />
                            
                            <input 
                                type="password" 
                                placeholder="Confirm Password"
                                className="input-field"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                autoComplete="new-password"
                            />
                        </div>
                        
                        <div className="flex gap-3">
                            <button 
                                className="secondary-button flex-1" 
                                onClick={() => setCurrentStep('confirm')}
                            >
                                Back
                            </button>
                            <button 
                                className="primary-button flex-1" 
                                onClick={handlePasswordSetup}
                                disabled={isLoading}
                            >
                                {isLoading ? 'Creating...' : 'Create Wallet'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Default fallback
    return null;
}

export default WalletSetup;