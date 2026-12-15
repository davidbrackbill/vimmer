export function encodeCode(code: string): string {
  return new TextEncoder().encode(code).toBase64({ alphabet: "base64url", omitPadding: true });
}

export function decodeCode(encoded: string): string | null {
  try {
    return new TextDecoder().decode(Uint8Array.fromBase64(encoded, { alphabet: "base64url" }));
  } catch {
    return null;
  }
}

export function toHash(code: string, name: string): string {
  const named = name ? `&name=${encodeURIComponent(name)}` : "";
  return `#code=${encodeCode(code)}${named}`;
}

export function nameFromHash(hash: string): string {
  return new URLSearchParams(hash.slice(1)).get("name") ?? "";
}

export function codeFromHash(hash: string): string | null {
  const m = hash.match(/code=([A-Za-z0-9_-]+)/);
  return m ? decodeCode(m[1]!) : null;
}
