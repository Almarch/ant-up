# For development. That of the server is in deploy/.
python = $(shell conda info --base)/envs/ants/bin/python
port = 8000

.PHONY: run reset showroom token

# goes on with the current world, or makes one, at http://localhost:8000. Another port: make run port=8001
run:
	$(python) manage.py migrate -v 0
	$(python) manage.py new_world --if-empty
	$(python) manage.py build_wiki
	$(python) manage.py runserver localhost:$(port)

# a new world, or the show room, whose token is "showroom". The last world is kept in db.sqlite3.before-reset
reset: world = new_world
showroom: world = seed_showroom
reset showroom:
	if [ -f db.sqlite3 ]; then mv db.sqlite3 db.sqlite3.before-reset; fi
	$(python) manage.py migrate -v 0
	$(python) manage.py $(world) --reset
	$(MAKE) run

# make token sp=dark, thief or amazon: starts a game, even in a full garden
token:
	$(python) manage.py magic_token --sp $(sp)
