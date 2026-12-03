# Phiên 64 (02–03/12/2026) — Nhật ký AI, bút laser, audit viết tay; bỏ nhánh thử lực nhấn

## Trạng thái bàn giao

- Đang ở `main`, `HEAD` và `origin/main` cùng `e904a4b` tại lúc ghi bàn giao. Các commit nhật ký AI và laser đã push; chưa kiểm trạng thái deploy Vercel.
- Nhánh `fix/skip-bank-create-audit` đã gộp, push và xóa cả local/remote. Nhánh `codex/board-laser-trail` còn local, đã gộp vào main; không tự xóa nếu chưa được giao.
- **Người dùng đã yêu cầu bỏ toàn bộ thử nghiệm viết tay:** nhánh `codex/board-pen-pressure` đã xóa, các thay đổi chưa commit đã hủy. Không có bản sửa lực nhấn / nét run trên main. Chỉ làm lại khi người dùng giao tiếp.
- Không có migration hay thư viện mới trong phiên.
- Khi ghi context xuất hiện ba file đang sửa: `.env.example`, `scripts/test-ai-stream.ts`, `server/llmProxy.ts`. Người dùng xác nhận đây là **thử gateway mới** và yêu cầu ghi vào bàn giao. Đã giữ nguyên; không commit, chạy test hay đánh giá phần thử này trong lượt ghi context.
- Các thư mục/file chưa track có sẵn (`.claude/`, `.rls-audit/`, `.strix/`, hồ sơ BCT, các prompt/ảnh trong docs, logo, `supabase/.temp/`) đã được người dùng dặn giữ nguyên.

## 1. Nhật ký AI soạn đề (`6bd00f9`, đã push)

- Nguyên nhân: `createLiveLog` từng coi phản hồi bắt đầu bằng JSON/markdown là “Chuẩn bị thay đổi”, dù có thể là lời chào, hỏi thêm hoặc câu trả lời. `AiPanel` cũng từng hiện “Cập nhật đề” chỉ vì nhận JSON.
- `src/examEditor/ai/flowKit.ts`: mặc định “Trả lời”; chuyển nhãn ngay khi nhận đủ bằng chứng lệnh, trước giới hạn cập nhật chữ 200 ms. `action:ask` → “Hỏi thêm thông tin”; lệnh sửa đề → “Chuẩn bị thay đổi”; chỉ báo dàn ý / sửa bảng khi có trường tương ứng. Tôn trọng yêu cầu chỉ trả lời trong chat.
- `src/examEditor/AiPanel.tsx`: bước cập nhật đề dựa trên `isExamMutationReply`, không chỉ dấu mở JSON. Đếm cả `question` và `essay`; bỏ mẫu số đoán từ yêu cầu vì “đổi câu 1” không có nghĩa tổng đề là 1 câu.
- Đã qua: `npx tsc -p tsconfig.app.json --noEmit`, `npx tsx --tsconfig tsconfig.app.json scripts/test-ai-activity.ts`, `npx tsx --tsconfig tsconfig.app.json scripts/test-ai-mascot.ts`, `npm run test:online-ai`.
- Chưa thử các lượt AI thật trên giao diện. Lần dùng Cốc Cốc bị công cụ điều khiển chặn do chưa hỗ trợ kiểm soát URL trên trình duyệt Windows đó. Người dùng sau đó yêu cầu gộp/push, không chờ UI test.
- Khi gộp nhánh còn đưa lên main ba commit đã có sẵn: `510e679` bỏ log thêm mới câu ngân hàng và lọc log cũ, `53e4e3b` rút gọn footer, `9aa8a22` nhúng AiPanel vào tab Trợ lý của Tạo đề online. Không coi đây là thay đổi được viết mới trong lượt sửa nhật ký.

## 2. Vệt laser bảng vẽ (`e904a4b`, đã push)

- Người dùng xác nhận vấn đề là **vệt sáng / chuyển động**, không phải icon.
- `src/board/render.ts`: thay từng đoạn có quầng sáng chồng đầu thành dải liền bằng perfect-freehand có sẵn; quầng gọn, lõi mảnh, đuôi thu nhỏ theo tuổi. Chấm đầu tan dần theo thời gian sống, bỏ ngưỡng tắt đột ngột 120 ms. Điểm đơn chỉ vẽ chấm sáng để zoom không làm phình hình do cách tạo outline một điểm.
- Giữ màu, cỡ, thời gian sống đã có; không đổi icon/cursor hay công cụ trình chiếu slide.
- Đã qua: tsc và `npx tsx --tsconfig tsconfig.app.json scripts/test-board-laser.ts` (render canvas thật trên nền sáng/tối, tan dần, hết vệt, chấm đơn, zoom).
- Chưa kiểm vệt laser bằng bút thật trên production. Ảnh render/benchmark tạm trong `node_modules/.tmp/` không phải tài sản nguồn của dự án.

## 3. Audit cảm giác viết tay và thử nghiệm đã hủy

Người dùng dùng **XP-Pen, bút bi**; thiết bị viết được thanh đậm trong OneNote nhưng trên web chưa được, và cảm thấy viết mệt / kém mượt. Chưa xác nhận model XP-Pen, cấu hình driver hay dữ liệu PointerEvent thực từ thiết bị.

Các điểm thấy trong mã main (cần xác minh lại khi được giao làm tiếp):

- `BoardEditor.tsx`: chốt Undo bằng `JSON.stringify(els.current)` mỗi lần nhấc bút; biểu thức khởi tạo `useRef([JSON.stringify(...)])` còn bị tính lại khi component render.
- `render.ts`: mỗi frame dựng lại outline toàn bộ nét, tạo chuỗi SVG rồi parse Path2D. Có canvas riêng cho nét đang viết, **không phải mọi pointermove đều vẽ lại toàn bảng**.
- Chưa khóa thao tác viết theo pointerId; chạm tay sau khi dùng pen có thể ghi đè drag bằng pan. Đây là rủi ro theo luồng code, chưa tái hiện bằng phần cứng.
- Tự nắn hình bật mặc định, giữ khoảng 550 ms là nhận dạng; có thể gây bất ngờ khi viết chữ.
- Không bổ sung tọa độ pointerup; quyết định dùng lực thật chỉ lúc pointerdown; bỏ mẫu gần trùng trước khi nhận lực có thể mất thay đổi lực khi đứng yên.
- Các phép đo cô lập bằng Node + native Canvas dùng dữ liệu tổng hợp: nét 5.000 điểm khoảng 8–9 ms/frame; stringify bảng 1.000 nét khoảng 16–26 ms, 3.000 nét khoảng 67–72 ms. **Không phải độ trễ end-to-end đo bằng XP-Pen hoặc so sánh định lượng với OneNote.**

Đã thử trên nhánh `codex/board-pen-pressure`: nhận lực đến muộn, chỉnh đường cong lực, giảm lọc tọa độ, lọc lại nhiễu, giữ đuôi nét, khóa pointer, chia sẻ snapshot Undo theo phần tử, dựng Path2D trực tiếp, đổi cách xếp RAF và mặc định nắn hình ở bảng mới. Test tổng hợp và thao tác chuột trên local (vẽ, Undo, Redo, lưu/tải lại) đã qua. **Người dùng thử và gửi ảnh chữ “Xinh Chào” bị run dù tay không run; sau vòng chỉnh lọc người dùng yêu cầu xóa nhánh, không xác nhận bản thử đạt yêu cầu.**

- Đã khôi phục `BoardEditor.tsx`, `boardModel.tsx`, `render.ts` về main; xóa ba file thử `src/board/ink.ts`, `src/board/history.ts`, `scripts/test-board-ink.ts`. Không commit/gộp/push thử nghiệm.
- Bài học: giảm streamline từ 0.3 xuống 0.1 và tăng độ nhạy lực có thể làm lộ nhiễu; ảnh/test mô phỏng nét trơn và thanh đậm không chứng minh cảm giác viết tốt với bút thật. Nếu được giao làm lại, đo tín hiệu thực (pointerType, pressure, tần suất/gói coalesced) và kiểm chữ nhỏ, góc, vòng, tốc độ viết ngay từ đầu, thay vì chỉ đo độ rộng nét thẳng.
- Không tự khôi phục code/ảnh trong `node_modules/.tmp/`: đó là đồ thử đã bị hủy. Khi kiểm UI đã tạo một bảng thử “Bảng vẽ 2/12/2026” trên local; không xóa nội dung/bảng sẵn có của người dùng.

## 4. Gateway AI Hay đang thử, chưa commit

Đây là việc khác đang có trong working tree, được người dùng xác nhận khi ghi bàn giao:

- `.env.example`: thêm `AIHAY_API_KEY`, `AIHAY_BASE_URL` mặc định `https://api.ai-hay.vn/v1/gateway`, `AIHAY_MODEL=aihay/hayvl-1`.
- `server/llmProxy.ts`: nếu có key thì đưa AI Hay lên trước cho `soan-de` hoặc khi chọn đúng model; dùng bộ tham số Instruct (tắt thinking qua `chat_template_kwargs.enable_thinking`), đọc trường `reasoning` ngoài `reasoning_content`, chuẩn hóa usage, ghi provider `aihay`. Bỏ key thì giữ chuỗi cũ; có nhánh dự phòng khi upstream lỗi.
- `scripts/test-ai-stream.ts`: bổ sung mock/check cho AI Hay ở cả JSON/SSE, trường reasoning/usage, tham số, fallback sang DeepSeek và tác vụ khác không bị đổi. **Có test trong diff không có nghĩa test đã được chạy ở phiên này.**
- Bản đã push vẫn là `e904a4b`; không ghi AI Hay thành cấu hình production đã triển khai. Chưa đọc hay đưa key thật vào bàn giao. Muốn làm tiếp gateway thì rà diff và chạy kiểm phù hợp trước, không gộp nhầm vào thay đổi tài liệu.

## Việc còn lại

- Nếu người dùng giao kiểm: thử nhật ký với AI thật (chào, hỏi lại, sửa/xóa đề) và thử laser bằng bút thật trên bản deploy.
- Việc BCT, mở lại nạp điểm, đồng bộ email PDF và các kiểm thử đang chờ từ phiên 63 vẫn giữ nguyên.
