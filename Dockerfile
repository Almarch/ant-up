# the engine, compiled where there is a compiler
FROM python:3.13 AS engine
WORKDIR /app/game
COPY game/engine.cpp game/build.py ./
RUN python build.py

FROM python:3.13-slim
LABEL org.opencontainers.image.source=https://github.com/almarch/ant-up
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
COPY --from=engine /app/game/_engine.* game/
RUN python -c "import game._engine"
RUN useradd player && mkdir /data && chown player /data
USER player
VOLUME /data
ENV DEBUG=0 DATABASE=/data/db.sqlite3 PYTHONUNBUFFERED=1
EXPOSE 8000
# The world lives in the memory of one process: never more than one worker.
CMD ["sh", "-c", "python manage.py migrate -v 0 && python manage.py new_world --if-empty && exec gunicorn config.wsgi --bind 0.0.0.0:8000 --workers 1 --threads 16"]
