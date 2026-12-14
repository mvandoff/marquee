#!/bin/bash
# Bring the box to origin/main and restart the app. Runs as root on the box: on first boot
# (with --seed, to fill the new database) and from infra/deploy.sh on the Mac.
set -euo pipefail

app=/srv/marquee

as_marquee() {
  runuser -u marquee -- env HOME=/var/lib/marquee PATH=/usr/local/bin:/usr/bin:/bin "$@"
}

# The db: scripts need DATABASE_URL, from the same env file the service reads.
with_database() {
  as_marquee bash -c 'set -a; . /etc/marquee/env; set +a; exec "$@"' bash "$@"
}

cd "$app"

echo "== fetch origin/main"
as_marquee git fetch --quiet origin main
as_marquee git reset --hard --quiet origin/main

echo "== bun install"
as_marquee bun install --frozen-lockfile 2>&1 | tail -n 5

echo "== bun run build"
as_marquee bun run build 2>&1 | tail -n 15

echo "== bun run db:migrate"
with_database bun run db:migrate

if [ "${1:-}" = "--seed" ]; then
  echo "== bun run db:seed"
  with_database bun run db:seed
fi

echo "== restart marquee"
systemctl restart marquee

# Up once it answers on port 3000 below a 4xx.
for _ in $(seq 1 60); do
  if curl -fsS -o /dev/null http://127.0.0.1:3000/ 2>/dev/null; then
    echo "== live: $(as_marquee git log -1 --format='%h %s')"
    exit 0
  fi
  sleep 1
done

echo "marquee didn't answer on port 3000 within a minute:" >&2
journalctl -u marquee -n 30 --no-pager >&2
exit 1
