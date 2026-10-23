# sail

Moves a Laravel Sail project into lerd: its database, and the files in Sail's MinIO or RustFS.

## Import

Link the project and let lerd set up its env first, then import:

```bash
cd ~/Projects/shop
lerd link && lerd env
lerd sail:import
```

The dashboard has it too, in the site's Commands menu as **Import from Sail**, and AI assistants get `sail_import`.

It starts only Sail's database and MinIO, with any port lerd already uses moved 20000 up (3306 becomes 23306), so Sail and lerd run side by side. It dumps the database, takes a `before-sail-import` snapshot of the site's lerd database, imports the dump in its place, copies MinIO's files into the site's lerd bucket, and stops Sail again.

## Options

| Option | Meaning |
|---|---|
| `--db-name` | The Sail database, when Sail holds several |
| `--db-user`, `--db-password` | Sail's database login, when it is not the one in the compose file |
| `--bucket` | The MinIO bucket to copy, when it is not `AWS_BUCKET` |
| `--skip-s3` | Leave MinIO's files alone |
| `--no-stop` | Leave Sail running afterwards |
| `--yes` | Don't ask before replacing the lerd database |

Sail's original settings are read from `.env.before_lerd`, the copy lerd keeps when it rewrites `.env`, so the import still finds Sail's database and bucket after the project moved to lerd.

## Needs

`docker compose` or `podman compose`, which Sail needs anyway. An older Sail project stores its files in MinIO, whose images are no longer published: when yours is not already on the machine, import the database alone with `--skip-s3`. `lerd sail ...` itself still runs the project's `vendor/bin/sail`.
