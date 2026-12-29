# Vòng đời Run và `team next`

```mermaid
stateDiagram-v2
    [*] --> planning: team init
    planning --> gate1: gate open gate1
    gate1 --> building: PO duyệt (gate resolve gate1)
    building --> reviewing: builder submit "implemented"
    reviewing --> building: reviewer "changes requested" (fix round)
    reviewing --> building: reviewer "pass", còn ticket
    reviewing --> gate2: reviewer "pass", ticket cuối
    gate2 --> closed: PO duyệt + team close
    reviewing --> judgement: partial / blocked / failed / inconclusive
    judgement --> building: Orchestrator quyết
    closed --> [*]
```

- `Stage` trong `domain/state.ts` được fold từ event. Bảng `byStage` trong `domain/next.ts` trả lệnh tiếp theo cho mỗi stage.
- Mỗi lệnh ghi in ra `next: …`. `team status` cũng in ra dòng này.
- Bảng "Report → Command" trong `skills/orchestrator/SKILL.md` là phần cơ học, nên chuyển vào `next.ts`. Skill chỉ giữ ô **judgement**, tức các ca cần con người phán đoán: gửi lại, đổi phạm vi, hoặc hỏi PO.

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
