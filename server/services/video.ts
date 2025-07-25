import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import path from "path";
import fs from "fs";

// Set ffmpeg path
ffmpeg.setFfmpegPath(ffmpegInstaller.path);

export interface ThumbnailOptions {
  timestamp: number;
  width?: number;
  height?: number;
  quality?: number;
}

/**
 * Extract a thumbnail from a video at a specific timestamp
 */
export function extractThumbnail(
  videoPath: string, 
  timestamp: number, 
  outPath: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    // Ensure thumbnails directory exists
    const thumbnailsDir = path.dirname(outPath);
    if (!fs.existsSync(thumbnailsDir)) {
      fs.mkdirSync(thumbnailsDir, { recursive: true });
    }

    ffmpeg(videoPath)
      .screenshots({
        timestamps: [timestamp],
        filename: path.basename(outPath),
        folder: thumbnailsDir,
        size: "320x240"
      })
      .on("end", () => {
        console.log(`Thumbnail extracted: ${outPath} at ${timestamp}s`);
        resolve(outPath);
      })
      .on("error", (err) => {
        console.error(`Thumbnail extraction failed: ${err.message}`);
        reject(err);
      });
  });
}

/**
 * Extract multiple thumbnails from a video for different timestamps
 */
export async function extractMultipleThumbnails(
  videoPath: string,
  timestamps: number[],
  outputDir: string,
  baseFilename: string
): Promise<string[]> {
  const thumbnailPaths: string[] = [];
  
  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  for (let i = 0; i < timestamps.length; i++) {
    const timestamp = timestamps[i];
    const filename = `${baseFilename}_${i}_${Math.floor(timestamp)}s.jpg`;
    const outputPath = path.join(outputDir, filename);
    
    try {
      await extractThumbnail(videoPath, timestamp, outputPath);
      thumbnailPaths.push(outputPath);
    } catch (error) {
      console.error(`Failed to extract thumbnail at ${timestamp}s:`, error);
      // Continue with other thumbnails even if one fails
      thumbnailPaths.push(''); // Empty string indicates failed extraction
    }
  }

  return thumbnailPaths;
}

/**
 * Get video metadata including duration and dimensions
 */
export function getVideoMetadata(videoPath: string): Promise<{
  duration: number;
  width: number;
  height: number;
  format: string;
}> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(videoPath, (err, metadata) => {
      if (err) {
        reject(err);
        return;
      }

      const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
      if (!videoStream) {
        reject(new Error('No video stream found'));
        return;
      }

      resolve({
        duration: metadata.format.duration || 0,
        width: videoStream.width || 0,
        height: videoStream.height || 0,
        format: metadata.format.format_name || 'unknown'
      });
    });
  });
}

/**
 * Extract audio from video file for transcription
 */
export function extractAudio(videoPath: string, audioOutputPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const outputDir = path.dirname(audioOutputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    ffmpeg(videoPath)
      .output(audioOutputPath)
      .audioCodec('libmp3lame')
      .audioFrequency(44100)
      .audioChannels(2)
      .on('end', () => {
        console.log(`Audio extracted: ${audioOutputPath}`);
        resolve(audioOutputPath);
      })
      .on('error', (err) => {
        console.error(`Audio extraction failed: ${err.message}`);
        reject(err);
      })
      .run();
  });
}