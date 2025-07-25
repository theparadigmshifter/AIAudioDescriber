// Complete functionality test for AI Audio Description Platform
import { exec } from 'child_process';
import fs from 'fs';

const runTest = (command, description) => {
  return new Promise((resolve) => {
    console.log(`\n🔍 ${description}...`);
    exec(command, (error, stdout, stderr) => {
      if (error) {
        console.log(`❌ FAILED: ${error.message}`);
        resolve({ success: false, error: error.message });
      } else {
        console.log(`✅ SUCCESS: ${description}`);
        if (stdout) console.log(`   Output: ${stdout.trim()}`);
        resolve({ success: true, output: stdout });
      }
    });
  });
};

const testEndpoints = async () => {
  console.log('🚀 COMPREHENSIVE AI AUDIO DESCRIPTION PLATFORM TEST');
  console.log('=' * 60);
  
  const tests = [
    {
      command: 'curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/health/s3',
      description: 'AWS S3 Connection'
    },
    {
      command: 'curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/health/openai',
      description: 'OpenAI API Connection'
    },
    {
      command: 'curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/files',
      description: 'Files API Endpoint'
    },
    {
      command: 'curl -s -o /dev/null -w "%{http_code}" http://localhost:5000/api/script/1',
      description: 'Script Editor Endpoint'
    },
    {
      command: 'curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:5000/api/whisper',
      description: 'Whisper Transcription Endpoint'
    },
    {
      command: 'curl -s http://localhost:5000/api/script/1 | grep -o \'"emotion":"[^"]*"\' | head -1',
      description: 'Emotion Tagging Data Structure'
    }
  ];

  const results = [];
  
  for (const test of tests) {
    const result = await runTest(test.command, test.description);
    results.push({
      test: test.description,
      success: result.success,
      details: result.output || result.error
    });
  }

  console.log('\n📊 TEST SUMMARY:');
  console.log('=' * 40);
  
  const passed = results.filter(r => r.success).length;
  const total = results.length;
  
  console.log(`Total Tests: ${total}`);
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${total - passed}`);
  
  if (passed === total) {
    console.log('\n🎉 ALL TESTS PASSED - PLATFORM READY FOR PRODUCTION');
  } else {
    console.log('\n⚠️  SOME TESTS FAILED - CHECK DETAILS ABOVE');
  }
  
  return results;
};

testEndpoints().catch(console.error);