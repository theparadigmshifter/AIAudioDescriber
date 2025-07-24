const fs = require('fs');

// Test 1: Basic endpoint availability 
console.log("Testing Whisper endpoint availability...");
fetch('http://localhost:5000/api/whisper', { method: 'POST' })
  .then(res => res.json())
  .then(data => console.log("Endpoint responds:", JSON.stringify(data)))
  .catch(err => console.log("Endpoint error:", err.message));

// Test 2: File upload structure
console.log("Testing upload structure...");
const testData = new FormData();
// Empty form data should trigger missing file error
fetch('http://localhost:5000/api/whisper', { 
  method: 'POST', 
  body: testData 
})
.then(res => res.json())
.then(data => console.log("Empty upload test:", JSON.stringify(data)))
.catch(err => console.log("Upload test error:", err.message));
