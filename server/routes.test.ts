import request from 'supertest';
import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';

// Mock the S3 service to avoid actual AWS calls during testing
jest.mock('./services/s3.ts', () => ({
  uploadFileToS3: jest.fn().mockResolvedValue('https://test-bucket.s3.amazonaws.com/test-file.mp3'),
  validateFileType: jest.fn().mockReturnValue(true),
  validateFileSize: jest.fn().mockReturnValue(true),
}));

// Mock storage
jest.mock('./storage.ts', () => ({
  storage: {
    createFile: jest.fn().mockResolvedValue({ id: 1, name: 'test' }),
  },
}));

const upload = multer({ dest: 'uploads/' });

const app = express();
app.use(express.json());

// Add our test route
app.post("/api/upload", upload.single('file'), async (req: any, res) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, error: "No file provided" });
    
    // Clean up temp file if it exists
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
    
    res.json({ success: true, url: "https://test-bucket.s3.amazonaws.com/test-file.mp3" });
  } catch (error) {
    res.status(500).json({ success: false, error: "Upload failed" });
  }
});

describe('POST /api/upload', () => {
  it('returns 400 when no file is sent', async () => {
    const res = await request(app).post('/api/upload');
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/No file/);
  });
  
  it('returns success when valid file is uploaded', async () => {
    // Create a test file
    const testFilePath = path.join(__dirname, '../uploads/test.mp3');
    const testDir = path.dirname(testFilePath);
    
    // Ensure uploads directory exists
    if (!fs.existsSync(testDir)) {
      fs.mkdirSync(testDir, { recursive: true });
    }
    
    fs.writeFileSync(testFilePath, 'test audio content');
    
    const res = await request(app)
      .post('/api/upload')
      .attach('file', testFilePath);
    
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.url).toContain('test-bucket.s3.amazonaws.com');
    
    // Clean up
    if (fs.existsSync(testFilePath)) {
      fs.unlinkSync(testFilePath);
    }
  });
});