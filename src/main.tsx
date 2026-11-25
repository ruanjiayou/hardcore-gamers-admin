import { Fragment, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, del, getToken, post, put, setToken, upload } from './api';
import './styles.css';

type Notify = (text: string, kind?: 'ok' | 'err') => void;
type Tab = 'overview' | 'games' | 'robots' | 'rooms' | 'assets';

interface Game {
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
interface ParamMeta {
  key: string; label: string; group: string; step: number; unit: string; desc: string;
  min: number; max: number; default: number; current: number;
}
interface Robot {
  _id: string; nickname: string; level?: number; state?: string;
  game_id: string; room_id?: string; room_name?: string;
  /** 人机难度：easy/normal/hard/master，空视为 normal */
  difficulty?: string;
}
/** 资源包：只描述包本身，资源明细在 `assets` 表（一行一条） */
interface Pack {
  _id: string;
  name: string;
  desc?: string;
  cover?: string;
  isDefault?: boolean;
  requirePermission?: boolean;
  status?: number;
}

interface Member { _id: string; player_type?: string; member_type?: string; team?: string; nickname?: string; state?: string; missing?: boolean }
interface Room {
  _id: string; name: string; game_id: string; status: string; official?: boolean;
  /** 私有房 = 创建者；官方房 = 临时房主（空串表示当前没有真人房主） */
  owner_id?: string;
  match_id?: string; numbers?: { min: number; max: number }; members: Member[];
}

const STATE_LABEL: Record<string, string> = {
  online: '空闲', matching: '被占用', inroom: '在房', ingame: '对局中', prepared: '已准备', watching: '观战', offline: '离线',
};
const ROOM_LABEL: Record<string, string> = { waiting: '等待', readied: '已准备', playing: '对局中', deleted: '已解散' };
/** 人机难度（与 robot/src/engine/snake.ts 的 SNAKE_DIFFICULTIES 对应） */
const DIFFICULTIES: [string, string][] = [['easy', '简单'], ['normal', '普通'], ['hard', '困难'], ['master', '大师']];
const difficultyLabel = (v?: string) => DIFFICULTIES.find(d => d[0] === (v || 'normal'))?.[1] || '普通';

// ========== 登录 ==========

function Login({ onDone }: { onDone: () => void }) {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await post('/login', { pass });
      setToken(data.token);
      onDone();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <h1>🎮 后台管理</h1>
        <p className="muted">密码来自服务端 etcd 配置的 admin_pass</p>
        <input type="password" value={pass} placeholder="管理密码" autoFocus onChange={e => setPass(e.target.value)} />
        {error && <p className="err">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
      </form>
    </div>
  );
}

// ========== 游戏 ==========

const emptyGame = { slug: '', title: '', icon: '🎮', desc: '', genre: 'puzzle', mode: 'room', min: 2, max: 2, variants: '', boards: '' };

function GameForm({ initial, onClose, onDone, notify }: { initial?: Game; onClose: () => void; onDone: () => void; notify: Notify }) {
  const [f, setF] = useState(() => initial ? {
    slug: initial.slug,
    title: initial.title,
    icon: initial.icon || '',
    desc: initial.desc || '',
    genre: initial.genre || 'puzzle',
    mode: initial.mode || 'room',
    min: initial.numbers?.min ?? 2,
    max: initial.numbers?.max ?? 2,
    variants: initial.variants?.length ? JSON.stringify(initial.variants, null, 2) : '',
    boards: initial.boards?.length ? JSON.stringify(initial.boards, null, 2) : '',
  } : emptyGame);
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.type === 'number' ? Number(e.target.value) : e.target.value });

  // 玩法参数：字段清单由服务端下发，前端不自己维护一份
  const [schema, setSchema] = useState<ParamMeta[] | null>(null);
  const [params, setParams] = useState<Record<string, number>>({});
  const slug = (initial?.slug ?? f.slug).trim();

  useEffect(() => {
    if (!slug) { setSchema(null); setParams({}); return; }
    let alive = true;
    api<{ params: ParamMeta[] } | null>(`/params/${encodeURIComponent(slug)}`)
      .then(data => {
        if (!alive) return;
        const list = data?.params || null;
        setSchema(list);
        const next: Record<string, number> = {};
        for (const m of list || []) next[m.key] = m.current;
        setParams(next);
      })
      .catch(() => { if (alive) { setSchema(null); setParams({}); } });
    return () => { alive = false; };
  }, [slug]);

  /** 参数按分组显示，顺序取服务端给的顺序 */
  const paramGroups = useMemo(() => {
    const m = new Map<string, ParamMeta[]>();
    for (const p of schema || []) {
      if (!m.has(p.group)) m.set(p.group, []);
      m.get(p.group)!.push(p);
    }
    return [...m.entries()];
  }, [schema]);

  const setParam = (key: string, value: number) => setParams({ ...params, [key]: value });
  const resetParams = () => {
    const next: Record<string, number> = {};
    for (const m of schema || []) next[m.key] = m.default;
    setParams(next);
  };

  const save = async () => {
    let payload: any;
    try {
      payload = {
        slug: f.slug, title: f.title, icon: f.icon, desc: f.desc, genre: f.genre, mode: f.mode,
        numbers: { min: Number(f.min), max: Number(f.max) },
        variants: f.variants.trim() ? JSON.parse(f.variants) : [],
        boards: f.boards.trim() ? JSON.parse(f.boards) : [],
      };
    } catch {
      notify('variants / boards 不是合法 JSON', 'err');
      return;
    }
    // 有可配置参数的游戏才带 config（没登记的游戏不带，服务端也不认）
    if (schema) payload.config = params;
    try {
      if (initial) await put(`/games/${initial._id}`, payload);
      else await post('/games', payload);
      notify(schema ? '已保存；新参数从下一局开始生效' : '已保存');
      onDone();
    } catch (err: any) {
      notify(err.message, 'err');
    }
  };

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h2>{initial ? `编辑：${initial.title}` : '新建游戏'}</h2>
        <div className="grid2">
          <label>slug<input value={f.slug} disabled={!!initial} onChange={set('slug')} placeholder="如 gomoku" /></label>
          <label>名称<input value={f.title} onChange={set('title')} /></label>
          <label>图标<input value={f.icon} onChange={set('icon')} /></label>
          <label>类型<input value={f.genre} onChange={set('genre')} /></label>
          <label>形态<select value={f.mode} onChange={set('mode')}><option value="room">room（房间制）</option><option value="solo">solo（单人直开）</option></select></label>
          <label>最少人数<input type="number" value={f.min} onChange={set('min')} /></label>
          <label>最多人数<input type="number" value={f.max} onChange={set('max')} /></label>
        </div>
        <label>描述<textarea rows={2} value={f.desc} onChange={set('desc')} /></label>
        <label>variants（JSON，可空）<textarea rows={4} value={f.variants} onChange={set('variants')} /></label>
        <label>boards（JSON，可空）<textarea rows={3} value={f.boards} onChange={set('boards')} /></label>
        <p className="muted small">mode / numbers / variants / boards 由后台权威：种子只在首次初始化时写入，服务重启不会回写。</p>

        {schema && (
          <div className="params-editor">
            <h3>玩法参数</h3>
            <p className="muted small">
              改完只存一份配置，客户端从服务端读取 —— 无需改代码、无需重新构建。
              参数在<b>建局那一刻冻结</b>：新参数从下一局开始生效，进行中的对局保持原参数。
            </p>
            {paramGroups.map(([group, items]) => (
              <div className="params-group" key={group}>
                <h4>{group}</h4>
                <div className="params-grid">
                  {items.map(m => {
                    const v = params[m.key];
                    const bad = v !== undefined && (v < m.min || v > m.max);
                    return (
                      <div className="param-item" key={m.key}>
                        <div className="param-head">
                          <b>{m.label}</b>
                          <span className="unit">{m.unit}</span>
                        </div>
                        <input
                          type="number"
                          step={m.step}
                          min={m.min}
                          max={m.max}
                          className={bad ? 'out-of-range' : ''}
                          value={v ?? m.default}
                          onChange={e => setParam(m.key, Number(e.target.value))}
                        />
                        <div className="param-default">
                          默认 {m.default} · 允许 {m.min} ~ {m.max}
                          {bad ? ' · 超范围，保存时会自动裁剪' : ''}
                        </div>
                        <div className="param-desc">{m.desc}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="params-actions">
              <button onClick={resetParams}>全部恢复默认</button>
            </div>
          </div>
        )}

        <div className="actions">
          <button onClick={onClose}>取消</button>
          <button className="primary" onClick={save}>保存</button>
        </div>
      </div>
    </div>
  );
}

function GamesTab({ games, reload, notify }: { games: Game[]; reload: () => void; notify: Notify }) {
  const [editing, setEditing] = useState<Game | null>(null);
  const [creating, setCreating] = useState(false);

  const toggle = async (g: Game) => {
    try {
      await put(`/games/${g._id}`, { status: g.status === 1 ? 0 : 1 });
      notify(g.status === 1 ? '已下架' : '已上架');
      reload();
    } catch (err: any) { notify(err.message, 'err'); }
  };
  const remove = async (g: Game) => {
    if (!confirm(`删除「${g.title}」？删除后不会自动恢复（种子只在首次初始化时写入）。`)) return;
    try {
      await del(`/games/${g._id}`);
      notify('已删除');
      reload();
    } catch (err: any) { notify(err.message, 'err'); }
  };

  return (
    <div>
      <div className="toolbar">
        <h2>游戏（{games.length}）</h2>
        <button className="primary" onClick={() => setCreating(true)}>新建游戏</button>
      </div>
      <table>
        <thead><tr><th>游戏</th><th>slug</th><th>形态</th><th>人数</th><th>房间</th><th>状态</th><th>逻辑</th><th>参数</th><th>操作</th></tr></thead>
        <tbody>
          {games.map(g => (
            <tr key={g._id}>
              <td>{g.icon} {g.title}</td>
              <td className="mono">{g.slug}</td>
              <td>{g.mode === 'solo' ? '单人' : '房间'}</td>
              <td>{g.numbers?.min}–{g.numbers?.max}</td>
              <td>{g.rooms ?? 0}</td>
              <td>{g.status === 1 ? <span className="tag ok">上架</span> : <span className="tag off">下架</span>}</td>
              <td>{g.code_registered ? <span className="tag ok">已注册</span> : <span className="tag warn">缺逻辑</span>}</td>
              <td>
                {Object.keys(g.default_config || {}).length
                  ? (g.config_overridden ? <span className="tag warn">已自定义</span> : <span className="tag off">默认</span>)
                  : <span className="muted small">—</span>}
              </td>
              <td className="row-actions">
                <button onClick={() => setEditing(g)}>编辑</button>
                <button onClick={() => toggle(g)}>{g.status === 1 ? '下架' : '上架'}</button>
                <button className="danger" onClick={() => remove(g)}>删除</button>
              </td>
            </tr>
          ))}
          {!games.length && <tr><td colSpan={9} className="muted">暂无游戏</td></tr>}
        </tbody>
      </table>
      {(editing || creating) && (
        <GameForm initial={editing || undefined} notify={notify}
          onClose={() => { setEditing(null); setCreating(false); }}
          onDone={() => { setEditing(null); setCreating(false); reload(); }} />
      )}
    </div>
  );
}

// ========== 人机池 ==========

function RobotsTab({ games, gameId, setGameId, notify }: { games: Game[]; gameId: string; setGameId: (v: string) => void; notify: Notify }) {
  const [robots, setRobots] = useState<Robot[]>([]);
  const [nickname, setNickname] = useState('');
  const [level, setLevel] = useState(5);
  const [difficulty, setDifficulty] = useState('normal');

  const load = async () => {
    try {
      setRobots(await api<Robot[]>(`/robots${gameId ? `?game_id=${gameId}` : ''}`));
    } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => { load(); }, [gameId]);

  const create = async () => {
    try {
      await post('/robots', { game_id: gameId, nickname: nickname || '人机', level, difficulty });
      setNickname('');
      notify('已添加人机');
      load();
    } catch (err: any) { notify(err.message, 'err'); }
  };
  const act = async (fn: () => Promise<any>, ok: string) => {
    try { await fn(); notify(ok); load(); } catch (err: any) { notify(err.message, 'err'); }
  };

  return (
    <div>
      <div className="toolbar">
        <h2>人机池（{robots.length}）</h2>
        <select value={gameId} onChange={e => setGameId(e.target.value)}>
          <option value="">全部游戏</option>
          {games.map(g => <option key={g._id} value={g._id}>{g.title}</option>)}
        </select>
      </div>
      <div className="toolbar">
        <input placeholder="人机昵称" value={nickname} onChange={e => setNickname(e.target.value)} style={{ maxWidth: 200 }} />
        <input type="number" value={level} onChange={e => setLevel(Number(e.target.value))} style={{ maxWidth: 90 }} title="等级" />
        <select value={difficulty} onChange={e => setDifficulty(e.target.value)} title="人机难度">
          {DIFFICULTIES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <button className="primary" onClick={create} disabled={!gameId}>添加人机</button>
        {!gameId && <span className="muted small">先选一个游戏</span>}
      </div>
      <table>
        <thead><tr><th>昵称</th><th>游戏</th><th>等级</th><th>难度</th><th>状态</th><th>所在房间</th><th>操作</th></tr></thead>
        <tbody>
          {robots.map(r => (
            <tr key={r._id}>
              <td>{r.nickname}</td>
              <td className="mono">{r.game_id}</td>
              <td>{r.level ?? 1}</td>
              <td>
                <select
                  value={r.difficulty || 'normal'}
                  title={`当前：${difficultyLabel(r.difficulty)}；下一局生效`}
                  onChange={e => act(() => put(`/robots/${r._id}`, { difficulty: e.target.value }), '难度已更新（下一局生效）')}
                >
                  {DIFFICULTIES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                </select>
              </td>
              <td>{STATE_LABEL[r.state || ''] || r.state || '-'}</td>
              <td>{r.room_name || '-'}</td>
              <td className="row-actions">
                <button onClick={() => act(() => post(`/robots/${r._id}/release`), '已放回空闲池')}>释放</button>
                <button className="danger" onClick={() => confirm(`删除人机「${r.nickname}」？`) && act(() => del(`/robots/${r._id}`), '已删除')}>删除</button>
              </td>
            </tr>
          ))}
          {!robots.length && <tr><td colSpan={7} className="muted">暂无人机</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ========== 资源（包 / 资源明细 / 上传 / 玩家授权） ==========
//
// 数据模型：`asset_packs`（包元信息）+ `assets`（一行一条资源）+ `player_assets`（授权）。
// 一行一条资源的好处：加一种资源只是加一行；改一张图不会覆盖同包其他配置；
// 上下架、免授权都是行级字段，能单独控制。

/**
 * 内置分组；`group` 本身是自由字符串，加新类型不用改后端。
 *
 * 分组名由**游戏自己定**：服务端只按名字分组，不解释含义，
 * 所以黑白棋配一个 `board` 分组不会牵扯到贪吃蛇的 `snake` 分组。
 */
const ASSET_GROUPS: { id: string; label: string; kind: 'audio' | 'image' }[] = [
  { id: 'snake', label: '蛇皮肤', kind: 'image' },
  { id: 'food', label: '食物', kind: 'image' },
  { id: 'items', label: '道具', kind: 'image' },
  { id: 'board', label: '棋盘', kind: 'image' },
  { id: 'piece', label: '棋子', kind: 'image' },
  { id: 'sfx', label: '音效', kind: 'audio' },
  { id: 'bgm', label: '背景音乐', kind: 'audio' },
];

type AssetDraft = {
  _id?: string;
  pack: string;
  game: string;
  group: string;
  key: string;
  label: string;
  kind: 'audio' | 'image';
  url: string;
  /** 玩家级可装备外观：勾了才能在游戏设置里装备 */
  equippable: boolean;
  free: boolean;
  status: number;
  order: number;
};

const emptyDraft = (pack: string, game: string, group: string): AssetDraft => ({
  pack, game, group, key: '', label: '', kind: ASSET_GROUPS.find(g => g.id === group)?.kind || 'image',
  url: '', equippable: false, free: true, status: 1, order: 0,
});

function AssetsTab({ games, notify }: { games: Game[]; notify: Notify }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [packId, setPackId] = useState('');
  const [gameId, setGameId] = useState('snake');
  const [group, setGroup] = useState('snake');
  const [rows, setRows] = useState<AssetDraft[]>([]);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  const [packForm, setPackForm] = useState({ id: '', name: '', desc: '', isDefault: false, requirePermission: true });
  const [showPackForm, setShowPackForm] = useState(false);
  // 玩家授权
  const [playerId, setPlayerId] = useState('');
  const [grants, setGrants] = useState<{ asset_id: string; asset?: AssetDraft | null }[]>([]);

  const loadPacks = async () => {
    try {
      const list = await api<Pack[]>('/packs');
      setPacks(list);
      if (!packId && list.length) setPackId(list.find(p => p.isDefault)?._id || list[0]._id);
    } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => { loadPacks(); }, []);

  const loadRows = async () => {
    if (!packId) return;
    try {
      setRows(await api<AssetDraft[]>(`/assets?pack=${encodeURIComponent(packId)}&game=${encodeURIComponent(gameId)}&group=${encodeURIComponent(group)}`));
    } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => { loadRows(); }, [packId, gameId, group]);

  const loadGrants = async (pid: string) => {
    if (!pid) { setGrants([]); return; }
    try { setGrants(await api(`/players/${encodeURIComponent(pid)}/assets`)); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  const saveAsset = async (row: AssetDraft) => {
    try {
      if (row._id) await put(`/assets/${row._id}`, row);
      else await post('/assets', row);
      notify(row._id ? '已保存' : '已新增');
      setDraft(null);
      loadRows();
    } catch (err: any) { notify(err.message, 'err'); }
  };

  const removeAsset = async (row: AssetDraft) => {
    if (!row._id || !confirm(`删除资源「${row.group}.${row.key}」？玩家授权也会一并清掉`)) return;
    try { await del(`/assets/${row._id}`); notify('已删除'); loadRows(); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  /** 文件选择后立刻上传，拿到 URL 回填到草稿（不自动改库） */
  const pickFile = async (file: File | undefined) => {
    if (!file || !draft) return;
    try {
      const data = await upload(`/assets/upload?game=${encodeURIComponent(draft.game || 'common')}&group=${encodeURIComponent(draft.group)}`, file);
      setDraft({ ...draft, url: data.url });
      notify(`已上传 ${(data.size / 1024).toFixed(0)}KB`);
    } catch (err: any) { notify(err.message, 'err'); }
  };

  const savePack = async () => {
    try {
      if (packForm.id) await post('/packs', packForm);
      else notify('请填写包 id（小写字母/数字/中划线）', 'err');
      notify('包已创建');
      setShowPackForm(false);
      setPackForm({ id: '', name: '', desc: '', isDefault: false, requirePermission: true });
      loadPacks();
    } catch (err: any) { notify(err.message, 'err'); }
  };

  const patchPack = async (patch: Partial<Pack>) => {
    if (!packId) return;
    try { await put(`/packs/${packId}`, patch); notify('包已更新'); loadPacks(); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  const removePack = async () => {
    if (!packId || !confirm(`删除资源包「${packId}」？包内全部资源与玩家授权都会被删除，不可恢复`)) return;
    try { await del(`/packs/${packId}`); notify('已删除'); setPackId(''); loadPacks(); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  const currentPack = packs.find(p => p._id === packId);

  return (
    <div>
      <div className="toolbar">
        <h2>资源包</h2>
        <select value={packId} onChange={e => setPackId(e.target.value)}>
          {packs.map(p => <option key={p._id} value={p._id}>{p.name}（{p._id}）{p.isDefault ? ' · 默认' : ''}{p.status === 0 ? ' · 已下架' : ''}</option>)}
        </select>
        <button onClick={() => setShowPackForm(v => !v)}>{showPackForm ? '取消新建' : '新建包'}</button>
        {currentPack && (
          <>
            <button onClick={() => patchPack({ isDefault: true })} disabled={currentPack.isDefault}>设为默认</button>
            <button onClick={() => patchPack({ status: currentPack.status === 0 ? 1 : 0 })}>
              {currentPack.status === 0 ? '上架包' : '下架包'}
            </button>
            <button className="danger" onClick={removePack} disabled={currentPack.isDefault}>删除包</button>
          </>
        )}
      </div>

      {showPackForm && (
        <div className="toolbar">
          <input placeholder="包 id（如 arcade2）" value={packForm.id} onChange={e => setPackForm({ ...packForm, id: e.target.value })} style={{ maxWidth: 160 }} />
          <input placeholder="名称" value={packForm.name} onChange={e => setPackForm({ ...packForm, name: e.target.value })} style={{ maxWidth: 140 }} />
          <input placeholder="描述" value={packForm.desc} onChange={e => setPackForm({ ...packForm, desc: e.target.value })} />
          <label className="muted small"><input type="checkbox" checked={packForm.isDefault} onChange={e => setPackForm({ ...packForm, isDefault: e.target.checked })} /> 默认包</label>
          <button className="primary" onClick={savePack}>创建</button>
        </div>
      )}

      <p className="muted small">
        资源按「包 × 游戏 × 分组」存成一行，<b>不同游戏的资源互不共用</b>（棋类不会被迫用贪吃蛇的音效）。
        分组可自由扩展，客户端不认识的分组会被忽略。文件可直接上传，落在
        <span className="mono"> server/public/uploads/</span> 下。
      </p>

      <div className="toolbar">
        <select value={gameId} onChange={e => setGameId(e.target.value)}>
          <option value="">通用（所有游戏）</option>
          {games.map(g => <option key={g._id} value={g.slug}>{g.title}（{g.slug}）</option>)}
        </select>
        <select value={group} onChange={e => setGroup(e.target.value)}>
          {ASSET_GROUPS.map(g => <option key={g.id} value={g.id}>{g.label}（{g.id}）</option>)}
        </select>
        <button onClick={() => setDraft(emptyDraft(packId, gameId, group))} disabled={!packId}>添加资源</button>
      </div>

      <table>
        <thead><tr><th>key</th><th>展示名</th><th>类型</th><th>地址</th><th>可装备</th><th>免授权</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>
          {rows.map(row => (
            <tr key={row._id}>
              <td className="mono">{row.key}</td>
              <td>{row.label}</td>
              <td>{row.kind === 'audio' ? '音频' : '图片'}</td>
              <td className="mono small">{row.url}</td>
              <td>{row.equippable ? '玩家级' : '主题'}</td>
              <td>{row.free ? '是' : '需授予'}</td>
              <td>{row.status === 0 ? '下架' : '上架'}</td>
              <td className="row-actions">
                <button onClick={() => setDraft({ ...row })}>编辑</button>
                <button className="danger" onClick={() => removeAsset(row)}>删除</button>
              </td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={8} className="muted">该包在该游戏/分组下暂无资源（客户端会回退矢量或静音）</td></tr>}
        </tbody>
      </table>

      {draft && (
        <div className="assets-editor">
          <h3>{draft._id ? '编辑资源' : '新增资源'}</h3>
          <div className="toolbar">
            <input placeholder="key（如 small / magnet / move）" value={draft.key} onChange={e => setDraft({ ...draft, key: e.target.value })} style={{ maxWidth: 200 }} />
            <input placeholder="展示名" value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })} style={{ maxWidth: 160 }} />
            <select value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as 'audio' | 'image' })}>
              <option value="image">图片</option>
              <option value="audio">音频</option>
            </select>
            <label className="muted small" title="勾了之后玩家能在游戏设置里装备它（存 players.skin）">
              <input type="checkbox" checked={draft.equippable} onChange={e => setDraft({ ...draft, equippable: e.target.checked })} /> 玩家级可装备
            </label>
            <label className="muted small"><input type="checkbox" checked={draft.free} onChange={e => setDraft({ ...draft, free: e.target.checked })} /> 免授权</label>
            <label className="muted small"><input type="checkbox" checked={draft.status !== 0} onChange={e => setDraft({ ...draft, status: e.target.checked ? 1 : 0 })} /> 上架</label>
          </div>
          <div className="toolbar">
            <input placeholder="资源地址，或直接选文件上传" value={draft.url} onChange={e => setDraft({ ...draft, url: e.target.value })} />
            <input type="file" onChange={e => pickFile(e.target.files?.[0])} />
            <button className="primary" onClick={() => saveAsset(draft)}>保存</button>
            <button onClick={() => setDraft(null)}>取消</button>
          </div>
          <p className="muted small">分组：{draft.group} · 游戏：{draft.game || '通用'} · 包：{draft.pack}</p>
        </div>
      )}

      <div className="assets-group">
        <h3>玩家授权</h3>
        <p className="muted small">
          资源标了「需授予」时，玩家要在 <span className="mono">player_assets</span> 里有记录才能装备。
          免授权的资源不用管这里。
        </p>
        <div className="toolbar">
          <input placeholder="玩家 id 或昵称" value={playerId} onChange={e => setPlayerId(e.target.value)} style={{ maxWidth: 260 }} />
          <button onClick={() => loadGrants(playerId.trim())}>查授权</button>
          <input placeholder="要授予的 asset_id" id="grant-asset" style={{ maxWidth: 240 }} />
          <button className="primary" onClick={async () => {
            const el = document.getElementById('grant-asset') as HTMLInputElement | null;
            const assetId = el?.value?.trim();
            if (!playerId.trim() || !assetId) return notify('填玩家 id 和 asset_id', 'err');
            try { await post(`/players/${encodeURIComponent(playerId.trim())}/assets`, { asset_id: assetId }); notify('已授予'); loadGrants(playerId.trim()); }
            catch (err: any) { notify(err.message, 'err'); }
          }}>授予</button>
        </div>
        <table>
          <thead><tr><th>asset_id</th><th>说明</th><th>操作</th></tr></thead>
          <tbody>
            {grants.map(g => (
              <tr key={g.asset_id}>
                <td className="mono">{g.asset_id}</td>
                <td>{g.asset ? `${g.asset.game || '通用'} / ${g.asset.group}.${g.asset.key}` : '（资源已删除）'}</td>
                <td><button className="danger" onClick={async () => {
                  try { await del(`/players/${encodeURIComponent(playerId.trim())}/assets/${encodeURIComponent(g.asset_id)}`); notify('已撤销'); loadGrants(playerId.trim()); }
                  catch (err: any) { notify(err.message, 'err'); }
                }}>撤销</button></td>
              </tr>
            ))}
            {!grants.length && <tr><td colSpan={3} className="muted">没有额外授权</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ========== 房间 ==========


function RoomsTab({ games, notify }: { games: Game[]; notify: Notify }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [gameId, setGameId] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState('');
  const gameName = useMemo(() => new Map(games.map(g => [g._id, g.title])), [games]);

  const load = async () => {
    const qs = new URLSearchParams();
    if (gameId) qs.set('game_id', gameId);
    if (status) qs.set('status', status);
    try {
      setRooms(await api<Room[]>(`/rooms?${qs}`));
    } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => { load(); }, [gameId, status]);

  const act = async (fn: () => Promise<any>, ok: string) => {
    try { await fn(); notify(ok); load(); } catch (err: any) { notify(err.message, 'err'); }
  };

  return (
    <div>
      <div className="toolbar">
        <h2>房间（{rooms.length}）</h2>
        <select value={gameId} onChange={e => setGameId(e.target.value)}>
          <option value="">全部游戏</option>
          {games.map(g => <option key={g._id} value={g._id}>{g.title}</option>)}
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">全部状态</option>
          {Object.entries(ROOM_LABEL).filter(([k]) => k !== 'deleted').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button onClick={load}>刷新</button>
      </div>
      <table>
        <thead><tr><th>房间</th><th>游戏</th><th>状态</th><th>人数</th><th>人机</th><th>操作</th></tr></thead>
        <tbody>
          {rooms.map(r => {
            const bots = r.members.filter(m => m.player_type === 'robot').length;
            return (
              <Fragment key={r._id}>
                <tr>
                  <td>
                    <button className="link" onClick={() => setOpen(open === r._id ? '' : r._id)}>{open === r._id ? '▾' : '▸'}</button>
                    {r.name} {r.official && <span className="tag">官方</span>}
                    <div className="mono small muted">{r._id}</div>
                  </td>
                  <td>{gameName.get(r.game_id) || r.game_id}</td>
                  <td>{ROOM_LABEL[r.status] || r.status}</td>
                  <td>{r.members.length}/{r.numbers?.max ?? '-'}</td>
                  <td>{bots}</td>
                  <td className="row-actions">
                    <button onClick={() => act(() => post(`/rooms/${r._id}/robots`), '已加一个人机')}>加人机</button>
                    <button onClick={() => act(() => post(`/rooms/${r._id}/heal`), '已自愈')}>自愈</button>
                    <button className="danger" disabled={r.official}
                      onClick={() => confirm(`解散「${r.name}」？`) && act(() => del(`/rooms/${r._id}`), '已解散')}>解散</button>
                  </td>
                </tr>
                {open === r._id && (
                  <tr>
                    <td colSpan={6}>
                      <table className="inner">
                        <thead><tr><th>成员</th><th>类型</th><th>队伍</th><th>状态</th><th>操作</th></tr></thead>
                        <tbody>
                          {r.members.map(m => (
                            <tr key={m._id}>
                              <td>{m.nickname}{m.missing && <span className="tag warn">记录丢失</span>}{r.owner_id === m._id && <span className="tag ok">房主</span>}</td>
                              <td>{m.player_type === 'robot' ? '人机' : '玩家'}{m.member_type === 'viewer' ? ' · 观战' : ''}</td>
                              <td>{m.team || '-'}</td>
                              <td>{STATE_LABEL[m.state || ''] || m.state || '-'}</td>
                              <td className="row-actions">
                                <button className="danger"
                                  onClick={() => confirm(`把「${m.nickname}」移出房间？`) && act(() => del(`/rooms/${r._id}/players/${m._id}`), '已移出')}>移出</button>
                              </td>
                            </tr>
                          ))}
                          {!r.members.length && <tr><td colSpan={5} className="muted">房间是空的</td></tr>}
                        </tbody>
                      </table>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {!rooms.length && <tr><td colSpan={6} className="muted">暂无房间</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ========== 概览 ==========

function Overview({ data }: { data: any }) {
  const cards: [string, any][] = [
    ['游戏', data.games],
    ['房间', Object.values(data.rooms || {}).reduce((a: any, b: any) => a + b, 0)],
    ['对局中', data.playing_matches],
    ['在线玩家', data.online_players],
    ['人机', Object.values(data.robots || {}).reduce((a: any, b: any) => a + b, 0)],
  ];
  return (
    <div>
      <h2>概览</h2>
      <div className="cards">
        {cards.map(([label, value]) => (
          <div className="card" key={label}><span className="muted">{label}</span><strong>{value}</strong></div>
        ))}
      </div>
      <div className="panel">
        <h3>房间状态</h3>
        {Object.entries(data.rooms || {}).map(([k, v]) => <div key={k}>{ROOM_LABEL[k] || k}：{v as number}</div>)}
      </div>
      <div className="panel">
        <h3>人机状态</h3>
        {Object.entries(data.robots || {}).map(([k, v]) => <div key={k}>{STATE_LABEL[k] || k}：{v as number}</div>)}
      </div>
      {!data.admin_pass_configured && <p className="err">服务端未配置 admin_pass，管理端不可用</p>}
    </div>
  );
}

// ========== App ==========

function App() {
  const [logged, setLogged] = useState(Boolean(getToken()));
  // 支持 /admin/?tab=rooms 直接落到某个 Tab（运营群里贴链接用）
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get('tab') as Tab) || 'overview');
  const [games, setGames] = useState<Game[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [robotGame, setRobotGame] = useState('');
  const [toasts, setToasts] = useState<{ id: number; text: string; kind: string }[]>([]);

  const notify: Notify = (text, kind = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t, { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3200);
  };

  const loadGames = async () => {
    try { setGames(await api<Game[]>('/games')); } catch (err: any) { notify(err.message, 'err'); }
  };
  const loadOverview = async () => {
    try { setOverview(await api('/overview')); } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => {
    if (!logged) return;
    loadGames();
    loadOverview();
  }, [logged]);

  if (!logged) return <Login onDone={() => setLogged(true)} />;

  const tabs: [Tab, string][] = [['overview', '概览'], ['games', '游戏'], ['robots', '人机'], ['assets', '资源'], ['rooms', '房间']];

  return (
    <div className="app">
      <header>
        <strong>🎮 后台管理</strong>
        <nav>
          {tabs.map(([k, label]) => (
            <button key={k} className={tab === k ? 'tab active' : 'tab'} onClick={() => {
              setTab(k);
              history.replaceState(null, '', `${location.pathname}?tab=${k}`);
              if (k === 'overview') loadOverview();
            }}>{label}</button>
          ))}
        </nav>
        <button className="link" onClick={() => { setToken(''); location.reload(); }}>退出</button>
      </header>
      <main>
        {tab === 'overview' && (overview ? <Overview data={overview} /> : <p className="muted">加载中…</p>)}
        {tab === 'games' && <GamesTab games={games} reload={() => { loadGames(); loadOverview(); }} notify={notify} />}
        {tab === 'robots' && <RobotsTab games={games} gameId={robotGame} setGameId={setRobotGame} notify={notify} />}
        {tab === 'assets' && <AssetsTab games={games} notify={notify} />}
        {tab === 'rooms' && <RoomsTab games={games} notify={notify} />}
      </main>
      <div className="toasts">
        {toasts.map(t => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
