.PHONY: up down logs status install train bench selfscan deepfake-data deepfake-train deepfake-bench mongo-up mongo-down clean

ROOT       := $(CURDIR)
ML_DIR     := $(ROOT)/ml-service
DF_DIR     := $(ROOT)/deepfake-service
SERVER_DIR := $(ROOT)/server
PID_DIR    := $(ROOT)/.run
LOG_DIR    := $(ROOT)/.logs

MONGO_NAME := securai-mongo
MONGO_IMG  := mongo:7

$(PID_DIR) $(LOG_DIR):
	@mkdir -p $@

## up: install deps if missing, start mongo, ml-service, backend, frontend
up: install mongo-up $(PID_DIR) $(LOG_DIR)
	@echo ">> starting ML service (http://localhost:5001)"
	@cd $(ML_DIR) && nohup .venv/bin/python app.py >$(LOG_DIR)/ml.log 2>&1 & echo $$! >$(PID_DIR)/ml.pid
	@echo ">> starting deepfake service (http://localhost:5002)"
	@cd $(DF_DIR) && HOST=127.0.0.1 nohup .venv/bin/python app.py >$(LOG_DIR)/deepfake.log 2>&1 & echo $$! >$(PID_DIR)/deepfake.pid
	@echo ">> starting backend (http://localhost:5000)"
	@cd $(SERVER_DIR) && nohup npm run dev >$(LOG_DIR)/server.log 2>&1 & echo $$! >$(PID_DIR)/server.pid
	@echo ">> starting frontend (http://localhost:3000)"
	@cd $(ROOT) && nohup npm run dev >$(LOG_DIR)/frontend.log 2>&1 & echo $$! >$(PID_DIR)/frontend.pid
	@sleep 3
	@$(MAKE) -s status
	@echo ""
	@echo "All services started. Use 'make logs' to tail, 'make down' to stop."

## down: stop all services and mongo container
down:
	@for svc in frontend server ml deepfake; do \
	  if [ -f $(PID_DIR)/$$svc.pid ]; then \
	    pid=$$(cat $(PID_DIR)/$$svc.pid); \
	    if kill -0 $$pid 2>/dev/null; then \
	      echo ">> stopping $$svc (pid $$pid)"; \
	      pkill -P $$pid 2>/dev/null || true; \
	      kill $$pid 2>/dev/null || true; \
	    fi; \
	    rm -f $(PID_DIR)/$$svc.pid; \
	  fi; \
	done
	@# belt-and-suspenders: kill anything still bound to our dev ports
	@for port in 3000 5000 5001 5002; do \
	  pid=$$(lsof -tiTCP:$$port -sTCP:LISTEN 2>/dev/null); \
	  if [ -n "$$pid" ]; then echo ">> killing leftover pid $$pid on :$$port"; kill $$pid 2>/dev/null || true; fi; \
	done
	@$(MAKE) -s mongo-down

## logs: tail all service logs
logs:
	@tail -n 50 -F $(LOG_DIR)/ml.log $(LOG_DIR)/deepfake.log $(LOG_DIR)/server.log $(LOG_DIR)/frontend.log

## status: show health of each service
status:
	@printf "mongo    : "; docker ps --filter name=^$(MONGO_NAME)$$ --format '{{.Status}}' | grep -q Up && echo "up" || echo "down"
	@printf "ml:5001  : "; curl -fsS http://localhost:5001/health >/dev/null 2>&1 && echo "up" || echo "down"
	@printf "deepfake : "; curl -fsS http://localhost:5002/health >/dev/null 2>&1 && echo "up" || echo "down"
	@printf "api:5000 : "; code=$$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/ 2>/dev/null); echo $$code | grep -qE '^(200|404)$$' && echo "up" || echo "down"
	@printf "web:3000 : "; curl -fsS -o /dev/null http://localhost:3000/ && echo "up" || echo "down"

## install: install all deps (idempotent — skips if already installed)
install:
	@if [ ! -d $(ROOT)/node_modules ]; then echo ">> npm install (frontend)"; cd $(ROOT) && npm install; fi
	@if [ ! -d $(SERVER_DIR)/node_modules ]; then echo ">> npm install (server)"; cd $(SERVER_DIR) && npm install; fi
	@if [ ! -d $(ML_DIR)/.venv ]; then \
	  echo ">> creating python venv + installing requirements"; \
	  cd $(ML_DIR) && python -m venv .venv && .venv/bin/pip install -r requirements.txt; \
	fi
	@if [ ! -d $(DF_DIR)/.venv ]; then \
	  echo ">> creating deepfake venv (this pulls torch - a few hundred MB)"; \
	  cd $(DF_DIR) && python -m venv .venv && .venv/bin/pip install -r requirements.txt; \
	fi
	@if [ ! -f $(ML_DIR)/vulnerability_model.pkl ]; then $(MAKE) -s train; fi
	@if [ ! -f $(ROOT)/.env ]; then \
	  echo ">> writing default .env files"; \
	  secret=$$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"); \
	  printf 'VITE_API_URL=http://localhost:5000/api\n' > $(ROOT)/.env; \
	  printf 'SERVER_PORT=5000\nMONGO_URI=mongodb://localhost:27017/securai\nJWT_SECRET=%s\nML_SERVICE_URL=http://localhost:5001\nCORS_ORIGIN=http://localhost:3000\n' "$$secret" > $(SERVER_DIR)/.env; \
	fi

## bench: run the static-analyzer benchmark (development + held-out sets)
bench:
	@cd $(SERVER_DIR) && npm run bench

## selfscan: run the analyzer over this repository
selfscan:
	@cd $(SERVER_DIR) && npm run selfscan

## train: (re)train the ML model
train:
	@echo ">> training ML model"
	@cd $(ML_DIR) && .venv/bin/python train.py

## deepfake-data: download the deepfake evaluation dataset (~1.5 GB)
deepfake-data:
	@cd $(DF_DIR) && .venv/bin/python download_data.py

## deepfake-train: train the deepfake model (CPU; roughly an hour)
deepfake-train:
	@cd $(DF_DIR) && .venv/bin/python train.py

## deepfake-bench: forensics vs model vs fused, plus robustness curves
deepfake-bench:
	@cd $(DF_DIR) && .venv/bin/python benchmark/run.py

## mongo-up: start (or reuse) the mongo container
mongo-up:
	@if [ -z "$$(docker ps -q -f name=^$(MONGO_NAME)$$)" ]; then \
	  if [ -n "$$(docker ps -aq -f name=^$(MONGO_NAME)$$)" ]; then \
	    echo ">> starting existing mongo container"; docker start $(MONGO_NAME) >/dev/null; \
	  else \
	    echo ">> creating mongo container"; \
	    docker run -d --name $(MONGO_NAME) -p 27017:27017 -v securai-mongo-data:/data/db $(MONGO_IMG) >/dev/null; \
	  fi; \
	else echo ">> mongo already running"; fi

## mongo-down: stop the mongo container (data persists in docker volume)
mongo-down:
	@if [ -n "$$(docker ps -q -f name=^$(MONGO_NAME)$$)" ]; then \
	  echo ">> stopping mongo"; docker stop $(MONGO_NAME) >/dev/null; \
	fi

## clean: remove pid/log dirs (does not touch node_modules or venv)
clean:
	@rm -rf $(PID_DIR) $(LOG_DIR)
