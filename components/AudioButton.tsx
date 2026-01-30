import React, { useState, useRef, useEffect } from 'react';
import { fetchGeminiAudioData } from '../services/ttsService';

interface AudioButtonProps {
  text: string;
  autoPlay?: boolean;
}

type AudioState = 'idle' | 'loading' | 'playing' | 'ready';

const AudioButton: React.FC<AudioButtonProps> = ({ text, autoPlay = false }) => {
  const [status, setStatus] = useState<AudioState>('idle');
  const audioDataRef = useRef<string | null>(null);
  const audioObjRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    // Cleanup audio object on unmount
    return () => {
      if (audioObjRef.current) {
        audioObjRef.current.pause();
        audioObjRef.current = null;
      }
    };
  }, []);

  // Handle AutoPlay only once when mounted
  useEffect(() => {
    let mounted = true;
    if (autoPlay && status === 'idle') {
      const runAutoPlay = async () => {
        if (mounted) await handlePlayClick(false);
      };
      runAutoPlay();
    }
    return () => { mounted = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const playAudio = async (dataUri: string): Promise<void> => {
    return new Promise((resolve, reject) => {
      if (!audioObjRef.current) {
        audioObjRef.current = new Audio();
      }
      
      const audio = audioObjRef.current;
      audio.src = dataUri;
      
      // Event listeners for cleanup
      const onEnded = () => {
        setStatus('idle');
        resolve();
      };
      const onError = (e: Event) => {
        setStatus('idle'); // Reset to allow retry
        reject(e);
      };

      audio.onended = onEnded;
      audio.onerror = onError;

      audio.play()
        .then(() => {
          setStatus('playing');
        })
        .catch((e) => {
          console.warn("Autoplay blocked or playback failed:", e);
          // If playback fails (e.g. lost gesture), we move to 'ready' state
          // so the user can click again to trigger immediate playback.
          setStatus('ready'); 
          // We resolve here because we handled the error by changing state
          resolve(); 
        });
    });
  };

  const handlePlayClick = async (isUserInteraction: boolean) => {
    // If already playing, do nothing
    if (status === 'playing' || status === 'loading') return;

    // CASE 1: Data is already fetched (Ready state)
    // The user clicked "Retry/Play" after a previous load.
    // This is a direct user interaction, so play() should work instantly.
    if (audioDataRef.current) {
      await playAudio(audioDataRef.current);
      return;
    }

    // CASE 2: Need to fetch data
    try {
      setStatus('loading');
      
      // Fetch data (this might take a few seconds)
      const dataUri = await fetchGeminiAudioData(text);
      audioDataRef.current = dataUri; // Cache it

      // Try to play immediately if we can
      await playAudio(dataUri);

    } catch (error: any) {
      console.error("Audio handling error:", error);
      setStatus('idle');
      
      // Fallback to browser TTS if Gemini fails completely
      if ('speechSynthesis' in window && isUserInteraction) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = 'th-TH';
        window.speechSynthesis.speak(utterance);
      }
      
      if (isUserInteraction) {
         // Optional: alert(`오디오 오류: ${error.message}`);
      }
    }
  };

  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation(); 
        handlePlayClick(true);
      }}
      disabled={status === 'loading' || status === 'playing'}
      type="button" 
      className={`
        flex items-center justify-center gap-2 px-6 py-4 rounded-full text-white font-medium shadow-lg transition-all transform active:scale-95
        ${status === 'loading' ? 'bg-indigo-400 cursor-wait' : 
          status === 'playing' ? 'bg-green-500 cursor-default' :
          status === 'ready' ? 'bg-amber-500 hover:bg-amber-600 animate-pulse' : 
          'bg-indigo-600 hover:bg-indigo-700 hover:shadow-xl'}
      `}
    >
      {status === 'loading' ? (
        <span className="flex space-x-1">
          <span className="w-1 h-4 bg-white animate-[bounce_1s_infinite_0ms]"></span>
          <span className="w-1 h-4 bg-white animate-[bounce_1s_infinite_200ms]"></span>
          <span className="w-1 h-4 bg-white animate-[bounce_1s_infinite_400ms]"></span>
        </span>
      ) : status === 'playing' ? (
        <>
           <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6 animate-pulse">
            <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 001.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06zM18.584 5.106a.75.75 0 011.06 0c3.808 3.807 3.808 9.98 0 13.788a.75.75 0 11-1.06-1.06 2.75 2.75 0 000-3.892.75.75 0 011.06-1.06 4.25 4.25 0 010 6.014.75.75 0 01-1.06-1.06 2.75 2.75 0 000-3.892.75.75 0 010-1.06z" />
          </svg>
          <span>재생 중...</span>
        </>
      ) : status === 'ready' ? (
        <>
           <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
            <path fillRule="evenodd" d="M4.5 5.653c0-1.426 1.529-2.33 2.779-1.643l11.54 6.348c1.295.712 1.295 2.573 0 3.285L7.28 19.991c-1.25.687-2.779-.217-2.779-1.643V5.653z" clipRule="evenodd" />
          </svg>
           <span>재생 (준비됨)</span>
        </>
      ) : (
        <>
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-6 h-6">
            <path d="M13.5 4.06c0-1.336-1.616-2.005-2.56-1.06l-4.5 4.5H4.508c-1.141 0-2.318.664-2.66 1.905A9.76 9.76 0 001.5 12c0 .898.121 1.768.35 2.595.341 1.24 1.518 1.905 2.659 1.905h1.93l4.5 4.5c.945.945 2.561.276 2.561-1.06V4.06zM18.584 5.106a.75.75 0 011.06 0c3.808 3.807 3.808 9.98 0 13.788a.75.75 0 11-1.06-1.06 2.75 2.75 0 000-3.892.75.75 0 011.06-1.06 4.25 4.25 0 010 6.014.75.75 0 01-1.06-1.06 2.75 2.75 0 000-3.892.75.75 0 010-1.06z" />
            <path d="M16.463 8.288a.75.75 0 011.06 0 2.75 2.75 0 010 3.892.75.75 0 01-1.06-1.06 1.25 1.25 0 000-1.772.75.75 0 010-1.06z" />
          </svg>
          <span>듣기</span>
        </>
      )}
    </button>
  );
};

export default AudioButton;