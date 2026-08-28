#!/bin/bash
set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

echo "=== Building UK Power Cut Map container ==="

# Build
echo "Building image..."
docker build -t dno-map:latest .

if [ $? -ne 0 ]; then
    echo "Build failed!"
    exit 1
fi

# Check if container is running
CONTAINER_ID=$(docker ps -q -f name=dno-map)
if [ -n "$CONTAINER_ID" ]; then
    echo "Stopping existing container..."
    docker stop dno-map 2>/dev/null || true
    docker rm dno-map 2>/dev/null || true
fi

# Run container
echo "Starting container..."
docker run -d \
    --name dno-map \
    -p 3000:3000 \
    --memory 1g \
    --cpus 2 \
    dno-map:latest

echo "Waiting for container to start..."
sleep 5

# Check health
echo "Checking health..."
for i in {1..10}; do
    STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health 2>/dev/null || echo "000")
    if [ "$STATUS" = "200" ]; then
        echo "Container is healthy!"
        break
    fi
    echo "Waiting... ($i/10)"
    sleep 2
done

if [ "$STATUS" != "200" ]; then
    echo "Container failed to become healthy. Checking logs..."
    docker logs dno-map --tail 20
    exit 1
fi

echo ""
echo "=== Container is running ==="
echo "Web UI: http://localhost:3000"
echo "API:    http://localhost:3000/api/incidents"
echo "API:    http://localhost:3000/api/postcode?postcode=LS1+1AA"
echo "Health: http://localhost:3000/health"
echo ""
echo "To stop: docker stop dno-map"
echo "To remove: docker rm dno-map"
