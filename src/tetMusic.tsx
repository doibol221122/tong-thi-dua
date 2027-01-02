// Nhạc nền Tết nhẹ nhàng: 4 bản nhạc không lời nguyên tác (giai điệu ngũ
// cung phong cách xuân Việt) tổng hợp trực tiếp bằng WebAudio — không dùng
// bản thu có bản quyền, không tải file nhạc. Chỉ hiện trong mùa Tết,
// không tự phát (trình duyệt chặn autoplay): người dùng bấm nút mới nghe.
import { useEffect, useRef, useState } from 'react';

interface TetTrack {
  name: string;
  mood: string;
  bpm: number;
  // Giai điệu: [nốt MIDI (0 = lặng), số phách]
  melody: [number, number][];
  // Hợp âm đệm theo ô nhịp (nốt gốc MIDI), mỗi ô 4 phách
  chords: number[];
}

const TRACKS: TetTrack[] = [
  {
    name: 'Xuân về nhẹ nhàng', mood: 'Êm dịu, mở đầu ngày mới', bpm: 72,
    chords: [48, 45, 41, 43, 48, 45, 41, 43],
    melody: [
      [72, 1], [74, 1], [76, 2], [79, 1], [76, 1], [74, 2],
      [72, 1], [74, 1], [69, 2], [67, 1], [69, 1], [72, 2],
      [74, 1], [76, 1], [79, 2], [81, 1], [79, 1], [76, 2],
      [74, 1], [72, 1], [74, 2], [72, 4],
    ],
  },
  {
    name: 'Mai vàng khoe sắc', mood: 'Tươi sáng, rộn ràng vừa phải', bpm: 84,
    chords: [50, 47, 43, 45, 50, 47, 43, 45],
    melody: [
      [74, 0.5], [76, 0.5], [79, 1], [76, 1], [74, 1],
      [72, 0.5], [74, 0.5], [76, 2], [0, 1],
      [79, 0.5], [81, 0.5], [79, 1], [76, 1], [74, 1],
      [76, 2], [74, 2],
      [74, 0.5], [76, 0.5], [79, 1], [81, 1], [79, 1],
      [76, 0.5], [74, 0.5], [72, 2], [0, 1],
      [69, 1], [72, 1], [74, 2], [74, 4],
    ],
  },
  {
    name: 'Đào hồng ngày Tết', mood: 'Ngọt ngào, chậm rãi', bpm: 66,
    chords: [45, 41, 48, 43, 45, 41, 43, 45],
    melody: [
      [69, 2], [72, 1], [74, 1], [76, 3], [74, 1],
      [72, 2], [69, 2], [67, 2], [69, 2],
      [72, 1], [74, 1], [76, 2], [79, 2], [76, 2],
      [74, 1], [72, 1], [74, 2], [69, 4],
    ],
  },
  {
    name: 'Phố xuân an yên', mood: 'Thong thả, hợp lúc nhập điểm', bpm: 76,
    chords: [43, 48, 45, 41, 43, 48, 41, 43],
    melody: [
      [67, 1], [72, 1], [74, 2], [72, 1], [69, 1], [67, 2],
      [64, 1], [67, 1], [69, 2], [0, 2],
      [72, 1], [74, 1], [76, 2], [74, 1], [72, 1], [69, 2],
      [67, 2], [64, 2], [67, 4],
    ],
  },
];

function inTetSeason(now = new Date()): boolean {
  const m = now.getMonth() + 1, d = now.getDate();
  return (m === 12 && d >= 15) || m === 1 || (m === 2 && d <= 20);
}
const freq = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

export default function TetMusic() {
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [trackIdx, setTrackIdx] = useState(() => {
    const v = Number(localStorage.getItem('tet-music-track'));
    return Number.isInteger(v) && v >= 0 && v < TRACKS.length ? v : 0;
  });
  const [volume, setVolume] = useState(() => {
    const v = Number(localStorage.getItem('tet-music-volume'));
    return v > 0 && v <= 1 ? v : 0.5;
  });
  const [autoNext, setAutoNext] = useState(true);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const timerRef = useRef<number | null>(null);
  const stateRef = useRef({ trackIdx, autoNext, loops: 0 });

  useEffect(() => { stateRef.current.trackIdx = trackIdx; localStorage.setItem('tet-music-track', String(trackIdx)); }, [trackIdx]);
  useEffect(() => { stateRef.current.autoNext = autoNext; }, [autoNext]);
  useEffect(() => {
    localStorage.setItem('tet-music-volume', String(volume));
    if (gainRef.current && ctxRef.current) gainRef.current.gain.setTargetAtTime(volume * 0.5, ctxRef.current.currentTime, 0.05);
  }, [volume]);
  useEffect(() => () => stopAll(), []);

  function ensureCtx(): AudioContext {
    if (!ctxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctxRef.current = new AC();
      gainRef.current = ctxRef.current.createGain();
      gainRef.current.gain.value = volume * 0.5;
      // Vang nhẹ cho mềm tiếng
      const delay = ctxRef.current.createDelay(1);
      delay.delayTime.value = 0.28;
      const fb = ctxRef.current.createGain(); fb.gain.value = 0.22;
      const wet = ctxRef.current.createGain(); wet.gain.value = 0.18;
      gainRef.current.connect(ctxRef.current.destination);
      gainRef.current.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(ctxRef.current.destination);
    }
    return ctxRef.current;
  }

  function pluck(midi: number, at: number, dur: number, vol: number, type: OscillatorType = 'triangle') {
    const ctx = ctxRef.current!, out = gainRef.current!;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(dur, 0.35));
    osc.connect(g); g.connect(out);
    osc.start(at); osc.stop(at + Math.max(dur, 0.35) + 0.05);
  }

  // Lên lịch một vòng của bản nhạc; hết vòng thì lặp hoặc sang bài tiếp.
  function scheduleLoop(idx: number) {
    const ctx = ensureCtx();
    const track = TRACKS[idx];
    const beat = 60 / track.bpm;
    const start = ctx.currentTime + 0.08;
    let t = start;
    for (const [midi, beats] of track.melody) {
      if (midi > 0) pluck(midi, t, beats * beat * 0.95, 0.5);
      t += beats * beat;
    }
    const totalBeats = track.melody.reduce((a, [, b]) => a + b, 0);
    const bars = Math.ceil(totalBeats / 4);
    for (let bar = 0; bar < bars; bar++) {
      const root = track.chords[bar % track.chords.length];
      const barStart = start + bar * 4 * beat;
      pluck(root, barStart, beat * 2, 0.22, 'sine');
      // Rải hợp âm ngũ cung nhẹ: gốc - quãng 5 - quãng 8 - quãng 5
      [12, 19, 24, 19].forEach((iv, i) => pluck(root + iv, barStart + i * beat, beat * 0.9, 0.10, 'sine'));
    }
    const loopMs = totalBeats * beat * 1000;
    timerRef.current = window.setTimeout(() => {
      stateRef.current.loops += 1;
      if (stateRef.current.autoNext && stateRef.current.loops >= 2) {
        stateRef.current.loops = 0;
        const next = (stateRef.current.trackIdx + 1) % TRACKS.length;
        setTrackIdx(next);
        scheduleLoop(next);
      } else {
        scheduleLoop(stateRef.current.trackIdx);
      }
    }, loopMs);
  }

  function stopAll() {
    if (timerRef.current) { window.clearTimeout(timerRef.current); timerRef.current = null; }
    if (ctxRef.current) { void ctxRef.current.close().catch(() => undefined); ctxRef.current = null; gainRef.current = null; }
  }
  async function play(idx = trackIdx) {
    stopAll();
    const ctx = ensureCtx();
    await ctx.resume().catch(() => undefined);
    stateRef.current.loops = 0;
    setTrackIdx(idx);
    setPlaying(true);
    scheduleLoop(idx);
  }
  function pause() { stopAll(); setPlaying(false); }

  if (!inTetSeason()) return null;
  const track = TRACKS[trackIdx];
  return (
    <div className="tet-music">
      {open && (
        <div className="tet-music-panel" role="dialog" aria-label="Danh sách phát nhạc Tết">
          <div className="tet-music-head">
            <b>🎵 Nhạc nền Tết</b>
            <button type="button" className="tet-music-x" aria-label="Đóng danh sách phát" onClick={() => setOpen(false)}>✕</button>
          </div>
          <ul className="tet-music-list">
            {TRACKS.map((t, i) => (
              <li key={t.name}>
                <button type="button" className={i === trackIdx ? 'on' : ''} onClick={() => void play(i)}>
                  <span>{i === trackIdx && playing ? '🔊' : '🎶'} {t.name}</span>
                  <small>{t.mood}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className="tet-music-controls">
            <button type="button" className="btn" onClick={() => (playing ? pause() : void play())}>{playing ? '⏸ Tạm dừng' : '▶ Phát'}</button>
            <button type="button" className="btn ghost" onClick={() => void play((trackIdx + 1) % TRACKS.length)}>Bài tiếp ⏭</button>
          </div>
          <label className="tet-music-vol">
            Âm lượng
            <input type="range" min={0} max={1} step={0.05} value={volume} onChange={e => setVolume(Number(e.target.value))} />
          </label>
          <label className="tet-music-auto">
            <input type="checkbox" checked={autoNext} onChange={e => setAutoNext(e.target.checked)} />
            Phát lần lượt cả danh sách
          </label>
          <p className="tet-music-note">Đang chọn: <b>{track.name}</b> · nhạc không lời nguyên tác, phát nhẹ làm nền.</p>
        </div>
      )}
      <button type="button" className={`tet-music-fab${playing ? ' playing' : ''}`} aria-label="Mở danh sách phát nhạc Tết" onClick={() => setOpen(o => !o)}>
        {playing ? '🎵' : '🧧'}<span>{playing ? track.name : 'Nhạc Tết'}</span>
      </button>
    </div>
  );
}
