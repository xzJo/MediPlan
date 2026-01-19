# Repository: https://github.com/KangYiYao19/MediPlan

# 1. Base image
FROM node:18-alpine

# 2. Working directory
WORKDIR /app

# 3. Copy dependency files
COPY package.json package-lock.json ./

# 4. Install dependencies
RUN npm ci

# 5. Copy application source
COPY . .

# 6. Build Next.js application
RUN npm run build

# 7. Expose application port
EXPOSE 5000

# 8. Run the application
CMD ["npm", "run", "start"]
