/**
 * 8-Dimension Preset Fan Tag System, 4-Factor Fair Rarity Evaluator,
 * Hidden Tag Synergy Combos, and Opt-In Demo Seed Fan Pool for《百万粉之一》
 */

export const PRESET_AVATAR_EMOJIS = [
  '🐱', '🦊', '🐰', '🐼', '🐨', '🐯', '🦁', '🐸',
  '🐣', '🦄', '🐳', '🦋', '🌸', '⭐', '🌙', '🎮',
];

export const TAG_DIMENSIONS = [
  {
    key: 'gender',
    label: '性别 / 身份',
    multi: false,
    maxSelect: 1,
    options: ['女生 ♀', '男生 ♂', '保密星人 ✦', '猫巫挂件 🐾'],
  },
  {
    key: 'age',
    label: '年龄世代',
    multi: false,
    maxSelect: 1,
    options: ['10后小孩哥姐', '05后大学生', '00后冲浪主力', '95后打工人', '90后资深派', '冻龄保密派'],
  },
  {
    key: 'region',
    label: '所在地区',
    multi: false,
    maxSelect: 1,
    options: [
      '广东', '江浙沪', '京津冀', '川渝', '山东', '两湖',
      '东北', '河南中原', '福建', '皖赣', '西北', '云贵桂',
      '港澳台', '海外时差党',
    ],
  },
  {
    key: 'zodiac',
    label: '十二星座',
    multi: false,
    maxSelect: 1,
    options: [
      '白羊座', '金牛座', '双子座', '巨蟹座', '狮子座', '处女座',
      '天秤座', '天蝎座', '射手座', '摩羯座', '水瓶座', '双鱼座',
    ],
  },
  {
    key: 'mbti',
    label: '性格 / MBTI（可多选2项）',
    multi: true,
    maxSelect: 2,
    options: [
      'INFP 治愈蝴蝶', 'ENFP 快乐修勾', 'INTJ 冷静军师', 'ENTP 脑洞辩手',
      'INFJ 温柔先知', 'ISFP 浪漫画师', 'ISTP 淡定大佬', 'ESFP 气氛组长',
      '纯血社恐i人', '社交悍匪e人', '情绪稳定卡皮巴拉', '外冷内热慢热星',
    ],
  },
  {
    key: 'hobbies',
    label: '兴趣属性（最多选4项）',
    multi: true,
    maxSelect: 4,
    options: [
      '二次元浓度超标', '单机主机党', '手游开黑', '吸猫体质',
      '修勾信徒', '深夜干饭王', '奶茶咖啡续命', '耳机音乐党',
      '画画/摄影', '考公考研上岸中', '摸鱼打工人', '谷子/手办控',
      '科幻宇宙迷', '熬夜冠军', '特种兵旅行', '宅家冬眠型',
    ],
  },
  {
    key: 'fanBadge',
    label: '猫巫粉丝印记',
    multi: false,
    maxSelect: 1,
    options: [
      '百万前见证者', '远古开荒老粉', '期期一键三连',
      '弹幕常驻气氛组', '刚入坑新粉', '野生安利自来水',
    ],
  },
  {
    key: 'motto',
    label: '星海交友宣言',
    multi: false,
    maxSelect: 1,
    options: [
      '百万分之一的相遇，很高兴认识你！',
      '求捞同城同星座的神奇猫巫同好！',
      '只要你也喜欢猫巫，我们就是异父异母的亲友！',
      '表面高冷i人，其实超想在星海被你抽中✦',
      '今天也在认真生活，顺便蹲一个聊得来的搭子！',
      '愿刷到这张卡的你，接下来一整周都好运爆棚！',
      '深夜冲浪选手报到，有人一起聊游戏追番吗？',
      '把我的好运分你一半，抽到我就是SSR级开心！',
    ],
  },
];

// Hidden Tag Synergy Combos — unlock fun titles & bonus rarity points!
export const TAG_SYNERGIES = [
  {
    title: '赛博修仙宗师',
    check: (t) => t.hobbies?.includes('熬夜冠军') && t.hobbies?.includes('奶茶咖啡续命'),
    bonus: 12,
  },
  {
    title: '双倍毛茸茸守护者',
    check: (t) => t.hobbies?.includes('吸猫体质') && t.hobbies?.includes('修勾信徒'),
    bonus: 12,
  },
  {
    title: '次元破壁梦想家',
    check: (t) => t.hobbies?.includes('二次元浓度超标') && t.hobbies?.includes('谷子/手办控'),
    bonus: 11,
  },
  {
    title: '第九艺术头号玩家',
    check: (t) => t.hobbies?.includes('单机主机党') && t.hobbies?.includes('科幻宇宙迷'),
    bonus: 11,
  },
  {
    title: '快乐星球永动机',
    check: (t) => t.mbti?.some((m) => m.includes('ENFP') || m.includes('e人')) && t.hobbies?.includes('特种兵旅行'),
    bonus: 10,
  },
  {
    title: '被窝结界封印者',
    check: (t) => t.mbti?.some((m) => m.includes('i人') || m.includes('INFP')) && t.hobbies?.includes('宅家冬眠型'),
    bonus: 10,
  },
  {
    title: '猫巫星海护法',
    check: (t) => t.fanBadge === '远古开荒老粉' || t.fanBadge === '期期一键三连',
    bonus: 10,
  },
];

export function inferCategoryFromTags(tags = {}) {
  const z = tags.zodiac || '';
  const h = tags.hobbies || [];
  if (h.includes('单机主机党') || h.includes('科幻宇宙迷')) return 'science';
  if (h.includes('二次元浓度超标') || h.includes('谷子/手办控')) return 'culture';
  if (['白羊座', '狮子座', '射手座'].includes(z)) return 'history';
  if (['巨蟹座', '天蝎座', '双鱼座'].includes(z)) return 'human';
  if (['金牛座', '处女座', '摩羯座'].includes(z)) return 'nature';
  return 'cosmos';
}

/**
 * 4-Factor Fair & Celebratory Rarity Evaluation System:
 * 1. Completeness Score (0–40 pts): Filling more tag dimensions raises floor (full profile guarantees >= R!)
 * 2. Synergy & Fan Badge Bonus (0–18 pts): Unlocking fun tag combos + fan badge
 * 3. Destiny Star Roll (0–52 pts): Exciting gacha luck roll (players get 3 free rerolls when crafting!)
 * 4. Social Resonance Evolution: Cards automatically evolve upward in the pool as other fans like/collect them!
 */
export function evaluateFanCardRarity(tags = {}, destinyRoll = null, resonanceLikes = 0) {
  let filledDims = 0;
  if (tags.gender) filledDims++;
  if (tags.age) filledDims++;
  if (tags.region) filledDims++;
  if (tags.zodiac) filledDims++;
  if (tags.mbti?.length > 0) filledDims++;
  if (tags.hobbies?.length > 0) filledDims++;
  if (tags.fanBadge) filledDims++;
  if (tags.motto) filledDims++;

  // 1. Completeness: up to 40 pts (+ extra 4 pts if >= 3 hobbies chosen)
  const completenessPts = filledDims * 5 + ((tags.hobbies?.length || 0) >= 3 ? 4 : 0);

  // 2. Hidden Synergy Combo
  let matchedSynergy = null;
  for (const syn of TAG_SYNERGIES) {
    if (syn.check(tags)) {
      matchedSynergy = syn;
      break;
    }
  }
  const synergyPts = matchedSynergy ? matchedSynergy.bonus : 4;

  // 3. Destiny Roll (0..52)
  const rollPts =
    typeof destinyRoll === 'number'
      ? destinyRoll
      : Math.floor(Math.pow(Math.random(), 0.78) * 53);

  // 4. Social Resonance Bonus from likes received in pool
  const socialPts = Math.min(30, Math.floor((resonanceLikes || 0) * 0.8));

  const totalScore = completenessPts + synergyPts + rollPts + socialPts;

  let rarity = 'N';
  if (totalScore >= 96 || resonanceLikes >= 80) rarity = 'UR';
  else if (totalScore >= 82 || resonanceLikes >= 38) rarity = 'SSR';
  else if (totalScore >= 66 || resonanceLikes >= 16) rarity = 'SR';
  else if (totalScore >= 44 || filledDims >= 6 || resonanceLikes >= 5) rarity = 'R';

  return {
    rarity,
    totalScore,
    completenessPct: Math.min(100, Math.round((filledDims / 8) * 100)),
    synergyTitle: matchedSynergy ? matchedSynergy.title : '猫巫星海旅人',
    rollPts,
  };
}

/**
 * Computes live Tag Resonance (缘分共鸣) between the current player's card and a drawn fan card!
 */
export function computeTagResonance(myCard, targetCard) {
  if (!myCard?.tags || !targetCard?.tags || myCard.id === targetCard.id) {
    return { matches: [], count: 0, critUpgrade: false };
  }
  const mt = myCard.tags;
  const tt = targetCard.tags;
  const matches = [];

  if (mt.region && mt.region === tt.region) matches.push(`同在${tt.region}`);
  if (mt.zodiac && mt.zodiac === tt.zodiac) matches.push(`同为${tt.zodiac}`);
  if (mt.age && mt.age === tt.age) matches.push(tt.age);
  if (mt.fanBadge && mt.fanBadge === tt.fanBadge) matches.push(tt.fanBadge);

  const myMbti = new Set(mt.mbti || []);
  for (const m of tt.mbti || []) {
    if (myMbti.has(m)) matches.push(m.split(' ')[0]);
  }

  const myHob = new Set(mt.hobbies || []);
  for (const h of tt.hobbies || []) {
    if (myHob.has(h)) matches.push(h);
  }

  return {
    matches: matches.slice(0, 4),
    count: matches.length,
    critUpgrade: matches.length >= 3,
  };
}

/**
 * Formats a fan card's tags into crisp display strings compatible with our Luxury Art Card UI
 */
export function hydrateFanCardFields(rawCard) {
  const tags = rawCard.tags || {};
  const chipList = [
    tags.region,
    tags.zodiac,
    tags.age,
    tags.gender,
    ...(tags.mbti || []),
    ...(tags.hobbies || []),
  ].filter(Boolean);

  return {
    ...rawCard,
    category: rawCard.category || inferCategoryFromTags(tags),
    icon: rawCard.avatarEmoji || '🐱',
    title: rawCard.nickname || '星海同好',
    chipList,
    fact: chipList.join(' · '),
    mindBlown: tags.motto || '百万分之一的相遇，很高兴认识你！',
    region: tags.region || '喵星',
    fanBadge: tags.fanBadge || '百万前见证者',
    synergyTitle: rawCard.synergyTitle || '猫巫星海旅人',
    likes: rawCard.likes || 1,
  };
}

// 64 Warm, Diverse Opt-In Demo Seed Fan Cards so the Demo pool is immediately vibrant & fun to draw!
const SEED_PROFILES = [
  ['阿狸今天吸猫了吗', '🐱', 'UR', 96, '广东', '天秤座', '00后冲浪主力', '女生 ♀', ['INFP 治愈蝴蝶', '纯血社恐i人'], ['吸猫体质', '二次元浓度超标', '奶茶咖啡续命', '画画/摄影'], '远古开荒老粉', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
  ['芝士雪豹不睡觉', '🐯', 'SSR', 64, '川渝', '狮子座', '05后大学生', '男生 ♂', ['ENTP 脑洞辩手', '社交悍匪e人'], ['单机主机党', '熬夜冠军', '深夜干饭王', '手游开黑'], '期期一键三连', '深夜冲浪选手报到，有人一起聊游戏追番吗？'],
  ['晚风吹过猫薄荷', '🌸', 'SSR', 58, '江浙沪', '双鱼座', '00后冲浪主力', '女生 ♀', ['INFJ 温柔先知'], ['吸猫体质', '耳机音乐党', '谷子/手办控', '宅家冬眠型'], '百万前见证者', '表面高冷i人，其实超想在星海被你抽中✦'],
  ['早八困成卡皮巴拉', '🐼', 'SR', 35, '京津冀', '金牛座', '05后大学生', '保密星人 ✦', ['情绪稳定卡皮巴拉'], ['考公考研上岸中', '奶茶咖啡续命', '深夜干饭王'], '弹幕常驻气氛组', '愿刷到这张卡的你，接下来一整周都好运爆棚！'],
  ['银河便利店夜班长', '🌙', 'UR', 108, '江浙沪', '水瓶座', '95后打工人', '男生 ♂', ['INTJ 冷静军师', '外冷内热慢热星'], ['科幻宇宙迷', '单机主机党', '耳机音乐党', '熬夜冠军'], '远古开荒老粉', '百万分之一的相遇，很高兴认识你！'],
  ['草莓味小泡芙', '🐰', 'SR', 29, '两湖', '巨蟹座', '05后大学生', '女生 ♀', ['ISFP 浪漫画师'], ['画画/摄影', '二次元浓度超标', '谷子/手办控', '吸猫体质'], '野生安利自来水', '求捞同城同星座的神奇猫巫同好！'],
  ['冰美式去冰加浓', '🐨', 'R', 14, '广东', '摩羯座', '95后打工人', '男生 ♂', ['ISTP 淡定大佬'], ['摸鱼打工人', '奶茶咖啡续命', '单机主机党'], '百万前见证者', '今天也在认真生活，顺便蹲一个聊得来的搭子！'],
  ['香菜毁灭者007', '🐸', 'SR', 31, '山东', '白羊座', '00后冲浪主力', '男生 ♂', ['ENFP 快乐修勾', '社交悍匪e人'], ['手游开黑', '特种兵旅行', '深夜干饭王', '修勾信徒'], '期期一键三连', '把我的好运分你一半，抽到我就是SSR级开心！'],
  ['小橘猫踹翻月亮', '🐱', 'SSR', 52, '福建', '射手座', '05后大学生', '女生 ♀', ['ENFP 快乐修勾'], ['吸猫体质', '修勾信徒', '特种兵旅行', '画画/摄影'], '期期一键三连', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
  ['量子速读摸鱼王', '🎮', 'R', 12, '河南中原', '双子座', '00后冲浪主力', '男生 ♂', ['ENTP 脑洞辩手'], ['单机主机党', '手游开黑', '摸鱼打工人'], '弹幕常驻气氛组', '深夜冲浪选手报到，有人一起聊游戏追番吗？'],
  ['东京时差追番人', '🦋', 'SR', 27, '海外时差党', '处女座', '00后冲浪主力', '女生 ♀', ['INFP 治愈蝴蝶'], ['二次元浓度超标', '谷子/手办控', '耳机音乐党', '熬夜冠军'], '百万前见证者', '百万分之一的相遇，很高兴认识你！'],
  ['松花江畔雪人君', '⛄', 'R', 15, '东北', '天蝎座', '95后打工人', '男生 ♂', ['ESFP 气氛组长'], ['深夜干饭王', '手游开黑', '修勾信徒'], '野生安利自来水', '求捞同城同星座的神奇猫巫同好！'],
  ['猫巫专属小挂件', '🐾', 'UR', 115, '川渝', '天秤座', '00后冲浪主力', '猫巫挂件 🐾', ['ENFP 快乐修勾', '情绪稳定卡皮巴拉'], ['吸猫体质', '二次元浓度超标', '奶茶咖啡续命', '熬夜冠军'], '远古开荒老粉', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
  ['星际漫游指南针', '⭐', 'SR', 24, '西北', '水瓶座', '05后大学生', '男生 ♂', ['INTJ 冷静军师'], ['科幻宇宙迷', '单机主机党', '耳机音乐党'], '百万前见证者', '百万分之一的相遇，很高兴认识你！'],
  ['糯米团子不加糖', '🐣', 'R', 11, '皖赣', '金牛座', '05后大学生', '女生 ♀', ['纯血社恐i人'], ['宅家冬眠型', '奶茶咖啡续命', '吸猫体质'], '刚入坑新粉', '表面高冷i人，其实超想在星海被你抽中✦'],
  ['海风吹过维港夜', '🐳', 'SSR', 46, '港澳台', '天蝎座', '95后打工人', '女生 ♀', ['INFJ 温柔先知', '外冷内热慢热星'], ['画画/摄影', '耳机音乐党', '特种兵旅行', '吸猫体质'], '远古开荒老粉', '愿刷到这张卡的你，接下来一整周都好运爆棚！'],
  ['大理云朵收集者', '🦄', 'SR', 22, '云贵桂', '双鱼座', '90后资深派', '女生 ♀', ['ISFP 浪漫画师'], ['特种兵旅行', '画画/摄影', '修勾信徒'], '百万前见证者', '今天也在认真生活，顺便蹲一个聊得来的搭子！'],
  ['海拉鲁捡树枝冠军', '🦊', 'R', 13, '江浙沪', '白羊座', '00后冲浪主力', '男生 ♂', ['ISTP 淡定大佬'], ['单机主机党', '熬夜冠军', '二次元浓度超标'], '期期一键三连', '深夜冲浪选手报到，有人一起聊游戏追番吗？'],
  ['图书馆靠窗第四排', '🐼', 'N', 4, '山东', '处女座', '05后大学生', '女生 ♀', ['INTJ 冷静军师'], ['考公考研上岸中', '耳机音乐党'], '刚入坑新粉', '把我的好运分你一半，抽到我就是SSR级开心！'],
  ['啵啵芋泥三分糖', '🐰', 'R', 10, '广东', '巨蟹座', '00后冲浪主力', '女生 ♀', ['INFP 治愈蝴蝶'], ['奶茶咖啡续命', '深夜干饭王', '吸猫体质'], '弹幕常驻气氛组', '求捞同城同星座的神奇猫巫同好！'],
  ['赛博木鱼敲击手', '🐸', 'N', 3, '两湖', '射手座', '00后冲浪主力', '男生 ♂', ['情绪稳定卡皮巴拉'], ['摸鱼打工人', '宅家冬眠型'], '刚入坑新粉', '今天也在认真生活，顺便蹲一个聊得来的搭子！'],
  ['火锅微辣最后倔强', '🦁', 'SR', 26, '川渝', '狮子座', '95后打工人', '男生 ♂', ['ESFP 气氛组长', '社交悍匪e人'], ['深夜干饭王', '手游开黑', '特种兵旅行'], '野生安利自来水', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
  ['月光洒在琴键上', '🦋', 'R', 9, '京津冀', '天秤座', '05后大学生', '女生 ♀', ['ISFP 浪漫画师'], ['耳机音乐党', '画画/摄影', '二次元浓度超标'], '百万前见证者', '百万分之一的相遇，很高兴认识你！'],
  ['秋名山倒车入库', '🐯', 'N', 3, '河南中原', '摩羯座', '95后打工人', '男生 ♂', ['ISTP 淡定大佬'], ['单机主机党', '摸鱼打工人'], '弹幕常驻气氛组', '今天也在认真生活，顺便蹲一个聊得来的搭子！'],
  ['全糖去冰快乐狗', '🐶', 'SR', 28, '广东', '双子座', '05后大学生', '男生 ♂', ['ENFP 快乐修勾'], ['修勾信徒', '手游开黑', '深夜干饭王', '奶茶咖啡续命'], '期期一键三连', '把我的好运分你一半，抽到我就是SSR级开心！'],
  ['北极星下的守夜人', '⭐', 'SSR', 49, '东北', '水瓶座', '00后冲浪主力', '保密星人 ✦', ['INFJ 温柔先知'], ['科幻宇宙迷', '熬夜冠军', '奶茶咖啡续命', '耳机音乐党'], '远古开荒老粉', '愿刷到这张卡的你，接下来一整周都好运爆棚！'],
  ['抹茶千层爱好者', '🐱', 'R', 11, '福建', '金牛座', '00后冲浪主力', '女生 ♀', ['外冷内热慢热星'], ['深夜干饭王', '吸猫体质', '宅家冬眠型'], '百万前见证者', '表面高冷i人，其实超想在星海被你抽中✦'],
  ['二次元浓度检测仪', '🌸', 'SR', 33, '江浙沪', '天蝎座', '05后大学生', '女生 ♀', ['INFP 治愈蝴蝶', '纯血社恐i人'], ['二次元浓度超标', '谷子/手办控', '画画/摄影'], '期期一键三连', '求捞同城同星座的神奇猫巫同好！'],
  ['退堂鼓一级演奏家', '🐨', 'N', 4, '皖赣', '巨蟹座', '00后冲浪主力', '保密星人 ✦', ['纯血社恐i人'], ['宅家冬眠型', '摸鱼打工人'], '刚入坑新粉', '表面高冷i人，其实超想在星海被你抽中✦'],
  ['落日飞车追风少年', '🦄', 'R', 14, '西北', '射手座', '05后大学生', '男生 ♂', ['ENFP 快乐修勾'], ['特种兵旅行', '画画/摄影', '耳机音乐党'], '野生安利自来水', '百万分之一的相遇，很高兴认识你！'],
  ['橘座大人的铲屎官', '🐱', 'SR', 25, '京津冀', '处女座', '95后打工人', '女生 ♀', ['情绪稳定卡皮巴拉'], ['吸猫体质', '修勾信徒', '摸鱼打工人'], '百万前见证者', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
  ['周末睡到自然醒', '🐼', 'N', 2, '两湖', '双鱼座', '00后冲浪主力', '女生 ♀', ['INFP 治愈蝴蝶'], ['宅家冬眠型', '奶茶咖啡续命'], '刚入坑新粉', '愿刷到这张卡的你，接下来一整周都好运爆棚！'],
  ['第五人格溜鬼专家', '🎮', 'R', 12, '川渝', '双子座', '10后小孩哥姐', '保密星人 ✦', ['ENTP 脑洞辩手'], ['手游开黑', '二次元浓度超标', '谷子/手办控'], '弹幕常驻气氛组', '深夜冲浪选手报到，有人一起聊游戏追番吗？'],
  ['满船清梦压星河', '🌙', 'SSR', 55, '江浙沪', '天秤座', '90后资深派', '女生 ♀', ['INFJ 温柔先知', '情绪稳定卡皮巴拉'], ['科幻宇宙迷', '耳机音乐党', '吸猫体质', '画画/摄影'], '远古开荒老粉', '百万分之一的相遇，很高兴认识你！'],
  ['烤冷面加两个蛋', '🐣', 'R', 8, '东北', '白羊座', '05后大学生', '男生 ♂', ['ESFP 气氛组长'], ['深夜干饭王', '手游开黑'], '弹幕常驻气氛组', '把我的好运分你一半，抽到我就是SSR级开心！'],
  ['天选猫巫野生粉头', '👑', 'UR', 132, '广东', '狮子座', '00后冲浪主力', '猫巫挂件 🐾', ['ENFP 快乐修勾', '社交悍匪e人'], ['二次元浓度超标', '吸猫体质', '熬夜冠军', '奶茶咖啡续命'], '期期一键三连', '只要你也喜欢猫巫，我们就是异父异母的亲友！'],
];

export const SEED_FAN_CARDS = SEED_PROFILES.map((row, idx) => {
  const [nickname, avatarEmoji, rarity, likes, region, zodiac, age, gender, mbti, hobbies, fanBadge, motto] = row;
  const tags = { gender, age, region, zodiac, mbti, hobbies, fanBadge, motto };
  const evalRes = evaluateFanCardRarity(tags, 35, likes);
  return hydrateFanCardFields({
    id: `MW-${String(idx + 1).padStart(4, '0')}`,
    nickname,
    avatarUrl: null,
    avatarEmoji,
    rarity: rarity || evalRes.rarity,
    synergyTitle: evalRes.synergyTitle,
    likes,
    tags,
    isSeed: true,
    createdAt: Date.now() - (SEED_PROFILES.length - idx) * 3600_000,
  });
});

export function formatFanShareCode(cardOrId) {
  const id = typeof cardOrId === 'string' ? cardOrId : cardOrId?.id || '';
  const m = /^MW-(\d+)$/.exec(id);
  if (m) return `MW${String(Number(m[1])).padStart(5, '0')}`;
  return id || 'MW01001';
}
