import { RARITIES, RARITY_ORDER } from '../data/packs.js';
import {
  SEED_FAN_CARDS,
  PRESET_AVATAR_EMOJIS,
  evaluateFanCardRarity,
  computeTagResonance,
  hydrateFanCardFields,
  formatFanShareCode,
} from '../data/fanTagsAndPool.js';
import { CARD_EXP_MAP, WORLD_STAGES, getWorldProgress } from '../data/worldLevels.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { decodePortableFanToken } from './biliToyBridge.js';

const STORAGE_KEY = 'maowu_million_fans_v1';

function createDefaultDraftTags() {
  return {
    gender: '保密星人 ✦',
    age: '00后冲浪主力',
    region: '广东',
    zodiac: '天秤座',
    mbti: ['INFP 治愈蝴蝶'],
    hobbies: ['吸猫体质', '二次元浓度超标', '奶茶咖啡续命'],
    fanBadge: '百万前见证者',
    motto: '百万分之一的相遇，很高兴认识你！',
  };
}

function createInitialState() {
  return {
    biliAuth: {
      authorized: false,
      nickname: '',
      avatarUrl: null,
      avatarEmoji: '🐱',
      isBiliReal: false,
    },
    followedMaowu: false,
    draftTags: createDefaultDraftTags(),
    draftDestinyRoll: 34,
    rerollsLeft: 3,
    myCard: null,
    importedCards: {},
    collection: {},
    likedCards: {},
    extraPoolLikes: {},
    expCards: { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 },
    worldExp: 0,
    remainingDraws: 25,
    achievementsClaimed: {},
    soundEnabled: true,
  };
}

export class MillionFansStore {
  constructor() {
    this.state = this._load();
    this.listeners = new Set();
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      const base = createInitialState();
      return {
        ...base,
        ...parsed,
        biliAuth: { ...base.biliAuth, ...(parsed.biliAuth || {}) },
        draftTags: { ...base.draftTags, ...(parsed.draftTags || {}) },
        myCard: parsed.myCard ? hydrateFanCardFields(parsed.myCard) : null,
        importedCards: parsed.importedCards || {},
        collection: parsed.collection || {},
        likedCards: parsed.likedCards || {},
        extraPoolLikes: parsed.extraPoolLikes || {},
        expCards: { ...base.expCards, ...(parsed.expCards || {}) },
        achievementsClaimed: parsed.achievementsClaimed || {},
      };
    } catch {
      return createInitialState();
    }
  }

  _flushSave() {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer);
      this._saveTimer = null;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore
    }
  }

  _save() {
    if (!this._boundUnloadFlush && typeof window !== 'undefined') {
      this._boundUnloadFlush = true;
      window.addEventListener('pagehide', () => this._flushSave());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this._flushSave();
      });
    }
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this._flushSave();
    }, 140);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    this._save();
    this.listeners.forEach((fn) => fn(this.state));
  }

  hasSubmittedCard() {
    return Boolean(this.state.myCard && this.state.followedMaowu);
  }

  setBiliAuth(profile) {
    this.state.biliAuth = {
      authorized: true,
      nickname: String(profile.nickname || '猫巫同好').slice(0, 16),
      avatarUrl: profile.avatarUrl || null,
      avatarEmoji: profile.avatarEmoji || this.state.biliAuth.avatarEmoji || '🐱',
      isBiliReal: Boolean(profile.isBiliReal),
    };
    this._emit();
  }

  cycleAvatarEmoji() {
    const cur = this.state.biliAuth.avatarEmoji || '🐱';
    const idx = PRESET_AVATAR_EMOJIS.indexOf(cur);
    const next = PRESET_AVATAR_EMOJIS[(idx + 1) % PRESET_AVATAR_EMOJIS.length];
    this.state.biliAuth.avatarEmoji = next;
    if (this.state.myCard && !this.state.myCard.avatarUrl) {
      this.state.myCard.avatarEmoji = next;
      this.state.myCard.icon = next;
    }
    this._emit();
    return next;
  }

  updateCustomNickname(nick) {
    const clean = String(nick || '').trim().slice(0, 16);
    if (!clean) return;
    this.state.biliAuth.nickname = clean;
    this.state.biliAuth.authorized = true;
    if (this.state.myCard) {
      this.state.myCard.nickname = clean;
      this.state.myCard.title = clean;
    }
    this._emit();
  }

  setFollowedMaowu(flag = true) {
    this.state.followedMaowu = Boolean(flag);
    this._emit();
  }

  toggleDraftTag(dimKey, optionVal, multi = false, maxSelect = 1) {
    const dt = this.state.draftTags;
    if (!multi) {
      dt[dimKey] = optionVal;
    } else {
      const arr = Array.isArray(dt[dimKey]) ? [...dt[dimKey]] : [];
      const idx = arr.indexOf(optionVal);
      if (idx >= 0) {
        if (arr.length > 1) arr.splice(idx, 1);
      } else {
        if (arr.length >= maxSelect) arr.shift();
        arr.push(optionVal);
      }
      dt[dimKey] = arr;
    }
    this._emit();
  }

  rerollDraftDestiny() {
    if ((this.state.rerollsLeft ?? 0) <= 0) return null;
    this.state.rerollsLeft -= 1;
    // Generous upward bias on rerolls so fans feel great!
    const roll = 22 + Math.floor(Math.pow(Math.random(), 0.62) * 31);
    this.state.draftDestinyRoll = Math.max(this.state.draftDestinyRoll || 0, roll);
    this._emit();
    return evaluateFanCardRarity(this.state.draftTags, this.state.draftDestinyRoll, this.state.myCard?.likes || 1);
  }

  getDraftPreviewCard() {
    const auth = this.state.biliAuth;
    const myLikes = this.state.myCard?.likes || 1;
    const evalRes = evaluateFanCardRarity(this.state.draftTags, this.state.draftDestinyRoll, myLikes);
    const id = this.state.myCard?.id || 'MW-1024';
    return {
      card: hydrateFanCardFields({
        id,
        nickname: auth.nickname || '待授权B站昵称',
        avatarUrl: auth.avatarUrl || null,
        avatarEmoji: auth.avatarEmoji || '🐱',
        rarity: evalRes.rarity,
        synergyTitle: evalRes.synergyTitle,
        likes: myLikes,
        tags: { ...this.state.draftTags },
        isMine: true,
      }),
      evalRes,
    };
  }

  submitMyCardToPool() {
    if (!this.state.biliAuth.authorized || !this.state.followedMaowu) return null;
    const isFirstSubmit = !this.state.myCard;
    const { card } = this.getDraftPreviewCard();
    const myNum = this.state.myCard?.id || `MW-${1001 + Math.floor(Math.random() * 899)}`;
    const finalized = hydrateFanCardFields({
      ...card,
      id: myNum,
      isMine: true,
      createdAt: this.state.myCard?.createdAt || Date.now(),
    });
    this.state.myCard = finalized;
    if (isFirstSubmit) {
      this.state.remainingDraws = Math.max(25, (this.state.remainingDraws || 0));
    }
    this._emit();
    return { card: finalized, isFirstSubmit };
  }

  getAllPoolCards() {
    const map = new Map();
    for (const c of SEED_FAN_CARDS) {
      const extra = this.state.extraPoolLikes[c.id] || 0;
      const totalLikes = (c.likes || 1) + extra;
      const evolved = evaluateFanCardRarity(c.tags, 35, totalLikes);
      const bestRarity =
        RARITY_ORDER.indexOf(evolved.rarity) > RARITY_ORDER.indexOf(c.rarity)
          ? evolved.rarity
          : c.rarity;
      map.set(c.id, hydrateFanCardFields({ ...c, likes: totalLikes, rarity: bestRarity }));
    }
    for (const [id, raw] of Object.entries(this.state.importedCards || {})) {
      const extra = this.state.extraPoolLikes[id] || 0;
      map.set(id, hydrateFanCardFields({ ...raw, likes: (raw.likes || 1) + extra }));
    }
    if (this.state.myCard) {
      const mc = this.state.myCard;
      const extra = this.state.extraPoolLikes[mc.id] || 0;
      map.set(mc.id, hydrateFanCardFields({ ...mc, likes: (mc.likes || 1) + extra, isMine: true }));
    }
    return Array.from(map.values());
  }

  getCard(id) {
    return this.getAllPoolCards().find((c) => c.id === id) || null;
  }

  async resolveCardByCode(rawInput) {
    const txt = String(rawInput || '').trim();
    if (!txt) return null;

    // 1. Check portable cross-player token (MWP-...)
    const decoded = decodePortableFanToken(txt);
    if (decoded) {
      this.state.importedCards[decoded.id] = decoded;
      if (!this.state.collection[decoded.id]) {
        this.state.collection[decoded.id] = { count: 1, firstObtainedAt: Date.now(), favorite: false };
      }
      this._emit();
      return decoded;
    }

    // 2. Check MW00001 / #MW-0008 / bare number
    const upper = txt.toUpperCase();
    const pool = this.getAllPoolCards();
    const direct = pool.find((c) => c.id.toUpperCase() === upper || formatFanShareCode(c) === upper);
    if (direct) return direct;

    const m = /(?:MW|LZ)?[-\s]*(\d{1,5})/.exec(upper);
    if (!m) return null;
    const num = Number(m[1]);
    const targetId = `MW-${String(num).padStart(4, '0')}`;
    return pool.find((c) => c.id === targetId) || null;
  }

  likeFanCard(cardId) {
    if (!cardId || this.state.likedCards[cardId]) return false;
    this.state.likedCards[cardId] = true;
    this.state.extraPoolLikes[cardId] = (this.state.extraPoolLikes[cardId] || 0) + 1;
    this._emit();
    return true;
  }

  getTotalPoolCount() {
    return this.getAllPoolCards().length;
  }

  getCollectedCount() {
    return Object.keys(this.state.collection).length;
  }

  getWorldStatus() {
    return getWorldProgress(this.state.worldExp || 0);
  }

  getRemainingDraws() {
    return Math.max(0, Math.floor(this.state.remainingDraws ?? 0));
  }

  isUnlimitedDraws() {
    return false;
  }

  addBonusDraws(n = 15) {
    this.state.remainingDraws = (this.state.remainingDraws || 0) + n;
    this._emit();
  }

  getExpCardsSummary() {
    const ec = this.state.expCards || { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 };
    let totalCount = 0;
    let totalExp = 0;
    for (const r of RARITY_ORDER) {
      const c = ec[r] || 0;
      totalCount += c;
      totalExp += c * (CARD_EXP_MAP[r] || 25);
    }
    return { byRarity: { ...ec }, totalCount, totalExp };
  }

  feedExpCards(rarityKey = 'ALL', amount = null) {
    const ec = this.state.expCards;
    const prevLevel = this.getWorldStatus().level;
    let fedCount = 0;
    let expGained = 0;

    if (rarityKey === 'ALL') {
      for (const r of RARITY_ORDER) {
        const c = ec[r] || 0;
        if (c > 0) {
          fedCount += c;
          expGained += c * (CARD_EXP_MAP[r] || 25);
          ec[r] = 0;
        }
      }
    } else if (ec[rarityKey] > 0) {
      const take = amount ? Math.min(ec[rarityKey], amount) : ec[rarityKey];
      fedCount = take;
      expGained = take * (CARD_EXP_MAP[rarityKey] || 25);
      ec[rarityKey] -= take;
    }

    if (fedCount <= 0) return null;

    this.state.worldExp = (this.state.worldExp || 0) + expGained;
    const newStatus = this.getWorldStatus();
    const leveledUp = newStatus.level > prevLevel;

    let levelUpDraws = 0;
    if (leveledUp) {
      levelUpDraws = (newStatus.level - prevLevel) * 20;
      this.state.remainingDraws = (this.state.remainingDraws || 0) + levelUpDraws;
    }

    this._emit();
    return {
      fedCount,
      expGained,
      leveledUp,
      levelUpDraws,
      newLevel: newStatus.level,
      newStage: newStatus.stage,
    };
  }

  /**
   * Draws fellow fans' cards from the pool + computes live Tag Resonance!
   */
  drawBatch(requestedCount = 1) {
    if (!this.hasSubmittedCard()) return null;
    const available = this.getRemainingDraws();
    if (available < 1) return null;
    this.state.remainingDraws = Math.max(0, available - 1);

    const pool = this.getAllPoolCards().filter((c) => !c.isMine);
    const uncollected = pool.filter((c) => !this.state.collection[c.id]);
    const candidates = uncollected.length > 0 ? uncollected : pool;

    const picked = { ...candidates[Math.floor(Math.random() * candidates.length)] };
    const resonance = computeTagResonance(this.state.myCard, picked);

    // Fate Resonance Crit: sharing >= 3 tags boosts the encounter glow by +1 tier!
    let effectiveRarity = picked.rarity;
    if (resonance.critUpgrade) {
      const rIdx = RARITY_ORDER.indexOf(effectiveRarity);
      if (rIdx >= 0 && rIdx < RARITY_ORDER.length - 1) {
        effectiveRarity = RARITY_ORDER[rIdx + 1];
      }
    }
    picked.rarity = effectiveRarity;
    picked.resonanceMatches = resonance.matches;
    picked.resonanceCrit = resonance.critUpgrade;

    const existing = this.state.collection[picked.id];
    const isNew = !existing;
    if (isNew) {
      this.state.collection[picked.id] = {
        count: 1,
        firstObtainedAt: Date.now(),
        favorite: false,
      };
    } else {
      existing.count += 1;
    }

    this.state.expCards[effectiveRarity] = (this.state.expCards[effectiveRarity] || 0) + 1;
    this._emit();

    return {
      items: [{ card: picked, isNew, resonance }],
      highestRarity: effectiveRarity,
    };
  }

  toggleFavorite(cardId) {
    if (!this.state.collection[cardId]) {
      this.state.collection[cardId] = { count: 1, firstObtainedAt: Date.now(), favorite: true };
      this._emit();
      return true;
    }
    const entry = this.state.collection[cardId];
    entry.favorite = !entry.favorite;
    this._emit();
    return entry.favorite;
  }

  toggleSound() {
    this.state.soundEnabled = !this.state.soundEnabled;
    this._emit();
    return this.state.soundEnabled;
  }

  getCollectionStats() {
    let count = 0;
    let ur = 0;
    let ssr = 0;
    let sr = 0;
    let favCount = 0;
    const poolMap = new Map(this.getAllPoolCards().map((c) => [c.id, c]));

    for (const [id, info] of Object.entries(this.state.collection)) {
      const card = poolMap.get(id);
      if (!card) continue;
      count += 1;
      if (info.favorite) favCount += 1;
      if (card.rarity === 'UR') ur += 1;
      else if (card.rarity === 'SSR') ssr += 1;
      else if (card.rarity === 'SR') sr += 1;
    }

    return {
      hasMyCard: this.hasSubmittedCard(),
      count,
      total: poolMap.size,
      ur,
      ssr,
      sr,
      favCount,
      likedCount: Object.keys(this.state.likedCards || {}).length,
      worldLevel: this.getWorldStatus().level,
    };
  }

  getAchievementsList() {
    const stats = this.getCollectionStats();
    const claimedMap = this.state.achievementsClaimed || {};
    return ACHIEVEMENTS.map((ach) => {
      const current = Math.min(ach.target, ach.progress(stats));
      const completed = current >= ach.target;
      const claimed = Boolean(claimedMap[ach.id]);
      const claimable = completed && !claimed;
      return {
        ...ach,
        current,
        completed,
        claimed,
        claimable,
        ratio: Math.min(1, current / Math.max(1, ach.target)),
      };
    });
  }

  getClaimableAchievementsCount() {
    return this.getAchievementsList().filter((a) => a.claimable).length;
  }

  claimAchievement(achId) {
    const item = this.getAchievementsList().find((a) => a.id === achId);
    if (!item || !item.claimable) return null;
    this.state.achievementsClaimed[achId] = true;
    this.state.remainingDraws = (this.state.remainingDraws || 0) + item.rewardDraws;
    this._emit();
    return item;
  }

  claimAllAchievements() {
    const claimable = this.getAchievementsList().filter((a) => a.claimable);
    if (claimable.length === 0) return { count: 0, totalDraws: 0 };
    let totalDraws = 0;
    claimable.forEach((a) => {
      this.state.achievementsClaimed[a.id] = true;
      totalDraws += a.rewardDraws;
    });
    this.state.remainingDraws = (this.state.remainingDraws || 0) + totalDraws;
    this._emit();
    return { count: claimable.length, totalDraws };
  }

  getPopularityLeaderboard() {
    return this.getAllPoolCards()
      .sort((a, b) => (b.likes || 0) - (a.likes || 0))
      .map((card, idx) => ({ ...card, rank: idx + 1 }));
  }
}

export const store = new MillionFansStore();
