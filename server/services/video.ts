import ffmpeg from "fluent-ffmpeg";
import path from "path";
import fs from "fs";

// Use system FFmpeg (installed via nix)
ffmpeg.setFfmpegPath("ffmpeg");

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
 * Get video metadata including accurate duration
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
        console.error('FFprobe error:', err);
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
    const filename = `${baseFilename}_segment_${i}_${Math.floor(timestamp)}s.jpg`;
    const outputPath = path.join(outputDir, filename);
    
    try {
      await extractThumbnail(videoPath, timestamp, outputPath);
      thumbnailPaths.push(filename); // Return just filename, not full path
    } catch (error) {
      console.error(`Failed to extract thumbnail at ${timestamp}s:`, error);
      // Continue with other thumbnails even if one fails
      thumbnailPaths.push(''); // Empty string indicates failed extraction
    }
  }

  return thumbnailPaths;
}

/**
 * Extract audio from video file for transcription
 */
export function extractAudio(videoPath: string, outputPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Ensure output directory exists
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    ffmpeg(videoPath)
      .output(outputPath)
      .audioCodec('libmp3lame') // Use libmp3lame instead of mp3
      .audioFrequency(16000)
      .audioChannels(1)
      .format('mp3')
      .on('end', () => {
        console.log(`Audio extracted: ${outputPath}`);
        resolve(outputPath);
      })
      .on('error', (err) => {
        console.error(`Audio extraction failed: ${err.message}`);
        // Fallback to wav format if mp3 fails
        console.log('Attempting fallback to WAV format...');
        ffmpeg(videoPath)
          .output(outputPath.replace('.mp3', '.wav'))
          .audioCodec('pcm_s16le')
          .audioFrequency(16000)
          .audioChannels(1)
          .format('wav')
          .on('end', () => {
            const wavPath = outputPath.replace('.mp3', '.wav');
            console.log(`Audio extracted (WAV fallback): ${wavPath}`);
            resolve(wavPath);
          })
          .on('error', (fallbackErr) => {
            console.error(`WAV fallback also failed: ${fallbackErr.message}`);
            reject(fallbackErr);
          })
          .run();
      })
      .run();
  });
}



