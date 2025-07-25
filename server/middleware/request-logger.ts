import type { Request, Response, NextFunction } from "express";

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now();
  const timestamp = new Date().toLocaleTimeString();
  
  // Log the request
  console.log(`[${timestamp}] ${req.method} ${req.path}`);
  
  // Override res.json to log response
  const originalJson = res.json;
  res.json = function(body: any) {
    const duration = Date.now() - start;
    const truncatedBody = JSON.stringify(body).substring(0, 100);
    console.log(`[${timestamp}] ${req.method} ${req.path} ${res.statusCode} in ${duration}ms :: ${truncatedBody}${JSON.stringify(body).length > 100 ? '…' : ''}`);
    return originalJson.call(this, body);
  };
  
  next();
}