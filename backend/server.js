const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const { MongoClient } = require('mongodb');

function loadLocalEnv() {
  const file = path.join(__dirname, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/i);
    if (!match || process.env[match[1]]) continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    process.env[match[1]] = value;
  }
}
loadLocalEnv();

const app = express();
const PORT = process.env.PORT || 3000;
const FRONTEND = path.join(__dirname, '..', 'frontend');
const DATA_DIR = path.join(__dirname, 'data');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');
const SESSION_COOKIE = 'portfolio_admin';
const SESSION_TTL = 8 * 60 * 60 * 1000;
const sessions = new Map();
const contactHits = new Map();
const loginHits = new Map();

app.use(express.json({ limit: '20kb' }));
app.get('/admin', (req, res) => res.sendFile(path.join(FRONTEND, 'admin.html')));
app.use(express.static(FRONTEND));

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2));
  fs.renameSync(temporary, file);
}
function isLimited(map, key, limit, windowMs) {
  const now = Date.now();
  const attempts = (map.get(key) || []).filter(time => now - time < windowMs);
  attempts.push(now);
  map.set(key, attempts);
  return attempts.length > limit;
}
function cookieValue(req, name) {
  const cookies = (req.headers.cookie || '').split(';');
  for (const cookie of cookies) {
    const index = cookie.indexOf('=');
    if (index < 0) continue;
    if (cookie.slice(0, index).trim() === name) return decodeURIComponent(cookie.slice(index + 1).trim());
  }
  return '';
}
function requireAdmin(req, res, next) {
  const token = cookieValue(req, SESSION_COOKIE);
  const expiry = sessions.get(token);
  if (!token || !expiry || expiry < Date.now()) {
    if (token) sessions.delete(token);
    return res.status(401).json({ error: 'Please sign in to manage your portfolio.' });
  }
  next();
}
function safeUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_) { return false; }
}
function normalizeProject(input, id) {
  if (!input || typeof input !== 'object') return { error: 'Project details are required.' };
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : '';
  const role = typeof input.role === 'string' ? input.role.trim().slice(0, 120) : '';
  const description = typeof input.description === 'string' ? input.description.trim().slice(0, 2000) : '';
  const image = typeof input.image === 'string' ? input.image.trim().slice(0, 500) : '';
  const technologies = Array.isArray(input.technologies)
    ? input.technologies.filter(item => typeof item === 'string').map(item => item.trim().slice(0, 48)).filter(Boolean).slice(0, 16)
    : [];
  const links = Array.isArray(input.links)
    ? input.links.filter(link => link && typeof link.label === 'string' && typeof link.url === 'string')
      .map(link => ({ label: link.label.trim().slice(0, 60), url: link.url.trim().slice(0, 600) }))
      .filter(link => link.label && safeUrl(link.url)).slice(0, 12)
    : [];
  if (!title || !description) return { error: 'Add a project title and description.' };
  if (input.links && Array.isArray(input.links) && input.links.some(link => link && link.url && !safeUrl(link.url))) {
    return { error: 'Project links must use http:// or https://.' };
  }
  if (image && !safeUrl(image) && !/^\/?images\/[A-Za-z0-9._/-]+$/.test(image)) {
    return { error: 'Use an image URL or a path inside frontend/images.' };
  }
  return {
    project: {
      id: id || crypto.randomUUID(), title, role: role || 'Project', description,
      image, technologies, links, createdAt: input.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  };
}

let messagesCollection = null;
let projectsCollection = null;
let metaCollection = null;

async function getProjects() {
  if (projectsCollection) {
    const items = await projectsCollection.find({}).sort({ createdAt: 1 }).toArray();
    return items.map(({ _id, ...item }) => ({ ...item, id: item.id || String(_id) }));
  }
  const items = readJson(PROJECTS_FILE, []);
  return Array.isArray(items) ? items : [];
}
async function storeProject(project) {
  if (projectsCollection) {
    const record = { ...project, _id: project.id };
    await projectsCollection.replaceOne({ _id: project.id }, record, { upsert: true });
    return;
  }
  const items = readJson(PROJECTS_FILE, []);
  const index = items.findIndex(item => item.id === project.id);
  if (index < 0) items.push(project); else items[index] = project;
  writeJson(PROJECTS_FILE, items);
}
async function removeProject(id) {
  if (projectsCollection) {
    await projectsCollection.deleteOne({ _id: id });
    return;
  }
  writeJson(PROJECTS_FILE, readJson(PROJECTS_FILE, []).filter(item => item.id !== id));
}

app.get('/api/projects', async (req, res) => {
  try { res.json(await getProjects()); }
  catch (error) { console.error('Could not load projects:', error); res.status(500).json({ error: 'Could not load projects.' }); }
});

app.post('/api/contact', async (req, res) => {
  if (isLimited(contactHits, req.ip, 5, 600000)) return res.status(429).json({ error: 'Too many messages. Please try again later.' });
  const { name = '', email = '', message = '' } = req.body || {};
  const valid = typeof name === 'string' && typeof email === 'string' && typeof message === 'string'
    && name.trim().length >= 2
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    && message.trim().length >= 5;
  if (!valid) return res.status(400).json({ error: 'Please fill in a valid name, email and message.' });
  const record = { name: name.trim(), email: email.trim(), message: message.trim(), date: new Date().toISOString() };
  try {
    if (messagesCollection) await messagesCollection.insertOne(record);
    else {
      const all = readJson(MESSAGES_FILE, []);
      all.push(record);
      writeJson(MESSAGES_FILE, all);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Could not save contact message:', error);
    res.status(500).json({ error: 'Could not save your message. Please email me directly.' });
  }
});

app.get('/api/admin/session', (req, res) => {
  const token = cookieValue(req, SESSION_COOKIE);
  const expiry = sessions.get(token);
  if (token && expiry && expiry > Date.now()) return res.json({ authenticated: true });
  if (token) sessions.delete(token);
  res.status(401).json({ authenticated: false });
});
app.post('/api/admin/login', (req, res) => {
  const password = req.body && req.body.password;
  if (isLimited(loginHits, req.ip, 5, 900000)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  if (!process.env.ADMIN_PASSWORD) return res.status(503).json({ error: 'Admin is not set up yet. Set ADMIN_PASSWORD in the server environment.' });
  if (typeof password !== 'string') return res.status(400).json({ error: 'Enter your admin password.' });
  const supplied = crypto.createHash('sha256').update(password).digest();
  const expected = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
  if (!crypto.timingSafeEqual(supplied, expected)) return res.status(401).json({ error: 'Incorrect password.' });
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, Date.now() + SESSION_TTL);
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: SESSION_TTL
  });
  res.json({ authenticated: true });
});
app.post('/api/admin/logout', (req, res) => {
  sessions.delete(cookieValue(req, SESSION_COOKIE));
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/' });
  res.json({ ok: true });
});
app.get('/api/admin/projects', requireAdmin, async (req, res) => {
  try { res.json(await getProjects()); }
  catch (error) { console.error('Could not load admin projects:', error); res.status(500).json({ error: 'Could not load projects.' }); }
});
app.post('/api/admin/projects', requireAdmin, async (req, res) => {
  const result = normalizeProject(req.body);
  if (result.error) return res.status(400).json({ error: result.error });
  try { await storeProject(result.project); res.status(201).json(result.project); }
  catch (error) { console.error('Could not add project:', error); res.status(500).json({ error: 'Could not save project.' }); }
});
app.put('/api/admin/projects/:id', requireAdmin, async (req, res) => {
  const result = normalizeProject(req.body, req.params.id);
  if (result.error) return res.status(400).json({ error: result.error });
  try {
    const existing = (await getProjects()).some(project => project.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found.' });
    await storeProject(result.project);
    res.json(result.project);
  } catch (error) { console.error('Could not update project:', error); res.status(500).json({ error: 'Could not update project.' }); }
});
app.delete('/api/admin/projects/:id', requireAdmin, async (req, res) => {
  try {
    const existing = (await getProjects()).some(project => project.id === req.params.id);
    if (!existing) return res.status(404).json({ error: 'Project not found.' });
    await removeProject(req.params.id);
    res.json({ ok: true });
  } catch (error) { console.error('Could not delete project:', error); res.status(500).json({ error: 'Could not delete project.' }); }
});

async function start() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (process.env.MONGODB_URI) {
    const client = new MongoClient(process.env.MONGODB_URI);
    await client.connect();
    const database = client.db(process.env.MONGODB_DB || 'portfolio');
    messagesCollection = database.collection('contact_messages');
    projectsCollection = database.collection('portfolio_projects');
    metaCollection = database.collection('portfolio_meta');
    const marker = await metaCollection.findOne({ _id: 'projects_seeded' });
    if (!marker) {
      const defaults = readJson(PROJECTS_FILE, []);
      if (await projectsCollection.countDocuments() === 0 && defaults.length) {
        await projectsCollection.insertMany(defaults.map(project => ({ ...project, _id: project.id })));
      }
      await metaCollection.updateOne({ _id: 'projects_seeded' }, { $set: { done: true } }, { upsert: true });
    }
    console.log(`Contact messages and projects use MongoDB database: ${database.databaseName}`);
  } else {
    console.warn('MONGODB_URI is not set; contact messages and projects use local JSON files.');
  }
  if (!process.env.ADMIN_PASSWORD) console.warn('ADMIN_PASSWORD is not set; the admin panel cannot accept logins.');
  app.listen(PORT, () => console.log(`Portfolio running on http://localhost:${PORT}`));
}

start().catch(error => {
  console.error('Could not start the portfolio server:', error);
  process.exit(1);
});