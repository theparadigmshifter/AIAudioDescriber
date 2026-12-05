#!/usr/bin/env bash
# Deletes uploaded media and thumbnails automatically, N days after upload
# (default 90; the app's warnings use MEDIA_RETENTION in shared/constants.ts,
# so change both together). S3 runs these rules once a day by itself.
#
#   bash deploy/aws/media-retention.sh          set 90 days
#   bash deploy/aws/media-retention.sh 180      set another number of days
#   bash deploy/aws/media-retention.sh show     only show the current rules
#
# S3 replaces a bucket's whole rule list at once, so this stops if the bucket
# has rules it did not make (they would be lost).
source "$(dirname "$0")/config.sh"

current="$(aws s3api get-bucket-lifecycle-configuration --bucket "$BUCKET" --output json 2>/dev/null || echo '{"Rules":[]}')"
say "Current rules on $BUCKET"
jq -r '.Rules[] | "  \(.ID): \(.Filter.Prefix // "(whole bucket)") deleted after \(.Expiration.Days // "-") days [\(.Status)]"' <<<"$current"
[[ "$(jq '.Rules | length' <<<"$current")" == 0 ]] && echo "  (none)"
[[ "${1:-}" == "show" ]] && exit 0

DAYS="${1:-90}"
[[ "$DAYS" =~ ^[0-9]+$ && "$DAYS" -ge 1 ]] || { echo "Days must be a whole number, e.g. 90." >&2; exit 2; }

others="$(jq -r '.Rules[].ID | select(startswith("aiad-") | not)' <<<"$current")"
if [[ -n "$others" ]]; then
  echo "The bucket has rules this script did not make: $others" >&2
  echo "Nothing changed. Ask before replacing them." >&2
  exit 1
fi

rule() { # id prefix [days]
  printf '{"ID":"%s","Status":"Enabled","Filter":{"Prefix":"%s"},"Expiration":{"Days":%s},"NoncurrentVersionExpiration":{"NoncurrentDays":1},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":7}}' \
    "$1" "$2" "${3:-$DAYS}"
}
# transcripts/ holds only the transcription service's working files, which the
# app deletes itself; the 1-day rule catches any left behind by a restart.
config="{\"Rules\":[$(rule aiad-expire-uploads uploads/),$(rule aiad-expire-thumbnails thumbnails/),$(rule aiad-expire-transcripts transcripts/ 1)]}"

say "Setting: videos (uploads/) and thumbnails (thumbnails/) deleted $DAYS days after upload; transcription leftovers after 1 day"
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration "$config"
bash "$0" show
