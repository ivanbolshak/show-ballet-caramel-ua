# Пакетний менеджер — npm (ADR 0002). Node 24, див. .nvmrc.
# make dev застосовує міграції dbmate до ./data/caramel.db і запускає next dev.
# Змінні оточення — у .env (шаблон .env.example).

TARGET ?= local

.PHONY: help install dev test build prod-local restore-drill

help:
	@echo "make install        - npm ci --ignore-scripts"
	@echo "make dev            - міграції + next dev на http://localhost:3000"
	@echo "make test           - усі тести (vitest)"
	@echo "make build          - продакшн-збірка next"
	@echo "make prod-local     - продовий образ локально з S3-емулятором замість R2"
	@echo "make restore-drill  - бекап → знищення volume → restore (TARGET=local|r2)"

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
