# Vòng đời Run và `team next`

```mermaid
stateDiagram-v2
    [*] --> planning: team init
    planning --> gate1: gate open gate1
    gate1 --> building: PO duyệt (gate resolve gate1)
    gate1 --> planning: PO trả lại (không có tickets.planned)
    building --> reviewing: builder "implemented"
    reviewing --> fixing: reviewer "changes requested" (round + 1)
    fixing --> building: dispatch builder
    reviewing --> building: reviewer "pass", còn ticket
    reviewing --> gate2: reviewer "pass", ticket cuối
    gate2 --> closing: PO trả lời (gate resolve gate2)
    closing --> closed: team close
    closing --> building: dispatch lại (cần gate2 mới)
    building --> judgement: verdict khác
    reviewing --> judgement: verdict khác
    judgement --> building: Orchestrator gửi lại builder
    judgement --> reviewing: Orchestrator gửi lại reviewer
    judgement --> gate1: Orchestrator đổi phạm vi
    closed --> [*]
```

`fold` (`domain/state.ts`) tính stage từ event, `nextStep` (`domain/next.ts`) trả lệnh tiếp theo:

| Stage | Khi nào | `next:` |
|---|---|---|
| `planning` | chưa mở gate1, hoặc gate1 đã trả lời mà không có ticket | `team gate open gate1 --material <spec>` |
| `gate1` | gate1 đang mở | chờ PO, rồi `team gate resolve gate1 --answer "<answer>"` |
| `building` | Task của builder đang chạy | kết thúc lượt, chờ `team submit` |
| | có ticket sẵn sàng (mọi `blocked_by` đã `pass`) | `team dispatch builder --ticket <no>`, số nhỏ nhất trước |
| `reviewing` | Task của reviewer đang chạy | kết thúc lượt, chờ `team submit` |
| | builder báo `implemented` | `team dispatch reviewer --ticket <no>` |
| `fixing` | reviewer báo `changes requested` | `team dispatch builder --ticket <no>` |
| `judgement` | verdict khác (`partial`, `blocked`, `failed`, `inconclusive`), hoặc các ticket còn lại chặn nhau | Orchestrator quyết: gửi lại, đổi phạm vi hoặc hỏi PO |
| `gate2` | mọi ticket `pass` | `team gate open gate2 --material <delivery notes>`; đang mở thì chờ PO, rồi `team gate resolve gate2 --answer "<answer>"` |
| `closing` | gate2 đã trả lời | `team close` |
| `closed` | `run.closed` | `-` |

- Còn Task nào đang chạy thì chờ, kể cả khi một gate đang mở. Hết Task và không có gate1 đang mở thì theo thứ tự `judgement`, `fixing`, `reviewing`, rồi mới build ticket mới.
- `round` của ticket bắt đầu từ 1 và tăng khi có `changes requested`. Gửi lại sau `judgement` giữ nguyên round, tăng `attempt`.
- Report của một Task đã bị dispatch sau thay thế thì không đổi stage.
- Dispatch sau gate2 làm câu trả lời gate2 cũ hết hiệu lực.
- Mỗi lệnh ghi in ra `next: …`. `team status` cũng in ra dòng này.
- Bảng "Report → Command" trong `skills/orchestrator/SKILL.md` là phần cơ học và sẽ chuyển sang `team next`. Khi đó skill chỉ giữ các ca **judgement**, tức các ca cần con người phán đoán: gửi lại, đổi phạm vi, hoặc hỏi PO.

## Lệnh tối thiểu (theo tần suất trong retro)

| Lệnh | Event ghi | Ghi chú |
|---|---|---|
| `team init <feature> --objective` | `run.started` | tạo branch `feat/<feature>` từ `base` (dùng lại nếu đã có) và Orca Run; chạy lại không đổi gì. Không tạo worktree: worker nhận worktree riêng khi dispatch |
| `team status` / `team next` | (đọc) | |
| `team gate open <gate>` | `gate.opened` | không cần Task trước |
| `team gate resolve <gate>` | `gate.resolved` (gate1: thêm `tickets.planned`) | danh sách ticket PO đã duyệt, kèm `blocked_by` |
| `team dispatch <role> --ticket` | `task.dispatched` | role lấy từ config; `review`, `fix`, `rereview` là recipe trên lệnh này |
| `team submit` | `report.submitted` | worker gọi, kèm verdict |
| `team retry <role>` | `task.dispatched` | catalog khác, giữ Task |
| `team close` | `run.closed` | `deny` khi worker còn đang chạy |

Tracker sync và tạo PR không phải lệnh riêng mà là hook ([extensions.md](extensions.md)).
