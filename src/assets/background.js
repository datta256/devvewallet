// background.js - Chrome extension service worker for DevvE API

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'API_REQUEST') {
    const { endpoint, data, accessToken } = message;
    (async () => {
      try {
        const headers = { 'Content-Type': 'application/json' };
        if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
        const response = await fetch(`https://devve.testnet.devvio.com${endpoint}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(data)
        });
        const result = await response.json();
        sendResponse({ result });
      } catch (error) {
        sendResponse({ error: error.message });
      }
    })();
    // Indicate async response
    return true;
  }
});
