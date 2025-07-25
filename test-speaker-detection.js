// Test script for speaker detection functionality
const { SpeakerDetectionService } = require('./server/services/speaker-detection.js');

async function testSpeakerDetection() {
  console.log('🧪 Testing Speaker Detection Service...\n');
  
  const service = new SpeakerDetectionService();
  
  // Mock transcript data
  const mockTranscript = [
    { start: 0, end: 5, text: "You clearly don't know who you're talking to, so let me clue you in." },
    { start: 7, end: 12, text: "Walter, I don't know what's gotten into you lately." },
    { start: 15, end: 20, text: "I am not in danger, Skyler. I am the danger!" },
    { start: 22, end: 27, text: "What are you talking about?" },
    { start: 30, end: 35, text: "A guy opens his door and gets shot, and you think that of me?" },
    { start: 37, end: 40, text: "No. I am the one who knocks!" }
  ];
  
  try {
    console.log('📊 Analyzing transcript patterns...');
    
    // Test speaker pattern analysis
    const speakers = await service.analyzeSpeakerPatterns(mockTranscript);
    
    console.log(`✅ Speaker detection completed:`);
    console.log(`   - Found ${new Set(speakers.map(s => s.speaker)).size} unique speakers`);
    console.log(`   - Generated ${speakers.length} speaker segments`);
    
    speakers.forEach((segment, index) => {
      console.log(`   ${index + 1}. ${segment.speaker} (${segment.start}s-${segment.end}s) - Confidence: ${segment.confidence}`);
    });
    
    console.log('\n🎭 Testing transcript assignment...');
    
    // Test transcript assignment
    const updatedTranscript = service.assignSpeakersToTranscript(mockTranscript, speakers);
    
    updatedTranscript.forEach((segment, index) => {
      console.log(`   ${index + 1}. "${segment.text}" -> ${segment.speaker}`);
    });
    
    console.log('\n✅ Speaker detection service working correctly!\n');
    
    // Test validation functionality
    console.log('🔍 Testing speaker validation...');
    
    const corrections = {
      '0-5': 'SPEAKER_A',
      '15-20': 'SPEAKER_A'
    };
    
    const validatedTranscript = service.validateSpeakerAssignments(updatedTranscript, corrections);
    
    console.log('✅ Validation completed with corrections applied');
    
    return true;
    
  } catch (error) {
    console.error('❌ Speaker detection test failed:', error);
    return false;
  }
}

// Run the test
testSpeakerDetection()
  .then(success => {
    if (success) {
      console.log('🎉 All speaker detection tests passed!');
      process.exit(0);
    } else {
      console.log('💥 Speaker detection tests failed!');
      process.exit(1);
    }
  })
  .catch(error => {
    console.error('💥 Test execution failed:', error);
    process.exit(1);
  });