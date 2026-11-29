# Phiên 62 (28–29/11/2026) — Số liệu tổng điểm đã dùng, tạm đóng nạp điểm chờ BCT, hoàn điểm & tự sửa khi hình/ảnh AI lỗi

Tất cả thay đổi trong phiên đã được gộp và push lên `main` (`7202f93`, `3326fe2`, `27b5ecf`). Không có migration Supabase mới.

## Việc đầu phiên sau / đang chờ điều kiện

1. **Khi Bộ Công Thương duyệt hồ sơ:**
   - Mở lại `PRICING_PUBLIC = true` trong `src/lib/pricing.ts` và cập nhật lại `scripts/test-payment.ts` (đổi case người dùng thường tạo đơn từ `403` về `200`).
   - Thực hiện quy trình đổi email liên hệ sang `lienhe@dero.id.vn` theo mục 7 của `AGENTS.md`.
2. **Thử trên bản chạy thật `dero.id.vn`:**
   - Kiểm tra thẻ **Tổng điểm đã dùng** ở `/admin/so-lieu` trên dữ liệu thật.
   - Kiểm tra nút **Nạp điểm** / **Mua thêm điểm** mở popup liên hệ Zalo `0867 981 647`, và `/bang-gia` trả 404 với người dùng thường.
   - Thử soạn đề có hình vẽ (`ve-do-thi` / `soan-de` có hình), bảng vẽ `op: "figure"`, và vẽ ảnh slide để xác nhận cơ chế tự sửa + hoàn điểm hoạt động ổn.

## 1. Admin › Số liệu: Tổng điểm đã dùng & lưới 6 thẻ responsive (`7202f93`)

- **Backend (`server/adminStats.ts`):** thêm `readPointsUsed` gọi RPC có sẵn `admin_ai_margin_groups` để cộng tổng `billed` của toàn bộ người dùng (`totalPointsUsed`) và trong kỳ `days` ngày gần nhất theo giờ `Asia/Ho_Chi_Minh` (`pointsUsedInPeriod`), quy đổi theo `TOKENS_PER_POINT = 1000`. Giữ nguyên `readStatsOverview` để không ảnh hưởng `adminMuseStats`.
- **UI & Client (`src/lib/adminStatsApi.ts`, `src/pages/admin/StatsPanel.tsx`):** đổi lưới 6 thẻ sang `grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3` (mobile 1×6, tablet 2×3, desktop 3×2); thêm thẻ **Tổng điểm đã dùng** kèm dòng `Trong {days} ngày qua: …`.
- **Kiểm thử:** `tsc`, `test:admin-stats`, `test:admin-muse-stats`, và kiểm tra trực tiếp trên trình duyệt tại `/admin/so-lieu?mock=1` ở 3 kích thước desktop/tablet/mobile.

## 2. Tạm đóng nạp điểm công khai chờ Bộ Công Thương (`3326fe2`)

- Đặt `PRICING_PUBLIC = false` trong `src/lib/pricing.ts` (chặn `/bang-gia` thành 404 và `POST /api/pay` trả `403` cho người dùng thường; admin vẫn vào được `/bang-gia`).
- Vẫn giữ nút **Nạp điểm** (`Layout.tsx`, `AiQuotaRing.tsx`) và **Mua thêm điểm** (`Profile.tsx`), bấm vào mở `showTopupPausedDialog()` (`dialog.show`) hiển thị `"Tạm dừng nạp điểm — liên hệ Zalo 0867 981 647 để nạp"` (`CONTACT.zalo` / `CONTACT.phone`).
- Cập nhật `scripts/test-payment.ts` cho trạng thái `PRICING_PUBLIC = false` (`47/47 pass`).

## 3. Hoàn điểm & tự sửa an toàn khi ảnh hoặc hình vẽ công cụ lỗi (`27b5ecf`)

- **Server (`server/aiQuota.ts`, `server/llmProxy.ts`):**
  - Gắn `replyHash` (`rh`) của câu trả lời lượt 1 vào biên nhận HMAC (`issueReceipt`).
  - Hỗ trợ `repair` allowlist 9 loại (`exam-json`, `exam-figure`, `board-figure`, `slide-edit`, `slide-plan`, `slide-preserve`, `slide-page`, `figure`, `chat-only`) với mẫu câu dựng cố định trên server.
  - Khoá chặt bảo mật: `reqHash` tính trên `messages` gốc; `repair.kind` phải khớp `body.task`; `repair.previous` phải khớp `receipt.rh` (chống prompt injection); `exam-figure` chỉ nhận nhãn `Câu N` / `Bài N` / `đoạn văn` và kẹp đầu ra ≤ 4096 token (`quotaClamped = maxTokens < effectiveCap`); nếu `reserveQuota` trả `receipt_unavailable` thì gỡ `repair` và chạy bằng `baseMessages` gốc.
- **Ảnh & kho hình (`server/imageProxy.ts`, `server/figureSprite.ts`):**
  - Thêm `validateImageBuffer` kiểm magic bytes PNG/JPEG/WebP/GIF và trần 8 MB cho cả URL lẫn `b64_json`.
  - Thêm callback `commit` trước `finish(cost)` trong `chargeAndGenerate`: `figureSprite.ts` chỉ trừ điểm khi đúng PNG và `r2Put` thành công.
- **Client 3 chế độ:**
  - **Soạn đề:** thêm `src/examEditor/ai/figureRepair.ts` (`findBrokenExamFigures`, `mergeRepairedExamFigures`), nối `onCheckExamFigures` từ `ComposeDoc.tsx` → `AiPanel.tsx` → `examFlow.ts` (`finishExam` tự sửa 1 lần các câu hỏng hình kèm `retryOf` + `exam-figure`); `docRewrite.ts` (`planPlot`, `planTool`) tự thử lại 1 lần kèm `retryOf` + `figure`.
  - **Bảng vẽ:** `BoardEditor.tsx` (`checkBoardOps`) → `boardFlow.ts` (`finishBoard` chuyển async, tự sửa 1 lần `op: "figure"` lỗi kèm `retryOf` + `board-figure`).
  - **Slide:** `imageGen.ts` gọi `reportQuota(body.quota)`; `slideFlow.ts` và `slideGen.ts` cập nhật `askAgain` / `repairSlide` giữ nguyên `messages` gốc để khớp `reqHash` và hoàn điểm qua `retryOf`.
- **Kiểm thử:** `tsc`, `test:guard` (63/63), `test:ai-abuse`, `test:ai-stream`, `test:slide-edit`, `test:slide-preserve`, `test:server-imports` (69 file), `test:image` (3/3), và `scripts/test-figure-refund.ts` (16/16 pass, gồm 4 ca chống giả mạo `repair`).
