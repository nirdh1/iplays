// A small PostgREST + GoTrue stand-in over the local test database, for end-to-end QA only.
// Requests run as role "authenticated" with the JWT subject set, so RLS and grants apply.
const { Pool } = require('pg');
const pool = new Pool({ host: process.env.PGHOST || '/var/tmp/pgaudit', port: Number(process.env.PGPORT || 5566), user: process.env.PGUSER || 'postgres', database: process.env.QA_DB || 'iplays_qa', max: 4 });

const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw Object.assign(new Error('bad identifier ' + s), { code: '42602' });
  return '"' + s + '"';
};
const procCache = new Map();
async function procs(c, name) {
  if (procCache.has(name)) return procCache.get(name);
  const r = await c.query(`select p.proname, p.proretset, p.prorettype::regtype::text rettype, t.typtype,
      coalesce(p.proargnames, '{}') argnames, p.pronargs, p.pronargdefaults,
      array(select format_type(x, null) from unnest(p.proargtypes::oid[]) x) argtypes
    from pg_proc p join pg_type t on t.oid = p.prorettype
    where p.pronamespace = 'public'::regnamespace and p.proname = $1`, [name]);
  procCache.set(name, r.rows);
  return r.rows;
}
async function fkCol(c, child, parent) {
  const r = await c.query(`select a.attname from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
    where k.contype = 'f' and k.conrelid = ('public.' || $1)::regclass and k.confrelid = ('public.' || $2)::regclass limit 1`, [child, parent]);
  return r.rows[0]?.attname;
}
async function pkCols(c, table) {
  const r = await c.query(`select a.attname from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indrelid = ('public.' || $1)::regclass and i.indisprimary`, [table]);
  return r.rows.map((x) => x.attname);
}

function splitTop(s) {
  const out = []; let d = 0, cur = '';
  for (const ch of s) {
    if (ch === '(') d++;
    if (ch === ')') d--;
    if (ch === ',' && d === 0) { out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out.map((x) => x.trim()).filter(Boolean);
}
async function selectList(c, table, sel, alias) {
  if (!sel || sel === '*') return `${alias}.*`;
  const parts = [];
  for (const raw of splitTop(sel)) {
    const m = raw.match(/^(?:([a-z_]+):)?([a-z_]+)(?:!inner)?\((.*)\)$/);
    if (m) {
      const label = m[1] || m[2], child = m[2];
      const inner = await selectList(c, child, m[3], 'e');
      const down = await fkCol(c, table, child); // many-to-one: this row points at the embedded one
      if (down) parts.push(`(select row_to_json(z) from (select ${inner} from public.${ident(child)} e where e.id = ${alias}.${ident(down)}) z) as ${ident(label)}`);
      else {
        const fk = await fkCol(c, child, table);
        parts.push(`(select coalesce(json_agg(row_to_json(z)), '[]') from (select ${inner} from public.${ident(child)} e where e.${ident(fk)} = ${alias}.id) z) as ${ident(label)}`);
      }
    } else {
      const [label, col] = raw.includes(':') ? raw.split(':') : [raw, raw];
      parts.push(`${alias}.${ident(col.trim())} as ${ident(label.trim())}`);
    }
  }
  return parts.join(', ');
}
function where(params, vals, alias) {
  const conds = [];
  for (const [k, v] of params) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k)) continue;
    if (k === 'or') {
      const items = splitTop(v.replace(/^\(|\)$/g, '')).map((it) => { const d = it.indexOf('.'); return [it.slice(0, d), it.slice(d + 1)]; });
      const sub = where(items, vals, alias).replace(/^ where /, '').split(' and ');
      conds.push('(' + sub.join(' or ') + ')');
      continue;
    }
    const dot = v.indexOf('.');
    let op = v.slice(0, dot), val = v.slice(dot + 1), not = false;
    if (op === 'not') { not = true; const d2 = val.indexOf('.'); op = val.slice(0, d2); val = val.slice(d2 + 1); }
    const col = `${alias}.${ident(k)}`;
    let c;
    const ops = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', like: 'like', ilike: 'ilike' };
    if (ops[op]) { vals.push(op.includes('like') ? val.replace(/\*/g, '%') : val); c = `${col}::text ${ops[op]} $${vals.length}::text`;
      if (!op.includes('like') && op !== 'neq' && op !== 'eq') c = `${col} ${ops[op]} $${vals.length}`; }
    else if (op === 'is') c = `${col} is ${val === 'null' ? 'null' : val === 'true' ? 'true' : 'false'}`;
    else if (op === 'in') { const items = val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')); vals.push(items); c = `${col}::text = any($${vals.length}::text[])`; }
    else throw new Error('unsupported op ' + op);
    conds.push(not ? `not (${c})` : c);
  }
  return conds.length ? ' where ' + conds.join(' and ') : '';
}
function orderBy(params, alias) {
  const o = params.get('order');
  if (!o) return '';
  return ' order by ' + o.split(',').map((p) => {
    const [col, dir, nulls] = p.split('.');
    return `${alias}.${ident(col)} ${dir === 'desc' ? 'desc' : 'asc'}${nulls === 'nullslast' ? ' nulls last' : nulls === 'nullsfirst' ? ' nulls first' : ''}`;
  }).join(', ');
}

async function rpc(c, name, body) {
  const list = await procs(c, name);
  if (!list.length) throw Object.assign(new Error(`Could not find the function public.${name}`), { code: 'PGRST202', status: 404 });
  const keys = Object.keys(body || {});
  const p = list.find((x) => { const req = x.argnames.slice(0, x.pronargs - x.pronargdefaults); return keys.every((k) => x.argnames.includes(k)) && req.every((k) => keys.includes(k)); });
  if (!p) throw Object.assign(new Error(`Could not find the function public.${name}(${keys.join(', ')})`), { code: 'PGRST202', status: 404 });
  const vals = [JSON.stringify(body || {})];
  const args = keys.map((k) => {
    const t = p.argtypes[p.argnames.indexOf(k)];
    if (t.endsWith('[]')) return `${ident(k)} => (case when $1::jsonb->'${k}' = 'null' then null else array(select jsonb_array_elements_text($1::jsonb->'${k}')) end)::${t}`;
    if (t === 'jsonb' || t === 'json') return `${ident(k)} => ($1::jsonb->'${k}')::${t}`;
    return `${ident(k)} => ($1::jsonb->>'${k}')::${t}`;
  }).join(', ');
  const call = `public.${ident(name)}(${args})`;
  let sql;
  if (p.proretset || p.typtype === 'c') sql = `select coalesce(json_agg(row_to_json(t)), '[]') v from ${call} t`;
  else if (p.rettype === 'void') sql = `select ${call}, null::json v`;
  else sql = `select to_json(${call}) v`;
  const r = await c.query(sql, keys.length ? vals : []);
  return r.rows[0].v;
}

async function table(c, method, name, params, body, prefer) {
  const t = ident(name);
  const vals = [];
  const sel = params.get('select');
  if (method === 'GET' || method === 'HEAD') {
    const cols = await selectList(c, name, sel, 'x');
    const lim = params.get('limit') ? ` limit ${Number(params.get('limit'))}` : '';
    const w = where(params, vals, 'x');
    const r = await c.query(`select coalesce(json_agg(row_to_json(q)), '[]') v, count(*)::int n from (select ${cols} from public.${t} x${w}${orderBy(params, 'x')}${lim}) q`, vals);
    return { data: r.rows[0].v, count: r.rows[0].n };
  }
  const ret = prefer.includes('return=representation');
  const retSel = async () => (ret ? await selectList(c, name, sel, 'r') : 'null');
  if (method === 'POST') {
    const rows = Array.isArray(body) ? body : [body];
    const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))];
    vals.push(JSON.stringify(rows));
    let conflict = '';
    if (prefer.includes('resolution=merge-duplicates') || prefer.includes('resolution=ignore-duplicates')) {
      const oc = params.get('on_conflict') ? params.get('on_conflict').split(',') : await pkCols(c, name);
      conflict = prefer.includes('ignore-duplicates') ? ` on conflict (${oc.map(ident).join(',')}) do nothing`
        : ` on conflict (${oc.map(ident).join(',')}) do update set ${keys.map((k) => `${ident(k)} = excluded.${ident(k)}`).join(', ')}`;
    }
    const r = await c.query(`with r as (insert into public.${t} (${keys.map(ident).join(',')}) select ${keys.map(ident).join(',')} from json_populate_recordset(null::public.${t}, $1::json)${conflict} returning *)
      select coalesce(json_agg(row_to_json(q)), '[]') v from (select ${await retSel()} from r) q`, vals);
    return { data: ret ? r.rows[0].v : null, status: 201 };
  }
  if (method === 'PATCH') {
    const keys = Object.keys(body);
    vals.push(JSON.stringify(body));
    const w = where(params, vals, 'x');
    if (!ret) {
      // return=minimal (PostgREST's default): like PostgREST, no RETURNING, so no SELECT grant is needed
      const set = keys.length === 1 ? `${ident(keys[0])} = (select j.${ident(keys[0])}` : `(${keys.map(ident).join(',')}) = (select ${keys.map((k) => 'j.' + ident(k)).join(',')}`;
      await c.query(`update public.${t} x set ${set} from json_populate_record(null::public.${t}, $1::json) j)${w}`, vals);
      return { data: null };
    }
    const r = await c.query(`with r as (update public.${t} x set (${keys.map(ident).join(',')}) = (select ${keys.map((k) => 'j.' + ident(k)).join(',')} from json_populate_record(null::public.${t}, $1::json) j)${keys.length === 1 ? '' : ''}${w} returning x.*)
      select coalesce(json_agg(row_to_json(q)), '[]') v from (select ${await retSel()} from r) q`.replace(`set (${keys.map(ident).join(',')}) = (select`, keys.length === 1 ? `set ${ident(keys[0])} = (select` : `set (${keys.map(ident).join(',')}) = (select`), vals);
    return { data: ret ? r.rows[0].v : null };
  }
  if (method === 'DELETE') {
    const w = where(params, vals, 'x');
    const r = await c.query(`with r as (delete from public.${t} x${w} returning x.*) select coalesce(json_agg(row_to_json(q)), '[]') v from (select ${await retSel()} from r) q`, vals);
    return { data: ret ? r.rows[0].v : null };
  }
  throw new Error('method ' + method);
}

function subOf(auth) {
  const tok = (auth || '').replace(/^Bearer /, '');
  try { return JSON.parse(Buffer.from(tok.split('.')[1], 'base64url').toString()).sub || null; } catch { return null; }
}

/** Returns {status, headers, body} for one request to http://stg.local */
async function handle({ method, url, headers, body }) {
  const u = new URL(url);
  const json = (status, data, extra) => ({ status, headers: { 'content-type': 'application/json', ...(extra || {}) }, body: data === undefined ? '' : JSON.stringify(data) });
  const sub = subOf(headers.authorization || headers.Authorization);
  if (u.pathname.startsWith('/auth/v1/')) {
    if (u.pathname.endsWith('/user')) return json(200, { id: sub, aud: 'authenticated', role: 'authenticated', email: 'qa@test.invalid', app_metadata: {}, user_metadata: { has_password: true }, created_at: new Date().toISOString() });
    if (u.pathname.endsWith('/logout')) return json(204);
    return json(200, {});
  }
  const c = await pool.connect();
  try {
    await c.query('begin');
    if (sub) {
      await c.query(`select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)`, [sub, JSON.stringify({ sub, role: 'authenticated' })]);
      await c.query('set local role authenticated');
    } else await c.query('set local role anon');
    const parsed = body ? JSON.parse(body) : null;
    const prefer = headers.prefer || headers.Prefer || '';
    let res;
    if (u.pathname.startsWith('/rest/v1/rpc/')) res = { data: await rpc(c, u.pathname.split('/').pop(), parsed) };
    else if (u.pathname.startsWith('/rest/v1/')) res = await table(c, method, u.pathname.split('/').pop(), u.searchParams, parsed, prefer);
    else { await c.query('rollback'); return json(404, { message: 'not found' }); }
    await c.query('commit');
    const accept = headers.accept || headers.Accept || '';
    let data = res.data;
    if (accept.includes('vnd.pgrst.object')) {
      if (!Array.isArray(data) || data.length !== 1) return json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${Array.isArray(data) ? data.length : 0} rows` });
      data = data[0];
    }
    const extra = {};
    if (res.count !== undefined) extra['content-range'] = `0-${Math.max(res.count - 1, 0)}/${res.count}`;
    if (method === 'HEAD') return { status: 200, headers: extra, body: '' };
    if (data === null && (res.status === 201 || method !== 'GET')) return { status: res.status || 204, headers: extra, body: '' };
    return json(res.status || 200, data, extra);
  } catch (e) {
    try { await c.query('rollback'); } catch { /* ignore */ }
    return json(e.status || 400, { code: e.code || 'XX000', message: e.message, details: e.detail || null, hint: e.hint || null });
  } finally {
    c.release();
  }
}
module.exports = { handle, pool };
