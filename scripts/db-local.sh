#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PG_BASE="${ROOT_DIR}/.local"
PG_PROFILE="${PG_PROFILE:-dev}"
if [ "${PG_PROFILE}" = "test" ]; then
  PG_DATA="${PG_DATA:-${PG_BASE}/pgdata-test}"
  PG_SOCK="${PG_SOCK:-${PG_BASE}/pgsock-test}"
  PG_LOG="${PG_LOG:-${PG_BASE}/pg-test.log}"
  PG_PORT="${PGPORT:-54323}"
else
  PG_DATA="${PG_DATA:-${PG_BASE}/pgdata}"
  PG_SOCK="${PG_SOCK:-${PG_BASE}/pgsock}"
  PG_LOG="${PG_LOG:-${PG_BASE}/pg.log}"
  PG_PORT="${PGPORT:-54322}"
fi
PG_OWNER="quantis_owner"
PG_APP_USER="quantis_app"
PG_APP_PASS="quantis_app_dev"
PG_DB="quantis_atrium"

find_pg_bin() {
  if [ -x "/usr/lib/postgresql/18/bin/pg_ctl" ]; then
    echo "/usr/lib/postgresql/18/bin"
    return
  fi
  local bin_path
  bin_path="$(command -v pg_ctl 2>/dev/null || true)"
  if [ -n "${bin_path}" ]; then
    dirname "${bin_path}"
    return
  fi
  echo "Erreur : binaires PostgreSQL (initdb/pg_ctl) introuvables." >&2
  exit 1
}

if [ "${1:-status}" = "ensure" ]; then
  if [ -n "${DATABASE_URL:-}" ] && ! echo "${DATABASE_URL}" | grep -Eq '127\.0\.0\.1:54322|localhost:54322'; then
    exit 0
  fi
  if ! command -v pg_ctl >/dev/null 2>&1 && [ ! -x "/usr/lib/postgresql/18/bin/pg_ctl" ]; then
    exit 0
  fi
fi

PG_BIN="$(find_pg_bin)"

ensure_initialized() {
  mkdir -p "${PG_BASE}" "${PG_SOCK}"
  if [ ! -f "${PG_DATA}/PG_VERSION" ]; then
    "${PG_BIN}/initdb" \
      -D "${PG_DATA}" \
      -U "${PG_OWNER}" \
      --auth=trust \
      --encoding=UTF8 \
      --locale=C.UTF-8 >/dev/null

    {
      echo "listen_addresses = '127.0.0.1'"
      echo "port = ${PG_PORT}"
      echo "unix_socket_directories = '${PG_SOCK}'"
      echo "logging_collector = off"
    } >> "${PG_DATA}/postgresql.conf"
  fi
}

ensure_roles_and_db() {
  if ! "${PG_BIN}/psql" -h 127.0.0.1 -p "${PG_PORT}" -U "${PG_OWNER}" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${PG_DB}'" | grep -q 1; then
    "${PG_BIN}/createdb" -h 127.0.0.1 -p "${PG_PORT}" -U "${PG_OWNER}" "${PG_DB}"
  fi

  "${PG_BIN}/psql" -h 127.0.0.1 -p "${PG_PORT}" -U "${PG_OWNER}" -d "${PG_DB}" -v ON_ERROR_STOP=1 <<SQL >/dev/null
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PG_APP_USER}') THEN
    CREATE ROLE ${PG_APP_USER} LOGIN PASSWORD '${PG_APP_PASS}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE ${PG_APP_USER} WITH LOGIN PASSWORD '${PG_APP_PASS}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
\$\$;
GRANT USAGE ON SCHEMA public TO ${PG_APP_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${PG_APP_USER};
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${PG_APP_USER};
SQL
}

clean_stale_pid() {
  if ! "${PG_BIN}/pg_isready" -h 127.0.0.1 -p "${PG_PORT}" >/dev/null 2>&1; then
    local pid="" comm="" shm_id="" nattch=""
    if [ -f "${PG_DATA}/postmaster.pid" ]; then
      pid="$(head -n 1 "${PG_DATA}/postmaster.pid" 2>/dev/null || true)"
      comm="$(ps -p "${pid}" -o comm= 2>/dev/null || true)"
      shm_id="$(sed -n '6p' "${PG_DATA}/postmaster.pid" 2>/dev/null | awk '{print $2}' || true)"
      if [ -n "${shm_id}" ] && command -v ipcs >/dev/null 2>&1; then
        nattch="$(ipcs -m -i "${shm_id}" 2>/dev/null | awk '/nattch=/{for(i=1;i<=NF;i++) if($i ~ /^nattch=/){split($i,a,"="); print a[2]}}' || true)"
        if [ -n "${nattch}" ] && [ "${nattch}" -gt 0 ] 2>/dev/null; then
          echo "PostgreSQL semble actif dans un autre espace (shmid=${shm_id}, nattch=${nattch})." >&2
          return 1
        fi
      fi
    fi
    if [ -z "${pid}" ] || ! echo "${comm}" | grep -q "postgres"; then
      rm -f "${PG_DATA}/postmaster.pid" "${PG_SOCK}/.s.PGSQL.${PG_PORT}" "${PG_SOCK}/.s.PGSQL.${PG_PORT}.lock"
    fi
  fi
}

cmd="${1:-status}"
case "${cmd}" in
  run)
    ensure_initialized
    clean_stale_pid
    exec "${PG_BIN}/postgres" -D "${PG_DATA}" -p "${PG_PORT}"
    ;;
  start)
    ensure_initialized
    clean_stale_pid
    if "${PG_BIN}/pg_isready" -h 127.0.0.1 -p "${PG_PORT}" >/dev/null 2>&1; then
      echo "PostgreSQL déjà actif sur 127.0.0.1:${PG_PORT}."
    else
      "${PG_BIN}/pg_ctl" -D "${PG_DATA}" -l "${PG_LOG}" -o "-p ${PG_PORT}" start
    fi
    ensure_roles_and_db
    echo "Base '${PG_DB}' prête sur 127.0.0.1:${PG_PORT} (rôles : ${PG_OWNER}, ${PG_APP_USER})."
    ;;
  stop)
    if [ -d "${PG_DATA}" ] && "${PG_BIN}/pg_ctl" -D "${PG_DATA}" status >/dev/null 2>&1; then
      "${PG_BIN}/pg_ctl" -D "${PG_DATA}" stop
    else
      echo "PostgreSQL est déjà arrêté."
    fi
    ;;
  status)
    if [ -d "${PG_DATA}" ]; then
      "${PG_BIN}/pg_ctl" -D "${PG_DATA}" status || true
    else
      echo "Cluster non initialisé (.local/pgdata absent)."
    fi
    ;;
  ensure)
    # Démarre PostgreSQL local uniquement si aucune DATABASE_URL distante n'est imposée
    if [ -n "${DATABASE_URL:-}" ] && ! echo "${DATABASE_URL}" | grep -Eq '127\.0\.0\.1:54322|localhost:54322'; then
      exit 0
    fi
    if ! command -v pg_ctl >/dev/null 2>&1 && [ ! -x "/usr/lib/postgresql/18/bin/pg_ctl" ]; then
      exit 0
    fi
    ensure_initialized
    clean_stale_pid
    if ! "${PG_BIN}/pg_isready" -h 127.0.0.1 -p "${PG_PORT}" >/dev/null 2>&1; then
      "${PG_BIN}/pg_ctl" -D "${PG_DATA}" -l "${PG_LOG}" -o "-p ${PG_PORT}" start
      ensure_roles_and_db
    fi
    ;;
  *)
    echo "Usage : $0 {start|stop|status|ensure}" >&2
    exit 1
    ;;
esac
