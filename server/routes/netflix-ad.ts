// Netflix Audio Description Standards API Routes
import { AD_TIMING } from "@shared/constants";
import { estimateSpeakingSeconds, isUsableGap } from "@shared/timing";
import { Router, Request, Response } from "express";
import { NetflixADValidator, NETFLIX_AD_STANDARDS } from "../services/netflix-ad-standards";
import { storage } from "../storage";
import { editorChecks } from "../services/ad-validation";
import { getOrCreateScript } from "../services/script-store";

const router = Router();

// Validate existing description against Netflix standards
router.post('/netflix-ad/validate', async (req: Request, res: Response) => {
  try {
    const { description, duration, context } = req.body;

    if (!description || !duration) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: description, duration'
      });
    }

    // Character/content validation
    const complianceValidation = NetflixADValidator.validateCharacterDescription(
      description,
      NETFLIX_AD_STANDARDS
    );

    // Timing validation
    const timingValidation = NetflixADValidator.validateTimingConstraints(
      description,
      duration,
      NETFLIX_AD_STANDARDS
    );

    // Professional rules, using the project's audience and the dialogue
    // around this line when the editor says which line it is.
    let audience: 'general' | 'children' = 'general';
    let dialogue: string[] = [];
    const fileId = Number(req.body.fileId);
    const segmentId = Number(req.body.segmentId);
    if (Number.isInteger(fileId)) {
      const file = await storage.getFile(fileId);
      if (file?.audience === 'children') audience = 'children';
      const rows = Number.isInteger(segmentId) ? await getOrCreateScript(fileId) : null;
      const idx = rows ? rows.findIndex(r => r.id === segmentId) : -1;
      if (rows && idx >= 0) {
        const near = [...rows.slice(Math.max(0, idx - 3), idx), ...rows.slice(idx + 1, idx + 4)];
        dialogue = near.filter(r => r.type === 'dialog').map(r => r.originalText);
      }
    }
    const professional = editorChecks(description, duration, { audience, dialogue });

    // Overall assessment: timing or a professional error caps the score.
    const proError = professional.some(p => p.type === 'error');
    const overallScore = Math.min(complianceValidation.complianceScore,
      timingValidation.isWithinTiming ? 100 : 60,
      proError ? 60 : 100);

    res.json({
      success: true,
      validation: {
        overall: {
          score: overallScore,
          isNetflixCompliant: overallScore >= 80,
          grade: overallScore >= 90 ? 'A' : overallScore >= 80 ? 'B' : overallScore >= 70 ? 'C' : 'F'
        },
        audience,
        content: complianceValidation,
        timing: timingValidation,
        professional,
        recommendations: [
          ...complianceValidation.issues.map(issue => ({ type: 'error', message: issue })),
          ...complianceValidation.suggestions.map(suggestion => ({ type: 'suggestion', message: suggestion })),
          !timingValidation.isWithinTiming ? { type: 'error', message: timingValidation.recommendation } : null,
          ...professional.map(p => ({
            type: p.type === 'warning' ? 'suggestion' : p.type,
            message: p.suggestion ? `${p.message}. ${p.suggestion}.` : p.message,
          })),
        ].filter(Boolean)
      }
    });

  } catch (error) {
    console.error('[Netflix AD] Validation error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Validation failed'
    });
  }
});

export { router as netflixADRouter };