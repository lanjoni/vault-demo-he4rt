.DEFAULT_GOAL := help
.PHONY: help up init bootstrap seed demo native native-stop dev dev-stop web web-dev down clean status test lint e2e policy-test

help: ## Mostra os comandos disponíveis
	@awk 'BEGIN {FS = ":.*## "} /^[a-z0-9-]+:.*## / {printf "  %-13s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

up: ## Sobe Vault (Raft) e frontend pelo Docker Compose
	docker compose up --build -d

init: ## Inicializa uma vez e deslacra o Vault com duas shares (requer curl)
	infra/scripts/init-unseal.sh

bootstrap: ## Configura engines, auth, policies, usuários e Transit
	infra/scripts/bootstrap.sh

seed: ## Popula o KV v2 com segredos fictícios e versões
	infra/scripts/seed.sh

# Receitas em ordem: init precisa do listener, bootstrap precisa da barreira aberta.
demo: ## Sobe, deslacra e popula a demo pelo Docker Compose
	$(MAKE) up
	$(MAKE) init
	$(MAKE) bootstrap
	$(MAKE) seed

native: ## Sobe o Vault nativo persistente, deslacra e popula
	infra/scripts/run-native.sh
	VAULT_ADDR=http://127.0.0.1:8200 $(MAKE) init
	VAULT_ADDR=http://127.0.0.1:8200 $(MAKE) bootstrap
	VAULT_ADDR=http://127.0.0.1:8200 $(MAKE) seed

native-stop: ## Para o Vault nativo sem apagar dados Raft
	infra/scripts/run-native.sh stop

dev: ## Sobe e popula um Vault descartável em memória
	infra/scripts/dev.sh

dev-stop: ## Para o Vault dev (os dados em memória somem)
	infra/scripts/dev.sh stop

web: ## Sobe o frontend servido por Nginx no Compose
	docker compose up -d --build web

web-dev: ## Roda o Vite local com proxy para o Vault
	cd frontend && npm run dev

down: ## Para o Compose sem remover o volume de dados
	docker compose down

# Apagar o storage exige descartar também as shares daquele Vault.
clean: ## Apaga volumes e estado local da demo; exige CONFIRM=1
	@test "$(CONFIRM)" = 1 || { printf '%s\n' 'Operação destrutiva. Execute make clean CONFIRM=1 para confirmar.' >&2; exit 1; }
	$(MAKE) native-stop dev-stop -j1
	@if command -v docker >/dev/null 2>&1; then docker compose down --volumes; fi
	rm -rf -- .vault-data .vault

status: ## Mostra o estado do Vault (incluindo seal)
	@bash -c 'source infra/scripts/common.sh; vault_cli status'

policy-test: ## Verifica as policies na API do Vault já populado
	bash infra/scripts/policy-test.sh

test: ## Roda testes unitários e valida os links dos guias
	cd frontend && npm test

lint: ## Verifica lint e formatação do frontend
	cd frontend && npm run lint

# O navegador usa o proxy já em execução; BASE_URL troca Vite por Nginx.
e2e: ## Roda Playwright contra a demo já inicializada e populada
	cd frontend && npm run e2e
