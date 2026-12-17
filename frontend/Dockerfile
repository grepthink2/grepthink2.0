# ---- Build stage ----
FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

# Copy the source. No .env comes with it (.dockerignore drops it, and the repo-root .env is
# outside this build context): the VITE_* values arrive as build args, which Vite inlines
# from the environment at build time.
COPY . .
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
ARG VITE_API_URL

RUN npm run build

# ---- Production stage ----
FROM nginx:alpine

# Custom nginx config to proxy /api to the backend and serve the SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
