import { Fragment, useEffect, useMemo, useState } from 'react';
import { api, del, post } from '../api';
import type { Game, Notify, Room } from '../types';
import { ROOM_LABEL, STATE_LABEL } from '../types';
export default function RoomsTab({ games, notify }: { games: Game[]; notify: Notify }) {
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
