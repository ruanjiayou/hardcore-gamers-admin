import { useEffect, useState } from 'react';
import { api, del, post, put, upload } from '../api';
import { ASSET_GROUPS, SKIN_SLOTS, SKIN_TYPES, type AssetDraft, type Game, type Notify } from '../types';

const groups = Object.entries(ASSET_GROUPS);

const emptyDraft = (game: string, group: string): AssetDraft => ({
  game, group,
  key: ASSET_GROUPS[group]?.keys[0] || '',
  label: '',
  kind: ASSET_GROUPS[group]?.kind || 'image',
  url: '', equippable: ASSET_GROUPS[group]?.equippable ?? false,
  free: true, status: 1, order: 0,
});

/** key 下拉：编辑历史行时把原 key 临时加进去，避免旧数据无法保存 */
function keyOptions(group: string, current: string): string[] {
  const base = ASSET_GROUPS[group]?.keys || [];
  return current && !base.includes(current) ? [...base, current] : base;
}

/** 当前草稿的皮肤类型：没选就按已填的槽位推断（与后端 normalizeSkinMeta 同一套规则） */
function skinTypeOf(draft: AssetDraft): string {
  const meta = draft.meta || {};
  const declared = String(meta.skin_type || '');
  if (SKIN_TYPES.some(t => t.value === declared)) return declared;
  const alt = String(meta.body_alt || '');
  const head = String(meta.head || '');
  const tail = String(meta.tail || '');
  if (alt) return head && tail ? 'head_alt_body_tail' : 'alt_body';
  if (head) return tail ? 'head_body_tail' : 'head_body';
  return 'single';
}

/** 槽位当前值：body 就是资源地址，其它在 meta 里 */
function slotValue(draft: AssetDraft, field: string): string {
  if (field === 'body') return String(draft.meta?.body || draft.url || '');
  return String(draft.meta?.[field] || '');
}

/**
 * 保存前清 meta（GM-snake-39）：
 * - 删掉 `meta.body` —— 身体图就是 `url`，留两份迟早不一致（改了 url 却没生效）
 * - 空槽位删掉，别在库里留 `head: ""` 这种半截数据
 */
function cleanMeta(row: AssetDraft): Record<string, unknown> {
  const meta: Record<string, unknown> = { ...(row.meta || {}) };
  if (row.group === 'snake') {
    delete meta.body;
    for (const key of ['head', 'body_alt', 'tail']) if (!String(meta[key] || '')) delete meta[key];
  }
  return meta;
}

export default function AssetsTab({ games, notify }: { games: Game[]; notify: Notify }) {
  // ADMIN-013：按游戏分选项卡，不再显示「通用（所有游戏）」与资源包选择器
  const [gameId, setGameId] = useState('snake');
  const [group, setGroup] = useState('snake');
  const [rows, setRows] = useState<AssetDraft[]>([]);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
  /** 自定义 key：新皮肤不在预设列表里时用它 */
  const [newKey, setNewKey] = useState('');
  // 玩家授权
  const [playerId, setPlayerId] = useState('');
  const [grants, setGrants] = useState<{ asset_id: string; asset?: AssetDraft | null }[]>([]);

  const loadRows = async () => {
    if (!gameId) return;
    try {
      setRows(await api<AssetDraft[]>(`/assets?game=${encodeURIComponent(gameId)}`));
    } catch (err: any) { notify(err.message, 'err'); }
  };
  useEffect(() => { loadRows(); }, [gameId]);

  const loadGrants = async (pid: string) => {
    if (!pid) { setGrants([]); return; }
    try { setGrants(await api(`/players/${encodeURIComponent(pid)}/assets`)); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  const saveAsset = async (row: AssetDraft) => {
    try {
      const payload = { ...row, key: newKey.trim() || row.key, meta: cleanMeta(row) };
      if (row._id) await put(`/assets/${row._id}`, payload);
      else await post('/assets', payload);
      notify(row._id ? '已保存' : '已新增');
      setDraft(null);
      setNewKey('');
      loadRows();
    } catch (err: any) { notify(err.message, 'err'); }
  };

  const removeAsset = async (row: AssetDraft) => {
    if (!row._id || !confirm(`删除资源「${row.group}.${row.key}」？玩家授权也会一并清掉`)) return;
    try { await del(`/assets/${row._id}`); notify('已删除'); loadRows(); }
    catch (err: any) { notify(err.message, 'err'); }
  };

  /** 写某个槽位：body 同时写 url（列表缩略图与回退都用它） */
  const setSlot = (field: string, value: string) => {
    if (!draft) return;
    // 非皮肤资源只有一个地址字段
    if (field === 'url') { setDraft({ ...draft, url: value }); return; }
    if (field === 'body') {
      const meta = { ...(draft.meta || {}) };
      delete meta.body;
      setDraft({ ...draft, url: value, meta });
      return;
    }
    setDraft({ ...draft, meta: { ...(draft.meta || {}), [field]: value } });
  };

  /** 通用上传：一个槽位一次（服务端 upload 接口收单文件，按 group 落盘） */
  const uploadSlot = async (field: string, file: File | undefined) => {
    if (!file || !draft) return;
    try {
      const data = await upload(`/assets/upload?game=${encodeURIComponent(draft.game)}&group=${encodeURIComponent(draft.group)}`, file);
      setSlot(field, data.url);
      notify(`已上传 ${(data.size / 1024).toFixed(0)}KB`);
    } catch (err: any) { notify(err.message, 'err'); }
  };

  /** 切换类型：把该类型用不到的槽位清空，避免 meta 里留脏 url */
  const changeSkinType = (value: string) => {
    if (!draft) return;
    const need = new Set(SKIN_TYPES.find(t => t.value === value)?.slots || ['body']);
    const meta: Record<string, unknown> = { ...(draft.meta || {}), skin_type: value };
    for (const key of ['head', 'body_alt', 'tail']) if (!need.has(key)) meta[key] = '';
    setDraft({ ...draft, meta });
  };

  const filtered = rows.filter(r => r.group === group);
  const currentGame = games.find(g => g.slug === gameId);
  const skinType = draft ? skinTypeOf(draft) : 'single';
  const skinTypeMeta = SKIN_TYPES.find(t => t.value === skinType) || SKIN_TYPES[0];

  return (
    <div>
      <div className="game-tabs">
        {games.map(g => (
          <button key={g._id} className={g.slug === gameId ? 'tab active' : 'tab'}
            onClick={() => { setGameId(g.slug); setDraft(null); setNewKey(''); }}>
            {g.title || g.slug}
          </button>
        ))}
      </div>

      <p className="muted small">
        当前游戏：{currentGame?.title || gameId}（{gameId}）。资源按游戏隔离，
        不同游戏的皮肤/音效互不影响；包只作后台存储分组，新建资源由服务端写默认包。
      </p>

      <div className="toolbar">
        <select value={group} onChange={e => {
          setGroup(e.target.value);
          setDraft(emptyDraft(gameId, e.target.value));
          setNewKey('');
        }}>
          {groups.map(([id, meta]) => <option key={id} value={id}>{meta.label}（{id}）</option>)}
        </select>
        <button onClick={() => { setDraft(emptyDraft(gameId, group)); setNewKey(''); }}>添加资源</button>
      </div>

      <table>
        <thead><tr><th>key</th><th>展示名</th><th>类型</th><th>地址</th><th>可装备</th><th>免授权</th><th>状态</th><th>操作</th></tr></thead>
        <tbody>
          {filtered.map(row => (
            <tr key={row._id}>
              <td className="mono">{row.key}</td>
              <td>{row.label}</td>
              <td>{row.kind === 'audio' ? '音频' : '图片'}</td>
              <td className="mono small">{row.url}</td>
              <td>{row.equippable ? '玩家级' : '主题'}</td>
              <td>{row.free ? '是' : '需授予'}</td>
              <td>{row.status === 0 ? '下架' : '上架'}</td>
              <td className="row-actions">
                <button onClick={() => { setDraft({ ...row }); setNewKey(''); }}>编辑</button>
                <button className="danger" onClick={() => removeAsset(row)}>删除</button>
              </td>
            </tr>
          ))}
          {!filtered.length && <tr><td colSpan={8} className="muted">该游戏/类型下暂无资源（客户端会回退矢量或静音）</td></tr>}
        </tbody>
      </table>

      {draft && (
        <div className="assets-editor">
          <h3>{draft._id ? '编辑资源' : '新增资源'}</h3>
          <div className="toolbar">
            <select value={draft.key} onChange={e => setDraft({ ...draft, key: e.target.value })}>
              {keyOptions(draft.group, draft.key).map(key => <option key={key} value={key}>{key}</option>)}
            </select>
            <input placeholder="或直接填新 key" value={newKey}
              onChange={e => setNewKey(e.target.value)} style={{ maxWidth: 140 }} />
            <input placeholder="展示名" value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })} style={{ maxWidth: 160 }} />
            <label className="muted small"><input type="checkbox" checked={draft.equippable}
              onChange={e => setDraft({ ...draft, equippable: e.target.checked })} /> 玩家级可装备</label>
            <label className="muted small"><input type="checkbox" checked={draft.free}
              onChange={e => setDraft({ ...draft, free: e.target.checked })} /> 免授权</label>
            <label className="muted small"><input type="checkbox" checked={draft.status !== 0}
              onChange={e => setDraft({ ...draft, status: e.target.checked ? 1 : 0 })} /> 上架</label>
          </div>

          {draft.group === 'snake' ? (
            <>
              {/* GM-snake-39：类型决定要传几张图，槽位跟着类型变 */}
              <div className="toolbar">
                <span className="muted small" style={{ minWidth: 64 }}>皮肤类型</span>
                <select value={skinType} onChange={e => changeSkinType(e.target.value)}>
                  {SKIN_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <span className="muted small">{skinTypeMeta.hint}</span>
              </div>
              {skinTypeMeta.slots.map(field => {
                const value = slotValue(draft, field);
                return (
                  <div className="toolbar" key={field}>
                    <span className="muted small" style={{ minWidth: 110 }}>{SKIN_SLOTS[field] || field}</span>
                    <input placeholder="图片 URL" value={value}
                      onChange={e => setSlot(field, e.target.value)} style={{ minWidth: 280 }} />
                    <input type="file" accept="image/*" onChange={e => uploadSlot(field, e.target.files?.[0])} />
                    {value ? (
                      <img src={value} alt="" style={{ width: 40, height: 40, objectFit: 'contain', borderRadius: 6, background: '#f5f5f8' }} />
                    ) : null}
                  </div>
                );
              })}
              <p className="muted small">
                部件图统一约定「<b>图像上方朝蛇头前进方向</b>」，对局内会自动旋转对齐；
                身体图（单图 / 头身系）是<b>可平铺纹理</b>，交替类的两张建议同尺寸。
              </p>
            </>
          ) : (
            <div className="toolbar">
              <input placeholder="资源地址（图片 / 音频），也可直接选文件上传" value={draft.url}
                onChange={e => setDraft({ ...draft, url: e.target.value })} />
              <input type="file" onChange={e => uploadSlot('url', e.target.files?.[0])} />
            </div>
          )}

          <div className="toolbar">
            <button className="primary" onClick={() => saveAsset(draft)}>保存</button>
            <button onClick={() => { setDraft(null); setNewKey(''); }}>取消</button>
          </div>
          <p className="muted small">类型：{ASSET_GROUPS[draft.group]?.label || draft.group} · 游戏：{draft.game}</p>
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
