import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2 } from 'lucide-react';

export function AudioPlayer({ audioBlob, audioUrl: propAudioUrl, audioDuration = 15, variant = 'light' }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const audioRef = useRef(null);
  const [playableSrc, setPlayableSrc] = useState(null);
  const timerRef = useRef(null);
  const isDark = variant === 'dark';

  useEffect(() => {
    let objectUrl = null;
    if (propAudioUrl && propAudioUrl.startsWith('data:')) {
      setPlayableSrc(propAudioUrl);
    } else if (typeof audioBlob === 'string' && audioBlob.startsWith('data:')) {
      setPlayableSrc(audioBlob);
    } else if (audioBlob instanceof Blob) {
      objectUrl = URL.createObjectURL(audioBlob);
      setPlayableSrc(objectUrl);
    } else if (propAudioUrl) {
      setPlayableSrc(propAudioUrl);
    } else {
      setPlayableSrc(null);
    }

    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [audioBlob, propAudioUrl]);

  const togglePlay = (e) => {
    if (e) e.stopPropagation();
    if (audioRef.current && playableSrc) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        const playPromise = audioRef.current.play();
        if (playPromise !== undefined) {
          playPromise
            .then(() => setIsPlaying(true))
            .catch(() => runSimulatedTimer());
        }
      }
    } else {
      runSimulatedTimer();
    }
  };

  const runSimulatedTimer = () => {
    if (isPlaying) {
      clearInterval(timerRef.current);
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      setCurrentTime(0);
      timerRef.current = setInterval(() => {
        setCurrentTime((prev) => {
          if (prev >= Math.max(1, audioDuration)) {
            clearInterval(timerRef.current);
            setIsPlaying(false);
            return 0;
          }
          return prev + 1;
        });
      }, 1000);
    }
  };

  const formatSecs = (sec) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  const progressPercent = audioDuration > 0 ? (currentTime / audioDuration) * 100 : 0;

  return (
    <div
      className={`rounded-xl p-2.5 flex items-center gap-3 border ${
        isDark
          ? 'bg-white/10 border-white/15 backdrop-blur-sm'
          : 'bg-slate-50 border-slate-200'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {playableSrc && (
        <audio
          ref={audioRef}
          src={playableSrc}
          preload="auto"
          onTimeUpdate={() => audioRef.current && setCurrentTime(Math.floor(audioRef.current.currentTime))}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          className="hidden"
        />
      )}

      <button
        type="button"
        onClick={togglePlay}
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition shadow-sm ${
          isDark
            ? 'bg-gold-500 hover:bg-gold-400 text-navy-950'
            : 'bg-navy-950 hover:bg-navy-900 text-white'
        }`}
      >
        {isPlaying ? (
          <Pause className="w-3.5 h-3.5 fill-current" />
        ) : (
          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div
          className={`flex items-center justify-between text-[10px] font-mono mb-1 ${
            isDark ? 'text-gold-300' : 'text-navy-800'
          }`}
        >
          <div className="flex items-center gap-1 font-semibold">
            <Volume2 className="w-3 h-3" />
            <span>Voice Note</span>
          </div>
          <span className={isDark ? 'text-white/60' : 'text-slate-500'}>
            {formatSecs(currentTime)} / {formatSecs(audioDuration)}
          </span>
        </div>

        <div
          className={`relative w-full h-1.5 rounded-full overflow-hidden ${
            isDark ? 'bg-white/15' : 'bg-slate-200'
          }`}
        >
          <div
            className={`absolute top-0 bottom-0 left-0 transition-all duration-300 ${
              isDark ? 'bg-gold-400' : 'bg-navy-900'
            }`}
            style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
          />
        </div>
      </div>
    </div>
  );
}
