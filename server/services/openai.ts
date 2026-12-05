import { estimateSpeakingSeconds } from "@shared/timing";
import OpenAI from "openai";
import fs from "fs";
import path from "path";
import { ReadStream } from "fs";

// the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
const openai = new OpenAI({ 
  apiKey: process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY_ENV_VAR || "default_key"
});

export interface AudioDescription {
  text: string;
  duration: number;
  confidence: number;
  style: string;
}

export async function transcribeAudio(audioFilePath: string): Promise<{ text: string, duration: number }> {
  try {
    const audioReadStream = fs.createReadStream(audioFilePath);

    const transcription = await openai.audio.transcriptions.create({
      file: audioReadStream,
      model: "whisper-1",
    });

    return {
      text: transcription.text,
      duration: 0, // Duration not available in transcription response
    };
  } catch (error) {
    throw new Error(`Failed to transcribe audio: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export async function generateAudioDescription(
  transcription: string, 
  style: string = "detailed"
): Promise<AudioDescription> {
  try {
    const stylePrompts: Record<string, string> = {
      concise: "Provide a brief, concise audio description focusing on key visual elements and actions.",
      detailed: "Provide a detailed audio description that thoroughly describes visual elements, actions, settings, and emotions.",
      narrative: "Provide a narrative-style audio description that tells a story while describing visual elements."
    };

    const prompt = `${stylePrompts[style] || stylePrompts.detailed}

Based on this audio transcription, generate an audio description that would help visually impaired users understand what's happening visually in the content:

Transcription: "${transcription}"

Respond with JSON in this format: { "description": "detailed description text", "confidence": 0.95, "keyElements": ["element1", "element2"] }`;

    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content: "You are an expert audio description writer who creates vivid, accessible descriptions for visually impaired audiences. Focus on visual elements that aren't conveyed through audio."
        },
        {
          role: "user",
          content: prompt,
        },
      ],
      response_format: { type: "json_object" },
      max_tokens: 1000,
    });

    const result = JSON.parse(response.choices[0].message.content || '{}');

    return {
      text: result.description,
      duration: estimateSpeakingSeconds(result.description),
      confidence: Math.max(0, Math.min(1, result.confidence || 0.8)),
      style
    };
  } catch (error) {
    throw new Error(`Failed to generate audio description: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

export interface WhisperSegment {
  id: number;
  seek: number;
  start: number;
  end: number;
  text: string;
  tokens: number[];
  temperature: number;
  avg_logprob: number;
  compression_ratio: number;
  no_speech_prob: number;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
}

export interface WhisperVerboseResponse {
  task: string;
  language: string;
  duration: number;
  text: string;
  segments: WhisperSegment[];
}

export async function transcribeWithWhisper(filePath: string): Promise<WhisperVerboseResponse> {
  const fileStream = fs.createReadStream(filePath) as ReadStream;
  const transcription = await openai.audio.transcriptions.create({
    file: fileStream,
    model: "whisper-1",
    response_format: "verbose_json",
    language: "en",
    timestamp_granularities: ["segment"]
  });
  return transcription as WhisperVerboseResponse;
}

export async function tagEmotion(line: string): Promise<string> {
  const prompt = `What is the emotion of this line of dialogue? Reply with just one word like "angry", "sad", "joyful", etc.\n\n"${line}"`;

  const result = await openai.chat.completions.create({
    model: "gpt-4o", // the newest OpenAI model is "gpt-4o" which was released May 13, 2024. do not change this unless explicitly requested by the user
    messages: [{ role: "user", content: prompt }],
    temperature: 0.5
  });

  return result.choices[0].message.content?.trim().toLowerCase() || "neutral";
}

export async function testOpenAIConnection(): Promise<boolean> {
  try {
    const response = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [{ role: "user", content: "Test connection" }],
      max_tokens: 5,
    });
    return !!response.choices[0].message.content;
  } catch (error) {
    console.error("OpenAI connection test failed:", error);
    return false;
  }
}
