FROM --platform=$BUILDPLATFORM golang:1.27.4-alpine AS builder

WORKDIR /app

RUN apk add --no-cache git curl make libstdc++

COPY go.mod go.sum ./
RUN go mod download

COPY . .

ARG TARGETOS TARGETARCH VERSION=dev-build

RUN make assets && \
    CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build \
      -ldflags="-s -w -X 'main.Version=${VERSION}'" \
      -o /app/expenseowl .

FROM alpine:3.24.4

RUN apk add --no-cache ca-certificates tzdata

WORKDIR /app
COPY --from=builder /app/expenseowl .

ENV HOME=/data
VOLUME ["/config", "/data"]
EXPOSE 8080
ENTRYPOINT ["./expenseowl"]
CMD ["-config", "/config", "-data", "/data", "-listen", "0.0.0.0:8080"]
