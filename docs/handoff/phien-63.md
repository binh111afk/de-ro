# Phiên 63 (30/11–02/12/2026) — Phạm vi kiến thức theo bộ sách, đặt tính LaTeX kiểu SGK, phím Tab kiểu Word, Footer BCT & tab pháp lý, đổi email liên hệ

Tất cả thay đổi trong phiên đã được gộp và push lên `main` (`dd11046`, `93ee1ed`, `f38839a`, `3e69872`, `dfe4a0f`). Đã drop `stash@{0}` (`codex/compact-arithmetic-layout`) và xoá 7 nhánh cục bộ cũ đã merge (`codex/exam-knowledge-scope`, `codex/compact-arithmetic-layout`, `codex/ai-activity-labels`, `codex/mascot-warm-colors`, `feat/slide-chuyen-nghiep-wow`, `fix/do-thi-lang-tru`, `fix/slide-ai-lenh`). Không có migration Supabase mới.

## Việc đầu phiên sau / đang chờ điều kiện

1. **Khi Bộ Công Thương duyệt hồ sơ:**
   - Mở lại `PRICING_PUBLIC = true` trong `src/lib/pricing.ts` và cập nhật lại `scripts/test-payment.ts` (đổi case người dùng thường tạo đơn từ `403` về `200`).
   - Thêm dòng mô tả công cụ tự động hỗ trợ vận hành vào mục 5 trang Quyền riêng tư (`src/pages/Legal.tsx`, xem `phien-54.md`).
   - Đồng bộ email `lienhe@dero.id.vn` trên cổng Bộ Công Thương và sửa lại email trong 8 file PDF ở `docs/dang-ky-bct/` (đã đổi trên web ở `dfe4a0f`).
2. **Thử thực tế trên `dero.id.vn` (đặc biệt luồng gọi AI thật):**
   - Chọn **Phạm vi kiến thức** (môn, lớp, bộ sách `KNTT` / `CTST` / `CD`, mục con) và gửi AI soạn đề để kiểm tra AI bám đúng phạm vi qua các lượt chat.
   - Yêu cầu soạn bài *"Đặt tính rồi tính"* để kiểm tra AI xuất LaTeX `aligned` trong `array` + `grid` 3 cột và xuất Word giữ đúng định dạng.
   - Thử bấm `Tab` / `Shift+Tab` trong trình soạn đề, xuất Word và in A4.

## 1. Phạm vi kiến thức theo bộ sách, dòng chấm trả lời & Bài giải (`dd11046`)

- **Gộp nhánh `codex/exam-knowledge-scope`:** gồm bộ chọn `KnowledgePicker.tsx`, nút **Phạm vi kiến thức** ở `AiPanel.tsx` (đổi icon sang `ListChecks` để không trùng `BookOpen` của Thêm nguồn), `answerSpace.ts` (`FormatAttrs.answerLine`, chuẩn hoá chỗ trống `$\ldots$`, tiêu đề `Bài giải` đậm/căn giữa), `test-knowledge-scope.ts`, `test-answer-space.ts`.
- **Sửa dropdown & thêm Bộ sách (`SiteSelect.tsx`, `KnowledgePicker.tsx`, `khungPrompt.ts`):**
  - Bỏ `inline` trên `SiteSelect` trong `KnowledgePicker` để menu thả nổi bình thường, mở rộng cột `Lớp` (`116px`) hết rớt dòng; `SiteSelect` chặn `Escape` ở capture phase để không đóng luôn `Dialog`.
  - Thêm `BookSeries` (`KNTT`, `CTST`, `CD`), `BOOK_SERIES`, `chapterTitleFor` đọc `ten_theo_sach` và gắn tên bộ sách vào `selectedKnowledgePrompt`.
- **Điền mục lục SGK thật + lọc phòng thủ:**
  - Tra cứu và điền đầy đủ `ten_theo_sach.CTST` và `ten_theo_sach.CD` cho 5 file: `khungToanTieuHoc.json` (65 chương), `khungTiengViet.json` (62 chương), `khungTieuHocKhac.json` (107 chương), `khungAnh.json` (60 chương lớp 3–5 theo *Family and Friends* & *Explore Our World*), `khungCongNghe.json` (lớp 7, 10–12 cho CD; xoá key `CTST` ở Công nghệ 10–12 và 2 mô đun lớp 9 vì CTST không xuất bản).
  - Thêm lọc phòng thủ trong `getKnowledgeChapters` (`khungPrompt.ts`) bỏ qua các chuỗi giữ chỗ dạng `(...)` hoặc `đối chiếu` / `không có mô đun` (như 1 mục còn sót ở `khungSu.json` lớp 11).

## 2. Đặt tính dọc bằng LaTeX `array` / `aligned` & lưới 2–3 cột (`93ee1ed`, `f38839a`)

- **Prompt (`src/lib/prompts/exam.ts`):** thêm hướng dẫn `BỐ CỤC CÁC Ý NGẮN` (xếp `grid` 2–3 cột), `ĐẶT TÍNH theo cột` và `EXAM_COMPACT_MATH_EXAMPLE` dùng `\begin{array}{r}+\,\begin{aligned}46\\35\end{aligned}\\\hline\ldots\end{array}` để dấu `+`/`−` nằm giữa bên trái hai số theo đúng SGK và `\ldots` thẳng hàng tuyệt đối với hai chữ số (không bị lệch lề phải như `array` lồng nhau).
- **Xuất Word (`src/lib/latexMath.ts`):** hỗ trợ `array` 1 cột (`/^[rlc]$/`) và `aligned` 1 cột (không `&`) có `\hline` → `<m:m>` căn phải `<m:mcJc>` và đường gạch ngang `<m:bar pos="bot">`.
- **Kiểm thử:** thêm `scripts/test-compact-math.ts`, tái sinh `scripts/fixtures/prompt-exam-snap.json`; `tsc`, `test-compact-math`, `test-answer-space`, `test:ai-prompts` (36/36), `test:docx`, `test:convert` (15/15), `test:formulas` (69 file) đều qua.

## 3. Phím `Tab` kiểu Word trong trình soạn đề (`f38839a`)

- **Editor (`src/examEditor/schema.ts`, `compose.css`):** thêm extension `TabInsert` (`priority: 50`, chạy sau `BulletNode` và `Table`) chèn `\t` bằng `tr.insertText('\t')`; `Shift-Tab` xoá `\t` ngay trước con trỏ. Đặt `tab-size: 1.27cm` cho `.doc-flow .doc-content`.
- **Xuất Word & In (`docxBlocks.ts`, `exportBlocks.ts`):** giữ `\t` thành `new Tab()` trong Word và `<span style="white-space:pre">\t</span>` (`tab-size: 1.27cm`) trong HTML in/PDF (`test:export` 11/11, `test:docx` qua).

## 4. Footer 5 cột BCT, tab dọc trang Pháp lý & đổi email (`f38839a`, `3e69872`, `dfe4a0f`)

- **Footer (`src/components/Layout.tsx`):** thêm cột **Chính sách** (5 cột trên desktop) gồm đủ 7 mục BCT (`Điều khoản dịch vụ`, `Chính sách bảo mật`, `Chính sách về giá`, `Chính sách thanh toán`, `Điều kiện cung cấp dịch vụ`, `Chấm dứt dịch vụ và hoàn tiền`, `Giải quyết khiếu nại`).
- **Trang Pháp lý (`src/pages/Legal.tsx`):** thêm cột tab dọc dính bên trái trên desktop (và thanh ngang dính trên mobile) bám cuộn (`scroll-spy`) cho cả `/dieu-khoan` (6 tab) và `/quyen-rieng-tu` (9 tab), mở rộng khung lên `max-w-[1180px]` (`260px` cột tab trái + nội dung phải) khớp Header/Footer; **giữ nguyên 100% câu chữ nội dung**.
- **Email liên hệ (`src/lib/contact.ts`):** đổi `CONTACT.email` từ `afkbinh1412007@gmail.com` sang `lienhe@dero.id.vn` (`dfe4a0f`).
