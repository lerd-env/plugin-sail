// Reading a Sail project's resolved compose file (`compose config --format
// json`) and turning it into one that starts beside lerd without a port clash.

// Host ports lerd holds, or that its services publish, on a default install.
const LERD_PORTS = new Set([80, 443, 3306, 5432, 6379, 7073, 7700, 8025, 9000, 9001]);
const PORT_OFFSET = 20000;

// Sail's backing services. Their ports are kept, moved off lerd's; every other
// service (the app, workers) loses its ports, since the import never starts it.
const DATA_SERVICES = new Set([
  'mysql', 'mariadb', 'pgsql', 'postgres', 'redis', 'valkey', 'memcached', 'meilisearch', 'typesense',
  'mongodb', 'rabbitmq', 'minio', 'rustfs', 'mailpit', 'soketi', 'selenium',
]);

// Databases a fresh server or Sail itself creates, never the app's own.
const SYSTEM_DATABASES = new Set(['information_schema', 'performance_schema', 'mysql', 'sys', 'testing', 'postgres', 'template0', 'template1']);

function parseEnv(text) {
  const out = {};
  for (const raw of text.split('\n')) {
    const m = raw.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if (/^".*"$/.test(v)) v = v.slice(1, -1);
    else if (/^'.*'$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v;
  }
  return out;
}

function engineOf(connection) {
  if (['mysql', 'mariadb'].includes(connection)) return 'mysql';
  if (['pgsql', 'postgres'].includes(connection)) return 'postgres';
  return null;
}

// The compose service holding the database, by Sail's names first, then by image.
function findDbService(cfg, connection) {
  const engine = engineOf(connection);
  if (!engine) return null;
  const names = engine === 'mysql' ? (connection === 'mariadb' ? ['mariadb', 'mysql'] : ['mysql', 'mariadb']) : ['pgsql', 'postgres'];
  for (const n of names) if (cfg.services?.[n]) return n;
  for (const [n, svc] of Object.entries(cfg.services || {})) {
    const img = (svc.image || '').toLowerCase();
    if (engine === 'mysql' && (img.includes('mysql') || img.includes('mariadb'))) return n;
    if (engine === 'postgres' && img.includes('postgres')) return n;
  }
  return null;
}

// The credentials the database container was started with.
function dbCredentials(svc) {
  const env = svc?.environment || {};
  if (env.MYSQL_USER) return { user: env.MYSQL_USER, password: env.MYSQL_PASSWORD || '' };
  if (env.POSTGRES_USER) return { user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD || '' };
  return null;
}

// Sail's S3 store: MinIO on older projects, RustFS since Sail replaced it.
function findStorage(cfg) {
  for (const [n, svc] of Object.entries(cfg.services || {})) {
    const img = (svc.image || '').toLowerCase();
    const kind = ['minio', 'rustfs'].find((k) => n === k || img.includes(k));
    if (!kind) continue;
    const env = svc.environment || {};
    const api = (svc.ports || []).find((p) => Number(p.target) === 9000);
    return {
      service: n,
      port: api ? Number(api.published) : null,
      user: (kind === 'minio' ? env.MINIO_ROOT_USER : env.RUSTFS_ACCESS_KEY) || 'sail',
      password: (kind === 'minio' ? env.MINIO_ROOT_PASSWORD : env.RUSTFS_SECRET_KEY) || 'password',
    };
  }
  return null;
}

// prepare rewrites cfg in place for the import and reports what it changed.
function prepare(cfg) {
  const remapped = {};
  const stripped = [];
  for (const [name, svc] of Object.entries(cfg.services || {})) {
    if (!svc.ports?.length) continue;
    if (!DATA_SERVICES.has(name)) {
      delete svc.ports;
      stripped.push(name);
      continue;
    }
    for (const p of svc.ports) {
      const host = Number(p.published);
      if (LERD_PORTS.has(host) && host + PORT_OFFSET <= 65535) {
        p.published = String(host + PORT_OFFSET);
        remapped[host] = host + PORT_OFFSET;
      }
    }
  }
  return { remapped, stripped };
}

// pickDatabase chooses the Sail database to import: the one asked for, the only
// app database there, or the one the project's env names among several.
function pickDatabase(names, { wanted, envName } = {}) {
  const apps = names.filter((n) => n && !SYSTEM_DATABASES.has(n));
  if (wanted) {
    if (!names.includes(wanted)) throw new Error(`no database ${wanted} in Sail; it has ${apps.join(', ') || 'none'}`);
    return wanted;
  }
  if (apps.length === 1) return apps[0];
  if (envName && apps.includes(envName)) return envName;
  if (!apps.length) throw new Error('Sail holds no database of its own');
  throw new Error(`Sail holds ${apps.join(', ')}; pick one with --db-name`);
}

module.exports = { parseEnv, engineOf, findDbService, dbCredentials, findStorage, prepare, pickDatabase };
