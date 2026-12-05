// Netflix Audio Description Standards API Routes
import { AD_TIMING } from "@shared/constants";
import { estimateSpeakingSeconds, isUsableGap } from "@shared/timing";
import { Router, Request, Response } from "express";
import { EnhancedADGenerator, type EnhancedADRequest } from "../services/enhanced-ad-generator";
import { NetflixADValidator, NETFLIX_AD_STANDARDS } from "../services/netflix-ad-standards";
import { storage } from "../storage";
import { editorChecks } from "../services/ad-validation";
import { getOrCreateScript } from "../services/script-store";

const router = Router();
const adGenerator = new EnhancedADGenerator();

// Generate Netflix-compliant audio description
router.post('/netflix-ad/generate', async (req: Request, res: Response) => {
  try {
    const { fileId, gapSegment, context, style = 'professional', netflixCompliance = true } = req.body;

    if (!fileId || !gapSegment || !context) {
      return res.status(400).json({
        success: false,
        error: 'Missing required fields: fileId, gapSegment, context'
      });
    }

    // Validate gap segment
    if (!isUsableGap(gapSegment.duration)) {
      return res.status(400).json({
        success: false,
        error: `Gap duration must be at least ${AD_TIMING.MIN_GAP_SECONDS} seconds for meaningful audio description`
      });
    }

    const adRequest: EnhancedADRequest = {
      fileId,
      gapSegment,
      context,
      style,
      netflixCompliance
    };

    console.log(`[Netflix AD] Generating description for file ${fileId}, gap ${gapSegment.duration}s`);

    const result = await adGenerator.generateNetflixCompliantDescription(adRequest);

    if (!result.success) {
      return res.status(500).json({
        success: false,
        error: result.error || 'Failed to generate audio description'
      });
    }

    // Store the generated description if requested
    if (req.body.saveToFile) {
      try {
        const file = await storage.getFileById(fileId);
        if (file) {
          const segments = file.transcript || [];
          segments.push({
            startTime: gapSegment.startTime,
            endTime: gapSegment.endTime,
            text: result.description!,
            type: 'ad',
            speaker: 'AD_NARRATOR',
            emotion: context.emotions?.[0] || 'neutral',
            confidence: result.metadata?.netflixCompliance.score || 0,
            isAI: true,
            netflixCompliant: result.metadata?.netflixCompliance.score >= 80
          });

          await storage.updateFile(fileId, { transcript: segments });
        }
      } catch (saveError) {
        console.warn('[Netflix AD] Failed to save description to file:', saveError);
      }
    }

    res.json({
      success: true,
      description: result.description,
      metadata: result.metadata,
      alternatives: result.alternatives,
      netflixStandardsApplied: netflixCompliance
    });

  } catch (error) {
    console.error('[Netflix AD] Route error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
  }
});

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

// Get Netflix standards reference
router.get('/netflix-ad/standards', (req: Request, res: Response) => {
  res.json({
    success: true,
    standards: {
      version: "2.5",
      source: "https://partnerhelp.netflixstudios.com/hc/en-us/articles/215510667-Audio-Description-Style-Guide-v2-5",
      implementedGuidelines: {
        fundamentals: [
          "Present tense, third-person omniscient",
          "Conversational tone with plot-critical focus",
          "Character-integral information priority", 
          "Avoid over-describing non-essential elements",
          "Respect dialogue, sound effects, music, silence"
        ],
        characterDescription: [
          "Focus on main and supporting characters",
          "Include physical traits revealing identity/personality",
          "Use person-first language",
          "Avoid racial/ethnic/gender assumptions",
          "Gradual character introduction when needed"
        ],
        visualElements: [
          "Convey facial expressions and body language",
          "Include directional movement when relevant",
          "Be specific, avoid general terms",
          "Reference colors when time allows",
          "Stay objective unless content demands subjectivity"
        ],
        linguisticApproach: [
          "Strong verbs over adverb combinations",
          "Common terms for technical concepts",
          "Clear pronoun references only",
          "Globally relevant size comparisons",
          "Inclusive, non-biased terminology"
        ],
        timing: [
          `${AD_TIMING.CHARS_PER_SECOND} characters per second speaking rate`,
          `${AD_TIMING.BUFFER_SECONDS} second buffer for natural speech flow`,
          "Priority: dialogue > sound effects > music > silence",
          "Describe over repetitive content only when essential"
        ]
      },
      compliance: {
        scoreRanges: {
          "A (90-100)": "Fully Netflix compliant",
          "B (80-89)": "Netflix compliant with minor improvements",
          "C (70-79)": "Needs improvement for Netflix standards",
          "F (0-69)": "Does not meet Netflix standards"
        }
      }
    }
  });
});

// Quick description for simple gaps
router.post('/netflix-ad/quick', async (req: Request, res: Response) => {
  try {
    const { gapDuration, previousText, nextText, visualContext } = req.body;

    if (!isUsableGap(gapDuration)) {
      return res.json({
        success: true,
        description: "", // Too short for meaningful description
        reason: `Gap too short for audio description (minimum ${AD_TIMING.MIN_GAP_SECONDS}s required)`
      });
    }

    const description = await adGenerator.generateQuickDescription(
      gapDuration,
      previousText || "",
      nextText || "",
      visualContext || []
    );

    res.json({
      success: true,
      description,
      wordCount: description.trim().split(/\s+/).length,
      estimatedDuration: estimateSpeakingSeconds(description)
    });

  } catch (error) {
    console.error('[Netflix AD] Quick generation error:', error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : 'Quick generation failed'
    });
  }
});

export { router as netflixADRouter };