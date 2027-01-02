"use strict";

/*
 * A small lock (CHOPPED.4), for the browser and for Node: seals a value with a code and opens
 * it again. The site is public, so the sealed file can be read by everybody; only the code
 * protects it. Every guess takes a million rounds of PBKDF2, then AES-GCM says whether it fits.
 */
(function (root) {
  const ROUNDS = 1e6, subtle = () => globalThis.crypto.subtle;
  const text = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))), bytes = value => Uint8Array.from(atob(value), sign => sign.charCodeAt(0));
  // Phones add capitals and spaces.
  const clean = code => String(code).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  const strong = code => clean(code).split(" ").length >= 4 && clean(code).length >= 18;

  async function derive(code, salt, rounds) {
    const typed = await subtle().importKey("raw", new TextEncoder().encode(clean(code)), "PBKDF2", false, ["deriveBits"]);
    return text(await subtle().deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: rounds }, typed, 256));
  }
  const importKey = (key, use) => subtle().importKey("raw", bytes(key), "AES-GCM", false, [use]);

  async function seal(value, code, rounds = ROUNDS) {
    const salt = text(globalThis.crypto.getRandomValues(new Uint8Array(16))), iv = text(globalThis.crypto.getRandomValues(new Uint8Array(12)));
    const key = await importKey(await derive(code, salt, rounds), "encrypt");
    return { version: 1, rounds, salt, iv, data: text(await subtle().encrypt({ name: "AES-GCM", iv: bytes(iv) }, key, new TextEncoder().encode(JSON.stringify(value)))) };
  }
  // The value, or null when the key doesn't fit.
  async function openWith(locked, key) {
    try { return JSON.parse(new TextDecoder().decode(await subtle().decrypt({ name: "AES-GCM", iv: bytes(locked.iv) }, await importKey(key, "decrypt"), bytes(locked.data)))); }
    catch { return null; }
  }
  // {key, value}: the key can be kept instead of the code. Null when the code is wrong.
  async function open(locked, code) {
    const key = await derive(code, locked.salt, locked.rounds), value = await openWith(locked, key);
    return value === null ? null : { key, value };
  }

  const api = { clean, strong, seal, open, openWith };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SCCChoppedLock = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
