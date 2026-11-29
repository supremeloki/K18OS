.PHONY: install verify serve

install:
	npm ci

verify:
	node --check api/state.js
	npm run verify

serve:
	python -m http.server 4173
