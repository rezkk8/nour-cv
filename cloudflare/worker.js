const SESSION_COOKIE = 'portfolio_admin';
const SESSION_TTL = 8 * 60 * 60;

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers });
}

function cookie(request, name) {
  for (const item of (request.headers.get('Cookie') || '').split(';')) {
    const index = item.indexOf('=');
    if (index >= 0 && item.slice(0, index).trim() === name) return decodeURIComponent(item.slice(index + 1).trim());
  }
  return '';
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

function safeUrl(value) {
  try { return ['https:', 'http:'].includes(new URL(value).protocol); } catch { return false; }
}

function normalizeProject(input, id) {
  if (!input || typeof input !== 'object') return { error: 'Project details are required.' };
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  const description = typeof input.description === 'string' ? input.description.trim().slice(0, 2000) : '';
  const role = typeof input.role === 'string' ? input.role.trim().slice(0, 120) : 'Project';
  const image = typeof input.image === 'string' ? input.image.trim().slice(0, 500) : '';
  const technologies = Array.isArray(input.technologies) ? input.technologies.filter(x => typeof x === 'string').map(x => x.trim().slice(0, 48)).filter(Boolean).slice(0, 16) : [];
  const links = Array.isArray(input.links) ? input.links.filter(x => x && typeof x.label === 'string' && typeof x.url === 'string').map(x => ({ label: x.label.trim().slice(0, 60), url: x.url.trim().slice(0, 600) })).filter(x => x.label && safeUrl(x.url)).slice(0, 12) : [];
  if (!title || !description) return { error: 'Add a project title and description.' };
  if (Array.isArray(input.links) && input.links.some(x => x?.url && !safeUrl(x.url))) return { error: 'Project links must use http:// or https://.' };
  if (image && !safeUrl(image) && !/^\/?images\/[A-Za-z0-9._/-]+$/.test(image)) return { error: 'Use an image URL or a path inside frontend/images.' };
  const now = new Date().toISOString();
  return { project: { id: id || crypto.randomUUID(), title, role: role || 'Project', description, image, technologies, links, createdAt: input.createdAt || now, updatedAt: now } };
}

function rowToProject(row) {
  return { id: row.id, title: row.title, role: row.role, description: row.description, image: row.image, technologies: JSON.parse(row.technologies_json), links: JSON.parse(row.links_json), createdAt: row.created_at, updatedAt: row.updated_at };
}

async function allProjects(db) {
  const rows = await db.prepare('SELECT * FROM projects ORDER BY created_at ASC').all();
  return (rows.results || []).map(rowToProject);
}

async function allMessages(db) {
  const rows = await db.prepare('SELECT id,name,email,message,created_at FROM contact_messages ORDER BY created_at DESC LIMIT 200').all();
  return rows.results || [];
}

async function saveProject(db, project) {
  await db.prepare(`INSERT INTO projects (id,title,role,description,image,technologies_json,links_json,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title,role=excluded.role,description=excluded.description,image=excluded.image,technologies_json=excluded.technologies_json,links_json=excluded.links_json,updated_at=excluded.updated_at`)
    .bind(project.id, project.title, project.role, project.description, project.image, JSON.stringify(project.technologies), JSON.stringify(project.links), project.createdAt, project.updatedAt).run();
}

async function requireAdmin(request, env) {
  const token = cookie(request, SESSION_COOKIE);
  if (!token) return false;
  const record = await env.DB.prepare('SELECT expires_at FROM admin_sessions WHERE token_hash=?').bind(await sha256(token)).first();
  if (!record || record.expires_at <= Math.floor(Date.now() / 1000)) {
    if (record) await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await sha256(token)).run();
    return false;
  }
  return true;
}

async function isRateLimited(request, env, bucketName, limit, windowSeconds) {
  const source = request.headers.get('CF-Connecting-IP') || 'unknown';
  const bucket = `${bucketName}:${await sha256(source)}`;
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare('DELETE FROM request_limits WHERE created_at<?').bind(now - windowSeconds).run();
  const count = await env.DB.prepare('SELECT COUNT(*) AS count FROM request_limits WHERE bucket=? AND created_at>?').bind(bucket, now - windowSeconds).first();
  await env.DB.prepare('INSERT INTO request_limits (bucket,created_at) VALUES (?,?)').bind(bucket, now).run();
  return count.count >= limit;
}

async function api(request, env, url) {
  const { pathname } = url;
  if (pathname === '/api/projects' && request.method === 'GET') return json(await allProjects(env.DB));

  if (pathname === '/api/contact' && request.method === 'POST') {
    if (await isRateLimited(request, env, 'contact', 5, 600)) return json({ error: 'Too many messages. Please try again later.' }, 429);
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Invalid message.' }, 400); }
    const { name = '', email = '', message = '' } = body || {};
    if (typeof name !== 'string' || typeof email !== 'string' || typeof message !== 'string' || name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.trim().length < 5) return json({ error: 'Please fill in a valid name, email and message.' }, 400);
    await env.DB.prepare('INSERT INTO contact_messages (id,name,email,message,created_at) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(), name.trim().slice(0, 120), email.trim().slice(0, 254), message.trim().slice(0, 5000), new Date().toISOString()).run();
    return json({ ok: true });
  }

  if (pathname === '/api/admin/session' && request.method === 'GET') return (await requireAdmin(request, env)) ? json({ authenticated: true }) : json({ authenticated: false }, 401);

  if (pathname === '/api/admin/login' && request.method === 'POST') {
    if (await isRateLimited(request, env, 'login', 5, 900)) return json({ error: 'Too many attempts. Try again in 15 minutes.' }, 429);
    let body;
    try { body = await request.json(); } catch { return json({ error: 'Enter your admin password.' }, 400); }
    if (!env.ADMIN_PASSWORD) return json({ error: 'Admin is not configured.' }, 503);
    if (typeof body?.password !== 'string' || body.password.length > 300) return json({ error: 'Enter your admin password.' }, 400);
    const [provided, expected] = await Promise.all([sha256(body.password), sha256(env.ADMIN_PASSWORD)]);
    if (provided !== expected) return json({ error: 'Incorrect password.' }, 401);
    const token = [...crypto.getRandomValues(new Uint8Array(32))].map(byte => byte.toString(16).padStart(2, '0')).join('');
    const expires = Math.floor(Date.now() / 1000) + SESSION_TTL;
    await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at<=?').bind(Math.floor(Date.now() / 1000)).run();
    await env.DB.prepare('INSERT INTO admin_sessions (token_hash,expires_at) VALUES (?,?)').bind(await sha256(token), expires).run();
    return json({ authenticated: true }, 200, { 'Set-Cookie': `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}` });
  }

  if (pathname === '/api/admin/logout' && request.method === 'POST') {
    const token = cookie(request, SESSION_COOKIE);
    if (token) await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await sha256(token)).run();
    return json({ ok: true }, 200, { 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` });
  }

  if (pathname.startsWith('/api/admin/messages')) {
    if (!(await requireAdmin(request, env))) return json({ error: 'Please sign in to manage your portfolio.' }, 401);
    if (pathname === '/api/admin/messages' && request.method === 'GET') return json(await allMessages(env.DB));
    const match = pathname.match(/^\/api\/admin\/messages\/([A-Za-z0-9_-]+)$/);
    if (match && request.method === 'DELETE') {
      const result = await env.DB.prepare('DELETE FROM contact_messages WHERE id=?').bind(match[1]).run();
      return result.meta?.changes ? json({ ok: true }) : json({ error: 'Message not found.' }, 404);
    }
  }

  if (pathname.startsWith('/api/admin/projects')) {
    if (!(await requireAdmin(request, env))) return json({ error: 'Please sign in to manage your portfolio.' }, 401);
    if (pathname === '/api/admin/projects' && request.method === 'GET') return json(await allProjects(env.DB));
    if (pathname === '/api/admin/projects' && request.method === 'POST') {
      let body; try { body = await request.json(); } catch { return json({ error: 'Invalid project.' }, 400); }
      const result = normalizeProject(body);
      if (result.error) return json({ error: result.error }, 400);
      await saveProject(env.DB, result.project);
      return json(result.project, 201);
    }
    const match = pathname.match(/^\/api\/admin\/projects\/([A-Za-z0-9_-]+)$/);
    if (match && request.method === 'PUT') {
      if (!(await env.DB.prepare('SELECT id FROM projects WHERE id=?').bind(match[1]).first())) return json({ error: 'Project not found.' }, 404);
      let body; try { body = await request.json(); } catch { return json({ error: 'Invalid project.' }, 400); }
      const result = normalizeProject(body, match[1]);
      if (result.error) return json({ error: result.error }, 400);
      await saveProject(env.DB, result.project);
      return json(result.project);
    }
    if (match && request.method === 'DELETE') {
      const result = await env.DB.prepare('DELETE FROM projects WHERE id=?').bind(match[1]).run();
      return result.meta?.changes ? json({ ok: true }) : json({ error: 'Project not found.' }, 404);
    }
  }

  return json({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { Allow: 'GET, POST, PUT, DELETE, OPTIONS' } });
      try { return await api(request, env, url); }
      catch (error) {
        console.error(JSON.stringify({ message: 'CV API request failed', path: url.pathname, error: error instanceof Error ? error.message : String(error) }));
        return json({ error: 'The request could not be completed.' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};


