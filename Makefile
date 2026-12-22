.PHONY: help assets verify-assets icons font pdfjs clean build build-for build-all docker-build docker-push version

APP_NAME    := expenseowl
DOCKER_USER := tanq16
MODULE      := github.com/tanq16/expenseowl

VERSION ?= dev-build
GOOS    ?= $(shell go env GOOS)
GOARCH  ?= $(shell go env GOARCH)

TAILWIND_VERSION := 4.3.5
LUCIDE_VERSION   := 1.77.0
CHARTJS_VERSION  := 4.6.1
PDFJS_VERSION    := 6.5.438

ICONS := archive archive-restore arrow-down-left arrow-down-up arrow-up-right bell-ring calendar calendar-x \
  chart-line chart-pie check chevron-down chevron-left chevron-right chevron-up chevrons-up-down \
  circle-alert circle-check circle-help coins copy ellipsis equal external-link eye eye-off \
  file-spreadsheet file-text file-up file-x folder folder-open image info key-round layers \
  layout-dashboard list-filter loader-circle lock log-out minus move-horizontal move-vertical \
  octagon-alert paperclip pause pencil piggy-bank play plus receipt-text refresh-cw repeat scroll-text \
  search settings shield shield-check shield-off tag tags trash-2 triangle-alert upload \
  user-check user-minus user-plus user-round users wallet x zoom-in zoom-out

STATIC_DIR := internal/server/static
JS_DIR     := $(STATIC_DIR)/js
CSS_DIR    := $(STATIC_DIR)/css
FONTS_DIR  := $(STATIC_DIR)/fonts
PDFJS_DIR  := $(JS_DIR)/pdfjs
STAMP      := $(STATIC_DIR)/.assets-stamp

TAILWIND_PLATFORM := $(if $(filter Darwin,$(shell uname -s)),macos,linux)-$(if $(filter arm64 aarch64,$(shell uname -m)),arm64,x64)$(if $(wildcard /lib/ld-musl-*),-musl)
TAILWIND     := .tools/tailwindcss-$(TAILWIND_VERSION)-$(TAILWIND_PLATFORM)
TAILWIND_IN  := internal/server/tailwind.css
TAILWIND_OUT := $(CSS_DIR)/tailwind.css
APP_SOURCES  := $(shell find $(STATIC_DIR) \( -path $(JS_DIR) -o -path $(CSS_DIR) \) -prune -o -type f \( -name '*.html' -o -name '*.js' \) -print 2>/dev/null)

# Google Fonts serves woff2 only to a browser User-Agent and ttf to any other.
UA := Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36

CYAN  := \033[0;36m
GREEN := \033[0;32m
NC    := \033[0m

help: ## Show this help
	@echo "$(CYAN)Available targets:$(NC)"
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  $(GREEN)%-20s$(NC) %s\n", $$1, $$2}'

.DEFAULT_GOAL := help

assets: $(STAMP) $(TAILWIND_OUT) ## Download pinned frontend assets and compile the stylesheet (never committed)
	@:

$(STAMP): $(MAKEFILE_LIST)
	@mkdir -p $(JS_DIR) $(CSS_DIR) $(FONTS_DIR)
	@$(MAKE) --no-print-directory icons
	@curl -sfL "https://cdn.jsdelivr.net/npm/chart.js@$(CHARTJS_VERSION)/dist/chart.umd.js" -o "$(JS_DIR)/chart.umd.js"
	@$(MAKE) --no-print-directory pdfjs
	@$(MAKE) --no-print-directory font FAMILY="Inter" SLUG=inter WEIGHTS="400;500;600;700"
	@$(MAKE) --no-print-directory font FAMILY="Google+Sans" SLUG=google-sans WEIGHTS="400;500;700"
	@$(MAKE) --no-print-directory font FAMILY="JetBrains+Mono" SLUG=jetbrains-mono WEIGHTS="400;700"
	@touch $(STAMP)
	@echo "$(GREEN)Assets downloaded$(NC)"

font:
	@curl -sfL -H "User-Agent: $(UA)" \
	  "https://fonts.googleapis.com/css2?family=$(FAMILY):wght@$(WEIGHTS)&display=swap" \
	  -o "$(CSS_DIR)/$(SLUG).raw"
	@awk -v slug="$(SLUG)" -v css="$(CSS_DIR)/$(SLUG).css" ' \
	  /^\/\* /{keep = ($$0 ~ /^\/\* latin(-ext)? \*\/$$/)} \
	  !keep {next} \
	  match($$0, /https:\/\/fonts\.gstatic\.com\/[^)]*/) { \
	    url = substr($$0, RSTART, RLENGTH); \
	    if (!(url in name)) { name[url] = slug "-" (++n) ".woff2"; print url, name[url] } \
	    $$0 = substr($$0, 1, RSTART - 1) "/static/fonts/" name[url] substr($$0, RSTART + RLENGTH) \
	  } \
	  {print > css}' "$(CSS_DIR)/$(SLUG).raw" \
	  | xargs -P 8 -n 2 sh -c 'curl -sfL "$$1" -o "$(FONTS_DIR)/$$2"' _
	@rm -f "$(CSS_DIR)/$(SLUG).raw"

icons:
	@set -e; out="$(JS_DIR)/icons.js.part"; trap 'rm -f "$$out"' EXIT; \
	printf '/* @license lucide-static %s - ISC */\nconst ICONS = {\n' "$(LUCIDE_VERSION)" > "$$out"; \
	for n in $(ICONS); do \
	  svg="$$(curl -sfL "https://cdn.jsdelivr.net/npm/lucide-static@$(LUCIDE_VERSION)/icons/$$n.svg")" || { echo "icon $$n is not in lucide-static $(LUCIDE_VERSION)"; exit 1; }; \
	  printf "    '%s': '%s',\n" "$$n" "$$(printf '%s' "$$svg" | grep -v '^<!--' | tr -s ' \n' ' ')" >> "$$out"; \
	done; \
	echo '};' >> "$$out"; \
	mv "$$out" "$(JS_DIR)/icons.js"

$(TAILWIND):
	@mkdir -p .tools
	@curl -sfL "https://github.com/tailwindlabs/tailwindcss/releases/download/v$(TAILWIND_VERSION)/tailwindcss-$(TAILWIND_PLATFORM)" -o "$@.part"
	@chmod +x "$@.part" && mv "$@.part" "$@"

$(TAILWIND_OUT): $(TAILWIND) $(TAILWIND_IN) $(APP_SOURCES) $(STAMP)
	@$(TAILWIND) -i $(TAILWIND_IN) -o $@ --minify --silent && touch $@

pdfjs:
	@mkdir -p $(PDFJS_DIR)/build $(PDFJS_DIR)/web/images $(PDFJS_DIR)/wasm
	@set -e; for f in build/pdf.min.mjs build/pdf.worker.min.mjs web/pdf_viewer.mjs web/pdf_viewer.css web/images/loading-icon.gif wasm/openjpeg.wasm wasm/jbig2.wasm wasm/qcms_bg.wasm; do \
	  curl -sfL "https://cdn.jsdelivr.net/npm/pdfjs-dist@$(PDFJS_VERSION)/$$f" -o "$(PDFJS_DIR)/$$f"; \
	done

verify-assets: ## Fail early if the embedded tree is missing an asset
	@test -s $(TAILWIND_OUT) || (echo "tailwind.css missing, run 'make assets'" && exit 1)
	@test -s $(JS_DIR)/icons.js || (echo "icons.js missing, run 'make assets'" && exit 1)
	@test -s $(JS_DIR)/chart.umd.js || (echo "chart.umd.js missing, run 'make assets'" && exit 1)
	@test -s $(PDFJS_DIR)/build/pdf.min.mjs || (echo "pdf.min.mjs missing, run 'make assets'" && exit 1)
	@test -s $(CSS_DIR)/inter.css || (echo "inter.css missing, run 'make assets'" && exit 1)
	@test -s $(CSS_DIR)/google-sans.css || (echo "google-sans.css missing, run 'make assets'" && exit 1)
	@test -s $(CSS_DIR)/jetbrains-mono.css || (echo "jetbrains-mono.css missing, run 'make assets'" && exit 1)

clean: ## Remove built binaries and downloaded assets
	@rm -f $(APP_NAME) $(APP_NAME)-* $(STAMP)
	@rm -rf $(JS_DIR) $(CSS_DIR) $(FONTS_DIR)
	@echo "$(GREEN)Cleaned$(NC)"

build: assets verify-assets ## Build for the current platform
	@go build -ldflags="-s -w -X 'main.Version=$(VERSION)'" -o $(APP_NAME) .
	@echo "$(GREEN)Built: ./$(APP_NAME)$(NC)"

build-for: verify-assets ## Build for a specific GOOS/GOARCH
	@CGO_ENABLED=0 GOOS=$(GOOS) GOARCH=$(GOARCH) go build \
	  -ldflags="-s -w -X 'main.Version=$(VERSION)'" \
	  -o $(APP_NAME)-$(GOOS)-$(GOARCH) .
	@echo "$(GREEN)Built: ./$(APP_NAME)-$(GOOS)-$(GOARCH)$(NC)"

build-all: assets verify-assets ## Build every platform binary
	@$(MAKE) build-for GOOS=linux  GOARCH=amd64
	@$(MAKE) build-for GOOS=linux  GOARCH=arm64
	@$(MAKE) build-for GOOS=darwin GOARCH=amd64
	@$(MAKE) build-for GOOS=darwin GOARCH=arm64

docker-build: ## Build the container image for this machine
	@docker build --build-arg VERSION=$(VERSION) -t $(DOCKER_USER)/$(APP_NAME):$(VERSION) .
	@docker tag $(DOCKER_USER)/$(APP_NAME):$(VERSION) $(DOCKER_USER)/$(APP_NAME):latest

docker-push: ## Build linux/amd64 and linux/arm64 and push one manifest
	@docker buildx build --platform linux/amd64,linux/arm64 \
	  --build-arg VERSION=$(VERSION) \
	  -t $(DOCKER_USER)/$(APP_NAME):$(VERSION) \
	  -t $(DOCKER_USER)/$(APP_NAME):latest \
	  --push .

version: ## Print the next version, derived from the last commit message
	@LATEST_TAG=$$(git tag --sort=-v:refname | head -n1 || echo "0.0.0"); \
	LATEST_TAG=$${LATEST_TAG#v}; \
	MAJOR=$$(echo "$$LATEST_TAG" | cut -d. -f1); \
	MINOR=$$(echo "$$LATEST_TAG" | cut -d. -f2); \
	PATCH=$$(echo "$$LATEST_TAG" | cut -d. -f3); \
	MAJOR=$${MAJOR:-0}; MINOR=$${MINOR:-0}; PATCH=$${PATCH:-0}; \
	COMMIT_MSG="$$(git log -1 --pretty=%B)"; \
	if echo "$$COMMIT_MSG" | grep -q "\[major-release\]"; then \
		MAJOR=$$((MAJOR + 1)); MINOR=0; PATCH=0; \
	elif echo "$$COMMIT_MSG" | grep -q "\[minor-release\]"; then \
		MINOR=$$((MINOR + 1)); PATCH=0; \
	else \
		PATCH=$$((PATCH + 1)); \
	fi; \
	echo "v$${MAJOR}.$${MINOR}.$${PATCH}"
