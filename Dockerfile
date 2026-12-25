FROM node:24-bookworm-slim AS model
WORKDIR /model
# Pin both the model revision and the exact GGUF file contents.
ADD --checksum=sha256:2e8040ceae7815abe0dcb3540b9995eaa1fa0d2ca9e797d0a635ae4433c68c2d https://huggingface.co/bartowski/SmolLM2-135M-Instruct-GGUF/resolve/09816acd5d99df7be770d85ea30822623dab342c/SmolLM2-135M-Instruct-Q4_K_M.gguf /model/cricket.gguf
RUN chmod 444 cricket.gguf

FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
# This service is CPU-only. Avoid downloading optional CUDA and Vulkan binaries.
RUN node -e "const p=require('./package-lock.json');for(const [name,pkg] of Object.entries(p.packages)) if(name.match(/@node-llama-cpp.*(cuda|vulkan)/)) pkg.os=['!linux'];require('fs').writeFileSync('package-lock.json',JSON.stringify(p))" && npm ci --ignore-scripts
COPY *.js index.html ./
COPY src ./src
COPY public ./public
COPY test ./test
RUN npm run build && npm test && npm prune --ignore-scripts --omit=dev

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/app/data COMMENTARY_MODEL=/model/cricket.gguf
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/* && mkdir data && chown node:node data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=model /model /model
COPY *.js package*.json MODEL-LICENSE.txt ./
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","startup.js"]
