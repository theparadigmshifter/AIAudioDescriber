#!/usr/bin/env bash
# Local test database for jest (CLAUDE.md: TEST_DATABASE_URL=postgres://aiad@localhost:55432/aiad_test).
# A cloud container restart stops Postgres and can lose the role and database: this brings them back.
# Safe to run again. Only for this throwaway container: it trusts local connections.
set -euo pipefail
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
V=$(basename "$(dirname "$B")")
D=/var/lib/postgresql/$V/main
if ! pg_isready -h localhost -p 55432 >/dev/null 2>&1; then
  su postgres -c "$B/pg_ctl -D $D -o '-p 55432 -k /tmp -c config_file=/etc/postgresql/$V/main/postgresql.conf' -l /tmp/pg.log start"
  for _ in $(seq 20); do pg_isready -h localhost -p 55432 >/dev/null 2>&1 && break; sleep 0.5; done
fi
q() { su postgres -c "psql -h /tmp -p 55432 -tAc \"$1\""; }
HBA=$(q 'show hba_file')
sed -i 's/^\(host.*127.0.0.1\/32 *\)\(scram-sha-256\|md5\)/\1trust/;s/^\(host.*::1\/128 *\)\(scram-sha-256\|md5\)/\1trust/' "$HBA"
[ "$(q "select 1 from pg_roles where rolname='aiad'")" = 1 ] || q "create role aiad login superuser"
[ "$(q "select 1 from pg_database where datname='aiad_test'")" = 1 ] || q "create database aiad_test owner aiad"
q "select pg_reload_conf()" >/dev/null
echo "Test database ready: postgres://aiad@localhost:55432/aiad_test"
