import { useState } from 'react';
import { post, setToken } from '../api';
export default function Login({ onDone }: { onDone: () => void }) {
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
