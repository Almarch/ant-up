# On the server, from this folder.
.PHONY: up cert update down logs check token backup

# start, or apply a change of the configuration
up: .env
	docker compose up -d

.env:
	echo "SECRET_KEY=$$(openssl rand -hex 32)" > .env
	chmod 600 .env

# the first certificate: once, before the first `make up`
cert: .env
	docker compose run --rm -p 80:80 certbot 'certbot certonly --standalone --cert-name ant-up -d $$DOMAIN --agree-tos --register-unsafely-without-email -n'

# the last release. A line VERSION=0.1.0 in .env holds on to that one
update:
	docker compose pull
	docker compose up -d

down:
	docker compose down

logs:
	docker compose logs -f --tail 100

# who plays, since when, and with what
check:
	docker compose exec app python manage.py check_players

# make token sp=dark, thief or amazon: starts a game, even in a full garden
token:
	docker compose exec app python manage.py magic_token --sp $(sp)

# into backups/, while the game goes on
backup:
	mkdir -p backups
	docker compose exec app python manage.py backup /data/backup.sqlite3
	docker compose cp app:/data/backup.sqlite3 backups/$$(date +%F-%H%M).sqlite3
