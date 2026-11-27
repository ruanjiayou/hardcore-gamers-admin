import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, getToken, setToken } from './api';
import Login from './components/Login';
import GamesTab from './components/GamesTab';
import RobotsTab from './components/RobotsTab';
import AssetsTab from './components/AssetsTab';
import RoomsTab from './components/RoomsTab';
import Overview from './components/Overview';
import type { Game, Notify, Tab } from './types';
import './styles.css';

/** 后台外壳：登录态、Tab 切换与提示条；各页面实现见 components/。 */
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logged]);

  if (!logged) return <Login onDone={() => setLogged(true)} />;

  const tabs: [Tab, string][] = [
    ['overview', '概览'], ['games', '游戏'], ['robots', '人机'], ['assets', '资源'], ['rooms', '房间'],
  ];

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
