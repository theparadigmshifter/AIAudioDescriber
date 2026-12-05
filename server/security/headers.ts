/**
 * Browser security headers (Helmet). In production the page may load code,
 * styles and pictures only from this app, and play media only from this app
 * or the project's private S3 bucket (presigned links). Development skips the
 * content policy, because Vite's live reload needs inline scripts.
 */
import type { Express } from "express";
import helmet from "helmet";

/** Where presigned S3 links point (virtual-hosted style, both spellings). */
export function bucketOrigins(bucket = process.env.S3_BUCKET_NAME, region = process.env.AWS_REGION): string[] {
  if (!bucket) return [];
  const out = [`https://${bucket}.s3.amazonaws.com`];
  if (region) out.unshift(`https://${bucket}.s3.${region}.amazonaws.com`);
  return out;
}

export function contentPolicy(media: string[] = bucketOrigins()) {
  return {
    useDefaults: false,
    directives: {
      "default-src": ["'self'"],
      "base-uri": ["'self'"],
      "script-src": ["'self'"],
      "script-src-attr": ["'none'"],
      // UI components set inline style attributes; no inline <script> is allowed.
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'", "data:", "blob:", ...media],
      "media-src": ["'self'", "blob:", ...media],
      "font-src": ["'self'", "data:"],
      "connect-src": ["'self'"],
      "object-src": ["'none'"],
      "frame-ancestors": ["'none'"],
      "form-action": ["'self'"],
      "upgrade-insecure-requests": [],
    },
  };
}

export function securityHeaders(app: Express, production = process.env.NODE_ENV === "production") {
  app.disable("x-powered-by");
  app.use(helmet({
    contentSecurityPolicy: production ? contentPolicy() : false,
    // HTTPS-only for a year, once served over HTTPS in production.
    strictTransportSecurity: production ? { maxAge: 365 * 24 * 60 * 60, includeSubDomains: true } : false,
    // Media and thumbnails are only ever used by this app's own pages.
    crossOriginResourcePolicy: { policy: "same-origin" },
    referrerPolicy: { policy: "no-referrer" },
    frameguard: { action: "deny" },
  }));
}
