#!/bin/sh
# Scheduled Postgres backup. Every BACKUP_INTERVAL_HOURS (default 168 = weekly):
#   1. pg_dump (custom format) to /backups/backup-<db>-<UTC stamp>.dump
#   2. check it with pg_restore --list; a bad dump is deleted and counted as a failure
#   3. delete local dumps older than BACKUP_KEEP_DAYS (default 35)
#   4. if BACKUP_RCLONE_REMOTE is set (e.g. "offsite:sb-app-backups"), copy the dump there
# The rclone remote is configured through RCLONE_CONFIG_<NAME>_* environment variables, e.g.
#   RCLONE_CONFIG_OFFSITE_TYPE=s3  RCLONE_CONFIG_OFFSITE_PROVIDER=Cloudflare ...
# BACKUP_ONCE=true runs one backup and exits (used by tests and for a manual run).
# A failed run exits non-zero only in BACKUP_ONCE mode; the loop logs and tries again at the
# next interval, and the container healthcheck fails if the newest dump is older than 2 intervals.
set -u

: "${PGHOST:?PGHOST is required}"
: "${PGUSER:?PGUSER is required}"
: "${PGPASSWORD:?PGPASSWORD is required}"
: "${PGDATABASE:?PGDATABASE is required}"
DIR="${BACKUP_DIR:-/backups}"
INTERVAL_H="${BACKUP_INTERVAL_HOURS:-168}"
KEEP_DAYS="${BACKUP_KEEP_DAYS:-35}"

log() { echo "[backup] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

run_once() {
  stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
  final="$DIR/backup-$PGDATABASE-$stamp.dump"
  part="$final.partial"
  mkdir -p "$DIR" || return 1
  # Leftovers of a dump that was killed midway. Older than a day, so a concurrent run is never hit.
  find "$DIR" -name 'backup-*.dump.partial' -mmin +1440 -print -delete | sed 's/^/[backup] removed stale partial /'
  if ! pg_dump --format=custom --no-owner --file="$part"; then
    log "pg_dump FAILED"; rm -f "$part"; return 1
  fi
  if ! pg_restore --list "$part" >/dev/null; then
    log "dump failed verification, discarded"; rm -f "$part"; return 1
  fi
  mv "$part" "$final" || return 1
  log "wrote $final ($(wc -c <"$final") bytes)"
  rc=0
  if ! find "$DIR" -name 'backup-*.dump' -mtime "+$KEEP_DAYS" -print -delete >"$DIR/.pruned"; then
    log "pruning old dumps FAILED (new dump kept)"; rc=1
  fi
  sed 's/^/[backup] pruned /' "$DIR/.pruned"; rm -f "$DIR/.pruned"
  if [ -n "${BACKUP_RCLONE_REMOTE:-}" ]; then
    if rclone copy "$final" "$BACKUP_RCLONE_REMOTE"; then
      log "copied to off-site remote"
    else
      log "off-site copy FAILED (local dump kept)"; rc=1
    fi
  fi
  return "$rc"
}

if [ "${BACKUP_ONCE:-false}" = "true" ]; then
  run_once; exit $?
fi

while true; do
  run_once || log "run failed, next try in ${INTERVAL_H}h"
  sleep "$((INTERVAL_H * 3600))" &
  wait $!
done
