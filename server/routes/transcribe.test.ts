import request from "supertest";
import express from "express";
import { transcribeRouter } from "./transcribe";

const app = express();
app.use(express.json());
app.use("/api", transcribeRouter);

describe("Whisper Transcription Routes", () => {
  test("POST /api/whisper - should return error for missing file", async () => {
    const response = await request(app)
      .post("/api/whisper")
      .expect(400);
    
    expect(response.body).toEqual({ error: "Missing file" });
  });

  test("POST /api/whisper - should accept file upload", async () => {
    // This test ensures the endpoint accepts files but will fail transcription
    // since we're using a fake file. The important thing is that it processes
    // the request structure correctly.
    const response = await request(app)
      .post("/api/whisper")
      .attach("file", Buffer.from("fake audio data"), "test.mp3")
      .expect(500); // Expected to fail transcription with fake data
    
    expect(response.body).toHaveProperty("error");
    expect(response.body.error).toBe("Failed to transcribe");
  });

  test("POST /api/whisper - endpoint exists and is properly mounted", async () => {
    const response = await request(app)
      .post("/api/whisper");
    
    // Should return either 400 (missing file) or 500 (transcription error)
    // but not 404 (not found)
    expect([400, 500]).toContain(response.status);
  });
});