## Agent's summary and Claude's review note

<!-- OpenAI marketing agent, session sess_08248e0a99c27c3f806b14fcb652908197a840fff6cbfc64ae. Reviewed by Claude, Dec 6, 2026. -->

**Build the first release around one video, one working dialogue track, and a file checklist that shows what NarrateCue needs the user to confirm.**

[Read the full research and recommendations](/workspace/outputs/narratecue-one-drop-ingest.md). The report covers all seven requested areas, including competitor workflows, clock alignment, upload recovery, accessibility, and a phased build plan. Public sources were checked on 6 December 2026. Exact upload checks and error screens for some private vendor portals could not be verified and are marked “not found.”

## Five takeaways

1. **Start with the files NarrateCue already reads.** Let users drop an MP4 or MOV alongside an SRT or Premiere transcript. Add folders, screenplays, and delivery packages in later phases.
2. **Keep two clocks.** Use elapsed video time in the editor and show production timecode separately. Give each caption file its own timing adjustment.
3. **Explain every uncertain match.** Show the filename, version, clock, or dialogue evidence behind the suggestion. Let users preview an early and a late cue before accepting a timing change.
4. **Make uploads resumable from day one.** Save the batch and transfer progress. If the browser loses access to the video after the tab closes, ask the user to select the same file when they return.
5. **Open the editor as soon as the video and dialogue are ready.** Let the user resolve an unreadable screenplay or alternate caption track later.

## Open questions for the founder

- Which clock do testers trust when the embedded timecode and the clock visible in the picture disagree?
- How often do testers receive multiple cuts in the same package?
- When imported captions pass review, should they become the working dialogue automatically?

## Suggested next tasks

1. Sketch the file checklist for three cases: a clean match, two possible cuts, and conflicting clocks.
2. Assemble a synthetic test batch covering hour-based captions, 23.976 versus 24 fps, and an interrupted upload.
3. Check the current storage setup to choose between S3 multipart and tus, the two resumable upload options compared in the report.

---

## Claude's review note (Dec 6, 2026)

**Verdict: sound and well scoped.** It starts small (the files we already read), shows evidence for every guess, keeps uploads private, and opens the editor as soon as video and dialogue are ready instead of waiting for everything. It fits our rules: times stay in ms from the first frame, timecode is display and export only, and every AD line still needs a person's approval.

**Adjustments for our code:**
- **Order:** project timecode and frame rate come first; the ingest saves into them. P1 below is split so the visible part ships before the plumbing.
- **Today** uploads go through our server in one request (multer, 500 MB). Resumable uploads mean sending big files straight to S3 in parts with private presigned links (S3 multipart through Uppy's S3 plug-in, MIT). I prefer that to tus: no extra upload server, and S3 stays private.
- **Virus scanning (ClamAV, GPL):** run it as a separate program on the server, after upload and before processing. Worth it once outside testers upload; not needed for P1a.
- **Burned-in timecode by OCR:** valuable (it's how we found 10:35:53:04), but only as a suggestion with the cropped frame shown, never applied silently.
- **The agent's "keep the editor in elapsed time" advice is overruled by the owner's decision:** the editor shows project timecode by default, with an elapsed switch.

**Owner questions from the report, with my suggestions:**
1. When embedded timecode and burned-in timecode disagree: show both and ask; default to the burned-in one (it's what editors see).
2. Multiple cuts in one drop: one project per video; captions go to the cut whose words match.
3. Imported captions become the working dialogue automatically when they match the video's words; otherwise ask.

---

# NarrateCue one-drop ingest

## The five best ideas

1. **Start with one video and its supporting files.** Let someone drop an MP4 or MOV with an SRT or Premiere text transcript and get straight to the AD editor. Give every file a row so the user can see what happened.
2. **Give each project two clocks.** Use elapsed time from the first video frame for playback and editing. Show the production timecode as a separate label. Work out how each timed file maps onto the video.
3. **Show the evidence for each decision.** A filename can suggest a match. Dialogue that lines up near the start and end makes it much stronger. If the timing disagrees, show two preview points and ask for one decision.
4. **Make uploads resumable in the first release.** Keep the batch and its progress when the user returns. Ask them to reselect a large local file if the browser has lost access to it.
5. **Let a good video get to work.** Open the editor when playback and dialogue timing are usable. An unreadable screenplay, extra caption track or failed optional file can be fixed later.

Public sources were checked on **6 December 2026 UTC**, the access date for all links below. Product limits and current workflow come from the supplied brief. Competitor findings describe publicly documented workflows. “Not found” means the specific behavior could not be verified in public sources. Sections 2–7 propose a NarrateCue design unless a claim is attributed to a source. Examples use fictional filenames and values.

## 1. What other tools do on drop

### Media libraries and editors

| Tool | What comes in and what it checks | How it reports problems |
|---|---|---|
| Frame.io | Web drop accepts files and folders, preserves the tree, keeps originals and creates browser-playable video. Other files can appear with a generic icon. Its separate desktop Transfer tool logs batch transfers and checks verification. | Transfer logs identify uploaded, verified, unverified, failed and cancelled items. Automatic script-to-video matching in the web drop: not found. [Web upload](https://help.frame.io/en/articles/9101026-uploading-your-media), [Transfer logs](https://help.frame.io/en/articles/5063744-log-file-and-edl-support-in-frame-io-transfer) |
| iconik | Browser upload creates an asset. Desktop Agent preserves directories as collections, allows metadata edits and asks for required fields when configured. | Agent shows per-file progress and queued, paused, failed and complete states. Failed rows give a reason and a retry button. Agent also persists progress across launches. [Browser](https://help.iconik.backlight.co/hc/en-us/articles/24942179964567-Uploading), [Agent](https://help.iconik.backlight.co/hc/en-us/articles/25303153922455-Uploading) |
| Avid Media Composer | Source Browser lets editors select files or a folder and link to media. Supported formats and the chosen media handler matter. | Linked clips get a link icon in the bin. Avid documents specific import and codec errors and a link or transcode recovery path in applicable cases. [Editing guide](https://resources.avid.com/SupportFiles/attach/Media_Composer/Media_Composer_v2025.x_Editing_Guide.pdf#page=316), [Codec errors](https://kb.avid.com/pkb/articles/en_US/Error_Message/Exception-AMAProducerTask-Execute-AMA-Plug-In-Unable-to-Provide-Sample), [Import recovery](https://kb.avid.com/pkb/articles/en_US/Knowledge/The-file-cannot-be-imported-Do-you-want-to-link-and-consolidate-transcode-it) |
| Adobe Premiere | Media Browser is designed for source structures such as camera cards with clips spread over several files. Ingest can copy, convert or create proxies, which are lighter editing copies. Existing proxies can be matched using properties such as filename, extension, tape name and timecode. | The Attach Proxies dialog shows clip status and lets editors choose matching properties or locate a file. Adobe documents an attach failure for mismatched audio channels. [Media Browser](https://helpx.adobe.com/ee/premiere-pro/how-to/import-with-media-browser.html), [Ingest](https://helpx.adobe.com/premiere/desktop/organize-media/ingest-proxy-workflow/configure-ingest-settings.html), [Proxy matching](https://helpx.adobe.com/in/premiere/desktop/organize-media/ingest-proxy-workflow/attach-proxies-to-full-resolution-media.html), [Proxy compatibility](https://helpx.adobe.com/content/dam/help/en/pdf/premiere_pro_reference.pdf#page=52) |
| DaVinci Resolve | Media goes into the Media Pool. Its documented sound sync workflow can match picture and audio by timecode or by waveform, the shape of the sound. Resolve also imports edit lists and can compare them with a flattened reference video. | Blackmagic documents a prompt when incoming clips differ from the project frame rate and a manual audio sync path. A single mixed-drop error list: not found. [Resolve sync and conform](https://docs.imaster.org/davinci-resolve-21-manual/part-3-ingest-and-organize-media/ch.-22-importing-and-conforming-timelines), [Blackmagic training guide](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-17-Editors-Guide.pdf#page=290) |

### Caption and subtitle tools

| Tool | What comes in and what it checks | How it reports problems |
|---|---|---|
| Rev | Home accepts dropped or picked audio/video and links, and starts AI transcription on that route. Caption orders have a separate checkout workflow. Users can supply resources such as speaker names and glossaries. | Order help covers order tracking and incomplete upload as a possible processing failure. Mixed-drop matching of existing captions to several videos: not found. [Order help](https://support.rev.com/hc/en-us/articles/34192624430989-Placing-An-Order), [Caption checkout](https://www.rev.com/checkout/captionfiles) |
| 3Play Media | Accepts local or linked media. Its alignment service takes supplied transcript text and synchronizes it to media. Users can set it to flag suspect text matches or encoding problems. | A suspect file can go to a review state. The operator can fix and resubmit, proceed, cancel or use standard transcription without the supplied text. [Media upload](https://support.3playmedia.com/hc/en-us/articles/227729208-Uploading-Media-Files-from-Your-Computer-and-via-Links), [Alignment settings](https://support.3playmedia.com/hc/en-us/articles/227730648-Alignment-Settings) |
| Verbit | A university's public walkthrough shows picking and uploading a video, which starts caption processing. | The walkthrough shows a “Work in Progress” state and returning later for the finished file. Detailed upload validation and file-level errors: not found for this workflow. [University walkthrough](https://unthsc-canvas.freshdesk.com/support/solutions/articles/44002376638-manual-process-for-captioning) |
| OOONA | Convert accepts a dropped subtitle file and lets the operator pick language, format and video frame rate settings. Create Pro documents frame-level timing, waveform and shot-change cues, and broad format support including SCC and EBU STL. | Validation tools show an error log for issues such as empty subtitles. The toolkit also documents video timecode and manual timeline shifts. [Convert](https://ooona.atlassian.net/wiki/spaces/OHC/pages/674955265/Convert), [Create](https://ooona.atlassian.net/wiki/spaces/OHC/pages/46137346), [Errors](https://ooona.atlassian.net/wiki/spaces/OHC/pages/590315567), [Project settings](https://ooona.atlassian.net/wiki/spaces/OHC/pages/712343741/Project%2BSettings%2BReview) |
| Subtitle Edit | Desktop editor opens a subtitle with video and has an optional auto-open setting for the video. It can display a waveform and has tools to shift every cue, sync by points or change the frame rate. | The editor gives the user timing repair tools and a common-errors command. A consolidated upload report: not found for the desktop workflow. [Settings](https://subtitleedit.github.io/subtitleedit/features/settings.html), [Editor commands](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/features/main-window.md), [Sync FAQ](https://subtitleedit.github.io/subtitleedit/faq.html) |

### Delivery portals and consumer uploaders

| Tool | What comes in and what it checks | How it reports problems |
|---|---|---|
| Netflix Backlot | A platform delivery benchmark. Files go into named requests for expected assets. For secondary audio, a documented check compares the spoken language with the request. Secondary ingest can wait for the primary video. | File status and errors are visible on the request. The portal distinguishes automated inspection, manual quality checks, redelivery and final acceptance. [Request details](https://studiopartner.netflix.net/studio/backlot-source-request-details), [Request states](https://partnerhelp.netflixstudios.com/hc/en-us/articles/45836587608595-Backlot-Source-Request-States), [Dub language check](https://partnerhelp.netflixstudios.com/hc/en-us/articles/4409615426067-New-Audio-Inspection-Incorrect-Language-Detection) |
| ZOO Digital and Iyuno | ZOO documents order creation, named deliverables, audio/video intake and approvals in ZOOstudio. It describes checking incoming assets and coordinating fixes or redelivery. Public reporting on Iyuno describes subtitle quality checks before delivery. | ZOO describes escalation and redelivery. Exact vendor portal drop rules, automated file checks and on-screen error lists: not found for either vendor. [ZOO workflow](https://www.zoodigital.com/wp-content/uploads/2024/11/2025InterimsPresentation-v3_compressed.pdf#page=29), [Iyuno coverage](https://techcrunch.com/2021/03/17/how-localization-leader-iyuno-media-group-opens-entertainment-to-international-audiences/) |
| Google Drive | Takes files and folders. A same-name upload can become a revision of the existing file, with a choice to keep both. Uploads count against storage. | Google documents storage and permission-related recovery in Drive for desktop. Browser retry behavior for a partly uploaded folder: not found in the cited help. [Web upload](https://support.google.com/drive/answer/2424368?co=GENIE.Platform%3DDesktop&hl=en), [Desktop errors](https://support.google.com/drive/answer/2565956?co=GENIE.Platform%3DDesktop&hl=en) |
| Dropbox | Takes files and folders and documents upload method limits, including when to use the desktop app. | A Dropbox community support thread describes a progress bar and says refreshing interrupts that website upload. A separate community report describes a per-file upload failure. These are reported cases. [Dropbox upload help](https://help.dropbox.com/create-upload/add-files), [Progress thread](https://community.dropbox.com/en/discussion/847235/my-google-drive-upload-is-stuck-and-i-cant-cancel-or-re-upload-my-video), [Failure thread](https://community.dropbox.com/en/discussion/692530/unable-to-upload-files-of-any-size-type-on-any-browser) |
| WeTransfer | Adds files or folders to a transfer. WeTransfer documents splitting uploads into chunks. | Its error help describes stalled or failed uploads and gives recovery steps, including copying files from external or cloud storage to a local drive. Recovery after a closed tab: not found in the cited help. [Sending a transfer](https://d-t-p.wetransfer.com/help-center/how-to/send-a-transfer), [Upload error](https://wetransfer.com/help-center/troubleshooting/hmm-something-went-wrong) |

**Judgment.** NarrateCue trails iconik Agent on recoverable batch transfers and OOONA on formats and timing repair. The practical gap to close first is one resumable batch, one editable file list and a clear choice when a subtitle looks wrong. 3Play's review state and Backlot's difference between delivered and accepted are especially good patterns to borrow.

## 2. Detect each file and match it to the right cut

### Read the contents

Use the filename and extension as hints. Inspect a small part of the file for a recognizable pattern, then check that an appropriate reader can open it. Keep the original name and folder path visible. A role override can change how a valid file is used. A damaged or blocked file still needs replacement.

| Possible role | What to look for |
|---|---|
| Video or stem | Have a media reader identify the container and its actual tracks. A MOV with audio only is a possible audio asset. For WAV stems, report channel count, duration and any available origin metadata. Ask which audio track or stem contains dialogue when unclear. [ffprobe](https://www.ffmpeg.org/ffprobe.html), [Resolve WAV workflow](https://docs.imaster.org/davinci-resolve-21-manual/part-3-ingest-and-organize-media/ch.-22-importing-and-conforming-timelines) |
| SRT, WebVTT, Premiere text | Recognize SRT cue blocks and their time ranges. WebVTT begins with a `WEBVTT` header. For Premiere text, require repeated time ranges and transcript structure from known exports. Keep the existing Premiere import reader and test it against actual export samples. Exact plain-text layout guarantees across Premiere versions: not found. [SRT](https://www.loc.gov/preservation/digital/formats/fdd/fdd000569.shtml), [WebVTT](https://www.w3.org/TR/webvtt1/), [Premiere exports](https://helpx.adobe.com/uk/premiere/desktop/render-and-export/export-files/export-transcripts.html) |
| SCC, STL | Recognize SCC's `Scenarist_SCC V1.0` header, then decode its caption data and frame labels. Check EBU STL's binary header, records and declared time base. Confirm what type of STL arrived before choosing a reader. Preserve original timing and reject malformed values with a cue-specific message. [SCC](https://support.limecraft.com/support/solutions/articles/48001266385), [EBU STL specification](https://tech.ebu.ch/docs/tech/tech3264.pdf), [Subtitle Edit format notes](https://github.com/SubtitleEdit/subtitleedit/blob/main/docs/reference/supported-formats.md) |
| Screenplay | FDX is Final Draft XML. Inspect its document and paragraph types. Look for multiple Fountain patterns across the file, such as scene headings, action and character/dialogue blocks. For PDF, extract text and look for repeated screenplay structure across several pages. Show a short structure preview. If evidence is weak, show “PDF · role unknown.” Treat screenplay dialogue and action as context for the writer. [Final Draft](https://kb.finaldraft.com/hc/en-us/articles/15575076862228-Can-Final-Draft-import-a-file-written-in-a-Fountain-based-screenwriting-program), [Fountain syntax](https://fountain.io/syntax/), [PDF text extraction](https://manpages.debian.org/trixie/poppler-utils/pdftotext.1.en.html) |
| Edit list or package | For a CMX EDL, look for an edit-list header and rows with source and sequence time ranges. For XML or AAF, use a reader that recognizes the actual interchange format. Keep source clip clocks separate from the edited sequence clock. Detect ZIP as a container and inspect its contents under separate limits. [Premiere EDL export](https://helpx-origin-ew1.aws116.adobeitc.com/uk/premiere/desktop/render-and-export/export-files/export-a-project-as-an-edl-file.html), [Resolve conform](https://docs.imaster.org/davinci-resolve-21-manual/part-3-ingest-and-organize-media/ch.-22-importing-and-conforming-timelines), [OWASP file uploads](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) |

### Rank candidates using independent clues

- **Name and folder.** Normalize case and separators for comparison. Keep episode numbers, version tags and possible language tags as separate fields. `Harbor_v2_en.srt` points to `Harbor_v2.mov`. `Harbor_final.srt` beside both `Harbor_v2.mov` and `Harbor_v3.mov` stays unresolved unless stronger evidence breaks the tie. A suffix such as `_en` or `_es` is a hint.
- **Duration and clock.** Check whether the cue span fits after testing plausible offsets. Early ending can mean a dialogue-free ending. A stem that extends well beyond picture or a caption file with many late cues calls for review. Compare frame rate and timecode range where declared. A shared one-hour starting label is weak pairing evidence.
- **Dialogue.** Compare distinctive phrases in captions with words recognized in the video's dialogue, in order and across the cut. Ignore speaker tags, music cues and common phrases for matching. Different languages, heavy paraphrasing and sparse speech call for other evidence or a manual choice. A waveform can help line up a stem if it shares audible material with the video. [Word-based sync example](https://github.com/sc0ty/subsync), [Waveform sync](https://docs.imaster.org/davinci-resolve-21-manual/part-3-ingest-and-organize-media/ch.-22-importing-and-conforming-timelines)
- **Several videos.** Show proposed groups with a thumbnail, path, duration and version for each. Keep close candidates visible and give each file a “Use with” menu. In P1, ask the user which video to open and keep the rest in the batch. In P3, create a separate editor project for each confirmed video. If the same bytes appear twice in the batch, show both names and reuse the upload. Distinct same-name files stay separate.

## 3. Line everything up on the video's clock

| Evidence | How to use it |
|---|---|
| **Video metadata** | Read duration, track layout and exact video frame rate. In MOV, look for the linked QuickTime `tmcd` timecode track. Preserve its start label, rate and drop-frame flag when present. MP4/MOV files can arrive without usable production timecode. If MXF is added later, distinguish the edited material package timecode from source-package timecodes. Keep each value and its source visible. [Apple timecode track](https://developer.apple.com/documentation/quicktime-file-format/track_reference_type_atom), [Apple flags](https://developer.apple.com/documentation/quicktime-file-format/timecode_sample_description/flags), [ffprobe timecode](https://www.ffmpeg.org/ffprobe.html), [FFmpeg MXF reader](https://www.ffmpeg.org/doxygen/trunk/mxfdec_8c_source.html) |
| **Burned-in clock** | Sample several frames near the start and after any slate or black frames. Use optical character recognition (OCR) to read numbers from the image. Look for a fixed position, legal frame numbers and an advancing clock that agrees with elapsed video time. If there are two clocks, show crops of both. Back-calculate the first-frame label only when the sequence is consistent. A clean advance can establish a candidate start label. Distinguishing 23.976 from 24 needs rate evidence beyond a few frames. [Tesseract](https://github.com/tesseract-ocr/tesseract/), [Apple frame duration](https://developer.apple.com/documentation/quicktime-file-format/timecode_sample_description/frame_duration) |
| **Caption words and spoken words** | Test zero-based timing and timing relative to the proposed production start, then compare with independent anchors near the start, middle and end. Estimate a common shift from distinctive phrases. Allow for captions appearing slightly before or after the spoken words. A steadily growing difference suggests a rate or speed mismatch. A sudden jump suggests an edit or missing section. Preview the difference and let the user decide which file or mapping to use. [Sync tool examples](https://github.com/smacke/ffsubsync/blob/master/README.md), [3Play alignment review](https://support.3playmedia.com/hc/en-us/articles/227730108-Review-Alignment-Files) |
| **User confirmation** | Keep the original metadata, raw cues, approved project clock and each file's approved mapping. Show early and late preview points side by side. Let the user choose zero-based, use the production start, enter a custom shift or use a different file. A corrected clock should recompute the import preview. If editing has begun, preview the impact and ask before applying changes to existing work. |

**One example.** A video starts at production label `01:00:00:00` and uses a constant 25 frames per second. A matching caption stamped `01:00:12,000` belongs at 12 seconds on the video if it uses that same hour-based origin. Another file for the same video may already stamp that line `00:00:12,000`. Reusing the production start as a subtraction for both would put the second file outside the video. Store the video start separately from each import's shift.

**The 23.976 trap.** Keep `24000/1001` and `24/1` distinct. If the same frames are interpreted at those two rates, direct calculation gives about **0.9 seconds of difference over 15 minutes**. A simple shift can make the first cue look good while the end still drifts. Keep SRT and WebVTT cue times in elapsed units and interpret frame-labelled cues using their declared time base. Store the clock's counting mode separately. For example, 29.97 drop-frame skips certain *label numbers* and keeps the picture frames. For variable-rate video, use the displayed frames' actual presentation times and ask before assigning any uncertain production clock. [Apple QuickTime timing](https://developer.apple.com/documentation/quicktime-file-format/timecode_sample_description/frame_duration), [Premiere timecode display](https://helpx.adobe.com/uk/premiere/desktop/organize-media/apply-labeling/choose-timecode-display-format.html), [SRT](https://www.loc.gov/preservation/digital/formats/fdd/fdd000569.shtml), [WebVTT](https://www.w3.org/TR/webvtt1/)

**What the user sees.** Show confidence separately for **file match** and **timing**. Use words instead of a percentage.

| Label | Example and action |
|---|---|
| **Strong** | “Same version in the filename. Four phrases line up across the cut after using the embedded start.” Apply as a reversible suggestion and show the evidence. |
| **Needs review** | “File clock says 01:00:00:00. Picture says 10:00:00:00. Dialogue fits zero-based timing.” Ask which production label to display. Offer the zero-based caption mapping separately. |
| **Unknown** | “Two video versions have the same name pattern and similar lengths.” Leave the file unassigned and show both candidates. |

In P1, allow clear in-range, zero-based cues to load provisionally for a single video. If an hour-based or frame-based import needs an assumption, show the suggestion and ask for confirmation. Reserve **Strong** timing based on dialogue confirmation for P2.

## 4. Make large uploads recoverable and private

| Decision | Recommended behavior |
|---|---|
| **Pick one resumable route** | If NarrateCue already uses S3 or a compatible store, start with Uppy and multipart uploads. The app authorizes individual parts through short-lived signed URLs, the browser sends parts directly to storage, and the server tracks and completes the upload. If the storage setup favors an upload service, use Uppy with tus. tus asks the server how many bytes arrived before it sends the remainder. Its checksum and expiry features are optional protocol extensions. [Uppy S3](https://uppy.io/docs/aws-s3/), [S3 multipart](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html), [tus protocol](https://tus.io/protocols/resumable-upload) |
| **Keep progress after interruption** | Persist the batch, file identity and server-side upload progress. Show per-file and overall bytes, then a separate processing status. Pause or resume a file or the batch. Retry transient failures with increasing delays and renew expired upload permissions. After refresh or tab closure, reopen the batch and ask for the same local file if needed. Uppy Golden Retriever may recover file references in some cases. Its large-file references are temporary. Verify a reselected file against the saved identity and uploaded data before resuming. [Uppy Golden Retriever](https://uppy.io/docs/golden-retriever/), [Browser background transfer limits](https://developer.mozilla.org/en-US/docs/Web/API/Background_Fetch_API) |
| **Check integrity and duplicates** | Confirm expected length and a supported checksum, a fingerprint of file contents. Use storage checksums for transfer integrity and a full-file hash such as SHA-256 for exact duplicates within the authorized workspace. Names and sizes are useful hints. S3's multipart ETag is not a whole-file MD5 checksum. Make completion and processing safe to retry so a reconnect cannot start duplicate transcription jobs. Cancel or expire abandoned multipart sessions and define how long users have to resume. [S3 integrity](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity-upload.html), [S3 multipart](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html) |
| **Set limits early** | Keep the current MP4/MOV limits of 500 MB and 15 minutes per video. Warn on size in the browser, enforce it on the server and verify duration from the uploaded media before transcription. Cap total batch bytes, file count and parallel transfers. For ZIP, check both compressed and expanded totals, file count and paths, and stop extraction at the limits. Show which file exceeded which limit. [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) |
| **Scan before opening** | Upload to private quarantine storage. Check file types and scan for malware before use. Run media, PDF and archive readers in isolated jobs with tight memory, time and storage limits. Check archive contents individually. Reject entries that escape the extraction folder, links and nested archives in the first ZIP release. When scanning fails or a file is flagged, keep it isolated and show a safe recovery action. [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html), [ClamAV](https://docs.clamav.net/) |
| **Keep source files private** | Require project access to start, resume, complete or retrieve a file. Block public bucket access, use encrypted transfers and storage, and issue short-lived signed access only for the authorized file or part. Treat a signed URL like a temporary key and keep it out of notifications and logs. Define deletion for originals, derived files and incomplete batches, including files passed to transcription providers. [AWS signed URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), [S3 public access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/granting-public-access.html) |

## 5. The screen after the drop

Open a file list, or **manifest**, as soon as the batch starts. Group files under the proposed video, with an unassigned group below. Put “Needs your review” at the top and let the user open any row to see the original filename, evidence and actions.

| File | Detected role | Use with | Status and action |
|---|---|---|---|
| `Harbor_v2.mov` | Picture | Harbor v2 | **Transcribing.** Embedded start 01:00:00:00. Edit start, frame rate or counting mode. |
| `Harbor_v2_en.srt` | Dialogue captions · English suggested | Harbor v2 | **Review timing.** Suggested zero-based. Preview early and late lines. |
| `Harbor_v2_es.vtt` | Captions · Spanish suggested | Harbor v2 | **Alternate track.** Choose working track or keep for reference. |
| `Harbor_draft.pdf` | Possible screenplay | Harbor v2 | **Needs review.** Preview extracted scenes or change role. |
| `notes.pdf` | Unrecognized attachment | Unassigned | **Optional.** Assign a role, keep privately as reference or remove. |

- Let users change role and matched video with labeled menus. Give the start-time field a labeled frame rate, counting mode, example and “Use suggested start” button. Put errors next to the field or row and explain how to fix them.
- Use clear states such as **Uploading**, **Checking**, **Needs review**, **Ready** and **Failed**. Keep failures on the affected row with Retry, Replace or Remove. An undetected optional document can be ignored. A missing or unusable video blocks that project's editor.
- Offer **Open editor** when the video plays and a usable dialogue track is ready, whether imported or transcribed. Show whether the editor is using imported cues or automatic transcription. For deliberate no-dialogue projects, offer an explicit confirmation. Server jobs can continue after upload and scan complete. Put completion and review notices in the project list. Offer optional email later with a sign-in link and no media details.
- Give the drop area adjacent **Choose files** and **Choose folder** controls with a keyboard-accessible file picker, visible focus and clear labels. Provide a file-picker fallback on devices where folder selection is unavailable. Give each row action an accessible name that includes the filename. Keep focus predictable when statuses change. Announce milestones and failures to screen readers, with quieter progress updates and a readable progress indicator. Use text alongside colors. [Folder picker](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory), [USWDS file input accessibility](https://designsystem.digital.gov/components/file-input/accessibility-tests/), [W3C status messages](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA22.html), [W3C progress announcements](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA25)

## 6. Recommended build for NarrateCue

| Step | Browser | Server and parallel work |
|---|---|---|
| **1. Drop and save** | Gather selected files and relative paths. Show provisional roles, size feedback and progress. Add files to the existing batch. | Create a private batch and upload sessions. Give each file its own identity. Enforce account and project access. |
| **2. Upload and check** | Upload a few files or parts at a time. Prioritize the chosen video and send small supporting files while it transfers. Show pause, retry and reselect controls. | Check integrity and scan each completed file independently. Start caption and screenplay parsing as soon as each is cleared, while the video may still be uploading. |
| **3. Prepare the picture** | Show poster, duration and clock suggestions as available. | Probe the video after clearance. Fan out into playback preparation, audio extraction and transcription, and frame sampling for OCR when enabled. If usable timed dialogue is already available, avoid making a full transcript the gate for opening. In P2, use selected speech samples for a match check where practical and queue full transcription when needed as the primary dialogue source. |
| **4. Match and confirm** | Show proposed links and timing with evidence. Save inline overrides and let the user open a clip as soon as it is ready. | Combine verified asset details with text and clock evidence as it arrives. Keep user choices when later jobs finish. Store the selected dialogue track, approved mappings and original inputs. |
| **5. Open the AD editor** | Open at the first video frame. Offer the selected dialogue and screenplay context. Flag any unresolved optional item back in the file list. | Use the approved elapsed dialogue timing to find candidate narration gaps. Keep screenplay context out of the timing calculation unless it has separately verified timing. Preserve writer approval of every AD line. |

| Phase | Scope | Relative effort |
|---|---|---|
| **P1 · One picture, one working dialogue track** | Multi-file drop and accessible picking, current MP4/MOV and SRT/Premiere formats, reusable current transcript import, resumable uploads, private scanning, file list, one selected video, exact video rate and embedded start where present, manual start and per-file offset, early/late preview and transcription fallback. Save other files as optional attachments or surface them as unsupported. | **Estimate: Medium**, assuming reuse of the existing editor, transcription and storage. Upload recovery, security checks and clock migration account for most of the work. |
| **P2 · Folders and stronger evidence** | Add folder input, WebVTT, screenplay FDX/Fountain/searchable PDF, and dialogue-based offset confirmation. Add a targeted burned-in clock pilot with a cropped preview and conflicts sent to review. Surface optional job results inside the project. | **Estimate: Large**, based on the variety of screenplay layouts, caption styles and clock conflicts to validate. |
| **P3 · Delivery packages and multiple cuts** | Add bounded ZIP expansion, separate projects for confirmed video groups, SCC and EBU STL, scanned PDF OCR, and WAV matching where evidence supports it. Add EDL and selected XML/AAF formats for cut and clock clues, and MXF support only if demand justifies it. Prioritize these independently using tester packages. | **Estimate: Large**, based on archive handling, multiple pictures and professional interchange variations. |

### Open-source options

| Tool | Use | Licence |
|---|---|---|
| Uppy | Browser picking, queue, progress and Uppy S3 or tus plug-ins. | MIT. [Licence](https://github.com/transloadit/uppy/blob/main/LICENSE), [Dashboard](https://uppy.io/docs/dashboard/) |
| tusd and tus-js-client | Server and browser tools if choosing the tus upload route. | MIT for both projects. [tusd](https://github.com/tus/tusd), [tus-js-client](https://github.com/tus/tus-js-client) |
| FFmpeg and ffprobe | Media inspection, playback preparation, audio extraction and sample frames. | FFmpeg is generally LGPL 2.1 or later. Optional components can make a build GPL 2 or later, or change its terms further. Check the selected build. [FFmpeg licence](https://www.ffmpeg.org/legal.html), [ffprobe](https://www.ffmpeg.org/ffprobe.html) |
| Poppler / pdftotext | Extract text from searchable PDFs. | GPL family. Debian lists Poppler core as GPL v2 or v3 and Poppler contributions as GPL v2 or later. Check notices for the packaged utilities and build. [Copyright](https://sources.debian.org/src/poppler/20.09.0-3.1%2Bdeb11u1/debian/copyright), [pdftotext manual](https://manpages.debian.org/trixie/poppler-utils/pdftotext.1.en.html) |
| Tesseract | Read burned-in digits or text in scanned screenplay pages. | Apache 2.0. [Licence](https://github.com/tesseract-ocr/tesseract/blob/main/LICENSE) |
| ClamAV | Scan files in private storage before processing. | GPL v2. [Documentation and licence](https://docs.clamav.net/) |

## 7. Risks and edge cases

| Case | What NarrateCue should do |
|---|---|
| Wrong match or two similar cuts | Keep both candidates visible. Use dialogue and timing across the cut. Require a choice when credible evidence conflicts. Let the user undo a match without another upload. |
| Two caption files for one video | Keep separate language and role fields. Let the user choose one working dialogue track. Keep another as an alternate. Avoid combining overlapping conversations into one gap map. |
| Captions or screenplay for a longer cut | Flag cues past the end and mismatches after likely edit points. Preview the affected region and offer a replacement. Keep a longer screenplay as optional context and show that scene order may differ. Preserve all original cues. |
| Other languages or sparse dialogue | Suggest language using tags and detected text, and let users correct it. Try word matching only when the languages make it meaningful. Check timecode, cue bounds and manual previews for translated tracks or low speech. If a video has multiple audio tracks, let the user designate the one used for dialogue. |
| Password-protected or scanned PDF | For a locked file, ask for an unlocked copy or another format. For an image-only PDF, offer OCR when supported, preview extracted headings and dialogue, or ask for a searchable PDF, FDX or Fountain. [pdftotext manual](https://manpages.debian.org/trixie/poppler-utils/pdftotext.1.en.html) |
| Very large batch or archive | Show the limits before transfer and identify the row that exceeded them. Queue valid files independently. Cap expansion and number of entries, and offer folder upload or a smaller batch when needed. [OWASP upload guidance](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) |
| Flaky connection or changed local file | Save the batch and accepted progress. Resume with the same file. If the replacement differs, restart that file's upload only. Let server-side jobs finish once all required bytes are accepted. [S3 multipart](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html), [tus protocol](https://tus.io/protocols/resumable-upload) |
| Missing timecode, dual burn-ins, slate or clock resets | Use elapsed time for playback and show production timecode as unknown until there is evidence or a user choice. Preserve crops and timestamps from competing readouts. Route resets or changing offsets to review before applying anything to a dialogue track. |

## Most important takeaways

- P1 can deliver one-drop ingest with one video, existing caption formats and an editable file list.
- Keep production timecode, video elapsed time and each file's mapping separate.
- Use a resumable upload route and show transfer, validation and editor readiness as distinct states.
- Make uncertain matches reversible and open usable projects while optional files finish.

## Open questions for the founder

- Which clock do testers normally treat as authoritative when embedded and burned-in labels disagree?
- Which files arrive most often alongside picture, and how often do testers receive several cuts in a single package?
- Is the current video storage S3-compatible, and what retention period fits tester expectations for unfinished or removed batches?
- When imported captions pass review, should they become the working dialogue by default or should the user choose between them and the transcript?

## Suggested next tasks

1. Sketch the manifest with three cases from this report: a clean caption match, two candidate cuts, and conflicting clocks.
2. Assemble a small synthetic or openly licensed test set covering hour-based and zero-based cues, 23.976 versus 24, stale cuts, optional-file failures and a reconnect near the end of a large upload.
3. Check how the current upload and transcription services record progress and start work. Use that to choose S3 multipart or tus and refine the P1 estimate.
