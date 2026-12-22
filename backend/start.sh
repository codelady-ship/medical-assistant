#!/usr/bin/env bash
# Starts the core API. By default it uses the external database from DB_URL / DB_*.
# MEDASSIST_EMBEDDED_DB=true (SYNTHETIC demo only): a small throwaway PostgreSQL inside this container.
# A new container starts again from the synthetic seed (on Render: after every sleep or deploy). Never use it for a real deployment.
set -euo pipefail

if [ "${MEDASSIST_EMBEDDED_DB:-false}" != true ]; then
  exec java -XX:MaxRAMPercentage=75 -jar /app/app.jar
fi
if [ "${MEDASSIST_DATA_MODE:-synthetic}" != synthetic ]; then
  echo "MEDASSIST_EMBEDDED_DB is for synthetic data only: set DB_URL to a real database." >&2
  exit 1
fi

bin=$(echo /usr/lib/postgresql/*/bin)
pids=()
stop() { trap - TERM INT; kill "${pids[@]}" 2>/dev/null || true; wait || true; }
trap 'stop; exit 143' TERM INT

# Loopback only, no sockets; sized for a 512 MB instance; no durability, because the data is disposable.
"$bin/postgres" -D /app/pg -c listen_addresses=127.0.0.1 -c port=5432 -c unix_socket_directories= \
  -c shared_buffers=16MB -c max_connections=20 -c fsync=off -c synchronous_commit=off -c full_page_writes=off &
pids+=($!)
ready=false
# Up to 3 minutes: a free instance has a tenth of a CPU. Stop early if PostgreSQL has already ended.
for _ in $(seq 1 180); do
  "$bin/pg_isready" -q -h 127.0.0.1 -p 5432 && { ready=true; break; }
  kill -0 "${pids[0]}" 2>/dev/null || break
  sleep 1
done
[ "$ready" = true ] || { echo "Embedded PostgreSQL did not start." >&2; stop; exit 1; }

# These win over any DB_* value left over from an external database.
export DB_URL=jdbc:postgresql://127.0.0.1:5432/medassist DB_USER=medassist DB_PASSWORD=
export SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE=5
java -XX:MaxRAMPercentage=50 -jar /app/app.jar &
pids+=($!)

# If either process ends, the container ends, and the host restarts it.
code=0; wait -n || code=$?
stop
exit "$code"
