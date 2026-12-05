/**
 * Runs before every test file: tests never reach the real bucket or AWS,
 * even when this machine's settings name them. A test that needs a bucket
 * sets a made-up name itself and replaces the S3 calls.
 */
for (const key of ["S3_BUCKET_NAME", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "AWS_PROFILE"]) {
  delete process.env[key];
}
