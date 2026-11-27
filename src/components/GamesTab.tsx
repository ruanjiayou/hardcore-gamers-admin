import { useEffect, useMemo, useState } from 'react';
import { api, del, post, put } from '../api';
import type { Game, Notify, ParamMeta } from '../types';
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
  const paramGroups = useMemo<Array<[string, ParamMeta[]]>>(() => {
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

export default function GamesTab({ games, reload, notify }: { games: Game[]; reload: () => void; notify: Notify }) {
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
