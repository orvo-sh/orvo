FROM golang:1.24.5 AS builder

WORKDIR /src

COPY go.mod go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download

COPY . .
ARG TARGETOS=linux
ARG TARGETARCH
ARG SERVICE=ingest
RUN --mount=type=cache,target=/go/pkg/mod \
  --mount=type=cache,target=/root/.cache/go-build \
  CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -o /out/service ./cmd/${SERVICE}

FROM gcr.io/distroless/base-debian12

ARG ORVO_BUILD_SHA
ENV ORVO_BUILD_SHA=$ORVO_BUILD_SHA

COPY --from=builder /out/service /service

EXPOSE 4318

HEALTHCHECK --interval=5s --timeout=4s --retries=3 CMD ["/service", "healthcheck"]

ENTRYPOINT ["/service"]
