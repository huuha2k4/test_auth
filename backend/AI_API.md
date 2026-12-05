# HaHome · API Trợ lý AI

Gửi `Authorization: Bearer <accessToken>` đến mọi endpoint. API lấy chủ sở hữu từ JWT và trả `404` khi tài nguyên không thuộc tài khoản đăng nhập. Sử dụng luồng refresh token hiện tại của HaHome khi access token hết hạn.

## Endpoint

| Method và đường dẫn | Request | Thành công và dữ liệu trong `data` |
| --- | --- | --- |
| `POST /api/ai/conversations` | `{"title":"Tùy chọn","model":"tùy-chọn"}` hoặc `{}` | `201`, hội thoại mới |
| `GET /api/ai/conversations` | `?page=1&limit=25&q=JWT`, các tham số tùy chọn | `200`, trang hội thoại |
| `GET /api/ai/conversations/:id` | UUID của hội thoại | `200`, hội thoại |
| `PATCH /api/ai/conversations/:id` | `{"title":"Tên mới","model":"model-id"}`, gửi ít nhất một trường | `200`, hội thoại |
| `PATCH /api/ai/conversations/:id/pin` | `{"isPinned":true}` hoặc `{"isPinned":false}` | `200`, hội thoại |
| `DELETE /api/ai/conversations/:id` | UUID của hội thoại | `200`, `{"id":"uuid"}` |
| `GET /api/ai/conversations/:id/messages` | `?page=1&limit=25`, tùy chọn | `200`, trang tin nhắn |
| `POST /api/ai/conversations/:id/messages` | `{"content":"JWT khác Session như thế nào?"}` hoặc câu hỏi có `attachments`. Hỗ trợ header `Idempotency-Key` | `201`, lượt hỏi đã lưu và câu trả lời |
| `POST /api/ai/conversations/:id/messages/:messageId/retry` | UUID của tin nhắn `model` bị lỗi thuộc hội thoại | `200`, lượt hỏi với kết quả mới hoặc kết quả đã lưu |
| `GET /api/ai/models` | Không cần body | `200`, mảng `{id, displayName, isDefault, supportsImages}` |
| `POST /api/ai/conversations/:id/uploads` | `{"fileName":"screenshot.png","mimeType":"image/png","fileSize":125000}` | `201`, thông tin presigned PUT |
| `DELETE /api/ai/conversations/:id/uploads/:uploadId` | UUID của upload chưa gắn vào tin nhắn | `200`, `{uploadId,cleanupAfter}` |
| `GET /api/ai/conversations/:id/attachments/:attachmentId/download` | UUID của attachment đã gắn vào tin nhắn user | `200`, `{attachment,downloadUrl,expiresIn}` |
| `POST /api/ai/uploads/cleanup` | Không cần body | `200`, `{removed,remainingInBatch}` cho tài khoản hiện tại |

Mọi phản hồi thành công có dạng `{"success":true,"data":…}`. Hội thoại có các trường `id`, `title`, `model`, `isPinned`, `createdAt` và `updatedAt`. Nếu dùng tiêu đề mặc định «Cuộc trò chuyện mới», lần gửi đầu tiên lấy tối đa 100 ký tự từ câu hỏi làm tiêu đề. Có thể đặt tên riêng khi tạo hoặc cập nhật hội thoại. Đổi model áp dụng cho lần gửi hoặc lần retry kế tiếp.

Trang dữ liệu có dạng `{items,total,page,limit}`. `page` mặc định 1 và `limit` mặc định 25, tối đa 100. Hội thoại đã ghim lên đầu, sau đó xếp theo hoạt động gần nhất. `q` tìm theo chuỗi con trong tiêu đề và tin nhắn `completed`, theo quy tắc so sánh chữ hoa chữ thường của PostgreSQL. Tin nhắn được trả từ mới nhất đến cũ nhất theo `sequenceNo`. Để hiển thị theo chiều chat, sắp xếp tăng dần bằng `BigInt(message.sequenceNo)` hoặc đảo thứ tự của trang.

Ví dụ cấu trúc phản hồi gửi tin nhắn. Các số liệu bên dưới minh họa kiểu dữ liệu.

```json
{
  "success": true,
  "data": {
    "conversationId": "conversation-uuid",
    "userMessage": {
      "id": "user-message-uuid",
      "conversationId": "conversation-uuid",
      "sequenceNo": "9007199254740993",
      "role": "user",
      "content": "JWT khác Session như thế nào?",
      "model": null,
      "status": "completed",
      "inputTokens": null,
      "outputTokens": null,
      "responseTimeMs": null,
      "errorCode": null,
      "attachments": [],
      "createdAt": "2026-12-05T09:00:00.000Z"
    },
    "assistantMessage": {
      "id": "model-message-uuid",
      "conversationId": "conversation-uuid",
      "sequenceNo": "9007199254740994",
      "role": "model",
      "content": "**JWT** là một định dạng token.",
      "model": "configured-model",
      "status": "completed",
      "inputTokens": 150,
      "outputTokens": 300,
      "responseTimeMs": 2300,
      "errorCode": null,
      "attachments": [],
      "createdAt": "2026-12-05T09:00:00.000Z"
    }
  }
}
```

`sequenceNo` là chuỗi thập phân để giữ nguyên độ chính xác của PostgreSQL BigInt. `inputTokens` và `outputTokens` lấy từ Gemini, hoặc là `null` khi Gemini thiếu metadata. `responseTimeMs` đo thời gian gọi `generateContent`, tính riêng với đo token. `createdAt` trên tin nhắn model phản ánh thời điểm bắt đầu lần gọi gần nhất, kể cả retry. Thứ tự của tin nhắn luôn theo `sequenceNo`.

## Context, concurrency và retry

- PostgreSQL lưu lịch sử và cặp tin nhắn `user`/`model` theo `sequence_no`. Trợ lý lấy tối đa 100 bản ghi trước câu hỏi hiện tại, chọn các cặp hoàn chỉnh theo thứ tự gần nhất và giới hạn thêm 256.000 byte UTF-8 trước bước đếm token. Một lượt `failed` hoặc `pending` bị loại cả cặp. Gemini `countTokens` kiểm tra ngân sách đầu vào trước khi `generateContent` nhận các cặp theo thứ tự cũ đến mới và câu hỏi hiện tại một lần. Việc cắt context giữ nguyên lịch sử trong database.
- Một transaction ngắn chỉ giữ khóa lúc kiểm tra và lưu lượt mới. Mỗi hội thoại có tối đa một lượt `pending` còn hiệu lực. Khóa cấp tài khoản điều phối việc nhận lượt trên nhiều instance, với tối đa 4 lượt đang xử lý và ngưỡng 15 tin nhắn model gần đây trong 60 giây. Ngưỡng dựa trên các bản ghi còn tồn tại và thời điểm gọi gần nhất của chúng.
- Gửi `Idempotency-Key: <uuid-v4>` cho mỗi lần người dùng chủ động gửi. Giữ nguyên key khi gửi lại cùng HTTP request sau sự cố đường truyền. Backend ánh xạ key theo tài khoản và hội thoại vào khóa chính của câu hỏi. Nếu đã hoàn tất, server trả lại kết quả đã lưu. Dùng lại key với nội dung khác trả `409`. Khi thiếu key, backend nhận diện nội dung giống hệt câu hỏi cuối trong 10 giây.
- Khi Gemini lỗi, câu hỏi được giữ lại và tin nhắn model chuyển sang `failed`. Retry thủ công dùng ID của tin nhắn model, chạy tối đa 3 lần trong vòng đời của lượt và cách lần gọi trước ít nhất 5 giây tính từ khi lần gọi trước bắt đầu. Retry tái sử dụng cặp tin nhắn, dùng model hiện tại của hội thoại và context đứng trước câu hỏi gốc. Một retry lặp lại sau khi lượt đã hoàn tất nhận kết quả đã lưu. Các lỗi Gemini không kích hoạt retry tự động.
- Sau 65 giây, lượt `pending` có thể được chuyển sang `failed` khi đọc tin nhắn hoặc yêu cầu một lượt mới hoặc retry. Nếu hội thoại bị xóa trong khi Gemini đang chạy, backend trả `404` khi lưu kết quả. Xóa hội thoại đồng thời ghi các object vào hàng đợi dọn tệp trong cùng transaction PostgreSQL.

## Phase 3A · Gửi ảnh và hiển thị ảnh

1. Gọi `POST /api/ai/conversations/:id/uploads` cho từng ảnh, gửi tên hiển thị, MIME và số byte thực của Blob. Backend trả `{uploadId,uploadUrl,expiresAt,method:"PUT",headers}`. Object key do backend cấp có dạng `ai/{userId}/{conversationId}/{uuid}.{extension}`.
2. PUT trực tiếp Blob vào `uploadUrl`. Áp dụng đúng `headers` trả về, gồm `Content-Type` và `If-None-Match: *`. Trình duyệt tính `Content-Length` từ Blob. Gọi bằng `credentials: "omit"` và không gửi Bearer JWT đến Tigris. URL upload có hiệu lực 5 phút. Nếu lần PUT trước đã thành công nhưng client mất phản hồi, Tigris có thể trả `412` khi PUT lại. Có thể tiếp tục gửi `uploadId` để backend xác minh object.
3. Gửi nội dung và danh sách `uploadId` theo thứ tự muốn Gemini nhận ảnh. Dùng một `Idempotency-Key` UUID v4 và giữ cùng nội dung, thứ tự upload và key khi gửi lại request.

```json
{
  "content": "Giải thích sơ đồ này",
  "attachments": [{ "uploadId": "uuid-v4" }]
}
```

Các payload mặc định chấp nhận văn bản, văn bản cùng ảnh, hoặc chỉ ảnh với `attachments` có ít nhất một phần tử. Với ảnh-only, bỏ `content` hoặc gửi chuỗi rỗng. Tên mặc định của hội thoại bắt đầu bằng ảnh là «Phân tích ảnh».

`attachments` xuất hiện trên từng message, dưới dạng `[{id,fileName,mimeType,fileSize,createdAt}]`. `fileSize` là chuỗi thập phân để biểu diễn BigInt. UUID `id` là ID dùng tại endpoint download, còn URL GET có hiệu lực 120 giây. Lấy URL khi chuẩn bị render và làm mới sau khi hết hạn. Upload URL chỉ xuất hiện trong response của endpoint chuẩn bị upload. Các response lịch sử giữ metadata và nội dung văn bản.

Backend kiểm tra HEAD và ETag, đọc giới hạn số byte, đối chiếu magic bytes và giải mã raster với Sharp trước khi gắn vào tin nhắn. JPEG, PNG và WebP một khung hình được hỗ trợ. Tigris áp dụng điều kiện tạo mới để ngăn PUT ghi đè qua URL cũ. Nếu lượt Gemini thất bại sau khi attachment đã được gắn, retry dùng cùng object và không cần PUT lại. Trường hợp ảnh bị chặn ở bước xác minh sẽ trả lỗi trước khi tạo lượt, để người dùng thay hoặc hủy upload.

Gemini nhận text trước rồi đến ảnh qua `inlineData`. Context lấy metadata tin nhắn cũ theo sequence, chọn các lượt hoàn chỉnh gần nhất trong giới hạn ảnh và byte, rồi đọc object tương ứng. `countTokens` đếm cả ảnh. Một lượt có thể rơi khỏi context sau khi đo token. Tin nhắn ở phần lịch sử bị loại vẫn có thể tải qua API. Nếu chuyển sang model chỉ nhận văn bản, context giữ phần lịch sử hoàn chỉnh mới hơn lượt có ảnh gần nhất. Backend kiểm tra model qua allowlist ảnh và Gemini vẫn xác nhận khả năng thực tế khi xử lý `inlineData`.

### Hủy upload và xóa hội thoại

Upload chưa dùng hết hạn ở backend sau 5 phút. Hủy upload ngăn gắn ảnh ngay và giữ lịch dọn sau khi presigned PUT hết hạn cộng thêm 10 phút. Khoảng chờ này cho phép request PUT đã bắt đầu hoàn tất. Xóa hội thoại sẽ xóa các hàng PostgreSQL và ghi trạng thái dọn object trong cùng transaction. Backend thử xóa các object đến hạn sau commit. Nếu S3 trả lỗi, DB giữ bản ghi để chạy lại. Với object có URL PUT vừa cấp, dọn object diễn ra sau khoảng chờ kể trên.

Gọi `POST /api/ai/uploads/cleanup` khi người dùng quay lại chat hoặc sau khi đổi trang và cần dọn ảnh đã hủy. Mỗi lần xử lý tối đa 12 object đến hạn. `remainingInBatch` phản ánh số chưa dọn được trong lô hiện tại. Tài khoản không quay lại cần một lần dọn có kiểm soát từ phía vận hành. Tigris có lifecycle theo prefix, nhưng prefix `ai/` chứa cả ảnh đang dùng. Áp expiry đồng loạt lên prefix này sẽ xóa cả ảnh hợp lệ. Chưa có lịch dọn tự động hoặc thay đổi lifecycle trong Phase 3A. [Tigris Object Storage](https://www.tigrisdata.com/features/)

## Lỗi

Lỗi do module AI trả theo dạng `{"success":false,"error":{"code":"AI_GEMINI_TIMEOUT","message":"…"},"data":{"conversationId":"…","messageId":"…","userMessageId":"…"}}`. `data` là tùy chọn. Xác thực, lỗi DTO và giới hạn body dùng định dạng lỗi chung với `error.message` và `error.details` khi có.

| HTTP | Mã | Tình huống |
| --- | --- | --- |
| 400 | `AI_INVALID_REQUEST`, `AI_INVALID_MODEL` | Dữ liệu không hợp lệ hoặc model không được phép hoặc không hỗ trợ |
| 401 | Lỗi chung | JWT thiếu, hết hạn, hoặc phiên đã thu hồi |
| 404 | `AI_NOT_FOUND` | Tài nguyên không tồn tại hoặc khác chủ sở hữu |
| 409 | `AI_IDEMPOTENCY_CONFLICT`, `AI_TURN_IN_PROGRESS`, `AI_RETRY_NOT_AVAILABLE`, `AI_ATTACHMENTS_EXIST` | Key bị dùng lại, lượt đang xử lý, hết quyền retry, hoặc tồn tại attachment |
| 413 | Lỗi chung | Body vượt 64 KiB |
| 422 | `AI_CONTEXT_LIMIT`, `AI_GEMINI_BLOCKED` | Câu hỏi vượt token hoặc Gemini chặn nội dung |
| 429 | `AI_RATE_LIMIT`, `AI_GEMINI_RATE_LIMIT` | Giới hạn lượt nội bộ hoặc quota/tần suất Gemini |
| 502 | `AI_GEMINI_EMPTY` | Gemini trả kết quả rỗng |
| 503 | `AI_GEMINI_CONFIG`, `AI_GEMINI_UNAVAILABLE`, `AI_GEMINI_NETWORK`, `AI_DATABASE` | Cấu hình hoặc khóa Gemini sai, lỗi dịch vụ/mạng, hoặc backend chưa xác nhận kết quả đã lưu |
| 504 | `AI_GEMINI_TIMEOUT`, `AI_TURN_EXPIRED` | Gemini quá thời gian chờ hoặc lượt cũ hết hiệu lực |
| 404 | `AI_ATTACHMENT_NOT_FOUND` | Ảnh hoặc upload không tồn tại trong phạm vi tài khoản và hội thoại |
| 409 | `AI_ATTACHMENT_USED`, `AI_ATTACHMENT_EXPIRED` | Object đã được gắn hoặc upload đã hết hạn hay bị hủy |
| 413 | `AI_ATTACHMENT_LIMIT` | Vượt số lượng, số byte hoặc kích thước raster |
| 422 | `AI_ATTACHMENT_INVALID`, `AI_IMAGE_MODEL` | File hỏng, metadata sai hoặc model từ chối đầu vào hình ảnh |
| 503 | `AI_IMAGE_CONFIG`, `AI_STORAGE_UNAVAILABLE` | Thiếu cấu hình hoặc registry upload, hoặc Tigris tạm thời lỗi |

## Cấu hình Vercel và kiểm thử

Đặt các biến sau trong project **backend** và đúng môi trường Vercel tương ứng.

| Biến | Giá trị |
| --- | --- |
| `GEMINI_API_KEY` | Secret của Gemini Developer API |
| `GEMINI_MODEL` | ID model mặc định, thuộc allowlist |
| `GEMINI_ALLOWED_MODELS` | Tối đa 16 ID model chat văn bản, phân tách bằng dấu phẩy |
| `GEMINI_TIMEOUT_MS` | Mặc định và tối đa 45000 ms. Áp dụng chung cho tra model, đếm token và sinh nội dung trong lượt chat |
| `GEMINI_MAX_CONTEXT_TOKENS` | Mặc định 32000, giảm tự động theo giới hạn đầu vào model |
| `GEMINI_MAX_OUTPUT_TOKENS` | Mặc định 8192, giảm tự động theo giới hạn đầu ra model |
| `GEMINI_IMAGE_MODELS` | Tập con của `GEMINI_ALLOWED_MODELS`. Mặc định `gemini-flash-lite-latest` khi biến vắng mặt. Để trống rõ ràng để tắt gửi ảnh |
| `AI_MAX_IMAGES_PER_MESSAGE` | Mặc định 4, giới hạn an toàn 8 |
| `AI_MAX_IMAGE_BYTES` | Mặc định 2097152 byte mỗi ảnh, giới hạn an toàn 4194304 |
| `AI_MAX_MESSAGE_IMAGE_BYTES` | Mặc định và tối đa 8388608 byte mỗi tin nhắn |
| `AI_MAX_IMAGE_PIXELS` | Mặc định 16000000, tối đa 25000000 |
| `AI_MAX_IMAGE_DIMENSION` | Mặc định 4096, tối đa 8192 pixel mỗi chiều |
| `AI_MAX_HISTORY_IMAGES` | Mặc định 4, có thể chọn 0 để bỏ ảnh lịch sử |
| `AI_MAX_HISTORY_IMAGE_BYTES` | Mặc định và tối đa 4194304 byte ảnh lịch sử |

Backend dùng Gemini Developer API `v1beta` cho tra model, đếm token và sinh nội dung. Metadata thành công được cache 5 phút trên từng instance. Khi thiết lập allowlist, chọn model có output văn bản trong Google AI Studio. Tài liệu Vercel ghi NestJS dùng Fluid compute theo mặc định và Function Hobby có thời lượng mặc định 300 giây khi bật Fluid compute. Xác nhận `Max Duration` của project trước khi triển khai và dành ít nhất 30 giây ngoài timeout Gemini cho xác thực, truy vấn và ghi kết quả. [Gemini Models API](https://aistudio.google.com/api-reference/models) · [NestJS trên Vercel](https://vercel.com/docs/frameworks/backend/nestjs) · [Giới hạn Vercel Function](https://vercel.com/docs/functions/limitations)

Để lặp audit Neon, chạy `prisma/sql/audit_ai.sql` trong transaction `BEGIN READ ONLY` rồi `ROLLBACK`. Prisma biểu diễn quan hệ, index và identity. PostgreSQL tiếp tục thực thi các CHECK và trigger đã được audit.

Chạy `npm run build` và `npm run test:ai` với `AI_TEST_DATABASE_URL` của một database PostgreSQL kiểm thử riêng đã có bảng `users` và `auth_sessions`. Nạp `test/fixtures/ai.sql` vào database kiểm thử. Fixture bắt đầu identity trên giới hạn integer an toàn của JavaScript để kiểm tra serialization. Dùng collation có hỗ trợ so sánh Unicode, chẳng hạn PostgreSQL 17+ với `LOCALE_PROVIDER builtin BUILTIN_LOCALE 'C.UTF-8'`. Bộ test mô phỏng HTTP Gemini qua SDK và có bài kiểm thử tạo trigger tạm thời để gây lỗi ghi kết quả.

Phase 3A dùng cấu hình `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` hiện có. Trước khi bật UI ảnh, review và chạy thủ công `prisma/sql/20261205_ai_image_uploads.sql`. SQL chỉ bổ sung bảng registry, chỉ mục và ràng buộc cho upload mới. Nếu role kết nối backend khác role chạy SQL, backend cần quyền `SELECT`, `INSERT`, `UPDATE`, `DELETE` trên `public.ai_image_uploads`. Chat văn bản dùng các bảng hiện có. Để chạy test ảnh, nạp SQL vào database riêng rồi đặt `AI_IMAGE_TEST_DATABASE_URL`. Test dùng một S3 server mock local và kiểm tra header chữ ký, ghi có điều kiện, tải ảnh, Gemini multimodal, retry và dọn object khi gặp lỗi.

CORS của Tigris cần cho phép origin của frontend, method `PUT` và `GET`, cùng header `Content-Type` và `If-None-Match`. Thêm `HEAD` nếu frontend kiểm tra metadata trực tiếp. Preflight `PUT` kiểm tra chỉ đọc trên bucket hiện tại cho origin `https://test.hacore.dev` và `http://localhost:5173` trả `200` với wildcard trong allow origin, method và header. Bucket policy status trả `IsPublic: false`. Credential backend bị từ chối khi đọc cấu hình CORS hoặc ACL qua API quản trị. Nếu cần thu hẹp CORS, quản trị viên có thể merge rule mới với các origin và header của luồng avatar. [Tigris Object Storage](https://www.tigrisdata.com/features/)

## Tích hợp Frontend Phase 2

1. Gọi `GET /api/ai/models` để nạp model khả dụng. Tạo hội thoại khi người dùng bắt đầu chat và dùng `GET /api/ai/conversations` cho danh sách có ghim, tìm kiếm và phân trang.
2. Mở hội thoại bằng trang tin nhắn đầu, hiển thị từ cũ đến mới rồi tải trang tiếp theo khi cuộn lên. Dùng ID ổn định để hợp nhất tin nhắn từ phân trang và kết quả gửi.
3. Tạo một UUID v4 cho mỗi lần bấm gửi. Hiển thị trạng thái đang chờ cho đến khi POST đồng bộ hoàn tất. Sau khi mất kết nối, tải lại tin nhắn hoặc gửi lại cùng key để đối chiếu kết quả đã lưu. Khi nhận `AI_TURN_IN_PROGRESS`, tải lại trạng thái sau một khoảng chờ.
4. Hiển thị nguyên văn Markdown, bảng, code và công thức do Gemini trả về bằng trình render an toàn. Khi có `failed`, dùng ID tin nhắn model cho nút thử lại. Với `AI_CONTEXT_LIMIT` hoặc `AI_GEMINI_BLOCKED`, để người dùng chỉnh nội dung và gửi lượt mới.

Tích hợp ảnh cho Antigravity có thể nối quy trình PUT phía trên vào ô nhập chat đã có. Hãy giữ `uploadId` theo từng bản xem trước, chỉ POST tin nhắn khi các PUT đã hoàn tất, dùng endpoint hủy khi bỏ ảnh và làm mới URL GET khi tải lại lịch sử. Chat chạy đồng bộ, câu hỏi tối đa 12.000 ký tự và phản hồi giữ phần văn bản Gemini trả về trong giới hạn đầu ra đã cấu hình.
