/**
 * Face ID, Touch ID or fingerprint unlock, through the browser's own passkey prompt (WebAuthn). The phone checks the
 * face or finger itself; Barya only asks it to, and keeps the id of the passkey it made. Nothing leaves the phone.
 */

const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const fromB64url = (text: string): Uint8Array<ArrayBuffer> => {
  const plain = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4));
  return Uint8Array.from(plain, (c) => c.charCodeAt(0));
};

const challenge = () => crypto.getRandomValues(new Uint8Array(32));

/** Whether this phone can unlock with a face or fingerprint here: it needs a secure page and a biometric set up. */
export async function biometricAvailable(): Promise<boolean> {
  try {
    if (!window.isSecureContext || !window.PublicKeyCredential) return false;
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** Makes the passkey that unlocks Barya, asking for the face or fingerprint once. Its id, or null if it wasn't made. */
export async function enrollBiometric(): Promise<string | null> {
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: challenge(),
        rp: { name: 'Barya', id: location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'Barya', displayName: 'Barya' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60_000,
        attestation: 'none'
      }
    })) as PublicKeyCredential | null;
    return credential ? b64url(credential.rawId) : null;
  } catch {
    return null;
  }
}

/** Asks for the face or fingerprint; true once it's recognised. */
export async function verifyBiometric(credentialId: string): Promise<boolean> {
  if (!credentialId) return false;
  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: challenge(),
        rpId: location.hostname,
        allowCredentials: [{ type: 'public-key', id: fromB64url(credentialId), transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60_000
      }
    })) as PublicKeyCredential | null;
    const flags = assertion ? new Uint8Array((assertion.response as AuthenticatorAssertionResponse).authenticatorData)[32] : 0;
    // The phone checked the face or finger (user verified), not just that someone tapped.
    return Boolean(assertion) && (flags & 0x04) !== 0;
  } catch {
    return false;
  }
}
