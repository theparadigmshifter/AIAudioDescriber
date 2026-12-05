import type { Express, Request } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertFileSchema, insertProcessingConfigSchema } from "@shared/schema";
import { uploadFile, deleteFile as deleteS3File, testS3Connection, validateFileType, validateFileSize, uploadFileToS3 } from "./services/s3";
import { validateFile, formatFileSize } from "@shared/utils";
import { testOpenAIConnection } from "./services/openai";
import { MediaProcessorService } from "./services/media-processor";
import { errorHandler, asyncHandler, ValidationError } from "./middleware/error-handler";
import { requestLogger } from "./middleware/request-logger";

// Route modules
import { transcribeRouter } from "./routes/transcribe";
import { scriptRouter } from "./routes/script";
import { generateADRouter } from "./routes/generateAD";
import { registerLibraryRoutes } from "./routes/library";
import aiSuggestionsRoutes from "./routes/ai-suggestions.js";
import ocrRoutes from "./routes/ocr";
import analysisRoutes from "./routes/analysis";
import { netflixADRouter } from "./routes/netflix-ad";

import multer from "multer";
import path from "path";
import fs from "fs";

interface MulterRequest extends Request {
  file?: Express.Multer.File;
}

const upload = multer({ 
  dest: 'uploads/',
  limits: { fileSize: 500 * 1024 * 1024 } // 500MB
});

export async function registerRoutes(app: Express): Promise<Server> {
  // Add middleware
  app.use(requestLogger);
  
  // Initialize services
  const mediaProcessor = new MediaProcessorService();

  // Health check endpoints
  app.get("/api/health/s3", async (req, res) => {
    try {
      const isConnected = await testS3Connection();
      res.json({ connected: isConnected, service: "AWS S3" });
    } catch (error) {
      res.status(500).json({ connected: false, service: "AWS S3", error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.get("/api/health/openai", async (req, res) => {
    try {
      const isConnected = await testOpenAIConnection();
      res.json({ connected: isConnected, service: "OpenAI API" });
    } catch (error) {
      res.status(500).json({ connected: false, service: "OpenAI API", error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // File upload endpoint with optional transcript support
  app.post("/api/files/upload", upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'scriptFile', maxCount: 1 }
  ]), async (req: any, res) => {
    try {
      console.log("Upload request received");
      console.log("Request file:", req.file ? `${req.file.originalname} (${req.file.size} bytes)` : "No file");
      
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const file = files?.file?.[0];
      const scriptFile = files?.scriptFile?.[0];
      
      if (!file) {
        console.log("No file found in request");
        return res.status(400).json({ error: "No file uploaded" });
      }

      const { originalname, mimetype, size, path: tempPath } = file;

      // Validate file type
      if (!validateFileType(mimetype)) {
        fs.unlinkSync(tempPath); // Clean up temp file
        return res.status(400).json({ 
          error: "Invalid file type. Only video (MP4, MOV) and audio (MP3, WAV, OGG) files are allowed." 
        });
      }

      // Validate file size
      if (!validateFileSize(size)) {
        fs.unlinkSync(tempPath); // Clean up temp file
        return res.status(400).json({ 
          error: "File size too large. Maximum size is 500MB." 
        });
      }

      // Upload to S3
      const uploadResult = await uploadFile(tempPath, originalname, mimetype);

      // Copy file to uploads directory for local video playback
      const localFileName = `${Date.now()}-${originalname}`;
      const localFilePath = path.join('uploads', localFileName);
      
      // Ensure uploads directory exists
      if (!fs.existsSync('uploads')) {
        fs.mkdirSync('uploads', { recursive: true });
      }
      
      // Copy temp file to uploads directory before cleaning up
      fs.copyFileSync(tempPath, localFilePath);
      console.log(`File copied to local uploads: ${localFilePath}`);

      // Clean up temp file
      fs.unlinkSync(tempPath);

      // Save file record to storage
      const fileData = {
        name: path.parse(originalname).name,
        originalName: originalname,
        fileName: localFileName, // Add local filename for video playback
        size,
        mimeType: mimetype,
        s3Key: uploadResult.key,
        s3Url: uploadResult.url,
        status: "uploaded",
        processingProgress: 0,
      };

      const validatedData = insertFileSchema.parse(fileData);
      const savedFile = await storage.createFile(validatedData);

      res.json(savedFile);
    } catch (error) {
      console.error("Upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Alternative upload endpoint using legacy AWS SDK v2 (simplified like attached example)
  app.post("/api/upload", upload.single('file'), async (req: MulterRequest, res) => {
    try {
      const file = req.file;
      if (!file) return res.status(400).json({ success: false, error: "No file provided" });

      // Validate file type (supporting same types as main endpoint)
      if (!validateFileType(file.mimetype)) {
        fs.unlinkSync(file.path);
        return res.status(400).json({ 
          success: false, 
          error: "Invalid file type. Only video (MP4, MOV) and audio (MP3, WAV, OGG) files are allowed." 
        });
      }

      // Use the simple upload function inspired by attached example
      const url = await uploadFileToS3(file.path, file.originalname);
      // Note: file.path is automatically cleaned up in uploadFileToS3 function
      
      // Optionally save to our storage system too
      try {
        const fileData = {
          name: path.parse(file.originalname).name,
          originalName: file.originalname,
          size: file.size,
          mimeType: file.mimetype,
          s3Key: `${Date.now()}-${file.originalname}`,
          s3Url: url,
          status: "uploaded",
          processingProgress: 0,
        };
        const validatedData = insertFileSchema.parse(fileData);
        await storage.createFile(validatedData);
      } catch (storageError) {
        console.warn("Failed to save to internal storage:", storageError);
        // Still return success since S3 upload worked
      }

      res.json({ success: true, url });
    } catch (error) {
      console.error("[upload] error:", error);
      res.status(500).json({ success: false, error: "Upload failed" });
    }
  });

  // Get all files
  app.get("/api/files", async (req, res) => {
    try {
      const files = await storage.getFiles();
      res.json(files);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Get single file
  app.get("/api/files/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      res.json(file);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Process file (generate audio description)
  app.post("/api/files/:id/process", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      if (file.status === "processing") {
        return res.status(400).json({ error: "File is already being processed" });
      }

      // Update status to processing
      await storage.updateFile(id, { 
        status: "processing", 
        processingProgress: 10 
      });

      // Get processing config
      const config = await storage.getProcessingConfig();
      const descriptionStyle = config?.descriptionStyle || "detailed";

      // Start processing in background
      processFileAsync(id, file, descriptionStyle);

      res.json({ message: "Processing started", fileId: id });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Delete file
  app.delete("/api/files/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      // Delete from S3
      await deleteS3File(file.s3Key);

      // Delete from storage
      await storage.deleteFile(id);

      res.json({ message: "File deleted successfully" });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Processing configuration endpoints
  app.get("/api/config", async (req, res) => {
    try {
      const config = await storage.getProcessingConfig();
      res.json(config || {
        audioQuality: "high",
        processingMode: "balanced",
        descriptionStyle: "detailed",
        autoProcess: true
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  app.post("/api/config", async (req, res) => {
    try {
      const validatedData = insertProcessingConfigSchema.parse(req.body);
      const config = await storage.createOrUpdateProcessingConfig(validatedData);
      res.json(config);
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Storage usage endpoint
  app.get("/api/storage/usage", async (req, res) => {
    try {
      const files = await storage.getFiles();
      const totalSize = files.reduce((sum, file) => sum + file.size, 0);
      const totalSizeGB = (totalSize / (1024 * 1024 * 1024)).toFixed(1);
      
      res.json({
        used: `${totalSizeGB}GB`,
        total: "5GB",
        percentage: Math.min(100, (totalSize / (5 * 1024 * 1024 * 1024)) * 100)
      });
    } catch (error) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Register transcribe routes
  app.use("/api", transcribeRouter);
  
  // Register script editing routes
  app.use("/api", scriptRouter);
  
  // Register AI audio description generation routes
  app.use("/api", generateADRouter);
  
  // Register AI suggestions routes
  app.use("/api", aiSuggestionsRoutes);
  
  // Register OCR routes
  app.use("/api", ocrRoutes);
  
  // Register transcript analysis routes
  app.use("/api", analysisRoutes);
  
  // Register Netflix AD standards routes
  app.use("/api", netflixADRouter);
  
  // Register workflow routes
  const { createWorkflowRoutes } = await import("./routes/workflow.js");
  app.use("/api", createWorkflowRoutes(storage));

  // Listening to description lines (free scratch voice)
  const { voiceRouter } = await import("./routes/voice.js");
  app.use("/api", voiceRouter);
  
  // Register library routes
  registerLibraryRoutes(app, storage);

  // Add error handling middleware (must be last)
  app.use(errorHandler);

  const httpServer = createServer(app);
  return httpServer;
}

// Background processing function
async function processFileAsync(fileId: number, file: any, descriptionStyle: string) {
  try {
    // Update progress
    await storage.updateFile(fileId, { processingProgress: 30 });

    // For audio files, transcribe directly
    // For video files, we'd need to extract audio first (placeholder for now)
    let transcriptionText = "";
    
    if (file.mimeType.startsWith('audio/')) {
      // Note: In a real implementation, we'd download the file from S3 first
      // For now, we'll simulate the transcription process
      await storage.updateFile(fileId, { processingProgress: 60 });
      
      // Simulate transcription result
      transcriptionText = "Sample transcription text - in a real implementation, this would come from Whisper API";
    } else {
      // For video files, we'd extract audio and then transcribe
      transcriptionText = "Sample video transcription - in a real implementation, this would extract audio first";
    }

    // Update progress
    await storage.updateFile(fileId, { processingProgress: 80 });

    // Generate audio description
    const audioDescription = await generateAudioDescription(transcriptionText, descriptionStyle);

    // Update file with final results
    await storage.updateFile(fileId, {
      status: "completed",
      processingProgress: 100,
      description: audioDescription.text,
      metadata: {
        confidence: audioDescription.confidence,
        duration: audioDescription.duration,
        style: audioDescription.style,
        transcription: transcriptionText
      }
    });

  } catch (error) {
    console.error("Processing error:", error);
    await storage.updateFile(fileId, {
      status: "failed",
      metadata: { error: error instanceof Error ? error.message : 'Unknown error' }
    });
  }
}
