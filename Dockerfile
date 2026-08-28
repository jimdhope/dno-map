FROM node:22-slim

# Install Chromium and system deps for Playwright
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
    wget ca-certificates fonts-liberation libasound2 libatk-bridge2.0-0 \
    libatk1.0-0 libcups2 libdbus-1-3 libdrm2 libgbm1 libgtk-3-0 \
    libnss3 libx11-xcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 \
    libxrandr2 libxrender1 libxss1 libxtst6 xdg-utils fonts-noto-color-emoji \
    fonts-noto-cjk fonts-noto-core fonts-roboto fonts-unfonts-core && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install production dependencies first (for layer caching)
COPY package.json ./
RUN npm install --production

# Copy application code
COPY api.js ./
COPY public/ ./public/

# Install Playwright Chromium browser
RUN npx playwright install chromium --with-deps

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "api.js"]
