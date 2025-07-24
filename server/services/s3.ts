import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadBucketCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import AWS from "aws-sdk";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";

// Legacy AWS SDK v2 setup (as requested)
AWS.config.update({
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION
});
const s3v2 = new AWS.S3();

const s3Client = new S3Client({
  region: process.env.AWS_REGION || "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

const BUCKET_NAME = process.env.S3_BUCKET_NAME || "ai-audio-description-uploads";

export interface UploadResult {
  key: string;
  url: string;
  size: number;
}

// Legacy AWS SDK v2 upload function (as requested, inspired by attached example)
export async function uploadFileToS3(localFilePath: string, originalFileName: string): Promise<string> {
  const fileStream = fs.createReadStream(localFilePath);
  const Key = `${Date.now()}-${path.basename(originalFileName)}`;

  const uploadParams = {
    Bucket: BUCKET_NAME,
    Key,
    Body: fileStream,
    ACL: "public-read" as const, // Making files publicly accessible like in the example
    ContentType: 'application/octet-stream',
  };

  const data = await s3v2.upload(uploadParams).promise();
  fs.unlinkSync(localFilePath); // clean up local temp file
  
  // Return direct S3 URL format like in the attached example
  return `https://${BUCKET_NAME}.s3.${process.env.AWS_REGION || 'us-east-1'}.amazonaws.com/${Key}`;
}

export async function uploadFile(
  filePath: string,
  originalName: string,
  mimeType: string
): Promise<UploadResult> {
  try {
    const fileExtension = path.extname(originalName);
    const key = `uploads/${uuidv4()}${fileExtension}`;
    const fileBuffer = fs.readFileSync(filePath);

    const command = new PutObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
      Body: fileBuffer,
      ContentType: mimeType,
      Metadata: {
        originalName,
        uploadedAt: new Date().toISOString(),
      },
    });

    await s3Client.send(command);

    // Generate a presigned URL for access
    const url = await getSignedUrl(
      s3Client,
      new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
      }),
      { expiresIn: 3600 } // 1 hour
    );

    return {
      key,
      url,
      size: fileBuffer.length,
    };
  } catch (error) {
    throw new Error(`Failed to upload file to S3: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function deleteFile(key: string): Promise<void> {
  try {
    const command = new DeleteObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    });

    await s3Client.send(command);
  } catch (error) {
    throw new Error(`Failed to delete file from S3: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function getFileUrl(key: string): Promise<string> {
  try {
    const url = await getSignedUrl(
      s3Client,
      new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: key,
      }),
      { expiresIn: 3600 }
    );

    return url;
  } catch (error) {
    throw new Error(`Failed to generate file URL: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function testS3Connection(): Promise<boolean> {
  try {
    const command = new HeadBucketCommand({ Bucket: BUCKET_NAME });
    await s3Client.send(command);
    return true;
  } catch (error) {
    console.error("S3 connection test failed:", error);
    return false;
  }
}

export function validateFileType(mimeType: string): boolean {
  const allowedTypes = [
    'video/mp4',
    'video/quicktime',
    'video/x-msvideo',
    'audio/mpeg',
    'audio/mp3',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/mp4',
  ];
  
  return allowedTypes.includes(mimeType);
}

export function validateFileSize(size: number): boolean {
  const maxSize = 500 * 1024 * 1024; // 500MB
  return size <= maxSize;
}
