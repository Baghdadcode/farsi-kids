# syntax=docker/dockerfile:1
FROM rust:1-slim-bookworm AS build
WORKDIR /src/backend
COPY backend/Cargo.toml backend/Cargo.lock ./
# Bygg beroenden separat för snabbare ombyggen.
RUN mkdir src && echo 'fn main() {}' > src/main.rs && touch src/lib.rs \
    && cargo build --release --locked 2>/dev/null || true
COPY backend/ ./
COPY content/ /src/content/
COPY docs/ /src/docs/
RUN touch src/main.rs src/lib.rs && cargo build --release --locked

# Teststeg: docker compose --profile test run --rm backend-tests
FROM build AS test
ENV REQUIRE_DB_TESTS=1
CMD ["cargo", "test", "--release", "--locked"]

FROM debian:bookworm-slim AS runtime
RUN useradd --system --uid 10001 app
COPY --from=build /src/backend/target/release/farsi-backend /usr/local/bin/farsi-backend
COPY content/ /app/content/
ENV CONTENT_DIR=/app/content BIND_ADDR=0.0.0.0:8000 RUST_LOG=info
USER app
EXPOSE 8000
CMD ["farsi-backend"]
