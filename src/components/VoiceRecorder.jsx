import React, { useState, useRef, useEffect } from 'react';
import { Mic, Square, Play, Pause, Trash2, Send, AlertCircle } from 'lucide-react';
import { getWeddingSettings } from '../services/weddingSettings';

export function VoiceRecorder({
  onRecordingComplete,
  onRecordedChange,
  onCancel,
  maxDuration = 15,
  variant = 'light',
  hideSubmitButton = false,
}) {
  const [settings] = useState(getWeddingSettings());
  const [recordingStatus, setRecordingStatus] = useState('idle'); // 'idle' | 'recording' | 'preview'
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const timerIntervalRef = useRef(null);
  const audioPreviewRef = useRef(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState(null);
  const recordedBlobRef = useRef(null);
  const recordedDurationRef = useRef(0);
  const isDark = variant === 'dark';

  useEffect(() => {
    return () => {
      stopAndCleanup();
    };
  }, []);

  const pickAudioMime = () => {
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg'];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c)) return c;
    }
    return '';
  };

  const startRecording = async () => {
    setErrorMsg(null);
    audioChunksRef.current = [];
    setRecordingDuration(0);
    recordedDurationRef.current = 0;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const selectedMimeType = pickAudioMime();
      const mediaRecorder = new MediaRecorder(stream, selectedMimeType ? { mimeType: selectedMimeType } : {});
      mediaRecorderRef.current = mediaRecorder;
      const actualMime = mediaRecorder.mimeType || selectedMimeType || 'audio/webm';

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: actualMime });
        recordedBlobRef.current = audioBlob;
        const audioUrl = URL.createObjectURL(audioBlob);
        setRecordedAudioUrl(audioUrl);
        setRecordingStatus('preview');
        stream.getTracks().forEach((track) => track.stop());

        if (onRecordedChange) {
          const reader = new FileReader();
          reader.onloadend = () => {
            onRecordedChange({
              audioBlob,
              audioDuration: Math.max(1, recordedDurationRef.current),
              audioUrl: reader.result,
            });
          };
          reader.readAsDataURL(audioBlob);
        }
      };

      mediaRecorder.start(200);
      setRecordingStatus('recording');

      timerIntervalRef.current = setInterval(() => {
        setRecordingDuration((prev) => {
          const next = prev + 1;
          recordedDurationRef.current = next;
          if (next >= maxDuration) {
            stopRecording();
            return maxDuration;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      console.error('Mic access error:', err);
      setErrorMsg('Tidak dapat mengakses mikrofon. Berikan izin di browser Anda.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  };

  const stopAndCleanup = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    if (audioPreviewRef.current) audioPreviewRef.current.pause();
    if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
  };

  const handleTogglePreview = () => {
    if (!audioPreviewRef.current) return;
    if (isPlayingPreview) {
      audioPreviewRef.current.pause();
      setIsPlayingPreview(false);
    } else {
      audioPreviewRef.current.play();
      setIsPlayingPreview(true);
    }
  };

  const handleReset = () => {
    stopAndCleanup();
    setRecordingStatus('idle');
    setRecordedAudioUrl(null);
    recordedBlobRef.current = null;
    setRecordingDuration(0);
    recordedDurationRef.current = 0;
    setIsPlayingPreview(false);
    if (onRecordedChange) onRecordedChange(null);
  };

  const handleSend = () => {
    if (recordedBlobRef.current && onRecordingComplete) {
      const reader = new FileReader();
      reader.onloadend = () => {
        onRecordingComplete({
          audioBlob: recordedBlobRef.current,
          audioDuration: Math.max(1, recordingDuration),
          audioUrl: reader.result,
        });
      };
      reader.readAsDataURL(recordedBlobRef.current);
    }
  };

  const formatTime = (secs) => {
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${rem.toString().padStart(2, '0')}`;
  };

  if (isDark) {
    return (
      <div className="space-y-3 py-1">
        {errorMsg && (
          <div className="p-2.5 bg-rose-500/15 border border-rose-500/30 rounded-xl flex items-center gap-2 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {recordingStatus === 'idle' && (
          <div className="text-center py-2">
            <button
              type="button"
              onClick={startRecording}
              className="w-14 h-14 mx-auto rounded-full bg-white/10 hover:bg-white/15 border border-white/20 text-white flex items-center justify-center transition active:scale-95 shadow-lg"
              aria-label="Mulai Rekam Suara"
            >
              <Mic className="w-6 h-6" />
            </button>
            <p className="text-xs text-white/60 mt-2.5">
              Ketuk untuk merekam (maks. {maxDuration}d)
            </p>
          </div>
        )}

        {recordingStatus === 'recording' && (
          <div className="text-center py-2 space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold animate-pulse">
              <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
              <span>Merekam {formatTime(recordingDuration)} / {formatTime(maxDuration)}</span>
            </div>

            <div className="flex items-center justify-center gap-1 h-8">
              {[35, 70, 50, 95, 60, 85, 45, 90, 65, 80, 55, 95].map((h, idx) => (
                <span
                  key={idx}
                  className="w-1 bg-gold-400 rounded-full animate-pulse"
                  style={{ height: `${h}%`, animationDuration: `${0.35 + (idx % 4) * 0.15}s` }}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-full text-xs font-bold transition shadow-md"
            >
              <Square className="w-3.5 h-3.5 fill-white" />
              <span>Berhenti</span>
            </button>
          </div>
        )}

        {recordingStatus === 'preview' && (
          <div className="space-y-2">
            <audio
              ref={audioPreviewRef}
              src={recordedAudioUrl}
              onEnded={() => setIsPlayingPreview(false)}
              className="hidden"
            />
            <div className="p-3 bg-white/10 rounded-2xl border border-white/15 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePreview}
                  className="w-9 h-9 rounded-full bg-gold-500 hover:bg-gold-400 text-navy-950 flex items-center justify-center transition"
                >
                  {isPlayingPreview ? <Pause className="w-4 h-4 fill-navy-950" /> : <Play className="w-4 h-4 fill-navy-950 ml-0.5" />}
                </button>
                <div>
                  <p className="text-xs font-semibold text-white">Rekaman Siap Dikirim</p>
                  <p className="text-[11px] font-mono text-gold-300">Durasi: {formatTime(recordingDuration)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="p-2 text-rose-300 hover:text-rose-200 hover:bg-rose-500/20 rounded-xl transition"
                title="Hapus & Rekam Ulang"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            {!hideSubmitButton && (
              <button
                type="button"
                onClick={handleSend}
                className="w-full py-2.5 bg-gold-500 hover:bg-gold-400 text-navy-950 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kirim Voice Note</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Light variant (for legacy Wishes view if ever opened)
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 shadow-xs">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Mic className="w-5 h-5 text-navy-900" />
          <h4 className="font-serif font-bold text-navy-950">Kirim Voice Note (Suara)</h4>
        </div>
        <span className="text-xs text-navy-800 font-mono">Maks. {maxDuration} Detik</span>
      </div>

      {errorMsg && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center gap-2 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {recordingStatus === 'idle' && (
        <div className="text-center py-6">
          <p className="text-xs text-slate-500 mb-5">
            Ucapkan doa dan selamat langsung dengan rekaman suara Anda untuk {settings.coupleTitle || 'kedua mempelai'}.
          </p>
          <button
            type="button"
            onClick={startRecording}
            className="w-16 h-16 mx-auto rounded-full bg-navy-950 text-white flex items-center justify-center shadow-md hover:scale-105 active:scale-95 transition"
          >
            <Mic className="w-8 h-8 text-gold-400" />
          </button>
          <p className="text-xs font-semibold text-navy-950 mt-3">Ketuk untuk Mulai Merekam</p>
        </div>
      )}

      {recordingStatus === 'recording' && (
        <div className="text-center py-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold mb-4 animate-pulse">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
            <span>Sedang Merekam Suara...</span>
          </div>
          <div className="text-3xl font-mono font-bold text-navy-950 tracking-wider mb-5">
            {formatTime(recordingDuration)}
          </div>
          <button
            type="button"
            onClick={stopRecording}
            className="flex items-center gap-2 mx-auto px-5 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition shadow-md"
          >
            <Square className="w-4 h-4 fill-white" />
            <span>Selesai Merekam</span>
          </button>
        </div>
      )}

      {recordingStatus === 'preview' && (
        <div className="py-4">
          <audio
            ref={audioPreviewRef}
            src={recordedAudioUrl}
            onEnded={() => setIsPlayingPreview(false)}
            className="hidden"
          />
          <div className="p-4 bg-white rounded-xl border border-slate-200 mb-4 flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleTogglePreview}
                className="w-10 h-10 rounded-full bg-navy-950 text-white flex items-center justify-center hover:bg-navy-900 transition"
              >
                {isPlayingPreview ? <Pause className="w-5 h-5 fill-white" /> : <Play className="w-5 h-5 fill-white ml-0.5" />}
              </button>
              <div>
                <p className="text-xs font-semibold text-navy-950">Dengarkan Rekaman</p>
                <p className="text-[11px] font-mono text-navy-800">Durasi: {formatTime(recordingDuration)}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="p-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
          {!hideSubmitButton && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  if (onCancel) onCancel();
                }}
                className="flex-1 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs font-semibold transition"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSend}
                className="flex-1 py-2.5 bg-navy-950 hover:bg-navy-900 text-white rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5 text-gold-400" />
                <span>Kirim Voice Note</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
