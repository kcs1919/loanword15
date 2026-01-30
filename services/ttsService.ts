import { GoogleGenAI, Modality } from "@google/genai";

// Helper: Convert PCM data to WAV file format
function pcmToWav(pcmData: Uint8Array, sampleRate: number = 24000): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const wavHeaderSize = 44;
  
  const buffer = new ArrayBuffer(wavHeaderSize + pcmData.length);
  const view = new DataView(buffer);

  const writeString = (offset: number, string: string) => {
    for (let i = 0; i < string.length; i++) {
      view.setUint8(offset + i, string.charCodeAt(i));
    }
  };

  // RIFF chunk descriptor
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + pcmData.length, true); // ChunkSize
  writeString(8, 'WAVE');

  // fmt sub-chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, numChannels, true); // NumChannels
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, byteRate, true); // ByteRate
  view.setUint16(32, blockAlign, true); // BlockAlign
  view.setUint16(34, bitsPerSample, true); // BitsPerSample

  // data sub-chunk
  writeString(36, 'data');
  view.setUint32(40, pcmData.length, true); // Subchunk2Size

  // Copy PCM data
  const wavBytes = new Uint8Array(buffer);
  wavBytes.set(pcmData, 44);

  return buffer;
}

// Helper to decode base64 string to Uint8Array
function base64ToBytes(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

// Convert ArrayBuffer to Base64 Data URI safely
function arrayBufferToDataUri(buffer: ArrayBuffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: 'audio/wav' });
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve(result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// "Unlock" function (kept for backward compatibility if imported elsewhere, but mostly unused now)
export const unlockAudioContext = async () => {
    return Promise.resolve();
};

/**
 * Fetches TTS audio from Gemini and returns a Base64 Data URI string (audio/wav).
 * Does NOT play the audio.
 */
export const fetchGeminiAudioData = async (text: string): Promise<string> => {
  try {
    const apiKey = process.env.API_KEY;
    if (!apiKey) {
      throw new Error("API Key missing");
    }

    const ai = new GoogleGenAI({ apiKey });
    
    // Retry logic
    const generateWithRetry = async (attempts = 2) => {
      let lastError: any;
      for (let i = 0; i < attempts; i++) {
        try {
          const apiCall = ai.models.generateContent({
            model: "gemini-2.5-flash-preview-tts",
            contents: [{ parts: [{ text: text }] }],
            config: {
              responseModalities: [Modality.AUDIO], 
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: 'Kore' }, 
                },
              },
            },
          });

          // 20s timeout
          const timeout = new Promise<never>((_, reject) => 
            setTimeout(() => reject(new Error("API timeout")), 20000)
          );

          return await Promise.race([apiCall, timeout]);
        } catch (e) {
          console.warn(`TTS attempt ${i + 1} failed:`, e);
          lastError = e;
          if (i === attempts - 1) throw e;
          await new Promise(r => setTimeout(r, 500));
        }
      }
      throw lastError || new Error("Retry failed");
    };

    const response: any = await generateWithRetry();
    const candidate = response.candidates?.[0];

    if (!candidate) {
      console.error("Gemini TTS: No candidates returned.", response);
      throw new Error("No response candidates from Gemini API");
    }

    const base64Audio = candidate.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      console.error("Gemini TTS: No inline audio data.", candidate);
      
      // Check if we got text instead (which means model refused to generate audio)
      const textPart = candidate.content?.parts?.[0]?.text;
      if (textPart) {
        throw new Error(`Model returned text instead of audio: "${textPart}"`);
      }
      
      throw new Error(`No audio data returned. FinishReason: ${candidate.finishReason}`);
    }

    const pcmBytes = base64ToBytes(base64Audio);
    if (pcmBytes.length === 0) {
      throw new Error("Empty audio buffer received");
    }

    // Convert raw PCM to WAV with header
    const wavBuffer = pcmToWav(pcmBytes, 24000); 
    
    // Convert to Data URI (safer than Blob URL for some webviews)
    const dataUri = await arrayBufferToDataUri(wavBuffer);
    
    return dataUri;

  } catch (error: any) {
    console.error("Gemini TTS Fetch Error:", error);
    throw error;
  }
};