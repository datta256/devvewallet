// WalletRegistration.jsx

import React, { useState } from 'react';
import { apiCall } from './../api/devve';
import CrackerLogo from './CrackerLogo'; 

function WalletRegistration({ onRegistrationSuccess, onSwitchToLogin }) {
    const [username, setUsername] = useState('');
    const [email, setEmail] = useState(''); // RE-ADDED: Email state
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [fullName, setFullName] = useState(''); 
    const [status, setStatus] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleRegistration = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setStatus('');

        if (password !== confirmPassword) {
            setStatus('❌ Error: Passwords do not match.');
            setIsLoading(false);
            return;
        }

        if (password.length < 8) {
            setStatus('❌ Error: Password must be at least 8 characters long.');
            setIsLoading(false);
            return;
        }
        
        const endpoint = "/auth/register"; 
        const data = { 
            username, 
            password,
            fullName: fullName, 
            email: email, // RESTORED: Using the email input state
        };

        try {
            setStatus('Submitting registration request...');
            await apiCall(endpoint, data, null); 

            setStatus(`✅ Registration Successful! Please check your email for the verification code.`);
            
            // Route to confirmation screen
            setTimeout(() => onRegistrationSuccess(username), 2000); 

        } catch (error) {
            setStatus(`❌ Registration Failed: ${error.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-purple-950 via-purple-900 to-purple-950 flex items-center justify-center p-4">
            <div className="w-full max-w-md">
                <div className="text-center mb-8">
                    <CrackerLogo className="mx-auto scale-75" />
                </div>
                <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10 space-y-6">
                <div className="text-center space-y-2">
                    <h2 className="text-2xl font-bold text-white">Create Account</h2>
                    <p className="text-muted text-sm">Join the multichain revolution</p>
                </div>
                
                <form onSubmit={handleRegistration} className="space-y-4">
                    <div className="space-y-4">
                        <input 
                            type="text" 
                            placeholder="Full Name"
                            className="input-field"
                            value={fullName} 
                            onChange={(e) => setFullName(e.target.value)} 
                            required
                        />
                        <input 
                            type="text" 
                            placeholder="Username"
                            className="input-field"
                            value={username} 
                            onChange={(e) => setUsername(e.target.value)} 
                            required
                        />
                        <input 
                            type="email" 
                            placeholder="Email Address"
                            className="input-field"
                            value={email} 
                            onChange={(e) => setEmail(e.target.value)} 
                            required
                        />
                        <input 
                            type="password" 
                            placeholder="Password (Min 8 characters)"
                            className="input-field"
                            value={password} 
                            onChange={(e) => setPassword(e.target.value)} 
                            required
                        />
                        <input 
                            type="password" 
                            placeholder="Confirm Password"
                            className="input-field"
                            value={confirmPassword} 
                            onChange={(e) => setConfirmPassword(e.target.value)} 
                            required
                        />
                    </div>
                    
                    <button 
                        type="submit" 
                        className="primary-button w-full" 
                        disabled={isLoading || !fullName || !username || !email || !password || !confirmPassword}
                    >
                        {isLoading ? 'Creating Account...' : 'Complete Sign Up'}
                    </button>
                    
                    {status && (
                        <div className={`text-center p-3 rounded-lg text-sm ${
                            status.startsWith('❌') ? 'bg-danger/20 text-danger' : 'bg-success/20 text-success'
                        }`}>
                            {status}
                        </div>
                    )}
                    
                    <div className="text-center">
                        <span className="text-muted text-sm">Already have an account? </span>
                        <button 
                            type="button"
                            className="text-accent-purple hover:text-accent-purple/80 transition-colors text-sm font-medium"
                            onClick={onSwitchToLogin}
                        >
                            Login
                        </button>
                    </div>
                </form>
            </div>
        </div>
        </div>
    );
}

export default WalletRegistration;