// Nhạc nền Tết từ YouTube: danh sách phát các video nhạc xuân không lời
// nhẹ nhàng, nhúng bằng trình phát chính thức của YouTube
// (youtube-nocookie). Chỉ hiện trong mùa Tết; không tự phát — người dùng
// bấm chọn bài mới nghe. Đóng bảng danh sách, nhạc vẫn phát nền.
import { useState } from 'react';

interface TetVideo { id: string; name: string; mood: string }

const VIDEOS: TetVideo[] = [
  { id: 'LFK-Vw6z6Qg', name: 'Rumba Guitar Cafe Sáng Đón Xuân', mood: 'Guitar không lời, nhẹ nhàng buổi sáng' },
  { id: 'qK3BDRNm0CQ', name: 'Nhạc Tết Piano Không Lời — Trí Nhật Piano', mood: 'Piano giai điệu xuân quen thuộc' },
  { id: '26Whi58GniM', name: 'Liên Khúc Jazz Đón Tết — Nhạc Xuân Việt', mood: 'Jazz xuân ấm áp, tinh tế' },
  { id: 'PiCLdtNGLUA', name: 'Cafe Đón Tết — Nhạc Xuân Xưa Không Lời', mood: 'Nhạc xuân xưa, dịu dàng' },
  { id: 'iKNN4Y4LLw4', name: 'Tết Về Đầu Ngõ — Nhạc Tết Chill', mood: 'Êm dịu, chill chọn lọc' },
  { id: 'NfpyKbwCeHY', name: 'Xuân Qua Bến Phà — Bolero Miền Tây', mood: 'Bolero guitar + đàn tranh, 48 phút' },
  { id: 'Bxd79g73hHQ', name: 'Một Mùa Xuân Nữa Lại Về — Alice Piano', mood: 'Piano cover nhạc xuân, hợp học/làm việc' },
  { id: 'VmBXdr59ZXg', name: 'Ngày Xuân Quê Tôi — Nhạc Tết Hiện Đại', mood: 'Rộn ràng mà ấm áp' },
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
            <b>🎵 Nhạc Tết YouTube</b>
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
            {current ? <>Đang phát: <b>{current.name}</b>. Đóng bảng này nhạc vẫn phát nền.</> : 'Bấm một bài để nghe nhạc nền Tết.'}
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
