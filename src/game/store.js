import { RARITIES, RARITY_ORDER } from '../data/packs.js';
import {
  SEED_FAN_CARDS,
  PRESET_AVATAR_EMOJIS,
  evaluateFanCardRarity,
  computeTagResonance,
  hydrateFanCardFields,
  formatFanShareCode,
  normalizeAuthorRelation,
} from '../data/fanTagsAndPool.js';
import { CARD_EXP_MAP, WORLD_STAGES, getWorldProgress } from '../data/worldLevels.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import {
  decodePortableFanToken,
  cloudUpsertMyCard,
  cloudDrawRandomCard,
  cloudLikeCard,
  cloudLookupCardByCode,
  cloudFetchLeaderboard,
  verifyAndFollowMaowu,
} from './biliToyBridge.js';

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

const DEMO_RELATION_PRESETS = [
  {
    label: 'N · 新关注萌新（关注3天·0三连）',
    relation: { isFollowing: true, followDays: 3, likedCount: 0, coinedVideos: 0, totalCoins: 0, favoritedCount: 0, tripleCount: 0, hasFanMedal: false, isCharging: false, viaSdk: false },
  },
  {
    label: 'R · 常驻观众（关注35天·三连1次）',
    relation: { isFollowing: true, followDays: 35, likedCount: 2, coinedVideos: 1, totalCoins: 1, favoritedCount: 1, tripleCount: 1, hasFanMedal: false, isCharging: false, viaSdk: false },
  },
  {
    label: 'SR · 视频三连党（关注185天·三连3次）',
    relation: { isFollowing: true, followDays: 185, likedCount: 6, coinedVideos: 4, totalCoins: 5, favoritedCount: 3, tripleCount: 3, hasFanMedal: false, isCharging: false, viaSdk: false },
  },
  {
    label: 'SSR · 年更三连铁粉（关注410天·三连6次）',
    relation: { isFollowing: true, isOldFan: true, followDays: 410, likedCount: 9, coinedVideos: 6, totalCoins: 8, favoritedCount: 6, tripleCount: 6, hasFanMedal: false, isCharging: false, viaSdk: false },
  },
  {
    label: 'UR(零氪视频党) · 老粉三连王（关注520天·三连15次）',
    relation: { isFollowing: true, isOldFan: true, followDays: 520, likedCount: 24, coinedVideos: 15, totalCoins: 22, favoritedCount: 16, tripleCount: 15, hasFanMedal: false, isCharging: false, viaSdk: false },
  },
  {
    label: 'UR(尊享守护) · 包月充电+粉丝牌Lv.15+关注560天',
    relation: { isFollowing: true, isOldFan: true, followDays: 560, likedCount: 8, coinedVideos: 5, totalCoins: 6, favoritedCount: 5, tripleCount: 5, hasFanMedal: true, fanMedalName: '猫巫', fanMedalLevel: 15, isFanMedalActive: true, isCharging: true, viaSdk: false },
  },
];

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
    authorRelation: normalizeAuthorRelation({
      isFollowing: true,
      followDays: 185,
      likedCount: 6,
      coinedVideos: 4,
      totalCoins: 5,
      favoritedCount: 3,
      tripleCount: 3,
      hasFanMedal: false,
      fanMedalLevel: 0,
      isCharging: false,
      viaSdk: false,
    }),
    demoPresetIdx: 2,
    draftTags: createDefaultDraftTags(),
    myCard: null,
    importedCards: {},
    collection: {},
    likedCards: {},
    extraPoolLikes: {},
    expCards: { N: 0, R: 0, SR: 0, SSR: 0, UR: 0 },
    worldExp: 0,
    remainingDraws: 30,
    judgeStreak: 0,
    bestJudgeStreak: 0,
    totalJudgedCorrect: 0,
    achievementsClaimed: {},
    soundEnabled: true,
  };
}

export class MillionFansStore {
  constructor() {
    this.state = this._load();
    this.listeners = new Set();
    this.cloudLeaderboard = null;
    this.cloudTotalCards = 0;
    setTimeout(() => this.refreshCloudLeaderboard(), 400);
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
        authorRelation: normalizeAuthorRelation(parsed.authorRelation || base.authorRelation),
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

  setFollowedMaowu(flag = true, relation = null) {
    this.state.followedMaowu = Boolean(flag);
    if (relation) {
      this.state.authorRelation = normalizeAuthorRelation(relation);
    }
    this._emit();
  }

  async refreshBiliRelationAsync() {
    const res = await verifyAndFollowMaowu(this.state.authorRelation);
    if (res?.verified && res.relation) {
      this.state.followedMaowu = true;
      this.state.authorRelation = normalizeAuthorRelation(res.relation);
      this._emit();
    }
    return res;
  }

  cycleDemoRelationPreset() {
    const nextIdx = ((this.state.demoPresetIdx ?? 2) + 1) % DEMO_RELATION_PRESETS.length;
    const preset = DEMO_RELATION_PRESETS[nextIdx];
    this.state.demoPresetIdx = nextIdx;
    this.state.authorRelation = normalizeAuthorRelation(preset.relation);
    this._emit();
    const evalRes = evaluateFanCardRarity(
      this.state.draftTags,
      this.state.authorRelation,
      this.state.myCard?.likes || 1
    );
    return { presetLabel: preset.label, evalRes };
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

  getDraftPreviewCard() {
    const auth = this.state.biliAuth;
    const myLikes = this.state.myCard?.likes || 1;
    const evalRes = evaluateFanCardRarity(this.state.draftTags, this.state.authorRelation, myLikes);
    const id = this.state.myCard?.id || 'MW-01001';
    return {
      card: hydrateFanCardFields({
        id,
        nickname: auth.nickname || '待授权B站昵称',
        avatarUrl: auth.avatarUrl || null,
        avatarEmoji: auth.avatarEmoji || '🐱',
        rarity: evalRes.rarity,
        synergyTitle: evalRes.synergyTitle,
        fanRelation: evalRes.relation,
        honorSummary: evalRes.honorSummary,
        likes: myLikes,
        tags: { ...this.state.draftTags },
        isMine: true,
      }),
      evalRes,
    };
  }

  async submitMyCardToPoolAsync() {
    if (!this.state.biliAuth.authorized || !this.state.followedMaowu) return null;
    const isFirstSubmit = !this.state.myCard;
    const { card } = this.getDraftPreviewCard();

    // Sync to real server DB at https://api.mowulemm.com/v1/million-fans/cards
    const cloudRes = await cloudUpsertMyCard(card);
    let finalized;
    if (cloudRes?.card) {
      this.cloudTotalCards = cloudRes.totalCards || this.cloudTotalCards;
      finalized = hydrateFanCardFields({
        ...cloudRes.card,
        isMine: true,
      });
    } else {
      const myNum = this.state.myCard?.id || `MW-${1001 + Math.floor(Math.random() * 899)}`;
      finalized = hydrateFanCardFields({
        ...card,
        id: myNum,
        isMine: true,
        createdAt: this.state.myCard?.createdAt || Date.now(),
      });
    }

    this.state.myCard = finalized;
    if (isFirstSubmit) {
      this.state.remainingDraws = Math.max(30, this.state.remainingDraws || 0);
    }
    this._emit();
    this.refreshCloudLeaderboard();
    return { card: finalized, isFirstSubmit, syncedToCloud: Boolean(cloudRes?.card) };
  }

  submitMyCardToPool() {
    return this.submitMyCardToPoolAsync();
  }

  getAllPoolCards() {
    const map = new Map();
    for (const c of SEED_FAN_CARDS) {
      const extra = this.state.extraPoolLikes[c.id] || 0;
      const totalLikes = (c.likes || 1) + extra;
      const evolved = evaluateFanCardRarity(c.tags, c.fanRelation, totalLikes);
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

    // 1. Query real cloud server DB first (https://api.mowulemm.com/v1/million-fans/card)
    const cloudCard = await cloudLookupCardByCode(txt);
    if (cloudCard) {
      this.state.importedCards[cloudCard.id] = cloudCard;
      this._emit();
      return cloudCard;
    }

    // 2. Check portable cross-player token (MWP-...)
    const decoded = decodePortableFanToken(txt);
    if (decoded) {
      this.state.importedCards[decoded.id] = decoded;
      this._emit();
      return decoded;
    }

    // 3. Check local / starter pool MW00001 / bare number
    const upper = txt.toUpperCase().replace(/^#/, '');
    const pool = this.getAllPoolCards();
    const direct = pool.find((c) => c.id.toUpperCase() === upper || formatFanShareCode(c) === upper);
    if (direct) return direct;

    const m = /(?:MW|LZ)?[-\s]*(\d{1,6})/.exec(upper);
    if (!m) return null;
    const num = Number(m[1]);
    const c4 = `MW-${String(num).padStart(4, '0')}`;
    const c5 = `MW-${String(num).padStart(5, '0')}`;
    return pool.find((c) => c.id === c4 || c.id === c5) || null;
  }

  likeFanCard(cardId) {
    if (!cardId || this.state.likedCards[cardId]) return false;
    this.state.likedCards[cardId] = true;
    this.state.extraPoolLikes[cardId] = (this.state.extraPoolLikes[cardId] || 0) + 1;
    if (this.state.importedCards[cardId]) {
      this.state.importedCards[cardId].likes = (this.state.importedCards[cardId].likes || 1) + 1;
    }
    this._emit();
    // Persist resonance like to cloud server DB!
    cloudLikeCard(cardId).then((res) => {
      if (res?.ok && typeof res.likes === 'number' && this.state.importedCards[cardId]) {
        this.state.importedCards[cardId].likes = res.likes;
        if (res.rarity) this.state.importedCards[cardId].rarity = res.rarity;
        this._save();
      }
    });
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
   * Spawns a 3-Card Blind Flip Encounter (`三选一翻牌挑战`)!
   * Draws 3 distinct fellow-fan cards with varied rarities.
   * The player can pick ONLY ONE card — all 3 flip over, and the player ONLY collects
   * their chosen card if its rarity is the highest (or tied for highest!) among the 3!
   */
  async drawBatchAsync() {
    if (!this.hasSubmittedCard()) return null;
    const available = this.getRemainingDraws();
    if (available < 1) return null;
    this.state.remainingDraws = Math.max(0, available - 1);

    const usedIds = new Set();
    if (this.state.myCard?.id) usedIds.add(this.state.myCard.id);
    const baseExclude = [...Object.keys(this.state.collection), ...Array.from(usedIds)];

    const trio = [];
    // 1. Try pulling 1 real cloud card first so live fans appear constantly!
    const cloudDraw = await cloudDrawRandomCard(baseExclude);
    if (cloudDraw?.card && !cloudDraw.card.isMine && !usedIds.has(cloudDraw.card.id)) {
      trio.push({ ...cloudDraw.card });
      usedIds.add(cloudDraw.card.id);
      this.state.importedCards[cloudDraw.card.id] = { ...cloudDraw.card };
      this.cloudTotalCards = cloudDraw.totalCards || this.cloudTotalCards;
    }

    // 2. Fill remaining slots up to 3 distinct cards from pool (prefer uncollected + varied rarities!)
    const allPool = this.getAllPoolCards().filter((c) => !c.isMine && !usedIds.has(c.id));
    const uncollected = allPool.filter((c) => !this.state.collection[c.id]);
    const sourcePool = uncollected.length >= 3 - trio.length ? [...uncollected] : [...allPool];

    // Shuffle sourcePool
    for (let i = sourcePool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [sourcePool[i], sourcePool[j]] = [sourcePool[j], sourcePool[i]];
    }

    // Pick remaining cards, preferring distinct rarities when possible so the 3-card reveal is dramatic!
    const usedRarities = new Set(trio.map((c) => c.rarity));
    for (const cand of sourcePool) {
      if (trio.length >= 3) break;
      if (!usedIds.has(cand.id) && !usedRarities.has(cand.rarity)) {
        trio.push({ ...cand });
        usedIds.add(cand.id);
        usedRarities.add(cand.rarity);
      }
    }
    for (const cand of sourcePool) {
      if (trio.length >= 3) break;
      if (!usedIds.has(cand.id)) {
        trio.push({ ...cand });
        usedIds.add(cand.id);
      }
    }

    // Shuffle final 3 positions so highest rarity is equally likely in slot 0, 1, or 2!
    for (let i = trio.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [trio[i], trio[j]] = [trio[j], trio[i]];
    }

    const enrichedTrio = trio.map((c) => {
      const resonance = computeTagResonance(this.state.myCard, c);
      return {
        ...c,
        resonanceMatches: resonance.matches,
        similarityPct: resonance.similarityPct,
        resonanceCrit: resonance.critUpgrade,
      };
    });

    this.pendingTrio = enrichedTrio;
    this._emit();

    return {
      trio: enrichedTrio,
      items: enrichedTrio.map((c) => ({ card: c, isNew: !this.state.collection[c.id] })),
      highestRarity: 'SR',
    };
  }

  /**
   * Resolves the player's 1-of-3 card choice!
   * Collects `picked` ONLY IF its rarity >= all 3 cards in `pendingTrio` (ties for 1st place count as WIN!).
   */
  pickTrioCard(pickedIdx) {
    const trio = this.pendingTrio;
    if (!Array.isArray(trio) || !trio[pickedIdx]) return null;

    const picked = trio[pickedIdx];
    const ranks = trio.map((c) => Math.max(0, RARITY_ORDER.indexOf(c.rarity)));
    const maxRank = Math.max(...ranks);
    const pickedRank = Math.max(0, RARITY_ORDER.indexOf(picked.rarity));
    const maxRarity = RARITY_ORDER[maxRank] || 'R';
    const won = pickedRank === maxRank;

    const prevStreak = this.state.judgeStreak || 0;
    let streakBonusDraws = 0;
    let expCardsGranted = 0;
    let isNew = false;

    if (won) {
      const nextStreak = prevStreak + 1;
      this.state.judgeStreak = nextStreak;
      this.state.bestJudgeStreak = Math.max(this.state.bestJudgeStreak || 0, nextStreak);
      this.state.totalJudgedCorrect = (this.state.totalJudgedCorrect || 0) + 1;

      const existing = this.state.collection[picked.id];
      isNew = !existing;
      if (isNew) {
        this.state.collection[picked.id] = {
          count: 1,
          firstObtainedAt: Date.now(),
          favorite: false,
        };
      } else {
        existing.count += 1;
      }

      expCardsGranted = 1 + (picked.similarityPct >= 80 || nextStreak % 3 === 0 ? 1 : 0);
      this.state.expCards[picked.rarity] = (this.state.expCards[picked.rarity] || 0) + expCardsGranted;

      if (nextStreak % 3 === 0) {
        streakBonusDraws = 4;
        this.state.remainingDraws = (this.state.remainingDraws || 0) + streakBonusDraws;
      }
    } else {
      this.state.judgeStreak = 0;
    }

    this.pendingTrio = null;
    this._emit();

    return {
      won,
      pickedIdx,
      pickedCard: picked,
      maxRarity,
      maxRank,
      trio,
      isNew,
      prevStreak,
      streak: this.state.judgeStreak,
      bestStreak: this.state.bestJudgeStreak,
      streakBonusDraws,
      expCardsGranted,
    };
  }

  async refreshCloudLeaderboard() {
    const res = await cloudFetchLeaderboard(30);
    if (!res) return null;
    this.cloudLeaderboard = res.items;
    this.cloudTotalCards = res.totalCards || 0;
    for (const c of res.items) {
      if (!c.isMine) this.state.importedCards[c.id] = c;
    }
    if (res.myCard && this.state.myCard) {
      this.state.myCard = hydrateFanCardFields({
        ...this.state.myCard,
        ...res.myCard,
        isMine: true,
      });
    }
    this._emit();
    return res;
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
      bestJudgeStreak: this.state.bestJudgeStreak || 0,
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
    if (Array.isArray(this.cloudLeaderboard) && this.cloudLeaderboard.length > 0) {
      const merged = new Map();
      for (const c of this.cloudLeaderboard) merged.set(c.id, c);
      if (this.state.myCard && !merged.has(this.state.myCard.id)) {
        merged.set(this.state.myCard.id, this.state.myCard);
      }
      // Keep warm starter companions alongside early real entrants until 15+ real fans populate the top board
      if (merged.size < 15) {
        for (const s of SEED_FAN_CARDS.slice(0, 15 - merged.size)) {
          if (!merged.has(s.id)) merged.set(s.id, s);
        }
      }
      return Array.from(merged.values())
        .sort((a, b) => (b.likes || 0) - (a.likes || 0))
        .map((card, idx) => ({ ...card, rank: idx + 1 }));
    }
    return this.getAllPoolCards()
      .sort((a, b) => (b.likes || 0) - (a.likes || 0))
      .map((card, idx) => ({ ...card, rank: idx + 1 }));
  }
}

export const store = new MillionFansStore();
