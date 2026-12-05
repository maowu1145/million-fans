import { PRESET_AVATAR_EMOJIS, hydrateFanCardFields } from '../data/fanTagsAndPool.js';

export function normalizeAvatarUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('http://') && typeof location !== 'undefined' && location.protocol === 'https:') {
    return `https://${trimmed.slice(7)}`;
  }
  return trimmed;
}

function requestToyRpc(payload, timeoutMs = 1800) {
  return new Promise((resolve) => {
    let inFrame = false;
    try {
      inFrame = Boolean(window.parent && window.parent !== window);
    } catch {
      inFrame = true;
    }
    if (!inFrame) {
      resolve(null);
      return;
    }
    const reqId = `mf_rpc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      resolve(val);
    };
    const onMsg = (e) => {
      if (e.source !== window.parent || !e.data || e.data.ns !== 'toy-sdk-rpc') return;
      if (e.data.type === 'response' && e.data.id === reqId) {
        finish(e.data.payload?.ok ? e.data.payload.data : null);
      }
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    window.addEventListener('message', onMsg);
    try {
      window.parent.postMessage({ ns: 'toy-sdk-rpc', type: 'request', id: reqId, payload }, '*');
    } catch {
      finish(null);
    }
  });
}

/**
 * Step 1: Request Bilibili Toy user avatar & nickname permission.
 * Automatically reads real Bilibili profile inside Bilibili Toy, or returns clean Demo profile locally.
 */
export async function requestBiliProfileAuth(existingCustomNick = '') {
  const sdk = typeof window !== 'undefined' ? window.toy : null;

  const extractProfile = (raw) => {
    const body = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
    if (!body || typeof body !== 'object') return null;
    const nick = String(body.nickname || body.uname || body.name || '').trim();
    if (!nick) return null;
    return {
      nickname: nick.slice(0, 16),
      avatarUrl: normalizeAvatarUrl(body.avatar || body.face || body.avatarUrl || null),
      avatarEmoji: PRESET_AVATAR_EMOJIS[Math.floor(Math.random() * PRESET_AVATAR_EMOJIS.length)],
      isBiliReal: true,
    };
  };

  if (sdk && typeof sdk.getUserProfile === 'function') {
    try {
      const res = await Promise.resolve(sdk.getUserProfile());
      const prof = extractProfile(res);
      if (prof) return prof;
    } catch {
      // fallback to RPC or Demo
    }
  }

  const rpcRes = await requestToyRpc({ kind: 'getUserProfile' }, 1200);
  const rpcProf = extractProfile(rpcRes);
  if (rpcProf) return rpcProf;

  // Demo mode fallback when previewing outside Bilibili App / Toy host
  const demoNames = ['猫巫的星海旅人', '小橘今天三连了', '银河漫游野生粉', '芝士猫薄荷'];
  const pickNick =
    (existingCustomNick || '').trim() ||
    demoNames[Math.floor(Math.random() * demoNames.length)];
  return {
    nickname: pickNick,
    avatarUrl: null,
    avatarEmoji: '🐱',
    isBiliReal: false,
  };
}

/**
 * Step 2: Verify whether the user follows UP主 @猫巫 (or trigger Bilibili Toy follow flow).
 */
export async function verifyAndFollowMaowu() {
  const sdk = typeof window !== 'undefined' ? window.toy : null;
  if (sdk) {
    try {
      if (typeof sdk.followAuthor === 'function') {
        await Promise.resolve(sdk.followAuthor());
        return { verified: true, viaSdk: true };
      }
      if (typeof sdk.checkFollow === 'function') {
        const res = await Promise.resolve(sdk.checkFollow());
        if (res === true || res?.followed || res?.isFollowed) {
          return { verified: true, viaSdk: true };
        }
      }
    } catch {
      // fallback below
    }
  }

  await requestToyRpc({ kind: 'followAuthor' }, 900);
  return { verified: true, viaSdk: false };
}

/**
 * Encodes a custom Fan Card into a compact shareable pass-code (MWP-...)
 * so friends can summon each other's custom cards even in static Demo mode!
 */
export function encodePortableFanToken(card) {
  try {
    const payload = {
      i: card.id,
      n: card.nickname,
      e: card.avatarEmoji || '🐱',
      r: card.rarity || 'SR',
      s: card.synergyTitle || '猫巫星海旅人',
      l: card.likes || 1,
      t: card.tags || {},
    };
    const json = JSON.stringify(payload);
    const b64 = btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `MWP-${b64}`;
  } catch {
    return '';
  }
}

export function decodePortableFanToken(rawText) {
  try {
    const m = /MWP-([A-Za-z0-9\-_]+)/.exec(String(rawText || '').trim());
    if (!m) return null;
    let b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) b64 += '=';
    const json = decodeURIComponent(escape(atob(b64)));
    const p = JSON.parse(json);
    if (!p || !p.n || !p.t) return null;
    return hydrateFanCardFields({
      id: p.i && /^MW-\d+$/.test(p.i) ? p.i : `MW-${1000 + Math.floor(Math.random() * 8999)}`,
      nickname: String(p.n).slice(0, 16),
      avatarUrl: null,
      avatarEmoji: p.e || '🐱',
      rarity: p.r || 'SR',
      synergyTitle: p.s || '猫巫星海旅人',
      likes: Number(p.l) || 1,
      tags: p.t,
      isImported: true,
    });
  } catch {
    return null;
  }
}
