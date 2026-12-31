# Vòng đời Run và `team next`

```mermaid
stateDiagram-v2
    [*] --> planning: team init
    planning --> gate1: gate open gate1
    gate1 --> building: PO duyệt (gate resolve gate1 --approve)
    gate1 --> planning: PO trả lại (gate resolve gate1 --reject)
    building --> reviewing: builder "implemented"
    reviewing --> fixing: một check "changes requested" (round + 1)
    fixing --> building: dispatch builder
    reviewing --> building: mọi check "pass", còn ticket
    reviewing --> integrating: mọi check "pass" nhưng chưa merge được
    integrating --> building: team integrate, hoặc dispatch builder khi conflict
    reviewing --> gate2: mọi check "pass", ticket cuối
    gate2 --> closing: PO duyệt (gate resolve gate2 --approve)
    gate2 --> judgement: PO trả lại (gate resolve gate2 --reject)
    closing --> closed: team close
    closing --> building: dispatch lại (cần gate2 mới)
    building --> judgement: verdict khác
    reviewing --> judgement: verdict khác
    judgement --> building: Orchestrator gửi lại builder
    judgement --> reviewing: Orchestrator gửi lại check
    judgement --> gate1: Orchestrator đổi phạm vi
    closed --> [*]
```

`fold` (`domain/state.ts`) tính stage từ event, `nextSteps` (`domain/next.ts`) trả mọi việc làm được ngay, mỗi việc một dòng (`team next`):

Khi Run còn nợ lệnh ghi tracker (`team tracker pending`), danh sách có thêm một dòng trỏ tới lệnh đó; dòng này không chặn việc khác và không đổi stage.

| Stage | Khi nào | `team next` |
|---|---|---|
| `planning` | chưa mở gate1 | `team gate open gate1 --material <spec>` |
| | PO trả lại gate1 | sửa spec, rồi `team gate open gate1 --material <spec>` |
| `gate1` | gate1 đang mở | chờ PO, rồi `team gate resolve gate1` với `--approve --ticket …` hoặc `--reject` |
| `building` | có ticket sẵn sàng (mọi `blocked_by` đã đạt, chưa có Task) | `team dispatch builder --ticket <no>`, mỗi ticket một dòng, số nhỏ trước |
| | không còn việc nào ngoài các Task đang chạy | `nothing to do; end the turn` |
| `reviewing` | report gần nhất của builder là `implemented`, chưa check nào báo | `team dispatch <check role đầu trong config> --ticket <no>` (mặc định `reviewer`; role trong YAML giữ đúng thứ tự, role mặc định không khai báo xếp sau) |
| `fixing` | một check báo `changes requested` | `team dispatch builder --ticket <no>` |
| `integrating` | có ticket đạt nhưng chưa vào branch của feature, và không còn gì khác | conflict: `team dispatch builder --ticket <no>`; còn lại: `team integrate --ticket <no>` (kèm việc phải làm trước nếu branch đang được checkout hoặc không tồn tại, hay Git không merge được) |
| `judgement` | một check hoặc builder báo verdict khác (`partial`, `blocked`, `failed`, `inconclusive`), hoặc các ticket còn lại chặn nhau | Orchestrator quyết: gửi lại, đổi phạm vi hoặc hỏi PO |
| | PO trả lại gate2 | Orchestrator quyết: dispatch builder sửa theo câu trả lời của PO, hoặc đổi phạm vi (mở lại gate1) |
| `gate2` | mọi ticket đạt và đã merge | `team gate open gate2 --material <delivery notes>`; đang mở thì chờ PO, rồi `team gate resolve gate2` với `--approve` hoặc `--reject` |
| `closing` | PO duyệt gate2 | `team close` |
| `closed` | `run.closed` | `nothing to do; end the turn` |

- Check role là mọi role có `reviews` trong config. Chỉ tính verdict mới nhất của mỗi check role kể từ report gần nhất của builder (report mới của builder làm mọi verdict cũ hết hiệu lực). Report của role không phải builder hay check (vd `support-engineer`) không che build. Theo thứ tự: có `changes requested` → `fixing`; có verdict khác `pass` → `judgement`; ít nhất một check và tất cả `pass` → ticket đạt.
- Ticket đạt thì lệnh vừa ghi merge commit đã pass (commit mà check pass đầu tiên kể từ build gần nhất nêu tên; `team submit` từ chối `pass` không có `--commit`) vào branch của feature, không checkout (`merge-tree`, `commit-tree`, `update-ref`), và ghi `ticket.integrated`. Conflict hoặc branch đang được checkout thì không ghi gì và `team next` liệt kê, bất kể stage nào sau gate1. Ticket bị chặn chỉ sẵn sàng khi các ticket chặn đã merge, và `team dispatch` từ chối mở worktree cho nó trước đó (`ticket-blocked`). Commit có thêm trong worktree sau khi pass không được merge: `team next` liệt kê để review lại hoặc bỏ. Branch của feature bị lùi mất commit đã merge thì `team next` liệt kê `team integrate`, và `team close` từ chối. Git không so được lịch sử hay không đọc được worktree của một ticket thì chỉ ticket đó bị giữ. `team close` không kiểm được một ticket đã đạt (không report nào nêu commit, hoặc Git đọc lỗi) thì từ chối (`ticket-not-integrated`). Conflict: spec của builder yêu cầu merge branch của feature vào branch của ticket, rồi review lại; reviewer đọc từ commit feature đã merge vào, nên không thấy việc của ticket khác. Run đã đóng không merge nữa.
- Nhiều ticket chạy song song, mỗi ticket tối đa một Task. Số lệnh dispatch được liệt kê không quá số chỗ trống: `flow.max_concurrent_agents` (mặc định 3) trừ số Task đang chạy, kể cả Task đã bị thay hoặc của ticket đã bị plan mới bỏ. Một worktree chỉ nhận một dispatch trong danh sách. Chỗ trống chia cho `ended`, `fixing`, `reviewing`, build trước, `judgement` lấy phần còn lại; hết chỗ thì mục `judgement` không kèm lệnh dispatch. Còn Task đang chạy thì mở gate và close chờ report; gate đang mở không bao giờ bị ẩn. Thứ tự: `judgement`, `fixing`, `reviewing`, rồi build ticket mới.
- Mỗi lệnh đọc Orca (`domain/reconcile.ts`), không ghi event nào. Task chưa có report mà Orca báo đã kết thúc (`docs/orca-contract.md` #11) thì không còn là đang chạy: `team next` liệt kê `<no> <role>: worker ended without team submit (<status>)` kèm lệnh đọc, và lệnh dispatch lại (`attempt` tăng) khi còn chỗ trống, thay cho mục thường của ticket đó. Câu hỏi và permission prompt đang chờ cũng là mục, đứng đầu danh sách.
- `round` của ticket bắt đầu từ 1 và tăng một lần cho mỗi vòng sửa, dù bao nhiêu check báo `changes requested`. Gửi lại sau `judgement` giữ nguyên round, tăng `attempt`.
- Sau khi PO trả lại gate2, spec của builder kèm câu trả lời của PO, cho tới khi có `tickets.planned` mới hoặc gate2 được duyệt.
- Report của một Task đã bị dispatch sau thay thế thì không đổi stage.
- Dispatch hoặc `tickets.planned` mới sau gate2 làm câu trả lời gate2 cũ hết hiệu lực.
- `tickets.planned` mới thay plan cũ; ticket có trong cả hai giữ nguyên tiến độ. Bỏ một ticket còn Task đang chạy thì có cảnh báo `plan-drops-ticket-in-flight`.
- Mỗi lệnh ghi và `team status` in ra cùng danh sách với `team next`; `--json` của `next`/`status` trả các item dạng dữ liệu.

## Lệnh tối thiểu (theo tần suất trong retro)

| Lệnh | Event ghi | Ghi chú |
|---|---|---|
| `team init <feature> --objective` | `run.started` | tạo branch `feat/<feature>` từ `base` mới nhất của origin, hoặc bản local khi nó đi trước (dùng lại nếu đã có) và Orca Run; chạy lại không đổi gì. Không tạo worktree: worker nhận worktree riêng khi dispatch |
| `team status` / `team next` | (đọc) | |
| `team gate open <gate>` | `gate.opened` | không cần Task trước |
| `team gate resolve <gate>` | `gate.resolved` (gate1 `--approve`: thêm `tickets.planned`) | ticket PO đã duyệt đến qua `--ticket <path>[:<blocked-by>,...]`; CLI chỉ đọc tên file, từ chối file không tồn tại |
| `team dispatch <role> --ticket` | `task.dispatched` | role lấy từ config; spec của worker do `domain/worker-spec.ts` sinh ra từ event; `--note` là quyết định của Orchestrator sau gate1, được ghi lại và thắng review. Mỗi ticket có một worktree: lần đầu tạo `<feature>-<NN>` từ branch của feature, các lần sau dùng lại; `deny` khi worktree của ticket còn Task đang chạy (`one-task-per-ticket`) hoặc đã đủ số Task (`max-concurrent-agents`) |
| `team submit` | `report.submitted` | worker gọi, kèm verdict; ghi event rồi gửi `worker_done` để đánh thức Orchestrator. Gửi lỗi thì exit 1, chạy lại cùng lệnh sẽ gửi lại mà không ghi thêm. Trả lời đúng Task của `--round` và `--attempt` trong spec, cả khi Task đó đã bị thay; mỗi Task nhận đúng một report |
| `team retry <role>` | `task.dispatched` | catalog khác, giữ Task |
| `team integrate --ticket` | `ticket.integrated` | chỉ cần khi `team next` liệt kê nó; flag và điều kiện từ chối: `team integrate --help` |
| `team close` | `run.closed` | kiểm mọi ticket đạt đã vào branch của feature, không bao giờ merge vào base. Điều kiện từ chối: `team close --help` |

Tạo PR không phải lệnh riêng mà là hook; lệnh ghi tracker do `team tracker` liệt kê cho Orchestrator ([extensions.md](extensions.md)).
