import { requestBiometric } from "../utils/eventBridge";

export function useEncryption() {
  async function deriveKey(password, salt) {
    const keyMaterial = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptToken(token, password) {
    const enc = new TextEncoder();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(password, salt);
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(token));
    const combined = new Uint8Array([...salt, ...iv, ...new Uint8Array(ciphertext)]);
    return btoa(String.fromCharCode(...combined));
  }

  async function decryptToken(payload, password) {
    try {
      const combined = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
      const salt = combined.slice(0, 16);
      const iv = combined.slice(16, 28);
      const ciphertext = combined.slice(28);
      const key = await deriveKey(password, salt);
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
      return new TextDecoder().decode(plain);
    } catch {
      throw new Error("Failed to decrypt token");
    }
  }

  async function encryptTokenWithBiometrics(token, password, ctx = "wallet_encrypt", metadata = {}) {
    try {
      await requestBiometric(ctx, metadata);
    } catch (e) {
      throw new Error("Biometric verification failed");
    }
    return encryptToken(token, password);
  }

  async function decryptTokenWithBiometrics(payload, password, ctx = "wallet_decrypt", metadata = {}) {
    try {
      await requestBiometric(ctx, metadata);
    } catch (e) {
      throw new Error("Biometric verification failed");
    }
    return decryptToken(payload, password);
  }

  return { encryptToken, decryptToken, encryptTokenWithBiometrics, decryptTokenWithBiometrics };
}
