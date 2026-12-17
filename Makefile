.DEFAULT_GOAL := help

.PHONY: help install desktop www build-desktop build-www format format-check lint typecheck check-rust check test sdk-generate

help: ## List development commands
	@printf '%s\n' 'Usage: make <target>' ''
	@awk 'BEGIN { FS = ": .*## " } /^[a-z][a-z-]*: .*## / { printf "  %-16s %s\n", $$1, $$2 }' $(MAKEFILE_LIST)

install: ## Install JavaScript dependencies from bun.lock
	bun install --frozen-lockfile

desktop: ## Start the Tauri desktop app in development mode
	bun run dev

www: ## Start the Next.js development server
	bun run --cwd apps/www dev

build-desktop: ## Build and bundle the desktop app
	bun run build

build-www: ## Build the website for production
	bun run --cwd apps/www build

format: ## Format frontend, shared packages, and Rust workspace code
	bun run format
	cargo fmt --all

format-check: ## Check formatting for frontend, shared packages, and Rust workspace code
	bun run format:check
	cargo fmt --all --check

lint: ## Lint frontend and shared packages
	bun run lint

typecheck: ## Check TypeScript across all workspaces
	bun run typecheck

check-rust: ## Check the Rust workspace against Cargo.lock
	cargo check --workspace --locked

check: format-check lint typecheck check-rust ## Run formatting, lint, TypeScript, and Rust checks

test: ## Run the Rust workspace tests
	cargo test --workspace --locked

sdk-generate: ## Regenerate the TypeScript IPC bindings from Rust
	bun run sdk:generate
