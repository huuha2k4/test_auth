# API Kho kiến thức HaHome Phase 1

Module lưu thư mục nhiều cấp và tài liệu TipTap theo từng tài khoản. Mọi route bên dưới bắt đầu bằng `/api/knowledge` và yêu cầu `Authorization: Bearer <access_token>`. UUID, ngày ISO 8601 UTC và tên trường JSON camelCase theo quy ước API hiện tại.

## Quy ước phản hồi

Thành công dùng `{ "success": true, "data": ... }`. Tạo mới và sao chép trả `201`. Các thao tác thành công còn lại trả `200`.

```json
{"success":false,"error":{"message":"Không tìm thấy tài liệu."}}
```

`400` biểu thị dữ liệu hoặc UUID không hợp lệ. `401` biểu thị phiên thiếu, hết hạn hoặc đã bị thu hồi. `404` áp dụng cho tài nguyên không tìm thấy, gồm cả tài nguyên thuộc tài khoản khác. `409` áp dụng cho phiên bản cũ, thư mục còn nội dung, vòng lặp, vượt chiều sâu hoặc xung đột ghi. `413` áp dụng khi nội dung TipTap vượt 1 MiB UTF-8 hoặc body Knowledge vượt 1.0625 MiB. Danh sách phân trang nhận `page` từ `1` và `limit` mặc định `25`, tối đa `100`, trả `items`, `total`, `page`, `limit`.

## Thư mục

| Method | Đường dẫn | Dữ liệu gửi | `data` trả về |
| --- | --- | --- | --- |
| GET | `/folders` | `page`, `limit`, `parentId` tùy chọn | Danh sách phân trang |
| GET | `/folders/tree` | | Mảng thư mục gốc với `children` lồng nhau |
| GET | `/folders/:id` | | Một thư mục |
| GET | `/folders/:id/contents` | `page`, `limit` | `folder`, `folders` và `documents`, hai danh sách áp dụng cùng tham số phân trang |
| POST | `/folders` | `name`, `parentId?`, `description?`, `color?` | Thư mục mới |
| PATCH | `/folders/reorder` | `parentId`, `ids` | Mảng `{id, sortOrder}` của mục đã gửi |
| PATCH | `/folders/:id` | `name?`, `description?`, `color?` | Thư mục sau khi cập nhật |
| PATCH | `/folders/:id/move` | `parentId` | Thư mục sau khi di chuyển |
| DELETE | `/folders/:id` | | `{id}` |

Ở query, `parentId=root` lọc thư mục gốc. Bỏ tham số để lấy danh sách tất cả thư mục. Trong body `parentId: null` chỉ thư mục gốc. Move và reorder yêu cầu gửi trường vị trí cả khi giá trị là `null`. Tên được trim và giới hạn 150 ký tự. Mô tả có thể xóa bằng `null` và giới hạn 10.000 ký tự. Màu nhận `#RRGGBB` hoặc `null`. Khi tạo và bỏ qua `color`, Neon dùng `#6366F1`.

Thư mục gốc tính là cấp 1. Backend kiểm tra cả độ sâu của nhánh di chuyển trước khi chấp nhận, với giới hạn 10 cấp. `_count.children` và `_count.documents` là số mục trực tiếp. Reorder nhận tối đa 1.000 UUID không trùng, cùng thư mục cha. Có thể gửi một phần danh sách. Những mục được gửi hoán đổi thứ tự trong các vị trí chúng đang chiếm.

```http
POST /api/knowledge/folders
Content-Type: application/json

{"name":"Ôn đồ án","parentId":null,"color":"#6366F1"}
```

```json
{"success":true,"data":{"id":"6bd249ba-03e8-4a46-905f-5787babca2a3","parentId":null,"name":"Ôn đồ án","description":null,"color":"#6366F1","sortOrder":0,"createdAt":"2026-12-05T06:00:00.000Z","updatedAt":"2026-12-05T06:00:00.000Z","_count":{"children":0,"documents":0}}}
```

## Tài liệu

| Method | Đường dẫn | Dữ liệu gửi | `data` trả về |
| --- | --- | --- | --- |
| GET | `/documents` | `page`, `limit`, `folderId` tùy chọn | Danh sách phân trang |
| GET | `/documents/favorites` | `page`, `limit` | Danh sách yêu thích phân trang |
| GET | `/documents/recent` | `page`, `limit` | Danh sách lần xem mới nhất phân trang |
| GET | `/documents/:id` | | Chi tiết gồm `content` và `version` |
| POST | `/documents` | `title`, `folderId?`, `content?` | Thông tin tài liệu mới và `version` |
| PATCH | `/documents/reorder` | `folderId`, `ids` | Mảng `{id, sortOrder}` của mục đã gửi |
| PATCH | `/documents/:id` | `version`, `title?`, `content?` | Thông tin tài liệu sau khi lưu và `version` mới |
| PATCH | `/documents/:id/move` | `folderId` | Thông tin tài liệu sau khi di chuyển |
| PATCH | `/documents/:id/favorite` | `isFavorite` boolean | Thông tin tài liệu sau khi đổi yêu thích |
| PATCH | `/documents/:id/viewed` | | Thông tin tài liệu sau khi ghi lượt xem |
| POST | `/documents/:id/duplicate` | | Thông tin bản sao và `version` |
| DELETE | `/documents/:id` | | `{id}` |

Ở query, `folderId=root` lọc tài liệu gốc. Trong body `folderId: null` chỉ vị trí gốc. Bản sao nằm cùng thư mục, có UUID mới, hậu tố `(Bản sao)`, `isFavorite: false` và `lastViewedAt: null`. `GET` chi tiết chỉ đọc. Frontend gọi `PATCH viewed` khi người dùng thực sự mở tài liệu.

Khi autosave, debounce ở frontend, giữ từng tài liệu tối đa một request đang chạy và truyền `version` từ phản hồi mới nhất. `version` là SHA-256 của tiêu đề và JSONB đọc từ database. Di chuyển, yêu thích và lượt xem giữ nguyên `version` khi nội dung và tiêu đề giữ nguyên. Khi gặp `409`, giữ nội dung đang soạn, đọc bản server và để người dùng xử lý khác biệt trước khi lưu lại. Chỉ `GET` chi tiết trả `content` đầy đủ. `content_text` là trường nội bộ làm chỉ mục tìm kiếm ở mức truy vấn.

```http
POST /api/knowledge/documents
Content-Type: application/json

{"title":"Luồng đăng nhập JWT","folderId":"6bd249ba-03e8-4a46-905f-5787babca2a3","content":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Client gửi thông tin đăng nhập."}]}]}}
```

```json
{"success":true,"data":{"id":"ee350f75-a300-4ab2-9525-cb7f69bc724d","folderId":"6bd249ba-03e8-4a46-905f-5787babca2a3","title":"Luồng đăng nhập JWT","isFavorite":false,"sortOrder":0,"lastViewedAt":null,"createdAt":"2026-12-05T06:00:00.000Z","updatedAt":"2026-12-05T06:00:00.000Z","version":"36bb324bc1c9debc44c0ea50cc1411809fda44b640268815cb4c748fe986d339a"}}
```

Root TipTap có `type: "doc"`. Module hỗ trợ paragraph, heading cấp 1–3, list, blockquote, code block, hard break, horizontal rule, table, đậm, nghiêng, gạch chân, gạch ngang, inline code và link. Link cho phép HTTP(S), `mailto:`, `tel:`, đường dẫn gốc và fragment. Link có `target: "_blank"` cần `rel` chứa `noopener`. Nội dung tối đa 32 cấp bên dưới root và 20.000 node. Backend lưu text cùng JSONB trong một lần ghi, giữ dấu tiếng Việt và khoảng trắng trong node text, phân cách khối bằng newline và ô bảng bằng tab.

## Tìm kiếm và tổng quan

`GET /search?q=keyword&page=1&limit=25` tìm chuỗi nguyên văn trong tên thư mục, tiêu đề và văn bản tài liệu không phân biệt hoa thường. Tên và tiêu đề có thứ hạng cao hơn nội dung. `preview` tối đa 180 ký tự. `folderId` là vị trí cha của kết quả. `q` được trim, bắt buộc và tối đa 200 ký tự.

```json
{"success":true,"data":{"items":[{"id":"ee350f75-a300-4ab2-9525-cb7f69bc724d","type":"document","title":"Luồng đăng nhập JWT","folderId":"6bd249ba-03e8-4a46-905f-5787babca2a3","preview":"Client gửi thông tin đăng nhập."}],"total":1,"page":1,"limit":25}}
```

`GET /overview` trả `folderCount`, `documentCount`, `favoriteCount`, `rootFolders`, `recentlyUpdated` và `recentlyViewed`. Mỗi danh sách giới hạn 10 mục, dùng cùng cấu trúc thư mục hoặc tài liệu tóm tắt như trên. Ví dụ khi tài khoản chưa tạo nội dung

```json
{"success":true,"data":{"folderCount":0,"documentCount":0,"favoriteCount":0,"rootFolders":[],"recentlyUpdated":[],"recentlyViewed":[]}}
```

## Audit PostgreSQL và Prisma

Neon `public` có `users`, `auth_sessions`, `bookmarks`, `knowledge_folders`, `knowledge_documents`. Repo quản lý SQL cho phiên trong `prisma/sql/` và chưa có `prisma/migrations/`. Neon chưa có `_prisma_migrations`. So sánh chỉ đọc trước khi cập nhật Prisma ghi nhận hai bảng Knowledge, các index và khóa ngoại liên quan. Mapping `User`, `AuthSession` và `Bookmark` khớp Neon trong phép so sánh Prisma.

| Bảng | Cột và mặc định đã xác minh |
| --- | --- |
| `knowledge_folders` | `id` UUID mặc định `gen_random_uuid()`, `user_id` UUID bắt buộc, `parent_id` UUID nullable, `name` varchar(150) bắt buộc, `description` text nullable, `color` varchar(20) **nullable** mặc định `#6366F1`, `sort_order` integer mặc định `0`, `created_at` và `updated_at` timestamptz(6) mặc định `now()` |
| `knowledge_documents` | `id` UUID mặc định `gen_random_uuid()`, `user_id` UUID bắt buộc, `folder_id` UUID nullable, `title` varchar(255) bắt buộc, `content` JSONB mặc định doc chứa một paragraph, `content_text` text mặc định chuỗi rỗng, `is_favorite` boolean mặc định `false`, `sort_order` integer mặc định `0`, `last_viewed_at` timestamptz(6) nullable, `created_at` và `updated_at` timestamptz(6) mặc định `now()` |

Hai khóa ngoại `user_id` có `ON DELETE CASCADE`. `(parent_id, user_id)` và `(folder_id, user_id)` tham chiếu cặp duy nhất `(id, user_id)` của thư mục và có `ON DELETE RESTRICT`. Check constraint yêu cầu tên và tiêu đề sau trim có nội dung, thư mục không tự tham chiếu và `content` là JSON object.

Các index Knowledge hiện có gồm hai PK, unique `(id, user_id)` của thư mục, `idx_kf_user_parent`, `idx_kf_sort_order`, `idx_kd_user_folder`, `idx_kd_sort_order`, `idx_kd_updated`, `idx_kd_favorite` có điều kiện `is_favorite = true`, và `idx_kd_recent_view` dùng `last_viewed_at DESC NULLS LAST`. Mapping Prisma đồng bộ các chỉ mục thông thường. `prisma migrate diff` sau cập nhật vẫn hiện `idx_kd_recent_view` do thứ tự NULL đặc thù được giữ ở PostgreSQL. Check constraints, partial index và hai trigger tiếp tục do PostgreSQL quản lý.

Nếu sau này áp dụng Prisma Migrate, tạo bản baseline gồm schema thực tế của cả năm bảng, check constraints, index đặc thù và trigger. Chạy thử baseline trên database trắng riêng, đối chiếu catalog với Neon, rồi chỉ đánh dấu baseline đã áp dụng trên branch đã được duyệt bằng `migrate resolve --applied`. Phase 1 dùng SQL quản lý trigger và generate client từ mapping Prisma.

### Thời điểm chỉnh sửa tài liệu

Tài liệu mới nhận `updatedAt` từ mặc định PostgreSQL. Sau đó, `trg_knowledge_documents_updated` chỉ tiến mốc này khi `title` hoặc giá trị JSONB của `content` thực sự thay đổi. Gửi lại nội dung tương đương, ghi nhận lượt xem, đổi yêu thích, di chuyển và sắp xếp đều giữ nguyên mốc chỉnh sửa. `recentlyViewed` dựa trên `lastViewedAt`, còn `recentlyUpdated` dựa trên `updatedAt`.

`KnowledgeDocument.updatedAt` dùng `@default(now())` cho lần tạo và trigger PostgreSQL cho lần sửa. Prisma và service không tự ghi trường này. Hàm dành riêng cho tài liệu dùng đồng hồ tại thời điểm sửa và đảm bảo mốc tăng ngay cả khi một transaction sửa cùng tài liệu nhiều lần. `version` autosave vẫn chỉ dựa trên tiêu đề và nội dung.

Script [20261205_knowledge_documents_updated_at.sql](prisma/sql/20261205_knowledge_documents_updated_at.sql) thay trigger tài liệu trong một transaction và có thể chạy lại bằng `npm run db:migrate:knowledge-updated-at` trên database đích đã xác nhận. Sau khi kiểm thử cục bộ, script đã được áp dụng lên Neon và hai trigger đã được xác minh qua catalog ở chế độ chỉ đọc. Script giữ nguyên trigger thư mục, các hàng hiện có và các mốc thời gian đã lưu. Các mốc đã bị trigger cũ ghi đè không thể khôi phục từ dữ liệu hiện tại.

## Hiệu năng và bảo mật

API lấy tài khoản từ JWT đã kiểm tra phiên và dùng `user_id` trong mọi query. Mutation dùng transaction với khóa hàng chủ sở hữu PostgreSQL để các instance Vercel dùng cùng quy tắc đồng thời. Tìm kiếm dùng query tham số hóa và `strpos` cho chuỗi nguyên văn. Cây nạp thư mục trong một truy vấn, danh sách và tổng quan dùng trường tóm tắt, giới hạn phân trang và các chỉ mục Neon có sẵn. Tìm chuỗi con cần quét văn bản trong phạm vi tài khoản, do đó nên đo tải thực tế trước khi bổ sung index chuyên biệt. Module dùng Prisma Client, cấu hình Neon, ValidationPipe và bộ lọc lỗi của backend hiện tại.

## Kiểm thử

Chạy `npm run build` và `npm run test:knowledge` trong `backend`. Test tích hợp chỉ chạy khi `KNOWLEDGE_TEST_DATABASE_URL` trỏ tới PostgreSQL kiểm thử đã có schema ứng dụng, fixture `test/fixtures/knowledge.sql` và đã áp dụng SQL cập nhật trigger. Các bộ kiểm thử hiện tại cũng phải dùng URL kiểm thử khi tạo hoặc xóa tài khoản mẫu. PostgreSQL kiểm thử cần collation `und-x-icu` để khớp phép tìm kiếm tiếng Việt trên Neon.

Lần kiểm thử cuối Phase 1 chạy cả năm file `*.test.cjs` trên PostgreSQL nhúng riêng với dữ liệu giả. Kết quả **17 PASS, 0 FAIL, 0 SKIP** gồm 14 bài hiện có và 3 bài bổ sung về thay đổi tiêu đề hoặc nội dung, thao tác metadata, thứ tự tổng quan và autosave đồng thời. Script trigger chạy lại hai lần trên database kiểm thử, giữ nguyên bản ghi có sẵn và timestamp của bản ghi đó. Build NestJS, TypeScript, `prisma validate` và `git diff --check` đều qua. Repo backend chưa có lệnh lint riêng.
