# HaHome Personal Planner

Mọi endpoint dưới đây có tiền tố `/api/planner` và dùng `Authorization: Bearer <access_token>` của HaHome. NestJS trả `{ "success": true, "data": ... }` khi thành công. POST tạo tài nguyên trả 201. Các thao tác còn lại trả 200. Lỗi trả `{ "success": false, "error": { "message": "...", "details": ["..."] } }`, trong đó `details` có thể vắng mặt. UUID của tài nguyên không tồn tại hoặc thuộc tài khoản khác trả 404. Trùng tên danh mục, trùng nhắc nhở, lịch lặp đã có hoặc trạng thái không cho phép trả 409. Dữ liệu sai trả 400, JWT thiếu hoặc sai trả 401, JSON trên 64 KiB trả 413.

Ngày lịch dùng chuỗi `YYYY-MM-DD`. Thứ Hai là 1 và Chủ nhật là 7. `startTime` và `endTime` là giờ địa phương trong `plannedDate`, dạng `HH:mm[:ss[.ffffff]]` khi gửi và `HH:mm:ss[.ffffff]` khi nhận. Các thời điểm như `dueAt` và `remindAt` nhận ISO 8601 có `Z` hoặc offset rõ ràng và trả UTC. Múi giờ mặc định là `Asia/Ho_Chi_Minh`. Frontend có thể truyền `timezone` IANA khi lấy hôm nay hoặc thêm nhanh.

## Công việc và widget

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/tasks` | Query `page`, `limit`, `q`, `status`, `priority`, `categoryId`, `overdue=true/false`, hoặc cặp `from` và `to` | `{ items: Task[], page, limit, hasMore }` |
| POST `/tasks` | `title` bắt buộc. Tùy chọn `description`, `categoryId`, `plannedDate`, `startTime`, `endTime`, `dueAt`, `priority`, `status`. Query `timezone` tùy chọn | `Task` |
| GET `/tasks/:id` | UUID | `Task` |
| PATCH `/tasks/:id` | Các trường của POST ở dạng tùy chọn | `Task` |
| PATCH `/tasks/:id/status` | `{ status }` | `Task` |
| PATCH `/tasks/:id/move` | `{ plannedDate }` | `Task` |
| POST `/tasks/:id/duplicate` | `{ plannedDate? }` | `Task` mới |
| PATCH `/tasks/reorder` | `{ plannedDate, ids }` | `{ ids }` |
| DELETE `/tasks/:id` | UUID | `{ id }` |

`title` được trim, dài 1–255 ký tự. Mô tả tối đa 10.000 ký tự. Gửi `null` để xóa mô tả, danh mục, giờ bắt đầu, giờ kết thúc hoặc deadline. Giờ kết thúc phải bằng hoặc sau giờ bắt đầu. `plannedDate` mặc định là hôm nay theo múi giờ đã chọn. Bản sao giữ deadline gốc và giờ địa phương, sao chép checklist ở trạng thái chưa hoàn thành và có trạng thái TODO. Giới hạn phân trang mặc định 50, tối đa 100 mục, trang 1–1000. Truy vấn có khoảng ngày tối đa 366 ngày tính cả hai đầu. Tìm kiếm không phân biệt hoa thường trong tiêu đề và mô tả, kể cả từ khóa có ký tự `%` hoặc `_`.

Trạng thái hợp lệ là `TODO`, `IN_PROGRESS`, `DONE`, `CANCELLED`. Ưu tiên hợp lệ là `LOW`, `MEDIUM`, `HIGH`, `URGENT`. Mặc định dùng TODO và MEDIUM. Khi vào DONE, API ghi `completedAt` một lần. Khi rời DONE, API xóa thời điểm này. Cờ `overdue` đúng khi deadline đã qua và trạng thái là TODO hoặc IN_PROGRESS. Reorder nhận 1–200 UUID duy nhất thuộc cùng ngày, tài khoản hoặc checklist theo route. Các mục được chọn hoán đổi vị trí trong nhóm và các mục khác giữ vị trí tương đối. Thứ tự ổn định theo `sortOrder`, thời điểm tạo và UUID.

Request POST `/tasks`

```json
{
  "title": "Đọc 20 trang",
  "plannedDate": "2026-12-06",
  "startTime": "08:00",
  "endTime": "08:30",
  "dueAt": "2026-12-06T09:00:00+07:00",
  "priority": "HIGH"
}
```

Ví dụ `Task` trong response

```json
{
  "success": true,
  "data": {
    "id": "9dfb5033-990c-4eea-b807-994d34207ba3",
    "title": "Đọc 20 trang",
    "description": null,
    "plannedDate": "2026-12-06",
    "startTime": "08:00:00",
    "endTime": "08:30:00",
    "dueAt": "2026-12-06T02:00:00.000Z",
    "status": "TODO",
    "priority": "HIGH",
    "overdue": false,
    "sortOrder": 0,
    "categoryId": null,
    "category": null,
    "completedAt": null,
    "recurrenceId": null,
    "occurrenceDate": null,
    "createdAt": "2026-12-06T00:55:00.000Z",
    "updatedAt": "2026-12-06T00:55:00.000Z",
    "checklist": { "total": 0, "done": 0, "completionRate": null }
  }
}
```

Widget dùng GET `/today` để lấy `tasks` và `progress`. Thêm nhanh bằng POST `/tasks` với `{"title":"Mua sữa"}`. Tick và bỏ tick dùng PATCH `/tasks/:id/status` với `{"status":"DONE"}` hoặc `{"status":"TODO"}`. Sau khi cập nhật, gọi lại GET `/today` để lấy tiến độ chính thức. Widget và Planner dùng cùng bản ghi và UUID.

Widget hiện lưu `{ id, text, done }` theo khóa `hahome-todos-<userId>`. Khi làm Frontend, nên đọc giá trị đã lưu thực tế, cho người dùng xem trước các mục cần nhập và giữ nguyên bản sao LocalStorage. Bỏ qua các mục mặc định trùng cặp ID và nội dung trong `DEFAULT_TODOS` trừ khi người dùng chủ động chọn. Một API nhập theo lô trong tương lai có thể tạo UUID xác định từ namespace của HaHome, UUID tài khoản lấy từ JWT và ID nguồn ổn định. Dùng transaction và `ON CONFLICT (id) DO NOTHING`, trả ánh xạ ID cũ sang UUID Planner sau khi kiểm tra chủ sở hữu. Cơ chế đó cho phép gửi lại cả lô khi mạng ngắt mà vẫn giữ trạng thái người dùng đã chỉnh trong Planner. Biểu mẫu POST tạo công việc hiện tại dùng UUID mới cho mỗi lần tạo.

## Chế độ xem và thống kê

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/today` | Query `timezone` tùy chọn | `Day` |
| GET `/day` | Query `date` bắt buộc | `Day` |
| GET `/week` | Query `date` là bất kỳ ngày nào trong tuần | `{ from, to, days: WeekDay[], progress }` |
| GET `/month` | Query `year`, `month` (1–12), `includeAdjacent=true/false` | `{ year, month, from, to, days: MonthDay[], progress }` |
| PUT `/daily-plans/:date` | Ít nhất một trường trong `mainFocus`, `dailyNote`, `reflection` | `{ id, date, mainFocus, dailyNote, reflection, createdAt, updatedAt }` |
| GET `/statistics` | Query `from`, `to`, tối đa 366 ngày | `{ from, to, progress, byCategory: [{ categoryId, progress }] }` |

`Day` gồm `date`, `weekday`, `mainFocus`, `dailyNote`, `reflection`, `tasks` và `progress`. `WeekDay` bỏ ghi chú và tổng kết, giữ dữ liệu công việc đầy đủ. Tuần trả đủ thứ Hai đến Chủ nhật kể cả tuần giao tháng hoặc giao năm. `MonthDay` thêm `inMonth` và dùng công việc rút gọn gồm ID, tiêu đề, ngày, giờ, hạn, trạng thái, ưu tiên, cờ quá hạn, thứ tự và danh mục. `includeAdjacent=true` đệm đến đầu và cuối tuần. Tiến độ tháng chỉ tính ngày trong tháng. Truy vấn tuần có ngày biên nằm ngoài phạm vi năm 0001–9999 sẽ trả 400.

PUT chỉ cập nhật trường được gửi. Gửi `null` để xóa từng trường. `mainFocus` tối đa 255 ký tự. `dailyNote` và `reflection` tối đa 10.000 ký tự mỗi trường. `categoryId: null` trong thống kê biểu thị công việc chưa phân loại.

Request PUT `/daily-plans/2026-12-06`

```json
{ "mainFocus": "Đọc sách", "dailyNote": "Đọc trước cuộc họp", "reflection": null }
```

Response GET `/day?date=2026-12-06` cho ngày mới có kế hoạch

```json
{
  "success": true,
  "data": {
    "date": "2026-12-06",
    "weekday": 7,
    "mainFocus": "Đọc sách",
    "dailyNote": "Đọc trước cuộc họp",
    "reflection": null,
    "tasks": [],
    "progress": { "total": 0, "done": 0, "incomplete": 0, "inProgress": 0, "overdue": 0, "cancelled": 0, "completionRate": null }
  }
}
```

Response GET `/statistics?from=2026-12-01&to=2026-12-31`

```json
{
  "success": true,
  "data": {
    "from": "2026-12-01",
    "to": "2026-12-31",
    "progress": { "total": 2, "done": 1, "incomplete": 1, "inProgress": 0, "overdue": 1, "cancelled": 0, "completionRate": 50 },
    "byCategory": [{
      "categoryId": null,
      "progress": { "total": 2, "done": 1, "incomplete": 1, "inProgress": 0, "overdue": 1, "cancelled": 0, "completionRate": 50 }
    }]
  }
}
```

`progress.total` loại CANCELLED. `incomplete` bằng `total - done` và gồm TODO, IN_PROGRESS. `overdue` có thể giao với `inProgress`. `completionRate` bằng `done / total × 100`, làm tròn đến hai chữ số thập phân, trả `null` nếu `total = 0`. Tuần, tháng và thống kê tính từ tổng công việc hợp lệ. Checklist có bộ đếm riêng.

## Danh mục

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/categories` | — | `Category[]` |
| POST `/categories` | `{ name, color?, icon? }` | `Category` |
| GET `/categories/:id` | UUID | `Category` |
| PATCH `/categories/:id` | `{ name?, color?, icon? }` | `Category` |
| PATCH `/categories/reorder` | `{ ids }` | `{ ids }` |
| GET `/categories/statistics` | — | `[{ categoryId, progress }]`, gồm danh mục rỗng |
| DELETE `/categories/:id` | UUID | `{ id }`, các công việc chuyển về chưa phân loại |

Tên trim và so trùng không phân biệt hoa thường trong cùng tài khoản. Tên dài 1–100 ký tự. Màu hex sáu chữ số, mặc định `#2563eb`. Icon dùng chữ thường, số, dấu gạch dưới hoặc gạch ngang, mở đầu bằng chữ cái, tối đa 50 ký tự. Mặc định `folder`. Gửi `null` để bỏ icon.

Request POST `/categories` và response ví dụ

```json
{ "name": "Đọc sách", "color": "#2563eb", "icon": "book-open" }
```

```json
{
  "success": true,
  "data": {
    "id": "ec68c2f6-5079-406c-8c25-5c5f09cb4277",
    "name": "Đọc sách",
    "color": "#2563eb",
    "icon": "book-open",
    "sortOrder": 0,
    "createdAt": "2026-12-06T00:55:00.000Z",
    "updatedAt": "2026-12-06T00:55:00.000Z"
  }
}
```

## Checklist

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/tasks/:taskId/subtasks` | UUID công việc cha | `{ items: Subtask[], progress: { total, done, completionRate } }` |
| POST `/tasks/:taskId/subtasks` | `{ title }` | `Subtask` |
| PATCH `/tasks/:taskId/subtasks/reorder` | `{ ids }` | `{ ids }` |
| PATCH `/subtasks/:id` | `{ title?, isCompleted? }` | `Subtask` |
| DELETE `/subtasks/:id` | UUID | `{ id }` |

`Subtask` gồm `id`, `taskId`, `title`, `isCompleted`, `sortOrder`, `completedAt`, `createdAt`, `updatedAt`. Tiêu đề trim, dài 1–255 ký tự. Tick checklist chỉ đổi trạng thái mục đã chọn. Trạng thái công việc cha do người dùng cập nhật độc lập.

Request PATCH `/subtasks/:id` và response ví dụ

```json
{ "isCompleted": true }
```

```json
{
  "success": true,
  "data": {
    "id": "dbbd1fbc-b04b-4b99-abf9-9669427f316e",
    "taskId": "9dfb5033-990c-4eea-b807-994d34207ba3",
    "title": "Chọn chương",
    "isCompleted": true,
    "sortOrder": 0,
    "completedAt": "2026-12-06T01:00:00.000Z",
    "createdAt": "2026-12-06T00:59:00.000Z",
    "updatedAt": "2026-12-06T01:00:00.000Z"
  }
}
```

## Lịch lặp

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/recurrences` | Query `page`, `limit` | `{ items: Recurrence[], page, limit, hasMore }` |
| POST `/recurrences` | `{ taskId, frequency, repeatInterval?, daysOfWeek?, endDate?, timezone? }` | `Recurrence` |
| GET `/recurrences/:id` | UUID | `Recurrence` |
| PATCH `/recurrences/:id` | `{ frequency?, repeatInterval?, daysOfWeek?, endDate?, timezone?, isActive? }` | `Recurrence` |
| DELETE `/recurrences/:id` | UUID | `{ id }`, giữ các công việc đã sinh |

`frequency` nhận `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`. `repeatInterval` mặc định 1, tối đa 365. `daysOfWeek` chỉ dùng cho WEEKLY, nhận danh sách số 1–7 duy nhất hoặc `null` để dùng thứ của ngày gốc. `endDate` tính bao gồm chính ngày kết thúc. Gửi `null` để bỏ giới hạn ngày. Tạm dừng với `isActive: false`, tiếp tục với `true`.

Request POST `/recurrences` và response ví dụ với ngày gốc là Chủ nhật

```json
{
  "taskId": "9dfb5033-990c-4eea-b807-994d34207ba3",
  "frequency": "WEEKLY",
  "repeatInterval": 1,
  "daysOfWeek": [1, 3, 5],
  "endDate": "2026-12-31"
}
```

```json
{
  "success": true,
  "data": {
    "id": "0be58590-a2f8-4700-b718-309fd17d3a86",
    "taskId": "9dfb5033-990c-4eea-b807-994d34207ba3",
    "frequency": "WEEKLY",
    "repeatInterval": 1,
    "daysOfWeek": [1, 3, 5],
    "endDate": "2026-12-31",
    "timezone": "Asia/Ho_Chi_Minh",
    "isActive": true,
    "anchorDate": "2026-12-06",
    "nextRunAt": "2026-12-06T17:00:00.000Z",
    "createdAt": "2026-12-06T00:55:00.000Z",
    "updatedAt": "2026-12-06T00:55:00.000Z"
  }
}
```

Công việc mẫu đại diện cho ngày bắt đầu. Công việc sinh từ lịch bắt đầu sau ngày đó. Lặp theo tuần tính khoảng cách theo tuần bắt đầu vào thứ Hai. Ngày 29, 30 hoặc 31 được đưa về ngày cuối tháng nếu tháng đích ngắn hơn, bao gồm 29/02 khi lặp theo năm. Tháng hoặc năm tiếp theo tiếp tục dùng ngày gốc. Mỗi occurrence có trạng thái và checklist riêng. Deadline được dịch theo chênh lệch ngày từ ngày hiện tại của mẫu đến ngày sinh trong múi giờ quy tắc. Nhắc nhở thuộc từng công việc. Đổi ngày thực hiện của mẫu giữ nguyên mốc lặp.

Tạm dừng giữ con trỏ. Tiếp tục sẽ bù ngày bỏ lỡ. Khi thay đổi quy tắc, lịch mới tính từ hôm nay theo múi giờ đã chọn. Khóa duy nhất giữ các lần đã sinh, kể cả các công việc đã hoàn thành. Nếu người dùng đã xóa một occurrence và sửa quy tắc khi ngày đó vẫn thuộc lịch mới, lần đó có thể được sinh lại. `nextRunAt: null` biểu thị đã hết lượt hoặc quy tắc không còn ngày phù hợp. Xóa lịch lặp, hoặc xóa công việc mẫu, giữ các công việc đã sinh và gỡ liên kết `recurrenceId`.

## Nhắc nhở IN_APP

| Method và route | Request | `data` |
| --- | --- | --- |
| GET `/reminders` | Query `taskId`, `status`, `sentAfter`, `page`, `limit` | `{ items: (Reminder & { taskTitle })[], page, limit, hasMore }` |
| POST `/reminders` | `{ taskId, remindAt, channel? }` | `Reminder` |
| PATCH `/reminders/:id` | `{ remindAt }` | `Reminder` |
| DELETE `/reminders/:id` | UUID | `Reminder` đã chuyển CANCELLED |

`remindAt` phải ở tương lai khi tạo hoặc đổi giờ. Kênh mặc định và duy nhất nhận tạo là IN_APP. Hộp thông báo đọc các bản ghi đã phát hành bằng `?sentAfter=<ISO-8601>`. Điều kiện thời gian bao gồm chính mốc đã gửi, vì nhiều nhắc nhở có thể dùng cùng `sentAt`. Frontend có thể đọc chồng mốc và khử trùng theo `id`. `sentAfter` chỉ trả IN_APP đã SENT của công việc đang mở. Dùng `status=SENT` mà không truyền `sentAfter` để đọc lịch sử. Hệ thống lưu thời điểm thông báo xuất hiện trong hộp thông báo. Frontend quản lý việc hiển thị và xác nhận đã đọc nếu cần. Việc hoàn thành hoặc hủy công việc hủy các nhắc nhở đang PENDING. Mở lại công việc cần đặt nhắc nhở mới hoặc đổi giờ cho bản ghi đã hủy. Nhắc nhở đã SENT giữ nguyên lịch sử.

Request POST `/reminders` và response ví dụ

```json
{ "taskId": "9dfb5033-990c-4eea-b807-994d34207ba3", "remindAt": "2026-12-06T08:00:00+07:00", "channel": "IN_APP" }
```

```json
{
  "success": true,
  "data": {
    "id": "a8b74ae5-8838-4270-ad9a-0b627191ff2f",
    "taskId": "9dfb5033-990c-4eea-b807-994d34207ba3",
    "remindAt": "2026-12-06T01:00:00.000Z",
    "channel": "IN_APP",
    "status": "PENDING",
    "sentAt": null,
    "createdAt": "2026-12-06T00:55:00.000Z",
    "updatedAt": "2026-12-06T00:55:00.000Z"
  }
}
```
