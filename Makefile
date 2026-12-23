.PHONY: install dev demo test lint coverage docker-build docker-up docker-down screenshots

install:        ## Install dev dependencies (tests, lint)
	npm ci

dev:            ## Run with auto-reload (uses .env if present)
	npm run dev

demo:           ## Offline demo: mock voice + seeded synthetic jobs
	npm run demo

test:           ## Run the vitest suite
	npm test

lint:
	npm run lint

coverage:
	npm run coverage

docker-build:
	docker build -t kaamsaathi:latest .

docker-up:
	docker compose up --build -d

docker-down:
	docker compose down

screenshots:    ## Needs the app running on :3000 and Chrome installed
	CHROME_PATH=$${CHROME_PATH:-/usr/bin/google-chrome} npm run screenshots
