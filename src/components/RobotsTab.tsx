import { useEffect, useState } from 'react';
import { api, del, post, put } from '../api';
import type { Game, Notify, Robot } from '../types';
import { DIFFICULTIES, STATE_LABEL, difficultyLabel } from '../types';
export default function RobotsTab({ games, gameId, setGameId, notify }: { games: Game[]; gameId: string; setGameId: (v: string) => void; notify: Notify }) {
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
