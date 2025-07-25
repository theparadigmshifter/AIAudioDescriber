import express, { type Request, Response } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import { nanoid } from "nanoid";
import type { IStorage } from "../storage";
import { insertFileSchema } from "@shared/schema";
import { SpeakerDetectionService } from "../services/speaker-detection";

interface MulterRequest extends Request {
  file?: Express.Multer.File;
  files?: Express.Multer.File[] | { [fieldname: string]: Express.Multer.File[] };
}

const upload = multer({ dest: 'uploads/' });

export function registerLibraryRoutes(app: express.Application, storage: IStorage) {
  const speakerDetectionService = new SpeakerDetectionService();
  
  // Upload file to library (Step 1: Upload and transcribe only)
  app.post("/api/library/upload", upload.fields([
    { name: 'file', maxCount: 1 },
    { name: 'scriptFile', maxCount: 1 }
  ]), async (req: MulterRequest, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const file = files?.file?.[0];
      const scriptFile = files?.scriptFile?.[0];
      
      if (!file) {
        return res.status(400).json({ error: "No file provided" });
      }

      // Validate file type
      const supportedTypes = ['video/mp4', 'video/mov', 'video/avi', 'audio/mp3', 'audio/wav', 'audio/ogg'];
      if (!supportedTypes.includes(file.mimetype)) {
        fs.unlinkSync(file.path);
        return res.status(400).json({ 
          error: "Invalid file type. Only video (MP4, MOV, AVI) and audio (MP3, WAV, OGG) files are allowed." 
        });
      }

      // Create clean filename
      const originalName = file.originalname;
      const cleanFilename = path.parse(originalName).name + path.parse(originalName).ext;
      const timestampedFilename = `${Date.now()}-${originalName}`;
      
      // Rename file to timestamped version
      const newPath = path.join('uploads', timestampedFilename);
      fs.renameSync(file.path, newPath);

      // Create file record
      const fileData = {
        filename: cleanFilename,
        originalName: originalName,
        fileName: timestampedFilename,
        size: file.size,
        mimeType: file.mimetype,
        s3Key: `uploads/${nanoid()}.${path.parse(originalName).ext.slice(1)}`,
        s3Url: null, // Will be set if we upload to S3 later
        status: "uploaded" as const,
        processingProgress: 0,
        transcript: null,
        speakerSegments: null,
        thumbnailMap: null,
        hasCustomTranscript: !!scriptFile,
        metadata: { 
          hasScriptFile: !!scriptFile,
          scriptFileName: scriptFile?.originalname 
        },
      };

      const validatedData = insertFileSchema.parse(fileData);
      const savedFile = await storage.createFile(validatedData);

      // Handle custom transcript if provided
      if (scriptFile) {
        // Read and parse transcript file
        const scriptContent = fs.readFileSync(scriptFile.path, 'utf-8');
        
        // Simple transcript parsing (would need more sophisticated parsing for SRT)
        const transcript = scriptContent.split('\n')
          .filter(line => line.trim())
          .map((line, index) => ({
            start: index * 5, // Placeholder timing
            end: (index + 1) * 5,
            text: line.trim(),
            speaker: null
          }));

        // Update file with transcript
        await storage.updateFile(savedFile.id, {
          transcript,
          status: "transcribed",
          processingProgress: 100
        });

        // Clean up uploaded script file
        fs.unlinkSync(scriptFile.path);
      }

      res.json(savedFile);
    } catch (error) {
      console.error("Library upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Start transcription for a file (Step 2)
  app.post("/api/files/:id/transcribe", async (req: Request, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const file = await storage.getFile(id);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      if (file.hasCustomTranscript) {
        return res.json({ message: "File already has custom transcript" });
      }

      // Update status to transcribing
      await storage.updateFile(id, { 
        status: "transcribing",
        processingProgress: 10
      });

      // Simulate transcription process (in real implementation, call Whisper API)
      setTimeout(async () => {
        try {
          // Mock transcript data
          const mockTranscript = [
            { start: 0, end: 5, text: "You clearly don't know who you're talking to, so let me clue you in.", speaker: null },
            { start: 5, end: 10, text: "I am not in danger, Skyler. I am the danger!", speaker: null },
            { start: 15, end: 20, text: "A guy opens his door and gets shot, and you think that of me?", speaker: null },
            { start: 25, end: 30, text: "No. I am the one who knocks!", speaker: null }
          ];

          await storage.updateFile(id, {
            transcript: mockTranscript,
            status: "transcribed",
            processingProgress: 100
          });
        } catch (error) {
          console.error("Transcription error:", error);
          await storage.updateFile(id, { 
            status: "failed",
            processingProgress: 0
          });
        }
      }, 3000);

      res.json({ message: "Transcription started" });
    } catch (error) {
      console.error("Transcription start error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Step 2: Detect Speakers & Generate Thumbnails
  app.post("/api/files/:id/detect-speakers", async (req: Request, res: Response) => {
    try {
      const fileId = parseInt(req.params.id);
      const file = await storage.getFile(fileId);
      
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      if (!file.transcript || !Array.isArray(file.transcript)) {
        return res.status(400).json({ error: "File must be transcribed first" });
      }

      console.log(`[Speaker Detection] Starting detection for file ${fileId}`);

      // Update status to processing
      await storage.updateFile(fileId, { 
        status: "speakers_detecting",
        processingProgress: 10
      });

      // Get video file path
      const videoPath = file.fileName ? path.join('uploads', file.fileName) : null;
      
      // Run speaker detection
      const detectionResult = await speakerDetectionService.detectSpeakers(
        file.transcript as any, 
        videoPath, 
        fileId
      );

      // Update file with speaker detection results
      await storage.updateFile(fileId, {
        status: "speakers_detected",
        processingProgress: 100,
        speakerSegments: detectionResult.speakers,
        thumbnailMap: detectionResult.thumbnails,
        transcript: detectionResult.updatedTranscript
      });

      const updatedFile = await storage.getFile(fileId);

      res.json({
        success: true,
        file: updatedFile,
        speakers: detectionResult.speakers,
        thumbnails: detectionResult.thumbnails,
        speakerCount: detectionResult.speakerCount,
        message: `Detected ${detectionResult.speakerCount} speakers with ${Object.keys(detectionResult.thumbnails).length} thumbnails`
      });

    } catch (error) {
      console.error("[Speaker Detection] Error:", error);
      
      // Update file status on error
      const fileId = parseInt(req.params.id);
      await storage.updateFile(fileId, { 
        status: "transcribed", // Revert to transcribed status
        processingProgress: 0
      });

      res.status(500).json({ 
        error: "Speaker detection failed", 
        details: error instanceof Error ? error.message : "Unknown error"
      });
    }
  });

  // Upload corrected script (Step 4)
  app.post("/api/files/:id/upload-script", upload.single('scriptFile'), async (req: MulterRequest, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const scriptFile = req.file;
      
      if (!scriptFile) {
        return res.status(400).json({ error: "No script file provided" });
      }

      const file = await storage.getFile(id);
      if (!file) {
        fs.unlinkSync(scriptFile.path);
        return res.status(404).json({ error: "File not found" });
      }

      // Read and parse the corrected script
      const scriptContent = fs.readFileSync(scriptFile.path, 'utf-8');
      
      // Simple text alignment - in real implementation, use more sophisticated matching
      const newTranscript = file.transcript?.map((segment, index) => {
        const lines = scriptContent.split('\n').filter(line => line.trim());
        return {
          ...segment,
          text: lines[index] || segment.text // Replace text but keep timing and speaker
        };
      });

      await storage.updateFile(id, {
        transcript: newTranscript,
        hasCustomTranscript: true,
        metadata: {
          ...file.metadata,
          customScriptUploaded: true,
          customScriptFilename: scriptFile.originalname
        }
      });

      // Clean up uploaded file
      fs.unlinkSync(scriptFile.path);

      res.json({ message: "Script updated successfully" });
    } catch (error) {
      console.error("Script upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });

  // Validate and update speaker assignments
  app.post("/api/files/:id/validate-speakers", async (req: Request, res: Response) => {
    try {
      const fileId = parseInt(req.params.id);
      const { speakerCorrections } = req.body;
      
      const file = await storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      if (!file.transcript) {
        return res.status(400).json({ error: "No transcript found" });
      }

      // Apply user corrections to speaker assignments
      const validatedTranscript = speakerDetectionService.validateSpeakerAssignments(
        file.transcript as any,
        speakerCorrections
      );

      // Update file with validated speaker assignments
      await storage.updateFile(fileId, {
        transcript: validatedTranscript,
        status: "speakers_validated"
      });

      const updatedFile = await storage.getFile(fileId);
      
      res.json({
        success: true,
        file: updatedFile,
        message: "Speaker assignments updated successfully"
      });

    } catch (error) {
      console.error("[Speaker Validation] Error:", error);
      res.status(500).json({ 
        error: "Failed to validate speakers", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Delete a file
  app.delete("/api/files/:id", async (req: Request, res: Response) => {
    try {
      const fileId = parseInt(req.params.id);
      
      const file = await storage.getFile(fileId);
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      // Clean up associated files if they exist
      if (file.fileName) {
        const filePath = path.join('uploads', file.fileName);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }

      // Clean up thumbnails
      if (file.thumbnailMap) {
        Object.values(file.thumbnailMap).forEach((thumbnailPath: string) => {
          if (fs.existsSync(thumbnailPath)) {
            fs.unlinkSync(thumbnailPath);
          }
        });
      }

      // Delete from storage
      await storage.deleteFile(fileId);

      res.json({ 
        success: true, 
        message: "File deleted successfully" 
      });

    } catch (error) {
      console.error("[File Delete] Error:", error);
      res.status(500).json({ 
        error: "Failed to delete file", 
        details: error instanceof Error ? error.message : "Unknown error" 
      });
    }
  });

  // Upload script file for a specific file
  app.post("/api/files/:id/upload-script", upload.single('scriptFile'), async (req: MulterRequest, res: Response) => {
    try {
      const id = parseInt(req.params.id);
      const scriptFile = req.file;
      
      if (!scriptFile) {
        return res.status(400).json({ error: "No script file provided" });
      }

      const file = await storage.getFile(id);
      if (!file) {
        return res.status(404).json({ error: "File not found" });
      }

      // Read and parse the corrected script
      const scriptContent = fs.readFileSync(scriptFile.path, 'utf-8');
      
      // Simple text alignment - in real implementation, use more sophisticated matching
      const newTranscript = file.transcript?.map((segment, index) => {
        const lines = scriptContent.split('\n').filter(line => line.trim());
        return {
          ...segment,
          text: lines[index] || segment.text // Replace text but keep timing and speaker
        };
      });

      await storage.updateFile(id, {
        transcript: newTranscript,
        hasCustomTranscript: true,
        metadata: {
          ...file.metadata,
          customScriptUploaded: true,
          customScriptFilename: scriptFile.originalname
        }
      });

      // Clean up uploaded file
      fs.unlinkSync(scriptFile.path);

      res.json({ message: "Script updated successfully" });
    } catch (error) {
      console.error("Script upload error:", error);
      res.status(500).json({ error: error instanceof Error ? error.message : 'Unknown error' });
    }
  });
}