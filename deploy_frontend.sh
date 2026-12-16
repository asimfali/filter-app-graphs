#!/bin/bash

set -e

# /opt/tmdata-frontend/ — намеренно НЕ под /opt/tmdata: туда каждый backend-деплой
# (drf_catalog_service/deploy.sh) делает `rsync -a --delete`, и всё, что не в его
# --exclude, стирается на следующем же деплое бэкенда. Отдельная директория рядом —
# rsync бэкенда её вообще не видит, никакой exclude не нужен и не может протухнуть.
FRONTEND_DIR="/opt/tmdata-frontend/graphs"
DEV_DIR="$(pwd)"
GIT_REMOTE="local"
GIT_REMOTE_URL="${LOCAL_REMOTE_URL:-ssh://wms@192.168.0.125/home/wms/git-repos/tmdata/filter-app-graphs.git}"
TMDATA_USER="tmdata"

# Не зависать на недоступном SSH-remote (на сервере мог остаться старый IP).
export GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o ConnectTimeout=15}"

echo "=== FRONTEND-GRAPHS DEPLOY: $(date) ==="

# Чиним адрес local-remote, если он остался от старого IP/другого клона.
if git remote get-url "$GIT_REMOTE" >/dev/null 2>&1; then
    git remote set-url "$GIT_REMOTE" "$GIT_REMOTE_URL"
else
    git remote add "$GIT_REMOTE" "$GIT_REMOTE_URL"
fi

# Обновление кода
echo "→ Обновление кода..."
# Если на сервере руками запускали npm install, он мог переписать lock — сбрасываем,
# иначе pull упрётся в конфликт. Штатная сборка ниже (npm ci) lock не меняет.
git checkout -- package-lock.json
git pull "$GIT_REMOTE" prod
echo "  ✓ $(git log -1 --oneline)"

# Сборка идёт на Node из /opt/node24 (если есть): системный node может быть 18,
# а dev-зависимости Vite/Tailwind требуют Node >= 20.
NODE_HOME="${NODE_HOME:-/opt/node24}"
if [ -x "$NODE_HOME/bin/node" ]; then
    export PATH="$NODE_HOME/bin:$PATH"
fi
if ! command -v node >/dev/null 2>&1; then
    echo "Ошибка: node не найден. Установите Node 22/24 или задайте NODE_HOME=..."
    exit 1
fi
node_major="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$node_major" -lt 20 ]; then
    echo "Ошибка: node $(node -v) не подходит, нужен >= 20 (dev-зависимости Vite/Tailwind)."
    echo "Проверьте PATH/NODE_HOME (например, /opt/node24/bin)."
    exit 1
fi
echo "  Node $(node -v), npm $(npm -v)"

# Установка зависимостей и сборка
echo "→ Сборка frontend..."
if [ "${CLEAN_INSTALL:-0}" = "1" ]; then
    echo "  → Чистая установка..."
    rm -rf node_modules
    npm cache clean --force
fi
# npm ci ставит строго по package-lock.json и не переписывает его.
# prefer-offline/таймауты — чтобы деплой не зависал на сетевых запросах registry.
npm ci --legacy-peer-deps --prefer-offline --no-audit --no-fund \
    --fetch-timeout=60000 --fetch-retries=2
npm run build
echo "  ✓ Сборка завершена"

# Синхронизация dist в продакшн
echo "→ Синхронизация в $FRONTEND_DIR..."
sudo mkdir -p "$FRONTEND_DIR"
sudo rsync -a --delete "$DEV_DIR/dist/" "$FRONTEND_DIR/dist/"
sudo chown -R "$TMDATA_USER:$TMDATA_USER" "$FRONTEND_DIR"
echo "  ✓ Готово"

# Перезапуск nginx
sudo systemctl reload nginx

echo "=== FRONTEND-GRAPHS DEPLOY DONE: $(date) ==="
