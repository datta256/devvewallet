// config.js

let BASE_URL = "/api";
if (typeof window !== "undefined") {
    const loc = window.location.protocol;
    if (loc === "file:" || loc === "chrome-extension:") {
        BASE_URL = "https://devve.testnet.devvio.com";
    }
}
export const API_KEY = "8f4f6afa-372f-4488-b62e-2faf3a2b51cf"; 
export const TEST_COIN_ID = "19235218356655104"; 

// Placeholder for QR Code generation
export function generateQrCodeUrl(data) {
    // Use a lightweight public QR code generator that returns a PNG image
    // Note: this is a simple approach that avoids adding new dependencies.
    const size = 300;
    const encoded = encodeURIComponent(data);
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encoded}`;
}

/**
 * Generates the required SHA256 checksum for DevvE transactions.
 */
export async function generateChecksum(coinId, amount, clientId) {
    const combined = String(coinId) + API_KEY + String(amount) + String(clientId);
    const encoder = new TextEncoder();
    const data = encoder.encode(combined);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Handles authenticated DevvE API calls with error checking.
 * FIX: Conditionally includes Authorization header to allow unauthenticated calls (e.g., login/register).
 */
export const apiCall = async (endpoint, data, accessToken) => {
    // Detect extension context
    const isExtension = typeof chrome !== "undefined" && chrome.runtime && window.location.protocol.startsWith("chrome-extension");
    if (isExtension && chrome.runtime && chrome.runtime.sendMessage) {
        // Use extension messaging to background service worker
        return new Promise((resolve, reject) => {
            chrome.runtime.sendMessage({
                type: "API_REQUEST",
                endpoint,
                data: { ...data, apikey: API_KEY },
                accessToken
            }, (response) => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                } else if (response && response.result) {
                    resolve(response.result);
                } else if (response && response.error) {
                    reject(new Error(response.error));
                } else {
                    reject(new Error("Unknown error from extension background"));
                }
            });
        });
    } else {
        // Use direct fetch for website
        try {
            const headers = { 
                'Content-Type': 'application/json',
            };
            if (accessToken) {
                headers['Authorization'] = `Bearer ${accessToken}`;
            }
            const response = await fetch(`${BASE_URL}${endpoint}`, {
                method: 'POST',
                headers: headers, 
                body: JSON.stringify({ ...data, apikey: API_KEY }) 
            });
            const result = await response.json();
            if (result.code && result.code !== 4030) {
                throw new Error(`DevvE API Error ${result.code}: ${result.message}`);
            }
            if (response.status >= 400) {
                throw new Error(`HTTP Error ${response.status}: ${result.message || 'Request Failed'}`);
            }
            return result;
        } catch (error) {
            console.error("API Error:", error);
            throw error;
        }
    }
}