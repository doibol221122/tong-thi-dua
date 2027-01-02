// Bao lì xì chúc Tết: nút nổi góc dưới phải trong mùa Tết, bấm mở bao
// nhận lời chúc ngẫu nhiên kèm "lộc" may mắn vui vẻ. Chỉ là lời chúc
// tượng trưng trong app, không phải tiền thật.
import { useState } from 'react';

const WISHES: string[] = [
  'Chúc mừng năm mới! An khang, thịnh vượng, vạn sự như ý!',
  'Năm mới sức khỏe dồi dào, công việc hanh thông, gia đình hạnh phúc!',
  'Xuân sang lộc đến, chúc bạn một năm đầy may mắn và thành công!',
  'Chúc Tết Đinh Mùi: học tốt, dạy giỏi, thi đâu đậu đó!',
  'Năm mới bình an, phúc lộc đầy nhà, tiếng cười đầy sân!',
  'Chúc bạn năm mới vui vẻ, trẻ khỏe, gặp nhiều điều tốt lành!',
  'Tết đến xuân về, chúc mọi dự định của bạn đều thành hiện thực!',
  'Chúc năm mới: trên thuận dưới hòa, trong ấm ngoài êm!',
  'Xuân mới thắng lợi mới, chúc bạn gặt hái nhiều thành tích!',
  'Chúc Tết: sức khỏe là vàng, hạnh phúc là phúc, bình an là lộc!',
  'Năm mới chúc lớp mình thi đua xuất sắc, điểm cao, xếp hạng A!',
  'Chúc cờ đỏ năm mới chăm ngoan, học giỏi, luôn được tuyên dương!',
  'Mai vàng khoe sắc, đào hồng nở rộ — chúc bạn một mùa xuân rực rỡ!',
  'Chúc năm mới vạn sự cát tường, phúc lộc thọ toàn!',
  'Tết này chúc bạn: ăn ngon, ngủ khỏe, cười nhiều, lo ít!',
  'Chúc xuân mới: tài lộc dồi dào, quý nhân phù trợ, đường xa hóa gần!',
  'Năm Đinh Mùi chúc bạn dẻo dai như dê núi, bền bỉ vươn lên đỉnh cao!',
  'Chúc Tết đoàn viên: sum vầy ấm áp, tiếng cười đầy nhà!',
  'Xuân về chúc thầy cô và các bạn một năm dạy tốt, học tốt!',
  'Chúc năm mới mở ra nhiều cơ hội, đóng lại mọi muộn phiền!',
];
const LOCS: string[] = [
  'Lộc sức khỏe dồi dào', 'Lộc bình an cả năm', 'Lộc học giỏi, thi đậu',
  'Lộc may mắn quanh năm', 'Lộc hạnh phúc sum vầy', 'Lộc thành công rực rỡ',
  'Chữ Phúc — phúc lộc đầy nhà', 'Chữ Lộc — lộc đến quanh năm',
  'Chữ Thọ — sống lâu trăm tuổi', 'Cành mai vàng may mắn',
  'Cành đào hồng hạnh phúc', 'Câu đối đỏ đầu năm', 'Lộc quý nhân phù trợ',
  'Lộc vạn sự như ý', 'Lộc an khang thịnh vượng',
];

function inTetSeason(now = new Date()): boolean {
  const m = now.getMonth() + 1, d = now.getDate();
  return (m === 12 && d >= 15) || m === 1 || (m === 2 && d <= 20);
}
const pick = <T,>(arr: T[], avoid?: T): T => {
  let v = arr[Math.floor(Math.random() * arr.length)];
  if (avoid !== undefined && arr.length > 1) {
    while (v === avoid) v = arr[Math.floor(Math.random() * arr.length)];
  }
  return v;
};

export default function TetLixi() {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [wish, setWish] = useState('');
  const [loc, setLoc] = useState('');
  const [count, setCount] = useState(0);

  if (!inTetSeason()) return null;

  function openEnvelope() {
    setWish(w => pick(WISHES, w || undefined));
    setLoc(l => pick(LOCS, l || undefined));
    setOpened(true);
    setCount(c => c + 1);
  }

  return (
    <div className="tet-lixi">
      {open && (
        <div className="tet-lixi-panel" role="dialog" aria-label="Bao lì xì chúc Tết">
          <div className="tet-lixi-head">
            <b>🧧 Bao lì xì chúc Tết</b>
            <button type="button" className="tet-lixi-x" aria-label="Đóng bao lì xì" onClick={() => setOpen(false)}>✕</button>
          </div>
          <button type="button" className={`tet-envelope${opened ? ' opened' : ''}`} onClick={openEnvelope} aria-label="Mở bao lì xì">
            <span className="tet-envelope-flap" />
            <span className="tet-envelope-seal">福</span>
            <span className="tet-envelope-text">{opened ? 'Chúc mừng năm mới!' : 'Bấm để mở bao lì xì'}</span>
          </button>
          {opened ? (
            <div className="tet-lixi-result">
              <p className="tet-lixi-wish">{wish}</p>
              <p className="tet-lixi-loc">🧧 {loc}</p>
              <button type="button" className="btn" onClick={openEnvelope}>Mở bao khác</button>
              <p className="tet-lixi-note">Đã mở {count} bao · lộc tượng trưng lấy may đầu năm.</p>
            </div>
          ) : (
            <p className="tet-lixi-note">Mở bao nhận lời chúc Tết và lộc may mắn nhé!</p>
          )}
        </div>
      )}
      <button type="button" className="tet-lixi-fab" aria-label="Mở bao lì xì chúc Tết" onClick={() => setOpen(o => !o)}>
        🧧<span>Lì xì Tết</span>
      </button>
    </div>
  );
}
