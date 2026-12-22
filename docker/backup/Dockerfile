# Backup job image: pg_dump (Postgres 16 client, matches the server) plus rclone for the
# optional off-site copy.
FROM postgres:16-alpine
RUN apk add --no-cache rclone tini
COPY docker/backup/backup.sh /usr/local/bin/backup.sh
RUN chmod +x /usr/local/bin/backup.sh \
 && mkdir -p /backups && chown postgres:postgres /backups
USER postgres
ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/backup.sh"]
