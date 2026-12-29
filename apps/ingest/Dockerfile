FROM golang:1.24.5 AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY . .
ARG TARGETOS=linux
ARG TARGETARCH
RUN --mount=type=cache,target=/go/pkg/mod \
  --mount=type=cache,target=/root/.cache/go-build \
  mkdir -p /out && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o /out/ ./cmd/ingest ./cmd/telemetry-writer

FROM gcr.io/distroless/base-debian12 AS runtime
ARG ORVO_BUILD_SHA
ENV ORVO_BUILD_SHA=$ORVO_BUILD_SHA
HEALTHCHECK --interval=5s --timeout=4s --retries=3 CMD ["/service", "healthcheck"]
ENTRYPOINT ["/service"]

FROM runtime AS ingest
COPY --from=builder /out/ingest /service
EXPOSE 4318

FROM runtime AS telemetry-writer
COPY --from=builder /out/telemetry-writer /service
COPY config/telemetry.local.json /etc/orvo/telemetry.json
EXPOSE 4319
