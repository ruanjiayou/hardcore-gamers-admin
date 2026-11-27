export type Notify = (text: string, kind?: 'ok' | 'err') => void;
export type Tab = 'overview' | 'games' | 'robots' | 'rooms' | 'assets';

export interface Game {
  _id: string; slug: string; title: string; desc?: string; icon?: string;
  genre?: string; status?: number; mode?: string; numbers?: { min: number; max: number };
  variants?: any[]; boards?: any[]; rooms?: number; code_registered?: boolean;
  /** 玩法参数：库里存的值（管理端写入的是解析后的完整值） */
  config?: Record<string, number>;
  /** 代码默认值（服务端下发，用于对照显示） */
  default_config?: Record<string, number>;
  /** 存的值是否已偏离默认值 */
  config_overridden?: boolean;
}

/** 可配置参数的元信息：标签 / 区间 / 单位 / 默认值 / 当前生效值，全部由服务端下发 */
export interface ParamMeta {
  key: string; label: string; group: string; step: number; unit: string; desc: string;
  min: number; max: number; default: number; current: number;
}

export interface Robot {
  _id: string; nickname: string; level?: number; state?: string;
  game_id: string; room_id?: string; room_name?: string;
  /** 人机难度：easy/normal/hard/master，空视为 normal */
  difficulty?: string;
}

export interface Member {
  _id: string; player_type?: string; member_type?: string; team?: string;
  nickname?: string; state?: string; missing?: boolean;
}

export interface Room {
  _id: string; name: string; game_id: string; status: string; official?: boolean;
  /** 私有房 = 创建者；官方房 = 临时房主（空串表示当前没有真人房主） */
  owner_id?: string;
  match_id?: string; numbers?: { min: number; max: number }; members: Member[];
}

/**
 * 资源类型（ADMIN-013）：key 只能从下拉里选；equippable 表示玩家能否单独装备。
 * 食物/道具是主题资源，皮肤/尸体是玩家级外观。
 */
export const ASSET_GROUPS: Record<string, { label: string; kind: 'audio' | 'image'; keys: string[]; equippable: boolean }> = {
  snake: { label: '蛇皮肤', kind: 'image', keys: ['default', 'neon', 'candy'], equippable: true },
  corpse: { label: '死亡残骸', kind: 'image', keys: ['default'], equippable: true },
  food: { label: '食物', kind: 'image', keys: ['small', 'mid', 'big'], equippable: false },
  items: { label: '道具', kind: 'image', keys: ['magnet', 'star'], equippable: false },
  board: { label: '棋盘', kind: 'image', keys: ['default'], equippable: false },
  piece: { label: '棋子', kind: 'image', keys: ['black', 'white'], equippable: false },
  sfx: { label: '音效', kind: 'audio', keys: ['click', 'move', 'collect', 'win', 'lose'], equippable: false },
  bgm: { label: '背景音乐', kind: 'audio', keys: ['main', 'secondary'], equippable: false },
};

/** 一行资源；pack 只由服务端补默认值，后台界面不再暴露主题包 */
export interface AssetDraft {
  _id?: string;
  pack?: string;
  game: string;
  group: string;
  key: string;
  label: string;
  kind: 'audio' | 'image';
  /** 展示/身体图；皮肤的蛇头 URL 放 meta.head */
  url: string;
  meta?: Record<string, unknown>;
  equippable: boolean;
  free: boolean;
  status: number;
  order: number;
}

export const STATE_LABEL: Record<string, string> = {
  online: '空闲', matching: '被占用', inroom: '在房', ingame: '对局中', prepared: '已准备', watching: '观战', offline: '离线',
};
export const ROOM_LABEL: Record<string, string> = {
  waiting: '等待', readied: '已准备', playing: '对局中', deleted: '已解散',
};
/** 人机难度（与 robot/src/engine/snake.ts 的 SNAKE_DIFFICULTIES 对应） */
export const DIFFICULTIES: [string, string][] = [
  ['easy', '简单'], ['normal', '普通'], ['hard', '困难'], ['master', '大师'],
];
export const difficultyLabel = (v?: string) =>
  DIFFICULTIES.find(d => d[0] === (v || 'normal'))?.[1] || '普通';
