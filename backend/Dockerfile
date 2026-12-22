# #15 A229 reproducible image of the core API. Tests run in CI (mvn verify), not in the image build.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -ntp -q dependency:go-offline
COPY src src
RUN ./mvnw -B -ntp -q -DskipTests package && cp target/medassist-core-*.jar /src/app.jar

FROM eclipse-temurin:21-jre
# PostgreSQL is used only when MEDASSIST_EMBEDDED_DB=true (synthetic demo, see start.sh); otherwise it never starts.
RUN apt-get update && apt-get install -y --no-install-recommends postgresql-common \
  && echo 'create_main_cluster = false' > /etc/postgresql-common/createcluster.conf \
  && apt-get install -y --no-install-recommends postgresql && rm -rf /var/lib/apt/lists/* \
  && useradd --system --no-create-home app && install -d -o app -m 700 /app/pg
COPY --from=build /src/app.jar /app/app.jar
COPY start.sh /app/start.sh
USER app
# An empty cluster; no password: it listens on the container's loopback only and holds synthetic data.
RUN bin=$(echo /usr/lib/postgresql/*/bin) && "$bin/initdb" -D /app/pg -A trust -E UTF8 --locale=C.UTF-8 \
  && echo 'create database medassist' | "$bin/postgres" --single -D /app/pg postgres
EXPOSE 8080
# SYNTHETIC data only (ADR-0003): the app refuses to start in any other data mode.
ENTRYPOINT ["bash", "/app/start.sh"]
