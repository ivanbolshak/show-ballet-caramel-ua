# Пакетний менеджер не вибрано: не знаю, потрібне рішення.
# Задай його явно: make dev PM=<менеджер>
# Припущення: у корені є скрипти dev і test, які запускають бекенд і фронтенд.
# Postgres і MinIO мають бути запущені до make dev (спосіб запуску: не знаю, потрібне рішення).

PM ?=

.PHONY: help dev test check-pm

help:
	@echo "make dev   - запустити бекенд і фронтенд у режимі розробки"
	@echo "make test  - запустити всі тести"

check-pm:
	@test -n "$(PM)" || { echo "не знаю, потрібне рішення: пакетний менеджер (запусти з PM=...)"; exit 1; }

dev: check-pm
	$(PM) run dev

test: check-pm
	$(PM) run test
