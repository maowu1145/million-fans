export const COINS_PER_DRAW = 200;
export const MAX_COINS_PER_MIN = 2000;

export const CARD_EXP_MAP = {
  N: 30,
  R: 65,
  SR: 160,
  SSR: 450,
  UR: 1200,
};

export const WORLD_STAGES = [
  { level: 0, stageGroup: 1, name: '眠眠猫团子', subtitle: '幼年期 I · 揣手打呼噜的原初猫巫团子', minExp: 0, accent: '#64748B', coinsPerMin: 0 },
  { level: 1, stageGroup: 1, name: '暖梦奶牛猫', subtitle: '幼年期 II · 胸前粉蝴蝶结泛起温暖梦光', minExp: 120, accent: '#F472B6', coinsPerMin: 0 },
  { level: 2, stageGroup: 2, name: '星眸小灵猫', subtitle: '成长期 I · 睁开璀璨星光眼乖巧坐起！', minExp: 320, accent: '#00AEEC', coinsPerMin: 0 },
  { level: 3, stageGroup: 2, name: '祈愿警长猫', subtitle: '成长期 II · 头顶愿星闪耀，双星伴尾轻摇', minExp: 680, accent: '#3B82F6', coinsPerMin: 30 },
  { level: 4, stageGroup: 3, name: '见习双足猫巫', subtitle: '拟人兽期 I · 双脚站立！戴上魔女帽挥动星杖', minExp: 1250, accent: '#8B5CF6', coinsPerMin: 60 },
  { level: 5, stageGroup: 3, name: '星披风小猫导', subtitle: '拟人兽期 II · 脚下点亮奥术猫爪魔法阵', minExp: 2100, accent: '#A855F7', coinsPerMin: 100 },
  { level: 6, stageGroup: 4, name: 'Q版猫娘学徒', subtitle: '初具人形 I · 化作二头身挑染白刘海小猫娘！', minExp: 3300, accent: '#EC4899', coinsPerMin: 160 },
  { level: 7, stageGroup: 4, name: '星糖小猫魔女', subtitle: '初具人形 II · 糖果星环萦绕，裙摆随风轻舞', minExp: 4900, accent: '#F59E0B', coinsPerMin: 240 },
  { level: 8, stageGroup: 5, name: '星辉猫娘魔导', subtitle: '完全体 I · 抽条成长为五头身长发魔法少女！', minExp: 7000, accent: '#06B6D4', coinsPerMin: 340 },
  { level: 9, stageGroup: 5, name: '秘典幻月猫巫', subtitle: '完全体 II · 浮空魔导书共鸣，双层星阵流转', minExp: 9800, accent: '#6366F1', coinsPerMin: 460 },
  { level: 10, stageGroup: 6, name: '天选猫娘大魔女', subtitle: '究极体 I · 双马尾二次元美少女猫巫华丽降临！', minExp: 13500, accent: '#D946EF', coinsPerMin: 600 },
  { level: 11, stageGroup: 6, name: '百万星海·猫娘猫巫', subtitle: '究极体 II · 终极觉醒！百万同好星光加冕女神态', minExp: 18500, accent: '#FB7299', coinsPerMin: 800 },
];

export function getWorldProgress(totalExp) {
  let stage = WORLD_STAGES[0];
  for (let i = WORLD_STAGES.length - 1; i >= 0; i--) {
    if (totalExp >= WORLD_STAGES[i].minExp) {
      stage = WORLD_STAGES[i];
      break;
    }
  }
  const next = WORLD_STAGES[stage.level + 1] || null;
  if (!next) {
    return {
      stage,
      next: null,
      level: stage.level,
      currentInLevel: totalExp - stage.minExp,
      neededInLevel: 0,
      progress: 1,
      isMax: true,
    };
  }
  const currentInLevel = totalExp - stage.minExp;
  const neededInLevel = next.minExp - stage.minExp;
  return {
    stage,
    next,
    level: stage.level,
    currentInLevel,
    neededInLevel,
    progress: Math.min(1, currentInLevel / Math.max(1, neededInLevel)),
    isMax: false,
  };
}
