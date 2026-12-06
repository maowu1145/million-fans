import {
  PRESET_AVATAR_EMOJIS,
  hydrateFanCardFields,
  normalizeAuthorRelation,
} from '../data/fanTagsAndPool.js';

export const CLOUD_API_BASE = 'https://api.mowulemm.com/v1/million-fans';
export const MAOWU_BILI_MID = '89109687';
const CLIENT_KEY_STORAGE = 'maowu_mf_client_key_v1';

export function getOrCreateClientKey(toyOpenId = '') {
  if (toyOpenId && /^[A-Za-z0-9_.:-]{8,128}$/.test(toyOpenId)) {
    try {
      localStorage.setItem(CLIENT_KEY_STORAGE, `bili_${toyOpenId}`);
    } catch {
      // ignore
    }
    return `bili_${toyOpenId}`;
  }
  try {
    const saved = localStorage.getItem(CLIENT_KEY_STORAGE);
    if (saved && /^[A-Za-z0-9_.:-]{8,128}$/.test(saved)) return saved;
  } catch {
    // ignore
  }
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? `web_${crypto.randomUUID()}`
      : `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  try {
    localStorage.setItem(CLIENT_KEY_STORAGE, rand);
  } catch {
    // ignore
  }
  return rand;
}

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

function isInToyIframe() {
  try {
    return Boolean(window.parent && window.parent !== window);
  } catch {
    return true;
  }
}

let rpcHandshakeDone = false;
function ensureToyRpcHandshake() {
  if (rpcHandshakeDone || !isInToyIframe()) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.removeEventListener('message', onHello);
      clearTimeout(timer);
      resolve();
    };
    const onHello = (e) => {
      if (e.source === window.parent && e.data?.ns === 'toy-sdk-rpc' && e.data?.type === 'hello') {
        rpcHandshakeDone = true;
        finish();
      }
    };
    const timer = setTimeout(finish, 600);
    window.addEventListener('message', onHello);
    try {
      window.parent.postMessage({ ns: 'toy-sdk-rpc', type: 'ready' }, '*');
    } catch {
      finish();
    }
  });
}

/**
 * Sends a request over Bilibili Toy's official `toy-sdk-rpc` postMessage protocol.
 * Longer default timeout (15s) allows the user time to click "接受" on Bilibili's consent sheet!
 */
async function requestToyRpc(payload, timeoutMs = 15000) {
  if (!isInToyIframe()) return null;
  await ensureToyRpcHandshake();
  return new Promise((resolve) => {
    const reqId = `mf_rpc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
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
        finish(e.data);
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
 * Step 1: Request Bilibili Toy user avatar & nickname permission (`getUserProfile`).
 * Verified against Bilibili `toy-host.js` (`sa()` returns `{ face, uname, toyOpenId }`).
 */
export async function requestBiliProfileAuth(existingCustomNick = '') {
  const sdk = typeof window !== 'undefined' ? window.toy : null;

  const extractProfile = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const inner = raw.data && typeof raw.data === 'object' ? raw.data : raw;
    const body = inner.data && typeof inner.data === 'object' ? inner.data : inner;
    const nick = String(body.uname || body.nickname || body.name || '').trim();
    if (!nick) return null;
    const openId = String(body.toyOpenId || body.toy_open_id || '').trim();
    if (openId) getOrCreateClientKey(openId);
    return {
      nickname: nick.slice(0, 18),
      avatarUrl: normalizeAvatarUrl(body.face || body.avatar || body.avatarUrl || null),
      avatarEmoji: PRESET_AVATAR_EMOJIS[Math.floor(Math.random() * PRESET_AVATAR_EMOJIS.length)],
      toyOpenId: openId,
      isBiliReal: true,
    };
  };

  // 1. Try window.toy.getUserProfile() if injected directly
  if (sdk && typeof sdk.getUserProfile === 'function') {
    try {
      const res = await Promise.resolve(sdk.getUserProfile());
      const prof = extractProfile(res);
      if (prof) return prof;
    } catch (err) {
      if (err?.type === 'user_denied' || /denied/i.test(String(err?.message || ''))) {
        return { denied: true };
      }
    }
  }

  // 2. Try official toy-host.js postMessage RPC (`kind: 'getUserProfile'`)
  if (isInToyIframe()) {
    const rpcEnvelope = await requestToyRpc({ kind: 'getUserProfile' }, 18000);
    if (rpcEnvelope?.payload) {
      if (rpcEnvelope.payload.ok && rpcEnvelope.payload.data) {
        const prof = extractProfile(rpcEnvelope.payload.data);
        if (prof) return prof;
      } else if (rpcEnvelope.payload.errorType === 'user_denied') {
        return { denied: true };
      }
    }
  }

  // 3. Local Demo fallback when previewing outside Bilibili Toy
  const demoNames = ['猫巫的星海旅人', '小橘今天三连了', '银河漫游野生粉', '芝士猫薄荷'];
  const pickNick =
    (existingCustomNick || '').trim() ||
    demoNames[Math.floor(Math.random() * demoNames.length)];
  return {
    nickname: pickNick,
    avatarUrl: null,
    avatarEmoji: '🐱',
    toyOpenId: '',
    isBiliReal: false,
  };
}

let cachedRecentAuthorAids = null;

/**
 * Fetches up to 50 of @猫巫's most recent public videos via `getAuthorVideoRange`
 * (supports both `window.toy.getAuthorVideoRange` and `toy-sdk-rpc` host fallback).
 */
export async function fetchRecentAuthorVideoAids() {
  if (Array.isArray(cachedRecentAuthorAids) && cachedRecentAuthorAids.length > 0) {
    return cachedRecentAuthorAids;
  }

  const sdk = typeof window !== 'undefined' ? window.toy : null;
  const nowSec = Math.floor(Date.now() / 1000);
  const yearSec = 365 * 86400;

  const callRange = async (rangeReq) => {
    if (sdk && typeof sdk.getAuthorVideoRange === 'function') {
      try {
        const res = await Promise.resolve(sdk.getAuthorVideoRange(rangeReq));
        const d = res?.items ? res : res?.data;
        if (d && Array.isArray(d.items)) return d;
      } catch {
        // fallback below
      }
    }
    if (isInToyIframe()) {
      const rpc = await requestToyRpc({ kind: 'authorVideoRange', ...rangeReq }, 10000);
      if (rpc?.payload?.ok && rpc.payload.data) {
        const d = rpc.payload.data;
        if (Array.isArray(d.items)) return d;
      }
    }
    return null;
  };

  const collected = new Map();
  const addItems = (items) => {
    for (const it of items || []) {
      const aid = Number(it?.aid);
      if (Number.isSafeInteger(aid) && aid > 0 && !collected.has(aid)) {
        collected.set(aid, {
          aid,
          publishTime: Number(it.publishTime) || 0,
        });
      }
    }
  };

  // 1. Fetch past 365 days (ascending order, up to 50 items)
  const firstStart = nowSec - yearSec;
  const r1 = await callRange({ start: firstStart, end: nowSec });
  if (r1) {
    addItems(r1.items);
    // If author posted >50 videos in the past year, advance start to capture the newest videos!
    if (r1.hasMore && r1.items.length > 0) {
      const lastPub = Number(r1.items[r1.items.length - 1]?.publishTime) || 0;
      if (lastPub > firstStart && lastPub < nowSec) {
        const r1Next = await callRange({ start: lastPub, end: nowSec });
        if (r1Next) addItems(r1Next.items);
      }
    } else if (collected.size < 50) {
      // If fewer than 50 videos in the past year, also include the preceding year so older bangers count!
      const prevEnd = firstStart - 1;
      const prevStart = prevEnd - yearSec;
      const rPrev = await callRange({ start: prevStart, end: prevEnd });
      if (rPrev) addItems(rPrev.items);
    }
  }

  if (collected.size === 0) return [];

  const latest50 = Array.from(collected.values())
    .sort((a, b) => b.publishTime - a.publishTime)
    .slice(0, 50)
    .map((v) => v.aid);

  cachedRecentAuthorAids = latest50;
  return latest50;
}

/**
 * Queries the current fan's likes, coins, favorites, and full triple-combos
 * across @猫巫's recent videos (up to 50) via `getVideoUserActions` (zero popup!).
 */
export async function fetchUserVideoSupportStats() {
  const aids = await fetchRecentAuthorVideoAids();
  if (!aids || aids.length === 0) return null;

  const batchAids = aids.slice(0, 50);
  const sdk = typeof window !== 'undefined' ? window.toy : null;

  const parseActions = (raw) => {
    if (!raw || typeof raw !== 'object') return null;
    const d = raw.items ? raw : raw.data;
    if (!d || d.status === 'unsupported' || d.status === 'unavailable' || !Array.isArray(d.items)) {
      return null;
    }
    let checkedVideos = 0;
    let likedCount = 0;
    let coinedVideos = 0;
    let totalCoins = 0;
    let favoritedCount = 0;
    let tripleCount = 0;

    for (const item of d.items) {
      if (!item || item.status !== 'ok') continue;
      checkedVideos += 1;
      const liked = item.liked === true;
      const coins = Math.min(2, Math.max(0, Math.floor(Number(item.coinCount) || 0)));
      const faved = item.favorited === true;
      if (liked) likedCount += 1;
      if (coins > 0) {
        coinedVideos += 1;
        totalCoins += coins;
      }
      if (faved) favoritedCount += 1;
      if (liked && coins >= 1 && faved) tripleCount += 1;
    }

    return {
      checkedVideos: checkedVideos || batchAids.length,
      likedCount,
      coinedVideos,
      totalCoins,
      favoritedCount,
      tripleCount,
    };
  };

  if (sdk && typeof sdk.getVideoUserActions === 'function') {
    try {
      const res = await Promise.resolve(sdk.getVideoUserActions({ aids: batchAids }));
      const parsed = parseActions(res);
      if (parsed) return parsed;
    } catch {
      // fallback below
    }
  }

  if (isInToyIframe()) {
    const rpc = await requestToyRpc({ kind: 'videoUserActions', aids: batchAids }, 10000);
    if (rpc?.payload?.ok && rpc.payload.data) {
      const parsed = parseActions(rpc.payload.data);
      if (parsed) return parsed;
    }
  }

  return null;
}

/**
 * Step 2: Check whether user follows UP主 @猫巫 (`mid: 89109687`), read `AuthorRelation`
 * AND batch-check recent video triple-actions (`liked` / `coinCount` / `favorited`) in parallel!
 */
export async function verifyAndFollowMaowu(fallbackDemoRelation = null) {
  const sdk = typeof window !== 'undefined' ? window.toy : null;

  const parseRelation = (raw, videoStats = null) => {
    if (!raw || typeof raw !== 'object') return null;
    const top = raw.data && typeof raw.data === 'object' && typeof raw.status !== 'string' ? raw.data : raw;
    if (top.status === 'unsupported' || top.status === 'unavailable') {
      return { supported: false };
    }
    if (top.status === 'unauthorized') {
      return { supported: true, unauthorized: true };
    }
    const d = top.data && typeof top.data === 'object' ? top.data : top;
    if (
      typeof d.isFollowing === 'boolean' ||
      typeof d.isAuthor === 'boolean' ||
      typeof d.following === 'boolean' ||
      typeof d.isFollowed === 'boolean' ||
      typeof d.followed === 'boolean' ||
      typeof d.attribute === 'number'
    ) {
      const isAuthor = Boolean(d.isAuthor === true);
      const isFollowing = Boolean(
        isAuthor ||
          d.isFollowing === true ||
          d.following === true ||
          d.isFollowed === true ||
          d.followed === true ||
          d.attribute === 2 ||
          d.attribute === 6
      );
      const relation = normalizeAuthorRelation({
        isFollowing,
        isAuthor,
        isOldFan: Boolean(d.isOldFan),
        followTime: typeof d.followTime === 'number' ? d.followTime : Number(d.mtime) || 0,
        hasFanMedal: Boolean(d.hasFanMedal),
        fanMedalName: d.fanMedalName || '',
        fanMedalLevel: Number(d.fanMedalLevel) || 0,
        isFanMedalActive: Boolean(d.isFanMedalActive),
        isCharging: Boolean(d.isCharging),
        ...(videoStats || {}),
        viaSdk: true,
      });
      return { supported: true, following: isFollowing, relation };
    }
    return null;
  };

  if (sdk && typeof sdk.getAuthorRelation === 'function') {
    try {
      const [res, videoStats] = await Promise.all([
        Promise.resolve(sdk.getAuthorRelation()),
        fetchUserVideoSupportStats().catch(() => null),
      ]);
      const parsed = parseRelation(res, videoStats);
      if (parsed?.unauthorized) {
        return { verified: false, needLogin: true };
      }
      if (parsed?.supported) {
        return parsed.following
          ? { verified: true, viaSdk: true, relation: parsed.relation }
          : { verified: false, needFollowJump: true, relation: parsed.relation };
      }
    } catch (err) {
      if (err?.type === 'not_logged_in') {
        return { verified: false, needLogin: true };
      }
    }
  }

  if (isInToyIframe()) {
    const [rpcEnvelope, videoStats] = await Promise.all([
      requestToyRpc({ kind: 'authorRelation' }, 12000),
      fetchUserVideoSupportStats().catch(() => null),
    ]);
    if (rpcEnvelope?.payload?.ok && rpcEnvelope.payload.data) {
      const parsed = parseRelation(rpcEnvelope.payload.data, videoStats);
      if (parsed?.unauthorized) {
        return { verified: false, needLogin: true };
      }
      if (parsed?.supported) {
        return parsed.following
          ? { verified: true, viaSdk: true, relation: parsed.relation }
          : { verified: false, needFollowJump: true, relation: parsed.relation };
      }
    }
  }

  // Outside Bilibili App/Web Toy (e.g. localhost preview)
  const demoRel = normalizeAuthorRelation(
    fallbackDemoRelation || {
      isFollowing: true,
      isOldFan: false,
      followDays: 185,
      hasFanMedal: false,
      fanMedalLevel: 0,
      isCharging: false,
      checkedVideos: 50,
      likedCount: 6,
      coinedVideos: 4,
      totalCoins: 5,
      favoritedCount: 3,
      tripleCount: 3,
      viaSdk: false,
    }
  );
  return { verified: true, viaSdk: false, relation: demoRel };
}

/**
 * Navigates to @猫巫's Bilibili space (`mid: 89109687`) via official Toy SDK `navigate`.
 */
export async function openMaowuBiliSpace() {
  const sdk = typeof window !== 'undefined' ? window.toy : null;
  if (sdk && typeof sdk.navigate === 'function') {
    try {
      await Promise.resolve(sdk.navigate({ type: 'space', id: MAOWU_BILI_MID }));
      return;
    } catch {
      // fallback below
    }
  }
  if (isInToyIframe()) {
    await requestToyRpc({ kind: 'navigate', req: { type: 'space', id: MAOWU_BILI_MID } }, 3000);
    return;
  }
  window.open(`https://space.bilibili.com/${MAOWU_BILI_MID}`, '_blank', 'noopener,noreferrer');
}

// ================= CLOUD POOL API CALLS (https://api.mowulemm.com/v1/million-fans) =================
async function fetchJson(url, options = {}, timeoutMs = 6000) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      ...options,
      signal: ctrl ? ctrl.signal : undefined,
    });
    const data = await res.json();
    return res.ok ? data : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function cloudUpsertMyCard(cardPayload) {
  const clientKey = getOrCreateClientKey();
  const data = await fetchJson(`${CLOUD_API_BASE}/cards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      clientKey,
      nickname: cardPayload.nickname,
      avatarUrl: cardPayload.avatarUrl || null,
      avatarEmoji: cardPayload.avatarEmoji || '🐱',
      rarity: cardPayload.rarity || 'R',
      synergyTitle: cardPayload.synergyTitle || '猫巫星海旅人',
      fanRelation: cardPayload.fanRelation || null,
      tags: cardPayload.tags || {},
    }),
  });
  if (data?.ok && data.card) {
    return { card: hydrateFanCardFields(data.card), totalCards: data.totalCards || 1 };
  }
  return null;
}

export async function cloudDrawRandomCard(excludeIds = []) {
  const clientKey = getOrCreateClientKey();
  const exParam = excludeIds.slice(-60).join(',');
  const qs = `clientKey=${encodeURIComponent(clientKey)}&exclude=${encodeURIComponent(exParam)}`;
  const data = await fetchJson(`${CLOUD_API_BASE}/draw?${qs}`);
  if (data?.ok && data.card) {
    return { card: hydrateFanCardFields(data.card), totalCards: data.totalCards || 0 };
  }
  return null;
}

export async function cloudLikeCard(cardId) {
  const clientKey = getOrCreateClientKey();
  return fetchJson(`${CLOUD_API_BASE}/like`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientKey, cardId }),
  });
}

export async function cloudLookupCardByCode(code) {
  const clientKey = getOrCreateClientKey();
  const qs = `code=${encodeURIComponent(code)}&clientKey=${encodeURIComponent(clientKey)}`;
  const data = await fetchJson(`${CLOUD_API_BASE}/card?${qs}`);
  if (data?.ok && data.card) {
    return hydrateFanCardFields(data.card);
  }
  return null;
}

export async function cloudFetchLeaderboard(limit = 30) {
  const clientKey = getOrCreateClientKey();
  const qs = `limit=${limit}&clientKey=${encodeURIComponent(clientKey)}`;
  const data = await fetchJson(`${CLOUD_API_BASE}/leaderboard?${qs}`);
  if (data?.ok && Array.isArray(data.items)) {
    return {
      items: data.items.map((c) => hydrateFanCardFields(c)),
      myCard: data.myCard ? hydrateFanCardFields(data.myCard) : null,
      myRank: data.myRank || null,
      totalCards: data.totalCards || 0,
    };
  }
  return null;
}

export function encodePortableFanToken(card) {
  try {
    const payload = {
      i: card.id,
      n: card.nickname,
      e: card.avatarEmoji || '🐱',
      r: card.rarity || 'SR',
      s: card.synergyTitle || '猫巫星海旅人',
      h: card.honorSummary || '',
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
      nickname: String(p.n).slice(0, 18),
      avatarUrl: null,
      avatarEmoji: p.e || '🐱',
      rarity: p.r || 'SR',
      synergyTitle: p.s || '猫巫星海旅人',
      honorSummary: p.h || '',
      likes: Number(p.l) || 1,
      tags: p.t,
      isImported: true,
    });
  } catch {
    return null;
  }
}
