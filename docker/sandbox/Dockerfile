FROM node:22-bookworm-slim@sha256:bb1bfa8eeb0ecbb463fc52f1b689d147b73f53cc57ab6cf0d22eb27504e27070 AS node
WORKDIR /catalog
COPY templates/library/package*.json ./
RUN --mount=type=secret,id=proxy_ca NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca npm ci --ignore-scripts --cache /cache --no-audit --no-fund && chmod -R a+rX /cache && rm -rf node_modules
RUN --mount=type=secret,id=proxy_ca NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca npm install --ignore-scripts --no-audit --prefix /browser @sparticuz/chromium@141.0.0
ENV HOME=/tmp
USER 1000:1000

FROM python:3.12-slim-bookworm AS python
RUN --mount=type=secret,id=proxy_ca if [ -f /run/secrets/proxy_ca ]; then export PIP_CERT=/run/secrets/proxy_ca; fi && pip install --no-cache-dir uv==0.13.9
WORKDIR /catalog
COPY templates/python-api/pyproject.toml templates/python-api/uv.lock ./
RUN --mount=type=secret,id=proxy_ca if [ -f /run/secrets/proxy_ca ]; then export SSL_CERT_FILE=/run/secrets/proxy_ca; fi && uv sync --cache-dir /cache --locked --no-install-project --no-build && chmod -R a+rX /cache && rm -rf .venv
ENV HOME=/tmp UV_OFFLINE=1 UV_LINK_MODE=copy
USER 1000:1000

FROM python AS stack
USER root
RUN --mount=from=node,source=/,target=/js cp /js/usr/local/bin/node /usr/local/bin && cp -r /js/usr/local/lib/node_modules /usr/local/lib && cp -r /js/browser / && cp -r /js/cache/. /cache && ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
USER 1000:1000
