import { files, processingConfigs, users, type File, type InsertFile, type ProcessingConfig, type InsertProcessingConfig, type User, type InsertUser } from "@shared/schema";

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
}

export class MemStorage implements IStorage {
  private users: Map<number, User>;
  private files: Map<number, File>;
  private processingConfigs: Map<number, ProcessingConfig>;
  private currentUserId: number;
  private currentFileId: number;
  private currentConfigId: number;

  constructor() {
    this.users = new Map();
    this.files = new Map();
    this.processingConfigs = new Map();
    this.currentUserId = 1;
    this.currentFileId = 1;
    this.currentConfigId = 1;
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
}

export const storage = new MemStorage();
