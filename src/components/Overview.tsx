import { ROOM_LABEL, STATE_LABEL } from '../types';
export default function Overview({ data }: { data: any }) {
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
