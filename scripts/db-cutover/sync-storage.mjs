// Copies Storage files Ireland -> Frankfurt: only objects that are missing in NEW or whose eTag/size differ.
// Run via: bash scripts/db-cutover/cutover.sh sync-storage
const OLD = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.YUMMY_SUPABASE_SECRET_KEY }
const NEW = { url: process.env.NEW_SUPABASE_URL, key: process.env.NEW_SUPABASE_SECRET_KEY }

const base = (p) => p.url.replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '')
const headers = (p, extra = {}) => ({ apikey: p.key, Authorization: `Bearer ${p.key}`, ...extra })
const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/')

async function api(p, path, init = {}) {
  const res = await fetch(`${base(p)}/storage/v1${path}`, { ...init, headers: headers(p, init.headers) })
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`)
  return res
}

async function listAll(p, bucket, prefix = '') {
  const files = new Map()
  for (let offset = 0; ; offset += 1000) {
    const res = await api(p, `/object/list/${bucket}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }),
    })
    const items = await res.json()
    for (const item of items) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id === null) for (const [k, v] of await listAll(p, bucket, path)) files.set(k, v)
      else files.set(path, item.metadata ?? {})
    }
    if (items.length < 1000) return files
  }
}

const buckets = await (await api(OLD, '/bucket')).json()
let copied = 0
let total = 0
for (const { id: bucket } of buckets) {
  const [oldFiles, newFiles] = await Promise.all([listAll(OLD, bucket), listAll(NEW, bucket).catch(() => new Map())])
  total += oldFiles.size
  for (const [path, meta] of oldFiles) {
    const target = newFiles.get(path)
    if (target && target.eTag === meta.eTag && target.size === meta.size) continue
    const file = await api(OLD, `/object/${bucket}/${encodePath(path)}`)
    await api(NEW, `/object/${bucket}/${encodePath(path)}`, {
      method: 'POST',
      headers: {
        'Content-Type': meta.mimetype ?? file.headers.get('content-type') ?? 'application/octet-stream',
        'Cache-Control': meta.cacheControl ?? 'max-age=3600',
        'x-upsert': 'true',
      },
      body: Buffer.from(await file.arrayBuffer()),
    })
    copied++
  }
  const extra = [...newFiles.keys()].filter((k) => !oldFiles.has(k))
  console.log(`${bucket}: old=${oldFiles.size} new_before=${newFiles.size}${extra.length ? ` only_in_new=${extra.length}` : ''}`)
}
console.log(`storage: ${total} files checked, ${copied} copied`)
