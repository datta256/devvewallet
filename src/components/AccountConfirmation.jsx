// AccountConfirmation.jsx (NEW)

import React, { useState } from 'react';
import { apiCall } from '../api/devve';
import CrackerLogo from './CrackerLogo'; 

function AccountConfirmation({ initialUsername, onConfirmationSuccess }) {
    const [username, setUsername] = useState(initialUsername || '');
    const [confirmationCode, setConfirmationCode] = useState('');
    const [status, setStatus] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const handleConfirm = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        setStatus('');

        if (!username || !confirmationCode) {
            setStatus('❌ Error: Username and confirmation code are required.');
            setIsLoading(false);
            return;
        }
        
        const endpoint = "/auth/confirmSignUp"; 
        const data = { 
            username, 
            verifyCode: confirmationCode, // Key name based on similar APIs/DevvE documentation
        };

        try {
            setStatus('Submitting confirmation code...');
            // No access token required for this public endpoint
            await apiCall(endpoint, data, null); 

            setStatus(`✅ Account confirmed successfully! You can now log in.`);
            
            // On success, trigger the parent to switch back to the login screen
            setTimeout(() => onConfirmationSuccess(username), 2000); 

        } catch (error) {
            setStatus(`❌ Confirmation Failed: ${error.message}. Please check the code and your username.`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="w-full max-w-md">
            <div className="text-center mb-8">
                <CrackerLogo className="mx-auto scale-75" />
            </div>
            <div className="glass-card p-8 rounded-2xl backdrop-blur-xl bg-white/5 border border-white/10">
                <div className="text-center space-y-2 mb-6">
                    <h2 className="text-2xl font-bold text-white">Email Verification Required</h2>
                    <p className="text-gray-300 text-sm">An email with a confirmation code was sent to the address associated with your account.</p>
                </div>
                
                <form onSubmit={handleConfirm} className="space-y-4">
                    <input 
                        type="text" 
                        placeholder="Username (Email or Unique ID)"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={username} 
                        onChange={(e) => setUsername(e.target.value)} 
                        required
                    />
                    
                    <input 
                        type="text" 
                        placeholder="Confirmation Code from Email"
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-xl text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent"
                        value={confirmationCode} 
                        onChange={(e) => setConfirmationCode(e.target.value)} 
                        required
                    />
                    
                    <button 
                        type="submit" 
                        className="w-full bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-700 hover:to-blue-700 text-white font-semibold py-3 px-6 rounded-xl transition-all duration-200 disabled:opacity-50" 
                        disabled={isLoading || !username || !confirmationCode}
                    >
                        {isLoading ? 'Verifying Account...' : 'Confirm Account'}
                    </button>
                    
                    {status && (
                        <p className={`text-center text-sm ${status.startsWith('❌') ? 'text-red-400' : 'text-green-400'}`}>
                            {status}
                        </p>
                    )}
                </form>
            </div>
        </div>
    );
}

export default AccountConfirmation;