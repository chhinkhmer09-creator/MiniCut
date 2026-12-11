import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(apiVersion?: 'v1' | 'v1beta'): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('មិនទាន់មាន GEMINI_API_KEY នៅលើម៉ាស៊ីនមេទេ។ សូមកំណត់នៅក្នុង Settings > Secrets។');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function alignTranscriptToSegments(
  transcript: string,
  segments: Array<{ start: number; end: number }>,
  totalDur: number,
): Array<{ startTime: number; endTime: number; text: string }> {
  const clean = transcript.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale: string,
        opts: { granularity: 'word' | 'grapheme' },
      ) => { segment: (input: string) => Iterable<{ segment: string }> };
    }
  ).Segmenter;

  const rawUnits = SegmenterCtor
    ? Array.from(new SegmenterCtor('km', { granularity: 'word' }).segment(clean))
        .map((s) => s.segment)
        .filter((s) => s.trim().length > 0)
    : clean.split(/\s+/);

  const units = rawUnits.length > 0 ? rawUnits : [clean];
  const fallbackCount = Math.max(1, Math.min(units.length, Math.ceil(totalDur / 1.8)));
  const validSegs: Array<{ start: number; end: number }> =
    segments.length > 0
      ? segments
      : Array.from({ length: fallbackCount }, (_, i) => ({
          start: Number(((i / fallbackCount) * totalDur).toFixed(2)),
          end: Number((((i + 1) / fallbackCount) * totalDur).toFixed(2)),
        }));

  const totalSpeakTime = validSegs.reduce(
    (sum, s) => sum + Math.max(0.2, s.end - s.start),
    0,
  );
  const totalChars = Math.max(
    1,
    units.reduce((sum, u) => sum + u.length, 0),
  );

  const out: Array<{ startTime: number; endTime: number; text: string }> = [];
  let unitIdx = 0;

  for (let i = 0; i < validSegs.length && unitIdx < units.length; i++) {
    const seg = validSegs[i];
    if (i === validSegs.length - 1) {
      const rest = units.slice(unitIdx).join('');
      if (rest.trim()) {
        out.push({
          startTime: Number(seg.start.toFixed(2)),
          endTime: Number(Math.max(seg.start + 0.3, seg.end).toFixed(2)),
          text: rest.trim(),
        });
      }
      break;
    }

    const segDur = Math.max(0.2, seg.end - seg.start);
    const targetChars = Math.max(1, Math.round((segDur / totalSpeakTime) * totalChars));
    let taken = '';
    while (unitIdx < units.length) {
      const next = units[unitIdx];
      if (taken.length > 0 && taken.length + next.length > targetChars * 1.25) {
        break;
      }
      taken += (taken && /^[A-Za-z0-9]/.test(next) ? ' ' : '') + next;
      unitIdx++;
      if (taken.length >= targetChars) break;
    }

    if (taken.trim()) {
      out.push({
        startTime: Number(seg.start.toFixed(2)),
        endTime: Number(Math.max(seg.start + 0.3, seg.end).toFixed(2)),
        text: taken.trim(),
      });
    }
  }

  return out;
}

function formatAiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 400, message: raw };
  }
  if (raw.includes('403') || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message: 'API Key មិនត្រឹមត្រូវ ឬគ្មានសិទ្ធិប្រើប្រាស់។ សូមពិនិត្យ Settings > Secrets។',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'លើសកម្រិតកូតា Gemini API បណ្តោះអាសន្ន។ សូមព្យាយាមម្តងទៀតបន្តិចទៀត។',
    };
  }
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    return {
      status: 503,
      message: 'ម៉ាស៊ីនមេ AI កំពុងមមាញឹកខ្លាំងបន្តិច។ សូមចុចសាកល្បងម្តងទៀត។',
    };
  }
  return {
    status: 500,
    message: `មានបញ្ហាពី Gemini AI: ${raw}`,
  };
}

function safeParseJson<T>(rawText: string | undefined, fallback: T): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function generateJsonWithFallback<T>(options: {
  ai: GoogleGenAI;
  contents: string;
  responseSchema: Record<string, unknown>;
  fallback: T;
}): Promise<T> {
  const candidates = [
    { model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW },
    { model: 'gemini-3.1-flash-lite', thinking: ThinkingLevel.MINIMAL },
    { model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW },
  ];
  let lastErr: unknown = null;
  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, i * 450));
    }
    try {
      const resp = await options.ai.models.generateContent({
        model: cand.model,
        contents: options.contents,
        config: {
          thinkingConfig: { thinkingLevel: cand.thinking },
          responseMimeType: 'application/json',
          responseSchema: options.responseSchema,
        },
      });
      return safeParseJson<T>(resp.text, options.fallback);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr ?? new Error('AI service unavailable');
}

async function generateKhmerTtsWav(
  ttsAi: GoogleGenAI,
  text: string,
  voiceGender: 'male' | 'female',
): Promise<string> {
  const voiceName = voiceGender === 'male' ? 'Charon' : 'Kore';
  const stylePrompt =
    voiceGender === 'male'
      ? 'Clear, warm, natural male narrator speaking Khmer clearly'
      : 'Clear, expressive, natural female narrator speaking Khmer clearly';

  const response = await ttsAi.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text,
            speechMetadata: {
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const base64Audio =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    throw new Error('មិនអាចបង្កើតសំឡេង TTS បានទេ។');
  }
  return base64Audio;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '25mb' }));

  // 1. Auto Captions (Fast v1beta audio transcription + waveform-guided spoken phrase alignment)
  app.post('/api/ai/transcribe', async (req, res) => {
    try {
      const { audioBase64, mimeType, durationSec, language, speechSegments } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        durationSec?: number;
        language?: 'auto' | 'km' | 'en';
        speechSegments?: Array<{ start: number; end: number }>;
      };

      if (!audioBase64 || typeof audioBase64 !== 'string') {
        return res.status(400).json({ error: 'មិនមានទិន្នន័យសំឡេងសម្រាប់បំប្លែងជាអក្សរទេ។' });
      }
      if (audioBase64.length > 22_000_000) {
        return res.status(413).json({ error: 'ឯកសារសំឡេងធំពេកសម្រាប់បំប្លែង។' });
      }

      const betaAi = getAiClient('v1beta');
      const ai = getAiClient();
      const audioPart = {
        inlineData: {
          mimeType: mimeType || 'audio/wav',
          data: audioBase64,
        },
      };

      const langDesc =
        language === 'km'
          ? 'Khmer (ភាសាខ្មែរ) using accurate Khmer Unicode script'
          : language === 'en'
            ? 'English'
            : 'Khmer (ភាសាខ្មែរ) or English matching the spoken language';

      // Step 1: High-speed accurate transcription via gemini-3.5-transcribe on v1beta (~1.1s)
      const transcribeResp = await betaAi.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            audioPart,
            {
              text: `Transcribe all spoken words accurately in ${langDesc}. Preserve exact phrasing and natural pauses. If no speech is audible, return an empty string.`,
            },
          ],
        },
      });

      const transcript = (transcribeResp.text ?? '').trim();
      if (!transcript) {
        return res.json({ captions: [], transcript: '' });
      }

      const totalDur = Math.max(1, Number(durationSec) || 10);
      const validSegs = Array.isArray(speechSegments)
        ? speechSegments
            .filter(
              (s) =>
                s &&
                typeof s.start === 'number' &&
                typeof s.end === 'number' &&
                s.end > s.start,
            )
            .map((s) => ({
              start: Math.max(0, Math.min(totalDur - 0.15, s.start)),
              end: Math.max(0.25, Math.min(totalDur, s.end)),
            }))
        : [];

      // Step 2: Fast alignment onto detected speech segments (no slow duplicate audio upload when VAD segments exist)
      const promptText =
        validSegs.length > 0
          ? `Map this transcript onto the exact spoken waveform windows below (in seconds, total duration ${totalDur.toFixed(2)}s).
Transcript:
"""${transcript}"""
Detected speech windows:
${JSON.stringify(validSegs)}
Rules:
- Split the transcript into short CapCut-style phrases (2-6 words each) matching those windows in ascending order.
- Keep exact spoken words in ${langDesc} (Khmer script for Khmer speech).
- Every item must have startTime < endTime within [0, ${totalDur.toFixed(2)}].`
          : `Listen to the audio (duration ${totalDur.toFixed(2)}s) and split this transcript into short CapCut-style subtitle chunks (2-6 words, 0.7s-2.5s each) with accurate startTime and endTime in ${langDesc}:
"""${transcript}"""`;

      const contentsPayload =
        validSegs.length > 0 ? promptText : { parts: [audioPart, { text: promptText }] };

      let captions: Array<{ startTime: number; endTime: number; text: string }> = [];

      const alignModels = [
        { client: ai, model: 'gemini-4-hydrogen', thinking: ThinkingLevel.LOW },
        { client: ai, model: 'gemini-3.1-flash-lite', thinking: ThinkingLevel.MINIMAL },
      ];

      for (const candidate of alignModels) {
        try {
          const segmentResp = await candidate.client.models.generateContent({
            model: candidate.model,
            contents: contentsPayload,
            config: {
              thinkingConfig: { thinkingLevel: candidate.thinking },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    startTime: { type: Type.NUMBER },
                    endTime: { type: Type.NUMBER },
                    text: { type: Type.STRING },
                  },
                  required: ['startTime', 'endTime', 'text'],
                },
              },
            },
          });

          const rawList = safeParseJson<
            Array<{
              startTime?: number;
              endTime?: number;
              text?: string;
            }>
          >(segmentResp.text, []);
          captions = rawList
            .filter((c) => c && typeof c.text === 'string' && c.text.trim().length > 0)
            .map((c) => {
              const s = Math.max(0, Math.min(totalDur - 0.15, Number(c.startTime) || 0));
              const e = Math.max(s + 0.25, Math.min(totalDur, Number(c.endTime) || s + 1.2));
              return {
                startTime: Number(s.toFixed(2)),
                endTime: Number(e.toFixed(2)),
                text: c.text!.trim(),
              };
            })
            .sort((a, b) => a.startTime - b.startTime);

          if (captions.length > 0) break;
        } catch {
          // Try next model or fast local waveform alignment below
        }
      }

      if (captions.length === 0) {
        captions = alignTranscriptToSegments(transcript, validSegs, totalDur);
      }

      return res.json({ captions, transcript });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 2. Khmer Text-to-Speech Narration
  app.post('/api/ai/tts', async (req, res) => {
    try {
      const { text, voiceGender } = req.body as {
        text?: string;
        voiceGender?: 'male' | 'female';
      };
      if (!text || typeof text !== 'string' || !text.trim()) {
        return res.status(400).json({ error: 'សូមបញ្ចូលអត្ថបទសម្រាប់អានជាសំឡេង។' });
      }
      const cleanText = text.trim().slice(0, 2000);

      const ttsAi = getAiClient('v1beta');
      const audioBase64 = await generateKhmerTtsWav(
        ttsAi,
        cleanText,
        voiceGender === 'male' ? 'male' : 'female',
      );
      return res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 3. Translate Captions (Khmer, English, Chinese, Thai)
  app.post('/api/ai/translate', async (req, res) => {
    try {
      const { captions, targetLanguage } = req.body as {
        captions?: Array<{ id: string; text: string }>;
        targetLanguage?: 'km' | 'en' | 'zh' | 'th';
      };

      if (!Array.isArray(captions) || captions.length === 0) {
        return res.status(400).json({ error: 'មិនមានចំណងជើងសម្រាប់បកប្រែទេ។' });
      }
      const safeCaptions = captions
        .slice(0, 120)
        .filter((c) => c && typeof c.id === 'string' && typeof c.text === 'string')
        .map((c) => ({ id: c.id.slice(0, 64), text: c.text.slice(0, 500) }));
      if (safeCaptions.length === 0) {
        return res.status(400).json({ error: 'មិនមានចំណងជើងត្រឹមត្រូវសម្រាប់បកប្រែទេ។' });
      }

      const langNames: Record<string, string> = {
        km: 'Khmer (ភាសាខ្មែរ)',
        en: 'English',
        zh: 'Chinese (Simplified 中文)',
        th: 'Thai (ภาษาไทย)',
      };
      const targetName = langNames[targetLanguage || 'km'] || 'Khmer';

      const ai = getAiClient();
      const translations = await generateJsonWithFallback<
        Array<{ id: string; translatedText: string }>
      >({
        ai,
        contents: `Translate each video caption below naturally and concisely into ${targetName}, preserving the exact "id" for each item.\nInput JSON:\n${JSON.stringify(safeCaptions)}`,
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              translatedText: { type: Type.STRING },
            },
            required: ['id', 'translatedText'],
          },
        },
        fallback: [],
      });
      return res.json({ translations });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 4. Script-to-Video (Generate Khmer script, visual scenes, and TTS narration)
  app.post('/api/ai/script-to-video', async (req, res) => {
    try {
      const { topic, sceneCount, voiceGender } = req.body as {
        topic?: string;
        sceneCount?: number;
        voiceGender?: 'male' | 'female';
      };

      if (!topic || typeof topic !== 'string' || !topic.trim()) {
        return res.status(400).json({ error: 'សូមបញ្ចូលប្រធានបទសម្រាប់បង្កើតវីដេអូ។' });
      }
      const cleanTopic = topic.trim().slice(0, 500);

      const count = Math.max(3, Math.min(5, Number(sceneCount) || 4));
      const ai = getAiClient();
      const plan = await generateJsonWithFallback<{
        projectTitle?: string;
        scenes?: Array<{
          titleKm: string;
          captionKm: string;
          narrationKm: string;
          durationSec: number;
          bgFrom: string;
          bgTo: string;
          accentColor: string;
          emoji: string;
        }>;
      }>({
        ai,
        contents: `Create a short engaging video storyboard in natural Khmer (ភាសាខ្មែរ) about the topic: "${cleanTopic}".
Generate exactly ${count} scenes. For each scene provide:
- titleKm: short 3-6 word scene headline in Khmer
- captionKm: concise 1-sentence subtitle in Khmer
- narrationKm: natural spoken voiceover sentence in Khmer (10-18 words)
- durationSec: estimated duration between 3.5 and 6 seconds
- bgFrom: dark rich hex color (e.g. "#0D1B2A")
- bgTo: complementary dark rich hex color (e.g. "#134E4A")
- accentColor: bright accent hex color (e.g. "#2DD4BF")
- emoji: 1 relevant emoji symbol`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            projectTitle: { type: Type.STRING },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  titleKm: { type: Type.STRING },
                  captionKm: { type: Type.STRING },
                  narrationKm: { type: Type.STRING },
                  durationSec: { type: Type.NUMBER },
                  bgFrom: { type: Type.STRING },
                  bgTo: { type: Type.STRING },
                  accentColor: { type: Type.STRING },
                  emoji: { type: Type.STRING },
                },
                required: [
                  'titleKm',
                  'captionKm',
                  'narrationKm',
                  'durationSec',
                  'bgFrom',
                  'bgTo',
                  'accentColor',
                  'emoji',
                ],
              },
            },
          },
          required: ['projectTitle', 'scenes'],
        },
        fallback: { projectTitle: topic.trim(), scenes: [] },
      });

      const scenes = plan.scenes || [];
      const gender = voiceGender === 'male' ? 'male' : 'female';

      const ttsAi = getAiClient('v1beta');
      const scenesWithAudio = await Promise.all(
        scenes.map(async (scene) => {
          try {
            const audioBase64 = await generateKhmerTtsWav(
              ttsAi,
              scene.narrationKm,
              gender,
            );
            return { ...scene, audioBase64 };
          } catch {
            return { ...scene, audioBase64: null };
          }
        }),
      );

      return res.json({
        projectTitle: plan.projectTitle || topic.trim(),
        scenes: scenesWithAudio,
      });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 5. Smart Suggestions (Silence removal advice in Khmer)
  app.post('/api/ai/suggest-cuts', async (req, res) => {
    try {
      const { silences, clipDuration, clipName } = req.body as {
        silences?: Array<{ start: number; end: number }>;
        clipDuration?: number;
        clipName?: string;
      };

      if (!Array.isArray(silences) || silences.length === 0) {
        return res.json({
          summaryKm: 'មិនមានចន្លោះស្ងាត់វែងគួរកាត់ចេញទេ វីដេអូរបស់អ្នកមានចង្វាក់ល្អស្រាប់ហើយ។',
          recommendedIndices: [],
        });
      }

      const ai = getAiClient();
      const parsed = await generateJsonWithFallback<{
        summaryKm: string;
        recommendedIndices: number[];
      }>({
        ai,
        contents: `You are a helpful video editing assistant speaking Khmer.
Clip "${clipName || 'Video'}" has total duration ${(Number(clipDuration) || 0).toFixed(1)}s.
Audio waveform analysis detected these silent intervals (in seconds):
${silences.map((s, idx) => `#${idx}: ${s.start.toFixed(2)}s - ${s.end.toFixed(2)}s (length ${(s.end - s.start).toFixed(2)}s)`).join('\n')}
Write a short 1-2 sentence recommendation in natural Khmer explaining which silent segments should be removed to improve pacing, and return the indices of intervals >= 0.45s worth cutting.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summaryKm: { type: Type.STRING },
            recommendedIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
            },
          },
          required: ['summaryKm', 'recommendedIndices'],
        },
        fallback: {
          summaryKm: 'បានវិភាគរលកសំឡេងរួចរាល់។',
          recommendedIndices: [],
        },
      });
      return res.json(parsed);
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 6. Auto Video Title, Description & Hashtags (Khmer + English)
  app.post('/api/ai/title-hashtags', async (req, res) => {
    try {
      const { topic, transcript, clipNames, durationSec } = req.body as {
        topic?: string;
        transcript?: string;
        clipNames?: string[];
        durationSec?: number;
      };

      const cleanTopic = typeof topic === 'string' ? topic.trim().slice(0, 400) : '';
      const cleanTranscript =
        typeof transcript === 'string' ? transcript.trim().slice(0, 2500) : '';
      const safeClips = Array.isArray(clipNames)
        ? clipNames.slice(0, 12).map((n) => String(n).slice(0, 80))
        : [];

      if (!cleanTopic && !cleanTranscript && safeClips.length === 0) {
        return res.status(400).json({
          error: 'សូមបញ្ចូលប្រធានបទ ឬបង្កើតសាប់ថៃថលជាមុនសិន។',
        });
      }

      const ai = getAiClient();
      const result = await generateJsonWithFallback<{
        titleKm: string;
        titleEn: string;
        descriptionKm: string;
        hashtags: string[];
      }>({
        ai,
        contents: `Generate an engaging social video title (in Khmer and English), short Khmer description, and 6-8 relevant hashtags (starting with #) based on the video context below.
Topic / notes: "${cleanTopic}"
Spoken transcript / captions: "${cleanTranscript}"
Clip filenames: ${JSON.stringify(safeClips)}
Video duration: ${Math.max(1, Number(durationSec) || 10).toFixed(1)}s`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titleKm: { type: Type.STRING },
            titleEn: { type: Type.STRING },
            descriptionKm: { type: Type.STRING },
            hashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: ['titleKm', 'titleEn', 'descriptionKm', 'hashtags'],
        },
        fallback: {
          titleKm: cleanTopic || 'វីដេអូថ្មីនៅ MiniCut',
          titleEn: cleanTopic || 'New MiniCut Video',
          descriptionKm: cleanTranscript.slice(0, 120),
          hashtags: ['#MiniCut', '#KhmerVideo', '#VideoEdit'],
        },
      });

      const normalizedTags = (Array.isArray(result.hashtags) ? result.hashtags : [])
        .map((h) => String(h).trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
        .slice(0, 10);

      return res.json({
        titleKm: result.titleKm || cleanTopic || 'វីដេអូថ្មី',
        titleEn: result.titleEn || cleanTopic || 'New Video',
        descriptionKm: result.descriptionKm || '',
        hashtags: normalizedTags,
      });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 7. AI Vector Sticker Generator (Generates transparent SVG artwork via Gemini)
  app.post('/api/ai/generate-sticker', async (req, res) => {
    try {
      const { prompt, style } = req.body as {
        prompt?: string;
        style?: '2d' | '3d' | 'neon' | 'luxury' | 'khmer';
      };

      const cleanPrompt = typeof prompt === 'string' ? prompt.trim().slice(0, 300) : '';
      if (!cleanPrompt) {
        return res.status(400).json({ error: 'សូមបញ្ចូលការពិពណ៌នាសម្រាប់បង្កើតស្ទីកគ័រ។' });
      }

      const styleGuide: Record<string, string> = {
        '2d': 'Clean modern flat/die-cut 2D sticker style with bold white outer border, vibrant colors, crisp vector shapes.',
        '3d': 'Glossy 3D sticker style using radial/linear SVG gradients, specular highlights, and bold die-cut outline.',
        neon: 'Glowing dark cyber neon sticker style with electric cyan/magenta/gold neon strokes and crisp outer rim.',
        luxury: 'Luxury metallic gold & silver sticker style using multi-stop gold gradients (#FEF08A, #F59E0B, #92400E) and crisp highlights.',
        khmer: 'Vibrant Khmer video sticker badge style with clean decorative shape and bold Khmer Unicode label ("Noto Sans Khmer", sans-serif).',
      };

      const ai = getAiClient();
      const parsed = await generateJsonWithFallback<{
        titleKm?: string;
        svgInner?: string;
      }>({
        ai,
        contents: `Design a professional video editor sticker as pure SVG elements inside a 256x256 viewBox.
User request: "${cleanPrompt}"
Style requirement: ${styleGuide[style || '3d'] || styleGuide['3d']}
CRITICAL RULES:
- Background MUST be 100% transparent (NO background rect filling 256x256).
- Center the artwork inside [16..240, 16..240] so edges are never clipped.
- Return ONLY valid inner SVG markup (<defs>, <linearGradient>, <radialGradient>, <path>, <circle>, <rect>, <polygon>, <ellipse>, <text>) — do NOT include outer <svg> tag, <script>, <foreignObject>, or event handlers.
- Use rich colors, clean shapes, and thick crisp sticker borders. If including Khmer text, use font-family="'Noto Sans Khmer', sans-serif" with paint-order="stroke".
- Also return a short 1-3 word Khmer titleKm for the sticker.`,
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            titleKm: { type: Type.STRING },
            svgInner: { type: Type.STRING },
          },
          required: ['titleKm', 'svgInner'],
        },
        fallback: { titleKm: '', svgInner: '' },
      });

      const rawInner = (parsed.svgInner || '').trim();
      if (!rawInner) {
        return res.status(502).json({
          error: 'AI មិនអាចបង្កើតរូបភាពស្ទីកគ័របានទេនៅពេលនេះ។ សូមព្យាយាមបរិយាយឱ្យច្បាស់ជាងមុន។',
        });
      }

      const stripped = rawInner
        .replace(/^<svg[^>]*>/i, '')
        .replace(/<\/svg>$/i, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
        .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
        .replace(/<use[\s\S]*?>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/https?:\/\//gi, '');

      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${stripped}</svg>`;

      return res.json({
        titleKm: (parsed.titleKm || cleanPrompt).slice(0, 40),
        svgMarkup,
      });
    } catch (err) {
      const mapped = formatAiError(err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MiniCut server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
