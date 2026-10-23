const test = require('node:test');
const assert = require('node:assert');
const { parseEnv, findDbService, dbCredentials, findStorage, prepare, pickDatabase } = require('../lib/compose');

// The shape `docker compose config --format json` gives a stock Sail project.
const sail = () => ({
  name: 'shop',
  services: {
    'laravel.test': { image: 'sail-8.4/app', ports: [{ target: 80, published: '80' }, { target: 5173, published: '5173' }] },
    mysql: { image: 'mysql/mysql-server:8.0', ports: [{ target: 3306, published: '3306' }], environment: { MYSQL_USER: 'sail', MYSQL_PASSWORD: 'password' } },
    redis: { image: 'redis:alpine', ports: [{ target: 6379, published: '6379' }] },
    minio: { image: 'minio/minio:latest', ports: [{ target: 9000, published: '9000' }, { target: 8900, published: '8900' }], environment: { MINIO_ROOT_USER: 'sail', MINIO_ROOT_PASSWORD: 'secret' } },
  },
});

test('prepare moves data services off lerd ports and strips the app ports', () => {
  const cfg = sail();
  const { remapped, stripped } = prepare(cfg);
  assert.deepEqual(stripped, ['laravel.test']);
  assert.equal(cfg.services['laravel.test'].ports, undefined);
  assert.deepEqual(remapped, { 3306: 23306, 6379: 26379, 9000: 29000 });
  assert.equal(cfg.services.mysql.ports[0].published, '23306');
  assert.equal(cfg.services.minio.ports[1].published, '8900', 'a port lerd does not hold stays');
});

test('findDbService goes by Sail name, then by image', () => {
  assert.equal(findDbService(sail(), 'mysql'), 'mysql');
  assert.equal(findDbService({ services: { db: { image: 'postgres:17' } } }, 'pgsql'), 'db');
  assert.equal(findDbService(sail(), 'sqlite'), null);
});

test('credentials and the S3 store come from the compose environment', () => {
  const cfg = sail();
  assert.deepEqual(dbCredentials(cfg.services.mysql), { user: 'sail', password: 'password' });
  prepare(cfg);
  assert.deepEqual(findStorage(cfg), { service: 'minio', port: 29000, user: 'sail', password: 'secret' });
});

test('pickDatabase prefers the named one, the only one, then the env one', () => {
  const all = ['information_schema', 'mysql', 'testing', 'shop'];
  assert.equal(pickDatabase(all), 'shop');
  assert.equal(pickDatabase([...all, 'blog'], { envName: 'blog' }), 'blog');
  assert.throws(() => pickDatabase([...all, 'blog']), /--db-name/);
  assert.throws(() => pickDatabase(all, { wanted: 'nope' }), /shop/);
  assert.throws(() => pickDatabase(['mysql', 'sys']), /no database/);
});

test('parseEnv unquotes and drops comments', () => {
  assert.deepEqual(parseEnv('DB_CONNECTION=mysql\nAWS_BUCKET="local"\n# X=1\nDB_PASSWORD=pw # sail\n'), { DB_CONNECTION: 'mysql', AWS_BUCKET: 'local', DB_PASSWORD: 'pw' });
});

test('findStorage knows RustFS, which current Sail ships in place of MinIO', () => {
  const cfg = { services: { rustfs: { image: 'rustfs/rustfs:latest', ports: [{ target: 9000, published: '9000' }], environment: { RUSTFS_ACCESS_KEY: 'k', RUSTFS_SECRET_KEY: 's' } } } };
  prepare(cfg);
  assert.deepEqual(findStorage(cfg), { service: 'rustfs', port: 29000, user: 'k', password: 's' });
  assert.equal(findStorage({ services: { mysql: {} } }), null);
});
