const BASE = '/api/admin';

export const getToken = () => localStorage.getItem('admin_token') || '';
export const setToken = (t: string) => t ? localStorage.setItem('admin_token', t) : localStorage.removeItem('admin_token');

export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setToken('');
    location.reload();
    throw new Error('登录已过期');
  }
  if (body.code !== 0) throw new Error(body.message || '请求失败');
  return body.data as T;
}

export const post = (path: string, data?: unknown) => api(path, { method: 'POST', body: JSON.stringify(data || {}) });
export const put = (path: string, data?: unknown) => api(path, { method: 'PUT', body: JSON.stringify(data || {}) });
export const del = (path: string) => api(path, { method: 'DELETE' });

/**
 * 上传资源文件：请求体是原始二进制（不是 multipart），文件名走 query。
 * 与后端 `POST /api/admin/assets/upload` 对应，服务端按扩展名白名单落盘。
 */
export async function upload(path: string, file: File) {
  const token = getToken();
  const res = await fetch(`${BASE}${path}?name=${encodeURIComponent(file.name)}`, {
    method: 'POST',
    body: file,
    headers: {
      'Content-Type': 'application/octet-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    setToken('');
    location.reload();
    throw new Error('登录已过期');
  }
  if (body.code !== 0) throw new Error(body.message || '上传失败');
  return body.data as { url: string; size: number; name: string };
}
