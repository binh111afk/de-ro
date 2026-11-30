# Bàn giao nhánh `codex/exam-knowledge-scope`

Cập nhật 30/11/2026. Đây là bàn giao **nhánh**, không phải bàn giao phiên; không cập nhật `context.md`.

## Trạng thái Git

- Nhánh hiện tại: `codex/exam-knowledge-scope`, tách từ `main` tại `bfaffd6`.
- Toàn bộ thay đổi dưới đây **chưa commit, chưa merge, chưa push**. Chúng nằm trong working tree, bao gồm các file mới chưa track.
- Người dùng đã yêu cầu làm tính năng và sửa lỗi, rồi yêu cầu ghi file này; **chưa yêu cầu push phần việc của nhánh này**.
- Đọc `AGENTS.md` và `context.md` trước khi tiếp tục. Chạy lại `git status`, kiểm tra nhánh; không ghi đè thay đổi ngoài phạm vi.
- Các thư mục/file chưa track có sẵn như `.claude/`, `.rls-audit/`, `.strix/`, `docs/dang-ky-bct/`, `docs/prompt-*`, ảnh mẫu, `public/brand/logo-120*.png`, `supabase/.temp/` không thuộc thay đổi này. Không `git add .`.

## Yêu cầu đã chốt

1. Trong panel AI của **soạn đề**, chọn phạm vi bằng thao tác bấm, không bắt người dùng gõ lại vào lệnh.
2. Chọn sâu tới **từng kiến thức nhỏ**, đồng thời tick cả chương để chọn nhanh; chọn nhiều chương/mục được.
3. Sửa dấu chấm điền khuyết không đều và dòng chấm dài bị rớt vài chấm sang dòng kế tiếp.
4. Tiêu đề trong ảnh là **“Bài giải”**: cần căn giữa, in đậm. Người dùng gõ “bài giảng” nhưng ảnh thể hiện “Bài giải”.

## Đã triển khai

### Bộ chọn kiến thức

- `src/examEditor/KnowledgePicker.tsx` **file mới**: nội dung hộp thoại dùng `dialog.show`, `SiteSelect`, `Button`, `inputClass`, `MathText` sẵn có. Chọn môn/lớp; tìm không dấu; checkbox từng mục; checkbox cả chương có trạng thái chọn một phần; bỏ chọn tất cả; trạng thái tải/rỗng/lỗi và thử lại.
- `src/lib/khungPrompt.ts`: thêm kiểu `KnowledgeChapter`, `KnowledgeSelection`, hàm `getKnowledgeChapters`, `selectedKnowledgePrompt`.
  - Nạp lười và lọc môn/lớp bằng nguồn GDPT 2018 hiện có; không thêm thư viện hay nguồn dữ liệu ngoài.
  - Mục con ưu tiên `yeu_cau_can_dat`; thiếu thì dùng `kien_thuc_duoc_dung`, `cac_bai`, hoặc nội dung tiếng Anh. Các mục theo mức chi tiết dữ liệu đang có, chưa tự tách một yêu cầu ghép thành các kỹ năng nhỏ hơn.
  - ID mục gồm chỉ số nguồn + ID chương + chỉ số mục; kiểm tra lại ID khi dựng phạm vi gửi AI. Không có mục hợp lệ thì báo chọn lại, không âm thầm ra đề cả lớp.
  - Phạm vi gửi chỉ liệt kê mục đã tick, kèm phần kiến thức chưa được dùng của các chương liên quan; nhắc hỏi lại nếu yêu cầu mới mâu thuẫn phạm vi.
- `src/examEditor/AiPanel.tsx`:
  - Nút **Phạm vi kiến thức** nằm trên ô chat, sau khi chọn hiển thị môn/lớp/số kiến thức.
  - Hộp thoại thay đổi lựa chọn ngay; nút **Đóng** đóng hộp, không có bước Áp dụng riêng.
  - Chưa chọn thì gợi ý môn/lớp từ yêu cầu và tài liệu; nếu không nhận diện được thì mặc định Toán 6.
  - Có phạm vi đã chọn: thay khung tự đoán bằng `selectedKnowledgePrompt` trong `srcInput.khung`, gửi qua task `soan-de` đang có; bỏ lượt hỏi nhanh thiếu môn/lớp. Không sửa ô yêu cầu người dùng.
  - Lựa chọn được giữ theo tài liệu trong state của `AiPanel`, qua các lượt gửi/chuyển tài liệu khi component còn mount. **Chưa lưu qua reload hoặc unmount trang.**
  - Không thêm bộ chọn cho slide/bảng vẽ.

### Dấu chấm và Bài giải

- `src/lib/answerSpace.ts` **file mới**:
  - `answerParagraph`: đoạn chỉ gồm nhiều dấu chấm trở thành đoạn rỗng có `format.answerLine = true`; “Bài giải” thành span đậm, căn giữa, bỏ thụt lề. Giữ nguyên ảnh và đoạn mã monospace.
  - `normalizeInlineBlanks`: chuỗi chấm dài ngoài công thức đổi thành `$\\ldots$`; dấu chấm thô/lặp trong công thức cũng chuẩn hóa về `\\ldots`, không đổi số thập phân.
- `src/data/docTypes.ts`: thêm `FormatAttrs.answerLine?: boolean` vào mô hình lưu bền vững.
- `src/examEditor/schema.ts`: hỗ trợ thuộc tính này bằng đường viền chấm dưới đoạn, chiều cao tối thiểu; bỏ padding trái của `examEssaySub` khi căn giữa hoặc là dòng trả lời.
- `src/examEditor/convert.ts`: chuẩn hóa paragraph và các ý con của essay; lưu/đọc `answerLine`. Với ý con essay không có trường format riêng trong `ExamBlock`, dòng chấm rỗng được lưu lại thành chuỗi chấm chuẩn và dựng lại thành đường chấm khi đọc; giữ chữ nếu người dùng đã nhập nội dung vào dòng đó.
- `src/lib/examCode.ts`: nối chuẩn hóa chỗ trống vào đường xử lý inline dùng chung; bỏ qua mã và ảnh.
- `src/examEditor/docxBlocks.ts`, `src/examEditor/exportBlocks.ts`: xuất Word/in giữ đường chấm và Bài giải đậm/căn giữa; không xuất chuỗi hàng trăm chấm cố định.
- `src/lib/prompts/exam.ts`: bổ sung quy tắc chỗ trống ngắn bằng LaTeX, mỗi dòng làm bài là paragraph có `answerLine`, Bài giải đậm/căn giữa.
- `scripts/fixtures/prompt-exam-snap.json`: cập nhật độ dài/hash theo thay đổi prompt có chủ đích.

## Đã kiểm tra

Các lệnh sau đã qua trên working tree:

```powershell
npx tsc -p tsconfig.app.json --noEmit
npx tsx --tsconfig tsconfig.app.json scripts/test-knowledge-scope.ts
npx tsx --tsconfig tsconfig.app.json scripts/test-answer-space.ts
npm run test:convert
npm run test:docx
npm run test:formulas
npm run test:ai-prompts
npx vite build
git -c core.whitespace=cr-at-eol diff --check
```

- Hai script test mới ở trên **chưa track**, cần đưa vào commit cùng tính năng.
- Trình duyệt trên dev: mở bộ chọn ngay trong panel, tick một mục, tick cả chương, tìm kiếm, bỏ chọn. Đã kiểm màn 375px: hộp thoại không tràn ngang.
- Mẫu dùng schema/convert thật: chỗ trống inline đều, 5 dòng trả lời phủ bề ngang, Bài giải đậm/căn giữa. Sau khi soi ảnh đã bỏ thêm padding trái mặc định của ý con essay để tiêu đề không bị lệch tâm.
- Test Word kiểm cấu trúc DOCX/XML và bộ test xuất hiện có; **chưa mở mẫu bằng Microsoft Word để soi trực quan**.
- Build qua, có cảnh báo bundle lớn vốn có. Không thêm dependency, không thay DB/migration/server API.
- Đã kiểm kiểu xuống dòng của file sửa: giữ đúng `i/` và `w/`.

## Cần làm tiếp

1. Rà diff, nhất là việc giữ dòng chấm/chữ người dùng nhập sau khi lưu rồi mở lại; kiểm tình huống nhiều dòng chấm trong cùng một paragraph/sub và các bản đề cũ đã lưu dưới JSON TipTap. Hiện chưa có migration tự sửa mọi JSON cũ khi mở tài liệu; các thay đổi đi qua converter/AI hoặc xuất file sẽ được chuẩn hóa.
2. Thử luồng chọn phạm vi → gửi AI thật (chưa làm): chọn một mục con, yêu cầu soạn câu hỏi, xem AI có bám phạm vi; đổi phạm vi giữa lượt chat và đổi tài liệu. Thử yêu cầu mâu thuẫn môn/lớp để kiểm câu hỏi lại. Lượt này dùng AI thật, tốn điểm.
3. Kiểm dữ liệu ở các môn/lớp hay dùng: độ chi tiết phụ thuộc khung hiện có, không phải danh mục bài học theo mọi bộ SGK. Test hiện kiểm các môn ở lớp thấp nhất của từng môn, cùng các ca chọn mục con/ID sai/môn-lớp ngoài phạm vi.
4. Nếu cần giữ lựa chọn sau reload thì bàn với người dùng trước; hiện chưa triển khai lưu bền vững phạm vi.
5. Chỉ commit/merge/push khi người dùng yêu cầu; commit message tiếng Việt. Chỉ stage các file của nhánh và file bàn giao này.

## Phần đặt tính đang cất riêng — không được làm mất

Trước khi tạo nhánh này, có một nhóm sửa **chưa commit** ở nhánh `codex/compact-arithmetic-layout`, đã cất bằng stash có pathspec riêng:

```text
On codex/compact-arithmetic-layout: codex: giữ phần bố cục đặt tính trước khi làm chọn phạm vi
```

Lúc ghi bàn giao, đó là `stash@{0}`, object `c189d3f0c2663e8bfe7a47206c695d551e60babe`. **Không phụ thuộc chỉ số này về sau**; tìm theo mô tả bằng `git stash list` trước khi dùng.

Nhóm đó gồm:

- `src/lib/prompts/exam.ts`: hướng dẫn xếp ý ngắn trong grid 2–3 cột và đặt tính bằng LaTeX array; có mẫu 3 phép tính.
- `src/lib/latexMath.ts`: xuất array một cột sang công thức Word có căn hàng và gạch dưới, thay vì làm phẳng thành chữ.
- `scripts/fixtures/prompt-exam-snap.json`: snapshot tương ứng.
- `scripts/test-compact-math.ts`: test mẫu, công thức, lưu/đọc và cấu trúc Word.

Nhóm đặt tính không nằm trong working tree nhánh hiện tại. **Không `stash pop` lên đây một cách máy móc**: prompt và snapshot trùng file đang sửa, dễ xung đột. Nên hoàn tất/cất riêng nhánh hiện tại trước, rồi quay lại nhánh đặt tính và apply đúng stash; khi muốn gộp hai nhóm, hòa giải prompt và tái sinh snapshot theo nội dung cuối cùng. Không drop stash trước khi xác nhận đã lấy đủ cả file test chưa track.
