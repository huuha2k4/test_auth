# Báo cáo triển khai Personal Planner

## Kiến trúc và audit

HaHome dùng NestJS 11, Prisma 7 với PrismaPg và PostgreSQL Neon. Trước khi có Planner, AppModule gắn Auth, Bookmark, Knowledge và AI. Profile và Storage được các module hiện có sử dụng. Controller dùng DTO class-validator qua ValidationPipe toàn cục. JwtGuard kiểm tra chữ ký, hạn và phiên đăng nhập đang hoạt động, rồi cung cấp `req.user.id`. ApiResponseInterceptor và ApiExceptionFilter chuẩn hóa response. HaHome dùng các tệp SQL áp dụng thủ công cho migration và không có scheduler ứng dụng hoặc hộp thông báo dùng chung.

Sau triển khai, AppModule gắn thêm PlannerModule. PlannerController gọi các service theo nghiệp vụ. Repository dùng truy vấn tham số hóa trên PrismaService và pool hiện có, tối đa bốn kết nối trên mỗi tiến trình. Tầng Planner dùng SQL để giữ chính xác ngữ nghĩa của DATE, TIME, partial index, khóa dòng và các ràng buộc PostgreSQL đã có. Giữ nguyên Prisma schema trong repo. API có parser JSON riêng 64 KiB và dùng cấu hình CORS hiện tại với phương thức PUT bổ sung.

Audit trực tiếp trên Neon trong giao dịch chỉ đọc ngày 06/12/2026 xác nhận PostgreSQL 18.7, `TimeZone=GMT` và `DateStyle=ISO, MDY`. Bảng `users` có PK UUID, mặc định `gen_random_uuid()`. Cả sáu bảng Planner có PK UUID với cùng mặc định, `created_at` và `updated_at` kiểu TIMESTAMPTZ, mặc định `now()`. Mỗi bảng có trigger BEFORE UPDATE `trg_planner_updated_at` gọi `planner_set_updated_at()`. Các bảng Planner đang rỗng lúc audit.

| Bảng | Cột nghiệp vụ và mặc định | Khóa, kiểm tra và index |
| --- | --- | --- |
| `planner_categories` | `user_id` UUID, `name` VARCHAR(100), `color` VARCHAR(20) mặc định `#2563eb`, `icon` VARCHAR(50) nullable mặc định `folder`, `sort_order` INT mặc định 0 | FK user CASCADE, unique `(id,user_id)` và `(user_id,name)` |
| `planner_daily_plans` | `user_id` UUID, `plan_date` DATE, `main_focus`, `daily_note`, `reflection` TEXT nullable | FK user CASCADE, unique `(user_id,plan_date)` |
| `planner_tasks` | `user_id`, `category_id`, `recurrence_id` UUID, `title` VARCHAR(255), `description` TEXT, `planned_date` và `occurrence_date` DATE, `start_time` và `end_time` TIME, `due_at` và `completed_at` TIMESTAMPTZ, `status` và `priority` VARCHAR(20) mặc định TODO và MEDIUM, `sort_order` INT mặc định 0. Liên kết danh mục, lịch lặp, ngày occurrence, mô tả, giờ, deadline và thời điểm hoàn thành có thể rỗng. | FK user CASCADE, FK danh mục kép `(category_id,user_id)` SET NULL cho riêng `category_id`, FK lịch lặp SET NULL. CHECK enum trạng thái/ưu tiên, khoảng giờ, và DONE tương ứng với `completed_at`. Index theo user/ngày, user/trạng thái/ngày, user/deadline có điều kiện và category. Unique index có điều kiện `uq_planner_task_occurrence` trên `(recurrence_id,occurrence_date)`. |
| `planner_subtasks` | `task_id` UUID, `title` VARCHAR(255), `is_completed` BOOL mặc định false, `sort_order` INT mặc định 0, `completed_at` TIMESTAMPTZ nullable | FK task CASCADE, index `(task_id,sort_order)` |
| `planner_reminders` | `task_id` UUID, `remind_at` và `sent_at` TIMESTAMPTZ, `sent_at` nullable. `channel` và `status` VARCHAR(20) mặc định IN_APP và PENDING | FK task CASCADE, CHECK các kênh IN_APP/EMAIL/PUSH và trạng thái PENDING/SENT/FAILED/CANCELLED. Unique `(task_id,remind_at,channel)`, index theo task và partial index theo `remind_at` cho PENDING. |
| `planner_recurrences` | `task_id` UUID, `frequency` VARCHAR(20), `repeat_interval` INT mặc định 1, `days_of_week` SMALLINT[] nullable, `end_date` DATE nullable, `next_run_at` TIMESTAMPTZ nullable, `timezone` VARCHAR(100) mặc định `Asia/Ho_Chi_Minh`, `is_active` BOOL mặc định true | FK task CASCADE và unique theo mẫu, CHECK tần suất, chu kỳ dương, thứ 1–7. Partial index theo `next_run_at` cho lịch đang hoạt động. |

Schema đáp ứng các luồng API và scheduler nên không cần migration phát hành. Hai quy tắc được thực thi trong ứng dụng là tên danh mục chuẩn hóa không phân biệt hoa thường và ownership giữa công việc mẫu với occurrence. Database hiện chỉ có unique tên theo chuỗi gốc và FK lịch lặp theo UUID. Công cụ ghi trực tiếp sau này cần giữ các quy tắc này hoặc bổ sung ràng buộc qua migration được duyệt.

## Luồng xử lý chính

| Tệp | Luồng và SQL |
| --- | --- |
| `src/planner/planner.controller.ts`, `planner.dto.ts` | Lấy user UUID từ JWT, kiểm tra UUID param, ngày, enum, JSON và dữ liệu tối đa. DTO từ chối trường ngoài allowlist, kể cả `userId`, `completedAt` và `recurrenceId`. Route tĩnh reorder đứng trước route theo UUID. |
| `src/planner/tasks.service.ts`, `tasks.repository.ts` | `TasksService.create/update` kiểm tra giờ. Repository lọc bằng `user_id`, kiểm tra category cùng chủ và ghi trạng thái, thời điểm hoàn thành và nhắc nhở PENDING trong một transaction. `duplicate` sao chép công việc và checklist bằng CTE. `select` join dữ liệu danh mục và tổng hợp tiến độ checklist trong cùng truy vấn. |
| `src/planner/plans.service.ts`, `plans.repository.ts` | `view` đọc hai tập dữ liệu theo khoảng ngày là kế hoạch và công việc, rồi nhóm theo ngày. Ngày và tuần trả số checklist đã làm. Tháng lấy các trường lịch cần hiển thị. `upsert` dùng `ON CONFLICT (user_id,plan_date)` và chỉ đổi trường có trong request. `statistics` dùng `FILTER` và `GROUPING SETS` để lấy tổng và chi tiết danh mục trong một truy vấn. |
| `src/planner/checklists.service.ts`, `checklists.repository.ts` | `saveCategory` kiểm tra tên bằng `lower(btrim(name))` dưới khóa theo tài khoản. Xóa danh mục tận dụng FK đưa tác vụ về chưa phân loại. Checklist kiểm tra ownership qua công việc cha. `planner-db.ts` dùng một câu lệnh cho reorder và kiểm tra tất cả UUID trước khi có thay đổi. |
| `src/planner/recurrences.service.ts`, `recurrences.repository.ts`, `recurrence-calendar.ts` | Ngày neo lưu trên task mẫu. `nextOccurrence` tìm ngày theo chu kỳ, bao gồm tuần nhiều thứ và quy tắc dùng ngày cuối tháng. `generate` đọc lại con trỏ dưới khóa theo tài khoản, tạo occurrence TODO và sao chép checklist theo lô, rồi cập nhật con trỏ trong cùng transaction. Partial unique index cùng `ON CONFLICT DO NOTHING` bảo vệ lần chạy lại. |
| `src/planner/reminders.service.ts`, `reminders.repository.ts` | `publishDue` khóa công việc cha trước với `FOR NO KEY UPDATE OF t SKIP LOCKED`, cập nhật những reminder còn PENDING và đã đến hạn. IN_APP chuyển SENT trong cùng statement tạo mục có thể đọc từ hộp thông báo. Task đã đóng được CANCELLED, kênh ngoài từ bản ghi thủ công chuyển FAILED. |
| `src/planner/planner.scheduler.ts`, `planner-calendar.ts`, `planner.types.ts`, `planner-db.ts`, `planner.module.ts` | Lịch chạy, quy tắc ngày/tiến độ, kiểu dữ liệu, transaction theo owner, tham số SQL và đăng ký providers. Chuẩn hóa TIMESTAMPTZ về UTC khi SELECT vì PrismaPg có thể gán UTC trực tiếp cho giờ hiển thị theo phiên database. Các tham số thời điểm do server tạo được gửi với offset UTC rõ ràng. |

Tất cả các repository có điều kiện ownership trực tiếp hoặc qua công việc cha. Khóa `FOR NO KEY UPDATE` trên user tuần tự hóa các thao tác Planner ghi nhiều bản ghi cùng tài khoản, vẫn tương thích với khóa FK. Truy vấn lịch không đọc toàn bộ công việc của tài khoản. Việc phân trang task dùng `LIMIT + 1` để lấy `hasMore`. Lỗi database dùng filter chung và scheduler chỉ log tên nhóm xử lý thất bại.

## Vận hành scheduler

Trên tiến trình Node chạy dài hạn có `PLANNER_SCHEDULER_ENABLED=true`, scheduler chạy ngay khi khởi động và đặt lịch vòng kế tiếp sau 60 giây kể từ khi vòng hiện tại kết thúc. Mỗi vòng lấy tối đa 50 reminder và 10 lịch lặp, tối đa 10 occurrence cho mỗi lịch. Khi gặp lỗi giao dịch hoặc kết nối tạm thời được nhận diện, tác vụ thử lại một lần sau 250 ms. Nếu giao dịch thất bại, dữ liệu đến hạn hoặc con trỏ vẫn nằm trong PostgreSQL để xử lý ở vòng khác hay sau khi restart. Shutdown hủy timer và chờ vòng đang chạy qua lifecycle NestJS. Scheduler tự tắt trong Vercel.

IN_APP dùng chính bản ghi SENT làm mục trong hộp thông báo. Tính nguyên tử giữa phát hành và ghi trạng thái giúp tránh hiệu ứng gửi trùng khi có hai worker hoặc tiến trình khởi động lại. Các trạng thái FAILED của kênh ngoài cho biết hệ thống không thể công bố qua kênh đó. Trạng thái đã xem và giao diện thông báo thuộc lần tích hợp Frontend.

## File thay đổi

| Loại | Tệp |
| --- | --- |
| Mới | Các tệp source dưới `src/planner/` được liệt kê trong bảng luồng xử lý |
| Mới | `test/fixtures/planner.sql`, `test/planner-unit.test.cjs`, `test/planner.test.cjs` |
| Mới | `PLANNER_API.md`, `PLANNER_IMPLEMENTATION.md` |
| Sửa | `src/app.module.ts`, `src/configure-app.ts`, `package.json`, `.env.example` |

Danh sách endpoint, DTO, response JSON và hướng dẫn tích hợp widget có trong [tài liệu API](PLANNER_API.md). Các service `TasksService` và `PlansService` được export để adapter AI tương lai dùng chung với REST. `today/week/month/statistics` cung cấp dữ liệu đọc. `create/update` hỗ trợ tạo, sửa, hoàn thành và chuyển ngày. `upsert` cung cấp kế hoạch ngày. Một tool tạo kế hoạch tuần sau này có thể bổ sung thao tác theo lô ở service với transaction. Adapter AI sẽ cần áp dụng cùng kiểm tra DTO và truyền user UUID từ phiên xác thực.

## Xác minh

Build `npm run build` và typecheck `npm exec -- tsc --noEmit -p tsconfig.json` chạy thành công. Repo không khai báo lệnh lint hoặc cấu hình linter Backend. `git diff --check` dùng để kiểm tra lỗi khoảng trắng.

Unit test kiểm tra lịch, múi giờ, công thức tiến độ, tần suất lặp và retry. Integration test dùng hai tài khoản qua JWT thực và PostgreSQL 19 local. Bộ test kiểm tra CRUD, ràng buộc và quyền sở hữu liên tài nguyên, thống kê, đồng thời, khởi động lại, hai worker và nhắc nhở. Các bộ kiểm thử cũ của Auth, Bookmark, Knowledge, AI, Profile và Storage chạy trên PostgreSQL cô lập cùng mock HTTP hiện có. Các suite cũ có chữ Neon trong tên cũng chạy với URL local. Neon thật chỉ được truy vấn đọc metadata và số lượng.

Lần chạy cuối ghi nhận **72/72 test đạt**, gồm 12 kết quả Planner theo cách đếm subtest của Node và 60 kết quả hồi quy. Có 0 test lỗi hoặc bị bỏ qua.

Đo HTTP trên loopback với 620 công việc trong một tháng, 3 lần làm nóng và 25 mẫu tuần tự mỗi endpoint, có JWT và kiểm tra phiên như request thông thường.

| API | p50 | p95 |
| --- | ---: | ---: |
| Ngày | 15,20 ms | 18,15 ms |
| Tuần | 14,51 ms | 24,76 ms |
| Tháng | 15,62 ms | 22,07 ms |
| Thống kê | 14,75 ms | 16,68 ms |

`EXPLAIN ANALYZE` cho truy vấn kiểm tra điều kiện lọc theo user và khoảng ngày chọn Index Only Scan và báo 0,185 ms trong lần đo đó.

Để chạy lại, build Backend rồi dùng `npm run test:planner`. Trỏ `PLANNER_TEST_DATABASE_URL` đến database test riêng đã có `users`, `auth_sessions` và fixture Planner. Bật thêm `PLANNER_BENCHMARK=true` để đo API và chạy `EXPLAIN (ANALYZE, BUFFERS)` trên database test. Fixture trong `test/fixtures` dành cho kiểm thử.

## Phát hành sau phê duyệt

1. Xác nhận đúng branch Neon từ cấu hình hiện hành và kiểm tra sáu bảng có các ràng buộc đã audit.
2. Build Backend bằng Node 24 với lệnh `npm ci` và `npm run build` trong thư mục Backend. Giữ cấu hình Neon pooled, JWT và danh sách origin Frontend.
3. Khởi động Backend theo entrypoint hiện có. Kiểm tra health, xác thực và các route đọc Planner. Bật `PLANNER_SCHEDULER_ENABLED=true` trên VPS khi muốn bắt đầu phát hành nhắc nhở và sinh công việc.
4. Khi tích hợp Frontend, dùng `/api/planner/today` cho widget và ba API ngày–tuần–tháng cho giao diện Planner. Cập nhật lại view sau thao tác ghi. Chuyển dữ liệu trình duyệt qua luồng nhập được duyệt trong tài liệu API.

Phạm vi còn lại là kết nối Frontend, nhập LocalStorage, Gemini Function Calling và kênh email hoặc push. Môi trường serverless cần một tiến trình chạy dài hạn hoặc lịch kích hoạt riêng nếu sau này triển khai scheduler tại đó. Số liệu local giúp kiểm tra truy vấn và payload, còn độ trễ Neon/VPS cần đo ở môi trường đã được phép triển khai.
