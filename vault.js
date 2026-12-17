const bytes = new TextEncoder();
const strings = new TextDecoder('utf-8', { fatal: true });
const cryptoApi = globalThis.crypto;
const subtle = cryptoApi.subtle;
const rounds = 600_000;
const maxBackup = 24 * 1024 * 1024;
const format = 'daraiban-secure-v23';
const allowedKeys = /^raw225_[a-zA-Z0-9_]+$/;

export const random = size => cryptoApi.getRandomValues(new Uint8Array(size));
export function encode(value) {
  let binary = '';
  for (let i = 0; i < value.length; i += 8192) {
    binary += String.fromCharCode(...value.subarray(i, i + 8192));
  }
  return btoa(binary);
}
export function decode(value) {
  if (typeof value !== 'string' || value.length > maxBackup) throw new Error('Invalid encoding');
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}
function fixed(value, size) {
  const result = decode(value);
  if (result.length !== size) throw new Error('Invalid size');
  return result;
}
const importKey = (raw, extractable = false) =>
  subtle.importKey('raw', raw, 'AES-GCM', extractable, ['encrypt', 'decrypt']);

async function passwordKey(password, salt) {
  const encoded = bytes.encode(password);
  try {
    const material = await subtle.importKey('raw', encoded, 'PBKDF2', false, ['deriveKey']);
    return await subtle.deriveKey({ name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } finally { encoded.fill(0); }
}

async function seal(key, purpose, input) {
  const iv = random(12);
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: bytes.encode(format + ':' + purpose) }, key, input);
  return { iv: encode(iv), cipher: encode(new Uint8Array(cipher)) };
}

async function open(key, purpose, box) {
  return new Uint8Array(await subtle.decrypt({
    name: 'AES-GCM', iv: fixed(box.iv, 12), additionalData: bytes.encode(format + ':' + purpose)
  }, key, decode(box.cipher)));
}

export async function sealState(key, state) {
  const data = bytes.encode(JSON.stringify(state));
  try {
    if (data.length > 3 * 1024 * 1024) throw new Error('Vault size limit');
    return await seal(key, 'financial-state', data);
  } finally { data.fill(0); }
}

export async function openState(key, box) {
  const data = await open(key, 'financial-state', box);
  try {
    const state = JSON.parse(strings.decode(data));
    if (!state || Array.isArray(state) || typeof state !== 'object' ||
        Object.entries(state).some(([name, value]) => !allowedKeys.test(name) || typeof value !== 'string')) {
      throw new Error('Invalid vault state');
    }
    return Object.assign(Object.create(null), state);
  } finally { data.fill(0); }
}

export async function createVault(password) {
  const raw = random(32), salt = random(16);
  try {
    const key = await importKey(raw);
    const wrap = await seal(await passwordKey(password, salt), 'password-key', raw);
    return { key, record: { format, salt: encode(salt), rounds, wrap, state: await sealState(key, {}) } };
  } finally { raw.fill(0); }
}

export function parseVault(text) {
  if (typeof text !== 'string' || text.length > maxBackup) throw new Error('Invalid vault file');
  const value = JSON.parse(text);
  if (value?.format !== format || value.rounds !== rounds || !value.wrap || !value.state) throw new Error('Invalid vault version');
  fixed(value.salt, 16);
  return { format, salt: value.salt, rounds, wrap: value.wrap, state: value.state };
}

export async function unlockVault(record, password) {
  const raw = await open(await passwordKey(password, fixed(record.salt, 16)), 'password-key', record.wrap);
  try { return await importKey(raw); }
  finally { raw.fill(0); }
}

const usablePRF = credential => {
  const output = credential?.getClientExtensionResults()?.prf?.results?.first;
  if (!output || output.byteLength !== 32) throw new Error('PRF unavailable');
  return new Uint8Array(output);
};
const challenge = () => random(32);

async function credentialGet(id, input) {
  const credential = await navigator.credentials.get({ publicKey: {
    challenge: challenge(), timeout: 60000,
    allowCredentials: [{ id, type: 'public-key' }],
    userVerification: 'required',
    extensions: { prf: { eval: { first: input } } }
  }});
  if (!credential || credential.id !== encode(id).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')) {
    throw new Error('Wrong passkey');
  }
  const authenticatorData = new Uint8Array(credential.response.authenticatorData);
  if (authenticatorData.length < 37 || (authenticatorData[32] & 0x05) !== 0x05) {
    throw new Error('User verification missing');
  }
  return usablePRF(credential);
}

export async function registerPasskey(record, password) {
  const raw = await open(await passwordKey(password, fixed(record.salt, 16)), 'password-key', record.wrap);
  let prf;
  try {
    const input = random(32);
    const credential = await navigator.credentials.create({ publicKey: {
      challenge: challenge(), rp: { name: 'DARAIBAN APP' },
      user: { id: random(32), name: 'daraiban-local-vault', displayName: 'DARAIBAN APP' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      timeout: 60000, attestation: 'none', extensions: { prf: { eval: { first: input } } }
    }});
    if (!credential) throw new Error('No credential returned');
    const id = new Uint8Array(credential.rawId);
    const response = credential.getClientExtensionResults().prf.results?.first;
    prf = response ? usablePRF(credential) : await credentialGet(id, input);
    return { id: encode(id), input: encode(input), wrap: await seal(await importKey(prf), 'passkey-key', raw) };
  } finally {
    raw.fill(0);
    prf?.fill(0);
  }
}

export async function unlockPasskey(binding) {
  const prf = await credentialGet(decode(binding.id), fixed(binding.input, 32));
  try {
    const raw = await open(await importKey(prf), 'passkey-key', binding.wrap);
    try { return await importKey(raw); }
    finally { raw.fill(0); }
  } finally { prf.fill(0); }
}

export async function changeVaultPassword(record, oldPassword, newPassword) {
 const raw=await open(await passwordKey(oldPassword,fixed(record.salt,16)),'password-key',record.wrap);
 try { const salt=random(16); return {...record,salt:encode(salt),wrap:await seal(await passwordKey(newPassword,salt),'password-key',raw)}; } finally {raw.fill(0);}
}
