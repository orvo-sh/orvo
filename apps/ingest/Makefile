GO ?= go
SQLC ?= sqlc

.PHONY: build test run run-writer tidy generate

build:
	$(GO) build ./...

test:
	$(GO) test ./...

run:
	set -a; [ ! -f .env ] || . ./.env; set +a; $(GO) run ./cmd/ingest

run-writer:
	set -a; [ ! -f .env ] || . ./.env; set +a; $(GO) run ./cmd/telemetry-writer

tidy:
	$(GO) mod tidy

generate:
	$(SQLC) generate
