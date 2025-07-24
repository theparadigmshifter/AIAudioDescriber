#!/bin/bash

echo "Testing upload functionality..."

# Create a proper audio file header (simple MP3 header)
printf '\xFF\xFB\x90\x00' > /tmp/test-real.mp3
echo "fake audio content for testing" >> /tmp/test-real.mp3

echo "Testing upload with proper audio file:"
curl -X POST -F "file=@/tmp/test-real.mp3" http://localhost:5000/api/upload

echo -e "\n\nTesting health endpoints:"
curl -X GET http://localhost:5000/api/health/s3
echo ""
curl -X GET http://localhost:5000/api/health/openai

echo -e "\n\nCleaning up..."
rm -f /tmp/test-real.mp3 /tmp/test.mp3
echo "Tests completed!"