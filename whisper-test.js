// Comprehensive functionality test for AI Audio Description Platform
import fs from 'fs';
import FormData from 'form-data';

const BASE_URL = 'http://localhost:5000';

class PlatformTester {
  constructor() {
    this.testResults = {
      upload: false,
      whisper: false,
      script: false,
      apis: { s3: false, openai: false },
      errors: []
    };
  }

  async log(message, type = 'info') {
    const timestamp = new Date().toISOString();
    const prefix = type === 'error' ? '❌' : type === 'success' ? '✅' : '🔍';
    console.log(`${prefix} [${timestamp}] ${message}`);
  }

  async testAPI(endpoint, method = 'GET', data = null) {
    try {
      const options = {
        method,
        headers: { 'Content-Type': 'application/json' }
      };
      
      if (data && method !== 'GET') {
        options.body = JSON.stringify(data);
      }
      
      const response = await fetch(`${BASE_URL}${endpoint}`, options);
      const result = await response.json();
      
      return {
        success: response.ok,
        status: response.status,
        data: result
      };
    } catch (error) {
      return {
        success: false,
        status: 0,
        error: error.message
      };
    }
  }

  async testConnections() {
    await this.log('Testing external API connections...');
    
    // Test S3 connection
    const s3Test = await this.testAPI('/api/health/s3');
    this.testResults.apis.s3 = s3Test.success && s3Test.data.connected;
    await this.log(`AWS S3 connection: ${this.testResults.apis.s3 ? 'Connected' : 'Failed'}`, 
                   this.testResults.apis.s3 ? 'success' : 'error');

    // Test OpenAI connection
    const openaiTest = await this.testAPI('/api/health/openai');
    this.testResults.apis.openai = openaiTest.success && openaiTest.data.connected;
    await this.log(`OpenAI API connection: ${this.testResults.apis.openai ? 'Connected' : 'Failed'}`, 
                   this.testResults.apis.openai ? 'success' : 'error');
  }

  async testFileUpload() {
    await this.log('Testing file upload functionality...');
    
    // Create a small test audio file (simulated)
    const testContent = Buffer.from('RIFF' + 'WAVE' + 'fmt ' + 'data', 'ascii');
    const testFile = '/tmp/test-audio.wav';
    
    try {
      fs.writeFileSync(testFile, testContent);
      
      const form = new FormData();
      form.append('file', fs.createReadStream(testFile), {
        filename: 'test-audio.wav',
        contentType: 'audio/wav'
      });

      const response = await fetch(`${BASE_URL}/api/files/upload`, {
        method: 'POST',
        body: form
      });

      const result = await response.json();
      this.testResults.upload = response.ok;
      
      await this.log(`File upload test: ${response.ok ? 'Success' : 'Failed'}`, 
                     response.ok ? 'success' : 'error');
      
      if (!response.ok) {
        this.testResults.errors.push(`Upload error: ${result.error || 'Unknown error'}`);
      }
      
      // Cleanup
      if (fs.existsSync(testFile)) {
        fs.unlinkSync(testFile);
      }
      
    } catch (error) {
      this.testResults.upload = false;
      this.testResults.errors.push(`Upload test failed: ${error.message}`);
      await this.log(`File upload test failed: ${error.message}`, 'error');
    }
  }

  async testScriptEndpoint() {
    await this.log('Testing script endpoint...');
    
    const scriptTest = await this.testAPI('/api/script/1');
    this.testResults.script = scriptTest.success;
    
    if (scriptTest.success) {
      const hasRequiredFields = scriptTest.data.segments && 
                               scriptTest.data.segments.length > 0 &&
                               scriptTest.data.segments[0].emotion &&
                               scriptTest.data.segments[0].description;
      
      await this.log(`Script endpoint: ${hasRequiredFields ? 'Success - All required fields present' : 'Success - Missing some fields'}`, 
                     hasRequiredFields ? 'success' : 'info');
    } else {
      await this.log(`Script endpoint failed: ${scriptTest.error || 'Unknown error'}`, 'error');
      this.testResults.errors.push(`Script endpoint error: ${scriptTest.error || 'Unknown error'}`);
    }
  }

  async testWhisperEndpoint() {
    await this.log('Testing Whisper transcription endpoint...');
    
    // Test if endpoint exists and responds correctly to invalid requests
    const whisperTest = await this.testAPI('/api/whisper', 'POST');
    
    // We expect a 400 error for missing file - this indicates the endpoint is working
    this.testResults.whisper = whisperTest.status === 400;
    
    await this.log(`Whisper endpoint: ${this.testResults.whisper ? 'Responding correctly' : 'Not responding properly'}`, 
                   this.testResults.whisper ? 'success' : 'error');
    
    if (!this.testResults.whisper) {
      this.testResults.errors.push(`Whisper endpoint unexpected response: ${whisperTest.status}`);
    }
  }

  async runFullTest() {
    await this.log('🚀 Starting comprehensive platform functionality test...');
    console.log('='.repeat(60));
    
    // Run all tests
    await this.testConnections();
    await this.testFileUpload();
    await this.testScriptEndpoint();
    await this.testWhisperEndpoint();
    
    // Generate summary
    console.log('\n' + '='.repeat(60));
    await this.log('📊 TEST SUMMARY:');
    
    const totalTests = Object.keys(this.testResults).length - 1; // Exclude errors array
    const passedTests = Object.values(this.testResults.apis).filter(Boolean).length + 
                       [this.testResults.upload, this.testResults.script, this.testResults.whisper].filter(Boolean).length;
    
    console.log(`Total Tests: ${totalTests + 2}`); // +2 for individual API tests
    console.log(`Passed: ${passedTests}`);
    console.log(`Failed: ${(totalTests + 2) - passedTests}`);
    
    if (this.testResults.errors.length > 0) {
      await this.log('⚠️  ERRORS DETECTED:');
      this.testResults.errors.forEach(error => console.log(`   - ${error}`));
    }
    
    const allPassed = passedTests === (totalTests + 2) && this.testResults.errors.length === 0;
    await this.log(`Overall Status: ${allPassed ? 'ALL TESTS PASSED ✅' : 'SOME TESTS FAILED ❌'}`, 
                   allPassed ? 'success' : 'error');
    
    return this.testResults;
  }
}

// Run the test
const tester = new PlatformTester();
tester.runFullTest().catch(console.error);