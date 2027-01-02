// Nhạc nền Tết từ YouTube: danh sách phát các video nhạc xuân không lời
// nhẹ nhàng, nhúng bằng trình phát chính thức của YouTube
// (youtube-nocookie). Chỉ hiện trong mùa Tết; không tự phát — người dùng
// bấm chọn bài mới nghe. Đóng bảng danh sách, nhạc vẫn phát nền.
import { useState } from 'react';

interface TetVideo { id: string; name: string; mood: string }

const VIDEOS: TetVideo[] = [
  { id: 'Wv-CCj7Mqdg', name: 'Nhạc Tết Disco Remix 2027 — Sôi Động Khắp Phố', mood: 'Con Bướm Xuân, Điệp Khúc Mùa Xuân, Tết Là Tết…' },
  { id: '90KAxV6ko-g', name: 'Liên Khúc Xuân Cha Cha Cha 2027', mood: 'Xuân Yêu Thương, Con Bướm Xuân, Ca Khúc Mừng Xuân' },
  { id: 'TyBKt5vSr_0', name: 'Liên Khúc Xuân 2027 Nhiều Ca Sĩ — Đoản Xuân Ca', mood: 'Tố My, Mai Thiên Vân, Minh Tuyết, Quang Lê…' },
  { id: 'unzw1iGzFyg', name: 'Nhạc Tết Quê Mình 2027 — Remix Rộn Ràng', mood: '14 bài remix, nghe là muốn về nhà đón Tết' },
  { id: 'XqICMlGODx8', name: 'Liên Khúc Nhạc Xuân 2027 EDM', mood: '14 bài EDM sôi động, 48 phút' },
  { id: 'h2XwhTShA1Q', name: 'Liên Khúc Nhạc Xuân Disco 2027 — Euro Disco 80s', mood: '8 ca khúc disco chào xuân Đinh Mùi' },
  { id: 'zTUZwc5zUiM', name: 'Liên Khúc Nhạc Xuân 2027 — Tết Vùng Miền Việt Nam', mood: '11 ca khúc xuân khắp ba miền' },
  { id: 'tqLsTlYRPGE', name: 'Nhạc Tết 2027 Remix — Chào Năm Mới Phát Tài', mood: '10 bài remix rộn ràng, bass căng' },
];

function inTetSeason(now = new Date()): boolean {
  const m = now.getMonth() + 1, d = now.getDate();
  return (m === 12 && d >= 15) || m === 1 || (m === 2 && d <= 20);
}

export default function TetMusic() {
  const [open, setOpen] = useState(false);
  const [playingIdx, setPlayingIdx] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);

  if (!inTetSeason()) return null;
  const current = playingIdx !== null ? VIDEOS[playingIdx] : null;

  function play(i: number) {
    setPlayingIdx(i);
    setNonce(n => n + 1);
    localStorage.setItem('tet-music-video', String(i));
  }
  function stop() { setPlayingIdx(null); }

  return (
    <div className="tet-music">
      {current && (
        <iframe
          key={`${current.id}-${nonce}`}
          className={open ? 'tet-music-frame' : 'tet-music-frame hidden'}
          src={`https://www.youtube-nocookie.com/embed/${current.id}?autoplay=1&rel=0&playsinline=1`}
          title={current.name}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
        />
      )}
      {open && (
        <div className="tet-music-panel" role="dialog" aria-label="Danh sách phát nhạc Tết YouTube">
          <div className="tet-music-head">
            <b>🎵 Nhạc Tết sôi động</b>
            <button type="button" className="tet-music-x" aria-label="Đóng danh sách phát" onClick={() => setOpen(false)}>✕</button>
          </div>
          <ul className="tet-music-list">
            {VIDEOS.map((v, i) => (
              <li key={v.id}>
                <button type="button" className={i === playingIdx ? 'on' : ''} onClick={() => play(i)}>
                  <span>{i === playingIdx ? '🔊' : '▶'} {v.name}</span>
                  <small>{v.mood}</small>
                </button>
              </li>
            ))}
          </ul>
          {current && (
            <div className="tet-music-controls">
              <button type="button" className="btn" onClick={stop}>⏹ Dừng nhạc</button>
              <button type="button" className="btn ghost" onClick={() => play(((playingIdx ?? 0) + 1) % VIDEOS.length)}>Bài tiếp ⏭</button>
            </div>
          )}
          <p className="tet-music-note">
            {current ? <>Đang phát: <b>{current.name}</b>. Đóng bảng này nhạc vẫn phát nền.</> : 'Bấm một bài để nghe nhạc Tết sôi động về xuân.'}
            {' '}Nguồn: YouTube (có thể có quảng cáo của YouTube).
          </p>
        </div>
      )}
      <button type="button" className={`tet-music-fab${current ? ' playing' : ''}`} aria-label="Mở danh sách phát nhạc Tết YouTube" onClick={() => setOpen(o => !o)}>
        {current ? '🎵' : '🧧'}<span>{current ? 'Đang phát nhạc Tết' : 'Nhạc Tết'}</span>
      </button>
    </div>
  );
}
