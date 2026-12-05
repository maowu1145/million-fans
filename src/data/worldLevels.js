export const COINS_PER_DRAW = 200;
export const MAX_COINS_PER_MIN = 2000;

export const CARD_EXP_MAP = {
  N: 25,
  R: 55,
  SR: 140,
  SSR: 420,
  UR: 1200,
};

export const WORLD_STAGES = [
  { level: 0, name: '初遇微星', subtitle: '猫巫星海的第一缕微光', minExp: 0, accent: '#64748B', coinsPerMin: 0 },
  { level: 1, name: '同频星核', subtitle: '粉丝电波汇聚点亮温暖核心', minExp: 800, accent: '#F97316', coinsPerMin: 0 },
  { level: 2, name: '星语大气', subtitle: '漂浮着百万句问候的蔚蓝气晕', minExp: 2000, accent: '#00AEEC', coinsPerMin: 0 },
  { level: 3, name: '心愿星海', subtitle: '澄澈愿望海漫过整颗星球', minExp: 4200, accent: '#2563EB', coinsPerMin: 30 },
  { level: 4, name: '猫薄荷绿洲', subtitle: '翡翠大陆苏醒 · 守护伴月入轨', minExp: 7500, accent: '#10B981', coinsPerMin: 60 },
  { level: 5, name: '万家灯火城', subtitle: '每一盏灯都是一位远方的同好', minExp: 12000, accent: '#F59E0B', coinsPerMin: 100 },
  { level: 6, name: '羁绊星环', subtitle: '同城与同星座羁绊化作璀璨冰环', minExp: 18500, accent: '#8B5CF6', coinsPerMin: 160 },
  { level: 7, name: '双星奇遇', subtitle: '金色伴星与蔚蓝主星温暖相伴', minExp: 27000, accent: '#EC4899', coinsPerMin: 240 },
  { level: 8, name: '百万引力系', subtitle: '恒星耀斑点燃 · 众星环轨共舞', minExp: 38000, accent: '#FBBF24', coinsPerMin: 340 },
  { level: 9, name: '流星许愿带', subtitle: '五行星与许愿彗星划破天际', minExp: 52000, accent: '#38BDF8', coinsPerMin: 460 },
  { level: 10, name: '梦幻猫巫星云', subtitle: '七彩创生星云温柔拥抱群星', minExp: 70000, accent: '#A855F7', coinsPerMin: 600 },
  { level: 11, name: '百万璀璨星河', subtitle: '终极形态 · 100万颗星共同闪耀的宇宙', minExp: 92000, accent: '#FB7299', coinsPerMin: 800 },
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
