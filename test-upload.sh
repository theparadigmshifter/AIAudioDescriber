#!/bin/bash

echo "🔍 Testing Upload Functionality..."

# Test 1: Check if upload endpoint exists
echo "1. Testing upload endpoint availability..."
curl -s -o /dev/null -w "%{http_code}" "http://localhost:5000/api/files/upload"
echo ""

# Test 2: Check file validation with invalid file
echo "2. Testing file validation..."
echo "test content" > /tmp/test.txt
RESPONSE=$(curl -s -X POST "http://localhost:5000/api/files/upload" -F "file=@/tmp/test.txt")
echo "Invalid file response: $RESPONSE"
rm /tmp/test.txt

# Test 3: Test API health endpoints
echo "3. Testing API health..."
echo "AWS S3: $(curl -s 'http://localhost:5000/api/health/s3' | grep -o '"connected":[^,]*')"
echo "OpenAI: $(curl -s 'http://localhost:5000/api/health/openai' | grep -o '"connected":[^,]*')"

# Test 4: Check Whisper endpoint
echo "4. Testing Whisper endpoint..."
curl -s -o /dev/null -w "Whisper endpoint status: %{http_code}\n" "http://localhost:5000/api/whisper"

# Test 5: Check script endpoint
echo "5. Testing script endpoint..."
SCRIPT_RESPONSE=$(curl -s "http://localhost:5000/api/script/1")
echo "Script endpoint response: $(echo $SCRIPT_RESPONSE | head -c 100)..."

echo "✅ Upload functionality test complete"