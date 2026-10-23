---
name: lerd-sail
description: Move a Laravel Sail project's database and MinIO or RustFS files into lerd after it was linked.
---

`sail_import` starts only the Sail project's data services, on ports clear of lerd's, dumps its database into the site's lerd database and copies MinIO or RustFS files into lerd's S3, then stops Sail. It replaces the site's lerd database after a `before-sail-import` snapshot, so ask the user first. Run it after `lerd link` and `lerd env`, since the site needs its lerd database. When it says Sail holds several databases, ask which and pass `db_name`.
