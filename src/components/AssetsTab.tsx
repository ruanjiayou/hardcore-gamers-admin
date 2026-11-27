import { useEffect, useState } from 'react';
import { api, del, post, put, upload } from '../api';
import { ASSET_GROUPS, type AssetDraft, type Game, type Notify } from '../types';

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

export default function AssetsTab({ games, notify }: { games: Game[]; notify: Notify }) {
  // ADMIN-013：按游戏分选项卡，不再显示「通用（所有游戏）」与资源包选择器
  const [gameId, setGameId] = useState('snake');
  const [group, setGroup] = useState('snake');
  const [rows, setRows] = useState<AssetDraft[]>([]);
  const [draft, setDraft] = useState<AssetDraft | null>(null);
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

  const pickFile = async (file: File | undefined) => {
    if (!file || !draft) return;
    try {
      const data = await upload(`/assets/upload?game=${encodeURIComponent(draft.game)}&group=${encodeURIComponent(draft.group)}`, file);
      setDraft({ ...draft, url: data.url });
      notify(`已上传 ${(data.size / 1024).toFixed(0)}KB`);
    } catch (err: any) { notify(err.message, 'err'); }
  };

  const filtered = rows.filter(r => r.group === group);
  const currentGame = games.find(g => g.slug === gameId);

  return (
    <div>
      <div className="game-tabs">
        {games.map(g => (
          <button key={g._id} className={g.slug === gameId ? 'tab active' : 'tab'}
            onClick={() => { setGameId(g.slug); setDraft(null); }}>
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
        }}>
          {groups.map(([id, meta]) => <option key={id} value={id}>{meta.label}（{id}）</option>)}
        </select>
        <button onClick={() => setDraft(emptyDraft(gameId, group))}>添加资源</button>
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
                <button onClick={() => setDraft({ ...row })}>编辑</button>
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
            <input placeholder="展示名" value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })} style={{ maxWidth: 160 }} />
            <label className="muted small"><input type="checkbox" checked={draft.equippable}
              onChange={e => setDraft({ ...draft, equippable: e.target.checked })} /> 玩家级可装备</label>
            <label className="muted small"><input type="checkbox" checked={draft.free}
              onChange={e => setDraft({ ...draft, free: e.target.checked })} /> 免授权</label>
            <label className="muted small"><input type="checkbox" checked={draft.status !== 0}
              onChange={e => setDraft({ ...draft, status: e.target.checked ? 1 : 0 })} /> 上架</label>
          </div>
          <div className="toolbar">
            <input placeholder="资源地址（身体图 / 音频），也可直接选文件上传" value={draft.url}
              onChange={e => setDraft({ ...draft, url: e.target.value })} />
            <input type="file" onChange={e => pickFile(e.target.files?.[0])} />
          </div>
          {draft.group === 'snake' && (
            <div className="toolbar">
              <input placeholder="蛇头图 URL（对局里头/身分开渲染，展示只用身体图）"
                value={String(draft.meta?.head || '')}
                onChange={e => setDraft({ ...draft, meta: { ...(draft.meta || {}), head: e.target.value } })} />
            </div>
          )}
          <div className="toolbar">
            <button className="primary" onClick={() => saveAsset(draft)}>保存</button>
            <button onClick={() => setDraft(null)}>取消</button>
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
