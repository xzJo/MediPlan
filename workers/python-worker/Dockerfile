# Repository: https://github.com/KangYiYao19/MediPlan

# Base image
FROM python:3.11-slim

# Working directory
WORKDIR /app

# Build 
RUN apt-get update && apt-get install -y \
    build-essential \
    wget \
    && rm -rf /var/lib/apt/lists/*

# Copy dependency files
COPY requirements.txt .

# Install dependencies
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY . .

ENV PYTHONUNBUFFERED=1

# Run the application
CMD ["python", "worker.py"]
