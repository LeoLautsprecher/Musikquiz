// Client-side decryption for the password-protected OneDrive download link.
// The encrypted file itself is safe to publish; without the correct password
// the OneDrive link cannot be recovered from it.

export type EncryptedLinkFile = {
  v: number
  iterations: number
  salt: string
  iv: string
  ciphertext: string
}

const HASH = 'SHA-256'

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(binary.length))
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export async function decryptDownloadLink(file: EncryptedLinkFile, password: string): Promise<string> {
  const encoder = new TextEncoder()

  const salt = base64ToBytes(file.salt)
  const iv = base64ToBytes(file.iv)
  const ciphertext = base64ToBytes(file.ciphertext)

  const baseKey = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])

  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: file.iterations, hash: HASH },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )

  // Wrong password surfaces as a DOMException from decrypt (GCM tag check fails).
  const plainBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ciphertext)
  return new TextDecoder().decode(plainBuffer)
}
