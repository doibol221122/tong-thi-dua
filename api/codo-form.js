// Form cờ đỏ đã được gỡ theo yêu cầu của Ban thi đua.
export default function handler(req, res) {
  res.status(404).json({ error: 'Form đã đóng.' });
}
