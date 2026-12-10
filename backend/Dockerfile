# #15 A229 reproducible image of the core API. Tests run in CI (mvn verify), not in the image build.
FROM eclipse-temurin:21-jdk AS build
WORKDIR /src
COPY .mvn .mvn
COPY mvnw pom.xml ./
RUN chmod +x mvnw && ./mvnw -B -ntp -q dependency:go-offline
COPY src src
RUN ./mvnw -B -ntp -q -DskipTests package && cp target/medassist-core-*.jar /src/app.jar

FROM eclipse-temurin:21-jre
RUN useradd --system --no-create-home app
COPY --from=build /src/app.jar /app/app.jar
USER app
EXPOSE 8080
# SYNTHETIC data only (ADR-0003): the app refuses to start in any other data mode.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75", "-jar", "/app/app.jar"]
