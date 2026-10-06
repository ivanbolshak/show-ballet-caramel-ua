# Пакетний менеджер — npm (ADR 0002). Node 24, див. .nvmrc.
# make dev застосовує міграції dbmate до ./data/caramel.db і запускає next dev.
# Змінні оточення — у .env (шаблон .env.example).

TARGET ?= local

.PHONY: help install dev test build prod-local restore-drill verify verify-syntax verify-devcontainer verify-whitelist verify-firewall verify-sandbox

help:
	@echo "make install        - npm ci --ignore-scripts"
	@echo "make dev            - міграції + next dev на http://localhost:3000"
	@echo "make test           - усі тести (vitest)"
	@echo "make build          - продакшн-збірка next"
	@echo "make prod-local     - продовий образ локально з S3-емулятором замість R2"
	@echo "make restore-drill  - бекап → знищення volume → restore (TARGET=local|r2)"
	@echo "make verify         - перевірки конфігу devcontainer і фаєрвола"

install:
	npm ci --ignore-scripts

dev:
	npm run dev

test:
	npm test

build:
	npm run build

prod-local:
	CARAMEL_IMAGE=caramel-local IMAGE_TAG=dev docker compose -f docker-compose.yml -f docker-compose.local.yml up --build

restore-drill:
	scripts/restore-drill.sh --target $(TARGET)

verify: verify-syntax
	@echo ""
	@echo "=== Verify Caramel devcontainer ==="
	@if command -v iptables >/dev/null 2>&1; then \
		$(MAKE) --no-print-directory verify-firewall; \
	else \
		echo "SKIP: iptables немає — тест фаєрвола запускається ВСЕРЕДИНІ devcontainer"; \
	fi

verify-syntax:
	@echo "=== Syntax checks ==="
	@python3 -m json.tool < .claude/settings.json > /dev/null && echo "OK: .claude/settings.json valid"
	@python3 -m json.tool < .devcontainer/devcontainer.json > /dev/null && echo "OK: .devcontainer/devcontainer.json valid"
	@bash -n .devcontainer/init-firewall.sh && echo "OK: init-firewall.sh syntax valid"
	@bash -n scripts/devcontainer/firewall.test.sh && echo "OK: firewall.test.sh syntax valid"
	@bash -n scripts/devcontainer/sandbox-leak.test.sh && echo "OK: sandbox-leak.test.sh syntax valid"
	@bash -n scripts/restore-drill.sh && echo "OK: restore-drill.sh syntax valid"
	@$(MAKE) --no-print-directory verify-devcontainer
	@$(MAKE) --no-print-directory verify-whitelist

verify-devcontainer:
	@bash scripts/devcontainer/validate-devcontainer.sh

verify-whitelist:
	@bash scripts/devcontainer/validate-whitelist.sh

verify-firewall:
	@bash scripts/devcontainer/firewall.test.sh

verify-sandbox:
	@bash scripts/devcontainer/sandbox-leak.test.sh
