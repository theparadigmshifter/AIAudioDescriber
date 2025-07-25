import { files, processingConfigs, users, scriptSegments, type File, type InsertFile, type ProcessingConfig, type InsertProcessingConfig, type User, type InsertUser, type ScriptSegment, type InsertScriptSegment } from "@shared/schema";

export interface IStorage {
  // User methods
  getUser(id: number): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // File methods
  getFile(id: number): Promise<File | undefined>;
  getFiles(): Promise<File[]>;
  createFile(file: InsertFile): Promise<File>;
  updateFile(id: number, updates: Partial<File>): Promise<File>;
  deleteFile(id: number): Promise<void>;
  
  // Processing config methods
  getProcessingConfig(): Promise<ProcessingConfig | undefined>;
  createOrUpdateProcessingConfig(config: InsertProcessingConfig): Promise<ProcessingConfig>;
  
  // Script segment methods
  getScriptSegments(fileId: number): Promise<ScriptSegment[]>;
  getScriptSegment(id: number): Promise<ScriptSegment | undefined>;
  createScriptSegment(segment: InsertScriptSegment): Promise<ScriptSegment>;
  updateScriptSegment(id: number, updates: Partial<ScriptSegment>): Promise<ScriptSegment>;
  deleteScriptSegments(fileId: number): Promise<void>;
}

export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private files: Map<number, File>;
  private processingConfigs: Map<number, ProcessingConfig>;
  private scriptSegments: Map<number, ScriptSegment>;
  private currentUserId: number;
  private currentFileId: number;
  private currentConfigId: number;
  private currentSegmentId: number;

  constructor() {
    this.users = new Map();
    this.files = new Map();
    this.processingConfigs = new Map();
    this.scriptSegments = new Map();
    this.currentUserId = 1;
    this.currentFileId = 1;
    this.currentConfigId = 1;
    this.currentSegmentId = 1;
    
    // Initialize with sample data for demo
    this.initializeSampleData();
  }

  private async initializeSampleData() {
    // Create a sample file following new structure
    const sampleFile: File = {
      id: 1,
      filename: "I Am the Danger - Breaking Bad.mp4",
      originalName: "I Am the Danger - Breaking Bad (1080p-h264).mp4",
      fileName: "1753466854346-I Am the Danger - Breaking Bad (1080p-h264).mp4",
      size: 19125106,
      mimeType: "video/mp4",
      s3Key: "sample-breaking-bad.mp4",
      s3Url: "https://example.com/sample-breaking-bad.mp4",
      status: "transcribed",
      processingProgress: 100,
      transcript: [
        { start: 0, end: 5, text: "You clearly don't know who you're talking to, so let me clue you in.", speaker: "SPEAKER_1" },
        { start: 5, end: 10, text: "I am not in danger, Skyler. I am the danger!", speaker: "SPEAKER_1" },
        { start: 15, end: 20, text: "A guy opens his door and gets shot, and you think that of me?", speaker: "SPEAKER_2" },
        { start: 25, end: 30, text: "No. I am the one who knocks!", speaker: "SPEAKER_3" }
      ],
      speakerSegments: [
        { start: 0, end: 5, speaker: "SPEAKER_1", confidence: 0.9 },
        { start: 5, end: 10, speaker: "SPEAKER_1", confidence: 0.9 },
        { start: 15, end: 20, speaker: "SPEAKER_2", confidence: 0.9 },
        { start: 25, end: 30, speaker: "SPEAKER_3", confidence: 0.9 }
      ],
      thumbnailMap: {
        "SPEAKER_1": "thumbnails/speaker_1_speaker_1_3.jpg",
        "SPEAKER_2": "thumbnails/speaker_1_speaker_2_18.jpg", 
        "SPEAKER_3": "thumbnails/speaker_1_speaker_3_28.jpg"
      },
      hasCustomTranscript: false,
      metadata: { duration: 132.024, confidence: 0.95 },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.files.set(1, sampleFile);
    this.currentFileId = 2;

    // Create sample script segments
    const sampleSegments = [
      {
        id: 1,
        fileId: 1,
        startTime: 0,
        endTime: 15,
        originalText: "I am not in danger, Skyler. I am the danger!",
        emotion: "intense",
        description: "Walter White stands in the bedroom, his face illuminated by harsh lighting. His expression is stern and unwavering as he delivers his iconic declaration with forceful conviction.",
        order: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 2,
        fileId: 1,
        startTime: 15,
        endTime: 28,
        originalText: "A guy opens his door and gets shot, and you think that of me?",
        emotion: "menacing",
        description: "The camera focuses on Walter's eyes, which narrow with intensity. His voice drops to a threatening whisper as he steps closer to Skyler.",
        order: 2,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        id: 3,
        fileId: 1,
        startTime: 28,
        endTime: 35,
        originalText: "No. I am the one who knocks!",
        emotion: "powerful",
        description: "Walter raises his voice to emphasize each word, pointing his finger for dramatic effect. The lighting creates dramatic shadows across his face as he delivers the climactic line.",
        order: 3,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ];

    for (const segment of sampleSegments) {
      this.scriptSegments.set(segment.id, segment);
    }
    this.currentSegmentId = 4;
  }

  // User methods
  async getUser(id: number): Promise<User | undefined> {
    return this.users.get(id);
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    return Array.from(this.users.values()).find(
      (user) => user.username === username,
    );
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const id = this.currentUserId++;
    const user: User = { ...insertUser, id };
    this.users.set(id, user);
    return user;
  }

  // File methods
  async getFile(id: number): Promise<File | undefined> {
    return this.files.get(id);
  }

  async getFiles(): Promise<File[]> {
    return Array.from(this.files.values()).sort((a, b) => 
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  async createFile(insertFile: InsertFile): Promise<File> {
    const id = this.currentFileId++;
    const now = new Date();
    const file: File = { 
      ...insertFile, 
      id, 
      createdAt: now,
      updatedAt: now,
      metadata: insertFile.metadata || null,
      description: insertFile.description || null
    };
    this.files.set(id, file);
    return file;
  }

  async updateFile(id: number, updates: Partial<File>): Promise<File> {
    const existingFile = this.files.get(id);
    if (!existingFile) {
      throw new Error("File not found");
    }
    
    const updatedFile: File = { 
      ...existingFile, 
      ...updates, 
      updatedAt: new Date() 
    };
    this.files.set(id, updatedFile);
    return updatedFile;
  }

  async deleteFile(id: number): Promise<void> {
    if (!this.files.has(id)) {
      throw new Error("File not found");
    }
    this.files.delete(id);
  }

  // Processing config methods
  async getProcessingConfig(): Promise<ProcessingConfig | undefined> {
    const configs = Array.from(this.processingConfigs.values());
    return configs[0]; // Return the first/default config
  }

  async createOrUpdateProcessingConfig(insertConfig: InsertProcessingConfig): Promise<ProcessingConfig> {
    const existingConfig = await this.getProcessingConfig();
    
    if (existingConfig) {
      const updatedConfig: ProcessingConfig = { 
        ...existingConfig, 
        ...insertConfig 
      };
      this.processingConfigs.set(existingConfig.id, updatedConfig);
      return updatedConfig;
    } else {
      const id = this.currentConfigId++;
      const config: ProcessingConfig = { 
        id, 
        createdAt: new Date(),
        audioQuality: insertConfig.audioQuality || "high",
        processingMode: insertConfig.processingMode || "balanced", 
        descriptionStyle: insertConfig.descriptionStyle || "detailed",
        autoProcess: insertConfig.autoProcess !== undefined ? insertConfig.autoProcess : true
      };
      this.processingConfigs.set(id, config);
      return config;
    }
  }

  // Script segment methods
  async getScriptSegments(fileId: number): Promise<ScriptSegment[]> {
    return Array.from(this.scriptSegments.values())
      .filter(segment => segment.fileId === fileId)
      .sort((a, b) => a.order - b.order);
  }

  async getScriptSegment(id: number): Promise<ScriptSegment | undefined> {
    return this.scriptSegments.get(id);
  }

  async createScriptSegment(insertSegment: InsertScriptSegment): Promise<ScriptSegment> {
    const id = this.currentSegmentId++;
    const segment: ScriptSegment = {
      ...insertSegment,
      id,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.scriptSegments.set(id, segment);
    return segment;
  }

  async updateScriptSegment(id: number, updates: Partial<ScriptSegment>): Promise<ScriptSegment> {
    const existing = this.scriptSegments.get(id);
    if (!existing) {
      throw new Error(`Script segment with id ${id} not found`);
    }
    
    const updated: ScriptSegment = {
      ...existing,
      ...updates,
      updatedAt: new Date(),
    };
    this.scriptSegments.set(id, updated);
    return updated;
  }

  async deleteScriptSegments(fileId: number): Promise<void> {
    const segmentsToDelete = Array.from(this.scriptSegments.entries())
      .filter(([_, segment]) => segment.fileId === fileId);
    
    for (const [id] of segmentsToDelete) {
      this.scriptSegments.delete(id);
    }
  }
}

export const storage = new MemStorage();
