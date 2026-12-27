// Xuất Excel (.xlsx) danh sách học sinh vi phạm: mỗi lớp một sheet riêng,
// thêm sheet "Tổng hợp" ở đầu. Tải lười (lazy) như docxExport để không
// làm nặng lần tải trang đầu tiên.
import * as XLSX from 'xlsx';
import type { AppState, Week } from './lib';
import { violationsByClass } from './lib';

export async function exportViolationsXlsx(s: AppState, weeks: Week[]): Promise<Blob> {
  const byClass = violationsByClass(s, weeks.map(w => w.id));
  const range = weeks.length === 1 ? weeks[0].label : `${weeks[0].label} đến ${weeks[weeks.length - 1].label}`;
  const wb = XLSX.utils.book_new();

  // Sheet tổng hợp: mỗi lớp một dòng.
  const summary: (string | number)[][] = [
    [`DANH SÁCH HỌC SINH VI PHẠM — TỔNG HỢP (${range})`],
    ['Lớp', 'Số học sinh vi phạm', 'Tổng lượt vi phạm'],
    ...byClass.map(c => [c.className, c.students.length, c.total]),
    ['Toàn trường', byClass.reduce((a, c) => a + c.students.length, 0), byClass.reduce((a, c) => a + c.total, 0)],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summary);
  wsSummary['!cols'] = [{ wch: 22 }, { wch: 24 }, { wch: 22 }];
  wsSummary['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Tổng hợp');

  // Mỗi lớp một sheet.
  for (const cls of byClass) {
    const rows: (string | number)[][] = [
      [`DANH SÁCH HỌC SINH VI PHẠM — LỚP ${cls.className} (${range})`],
      ['TT', 'Họ và tên', 'Chi tiết vi phạm', 'Tổng lượt'],
      ...cls.students.map((st, i) => [
        i + 1,
        st.name,
        st.details.map(d => `${d.weekLabel}: ${d.label}${d.count > 1 ? ` (${d.count} lượt)` : ''}`).join('\n'),
        st.total,
      ]),
    ];
    if (!cls.students.length) rows.push(['', 'Không có học sinh vi phạm được ghi tên trong các tuần đã chọn.', '', '']);
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 6 }, { wch: 28 }, { wch: 72 }, { wch: 12 }];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
    // Tên sheet Excel tối đa 31 ký tự, không chứa : \ / ? * [ ]
    const sheetName = cls.className.replace(/[:\\/?*[\]]/g, '-').slice(0, 31) || 'Lớp';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
