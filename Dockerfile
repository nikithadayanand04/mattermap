# MATTERMAP — website + FastAPI + C++ core in one image.
#   docker build -t mattermap .
#   docker run -p 8000:8000 -v mattermap-data:/app/backend/data mattermap
FROM node:20.18-slim AS site
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --silent
COPY index.html vite.config.js ./
COPY public ./public
COPY src ./src
RUN npx vite build

FROM python:3.12.8-slim
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/setup.py ./
COPY backend/core ./core
RUN python setup.py -q build_ext --inplace
COPY backend/app ./app
COPY --from=site /src/dist /app/dist
ENV MATTERMAP_DB=/app/backend/data/mattermap.db
VOLUME /app/backend/data
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
