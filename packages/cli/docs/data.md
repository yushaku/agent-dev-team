# Dữ liệu

![Thiết kế DB: một bảng event, data theo type](db/event-db.svg)

Bản tương tác: [db/event-db.html](db/event-db.html).

SQLite chỉ có **một bảng thật: `event`**. Mỗi bước của chu trình (giao task, nhận kết quả, PO duyệt) là một hàng. Các loại hàng khác nhau ở cột `type` và ở các trường JSON trong `data`.

Một Run thật trông như sau (`team log` in đúng các hàng này):

| seq | type | actor | idem_key | data |
|---|---|---|---|---|
| 1 | `run.started` | orchestrator | `run:csv-export` | `{"objective":"Xuất CSV","branch":"feat/csv-export",…}` |
| 2 | `gate.opened` | orchestrator | | `{"gate":"gate1","material":"spec.md"}` |
| 3 | `gate.resolved` | po | | `{"gate":"gate1","answer":"duyệt","approved":true}` |
| 4 | `tickets.planned` | orchestrator | `tickets:csv-export:2` | `{"tickets":[{"no":1,"slug":"api","path":"01-api.md","blocked_by":[]},{"no":2,"slug":"ui","path":"02-ui.md","blocked_by":[1]}]}` |
| 5 | `task.dispatched` | orchestrator | `task:csv-export:01:builder:1:1` | `{"ticket":"01","role":"builder","round":1,"orca_task_id":"task_ab12",…}` |
| 6 | `report.submitted` | worker | `report:task_ab12` | `{"ticket":"01","role":"builder","round":1,"verdict":"implemented","commit":"8128c41…","report_path":"/w/csv-export/.team/csv-export/reports/01-builder-r1.md",…}` |
| 7 | `task.dispatched` | orchestrator | `task:csv-export:01:reviewer:1:1` | `{"ticket":"01","role":"reviewer","round":1,"orca_task_id":"task_cd34",…}` |
| 8 | `report.submitted` | worker | `report:task_cd34` | `{"ticket":"01","role":"reviewer","round":1,"verdict":"pass","report_path":"/w/csv-export/.team/csv-export/reports/01-reviewer-r1.md",…}` |

Hàng 8 cho ticket 01 `pass`, nên `team next` gợi ý dispatch builder cho ticket 02 (ticket này chỉ bị chặn bởi 01).

## Vì sao SQLite mà không phải document DB

Dữ liệu có hình dạng document: mỗi event là một JSON, mỗi type có trường riêng. SQLite với một bảng và cột `data` JSON chính là một document store nhúng, và có thêm những thứ CLI cần:

| Lựa chọn | Ghi đồng thời nhiều process | Dependency | Kết luận |
|---|---|---|---|
| MongoDB, CouchDB | Có | Phải chạy server | Quá nặng cho CLI chạy local |
| lowdb, NeDB, LokiJS | Không, ghi đè cả file | npm package | Lặp lại lỗi ghi đè của `run.json` |
| File JSONL | Phải tự viết lock | Không | Dễ đọc, nhưng phải tự viết lock và tự kiểm tra trùng |
| **SQLite + `data` JSON** | Có (transaction, WAL) | Không (`node:sqlite`) | ✅ |

- **Đọc bằng mắt:** `team log` (một dòng mỗi event) hoặc `team log --json`.
- **Lọc nhanh theo một trường JSON:** tạo index trên biểu thức, ví dụ `CREATE INDEX … ON event (json_extract(data, '$.orca_task_id'))`.
- **Shape của từng type** được kiểm trong code (`domain/event-data.ts`) trước khi ghi. Event sai shape là lỗi của use case: lệnh dừng và không ghi gì.

## Quy tắc: md hay SQLite

- **CLI cần đọc để quyết định → SQLite.**
- **Người hoặc agent cần đọc để hiểu → md.**
- **Một sự thật chỉ nằm ở một nơi.** CLI không parse md để ra quyết định. Những gì CLI cần đều đến qua flag (ví dụ `team submit --verdict`) và nằm trong SQLite.

| Dữ liệu | Nơi lưu | Lý do |
|---|---|---|
| Spec, ticket (`NN-slug.md`) | md | Văn bản để PO duyệt và worker đọc, do Matt skills tạo ra |
| Nội dung report (đã làm gì, bằng chứng) | md | Văn xuôi để reviewer và Orchestrator đọc |
| Verdict, commit, report_path | SQLite | CLI dùng để chọn lệnh tiếp theo |
| Gate: mở, đóng, câu trả lời của PO | SQLite | CLI dùng để chặn hoặc cho đi tiếp |
| Lý do đằng sau quyết định của PO (`decisions.md`) | md | Văn xuôi. Event gate chỉ lưu câu trả lời ngắn |
| Ticket nào, round mấy, giao cho ai, catalog nào | SQLite | Trạng thái, trước nằm trong `run.json` |
| `handoff.md` | md, ngắn | Trạng thái đã có ở `team status`. Handoff chỉ còn ghi chú tự do cho session sau |
| `retro.md` | md | Bản tóm tắt cho người đọc. Số liệu thì lấy bằng SQL |
| Retro finding | SQLite | `team retro list` đếm vấn đề lặp lại theo `key` |
| Glossary, ADR | md, commit vào git | Tài liệu lâu dài của dự án |
| Status Task, worker còn chạy không | Orca | Không lưu ở đâu khác |

CLI cũ parse verdict từ report (`report/verdict.ts`), nên khi report viết sai format thì lệnh bị refuse. Quy tắc trên loại bỏ loại lỗi này.

## Một bảng `event`

| Cột | Kiểu | Ý nghĩa |
|---|---|---|
| `seq` | INTEGER PK AUTOINCREMENT | Thứ tự. Có thể có khoảng trống, ví dụ khi một lần ghi trùng `idem_key` bị bỏ qua |
| `feature` | TEXT | Feature của Run |
| `run_id` | TEXT | Id Run của Orca, `-` khi chưa có |
| `type` | TEXT | Một trong các type ở dưới |
| `v` | INTEGER | Version của shape `data` theo type |
| `actor` | TEXT | `orchestrator`, `worker` hoặc `po` |
| `idem_key` | TEXT UNIQUE | Key của bước được ghi. Ghi lại cùng key thì trả lại dòng cũ, không tạo dòng mới |
| `data` | TEXT (JSON) | Trường theo type |
| `trace_id` | TEXT | Nối sang telemetry |
| `at` | TEXT (ISO) | Thời điểm ghi |

Mỗi bước trong chu trình là một type:

| type | Ghi bởi | data | idem_key |
|---|---|---|---|
| `run.started` | `team init` | `objective, branch, worktree, base` | `run:<feature>` |
| `tickets.planned` | `team gate resolve gate1 --approve` | `tickets[]: {no, slug, path, blocked_by}`, lấy từ các flag `--ticket`; `path` tính từ main checkout, tuyệt đối nếu file nằm ngoài | `tickets:<feature>:<seq của gate.opened được trả lời>` |
| `gate.opened` | `team gate open` | `gate, material` | — |
| `gate.resolved` | `team gate resolve` | `gate, answer, approved` | — |
| `task.dispatched` | `team dispatch`, `team retry` | `ticket, role, round, attempt, orca_task_id, dispatch_id, catalog, workspace`, và khi có: `agent`, `model` (thứ worker được khởi chạy, cho telemetry; event cũ không có), `tier` (không có khi dùng `--catalog`), `fallback: true` (tier của role rỗng), `retry_reason`, `start_commit` (commit của branch feature, đọc trước khi tạo worktree mới của ticket), `follow_up_of` (Dispatch có session nhận bước này; không có khi là worker mới), `note` (quyết định của Orchestrator từ `--note`; spec của mọi lần dispatch sau trên ticket đều có, kể cả của reviewer) | `task:<feature>:<ticket>:<role>:<round>:<attempt>` |
| `report.submitted` | worker: `team submit` | `ticket, role, round, orca_task_id, verdict, report_path` (đường dẫn tuyệt đối), và khi có: `commit` (id đầy đủ) | `report:<orca_task_id>` |
| `ticket.integrated` | lệnh ghi nào làm ticket đạt (thường là `team submit`), hoặc `team integrate` | `ticket, commit` (đầu branch của feature đã chứa ticket), `head` (commit đã pass của ticket, được merge) | `integrate:<feature>:<ticket>:<số lần đã ghi trước đó>` |
| `tracker.synced` | `team tracker done`, `team tracker link` (Run đang mở hoặc đã close) | `op` (`create:<ticket>`, `status:<ticket>:<status>`, `comment:<seq>` với `seq` của `report.submitted`, `worklog:<ticket>:<lần integrate>`, `link:<ticket>`), và khi có: `task_id` (task Jizen của ticket; lấy cái ghi sau cùng), `hours` (số, giờ công của op work log). Đổi sang task khác thì status đã ghi của ticket hết hiệu lực | `tracker:<feature>:<op>`; op được ghi lại (sau khi đổi link) thì thêm `:<số lần đã ghi trước đó>` |
| `policy.overridden` | `--override --because` | `policy, because, command` | — |
| `retro.finding` | `team retro add` (Run đang mở hoặc đã close) | `scope` (`team` hoặc `project`), `key, problem, evidence, proposal` | `retro:<feature>:<JSON của data>`: ghi lại y hệt thì không tính thêm |
| `feedback.received` | `team retro add --scope team` từ project khác team repo, ghi vào store của team repo (`$AGENT_TEAM_HOME`), feature `@inbox` (không phải slug, nên không Run nào trùng tên), run `-` | `key, problem, evidence, proposal, source: {project, feature, run_id}` | `feedback:<JSON của data>` |
| `feedback.triaged` | `team inbox triage` (store của team repo, feature `@inbox`) | `key`, và `feature` hoặc `because` (decline) | — |
| `run.closed` | `team close` | `merged` (luôn `false`: PO merge vào base), `branch, commit` (đầu branch của feature sau khi close, id đầy đủ), `worktree_removed` | `close:<feature>` |

## Chu trình đọc gì

| Câu hỏi của CLI | Trả lời từ |
|---|---|
| Feature này có Run chưa | `run.started` |
| Ticket nào còn lại, cái nào bị chặn | `tickets.planned` mới nhất trừ đi các ticket đã đạt ([lifecycle.md](lifecycle.md)) |
| Ticket đang ở round mấy | `round` bắt đầu từ 1, do `team dispatch` ghi vào `task.dispatched`, và tăng 1 khi một check báo `changes requested` |
| Reviewer cần đọc report nào | `report_path` của `report.submitted` gần nhất từ builder |
| Lần trước dùng catalog nào | `task.dispatched` trước đó |
| Worker chạy ở worktree nào | `workspace` của `task.dispatched` gần nhất của ticket; chưa có thì worktree rảnh của ticket trước (đã pass và merge, sạch, không Task đang chạy), fast-forward lên branch feature; không có thì tạo worktree mới từ branch của feature |
| Review từ commit nào | `start_commit` của ticket; ticket chưa dispatch thì branch của feature; CLI cũ đã dispatch mà không ghi thì spec nói rõ là không biết |
| Còn worker đang chạy không | Orca |
| Còn nợ tracker lệnh ghi nào | các event trên trừ đi `tracker.synced`, theo `tracker:` trong config |
| Ticket đã đạt đã vào branch của feature chưa | `ticket.integrated`; report mới của builder làm nó hết hiệu lực |
| Merge được không, có conflict không | Git: commit đã pass của ticket (trong `report.submitted`) so với branch trong `run.started` (`merge-tree`) |

State hiện tại được tính khi đọc: `fold(events)` trong `domain/state.ts`. Một Run chỉ có vài chục event, nên không cần bảng projection.

## Vận hành

- **Vị trí:** `<main checkout>/.team/team.db` (main checkout là thư mục cha của `git rev-parse --git-common-dir`). Mọi worktree dùng chung một DB, git loại `.team/` qua `.git/info/exclude`.
- **Append-only:** trigger chặn `UPDATE` và `DELETE`.
- **Đồng thời:** WAL, `busy_timeout = 10000`, chỉ bước ghi event nằm trong một `BEGIN IMMEDIATE` ngắn. Đọc, quyết định và chạy effect không giữ lock, nên `submit` không bao giờ chờ một `dispatch`. Bước đã được lệnh khác ghi trước (trùng `idem_key`) thì lệnh báo lại và exit 0.
- **Đổi shape của một type:** thêm field bắt buộc hoặc đổi nghĩa thì tăng `v` và thêm upcaster vào `domain/upcast.ts`; thêm field tùy chọn thì giữ `v`, mọi nơi đọc phải xử lý khi thiếu. Dòng cũ vẫn đọc được mãi.
- **Thêm bảng:** chỉ khi một lệnh thật cần truy vấn mà `fold` không đáp ứng. Bảng thêm vào là projection, rebuild được từ `event`.
- **Sandbox của worker:** nếu không ghi được vào `<main checkout>/.team`, worker báo qua Orca (`worker_done`), và lệnh của Orchestrator ghi event thay.

Ví dụ truy vấn:

```sql
-- dòng thời gian của một feature
SELECT seq, type, json_extract(data, '$.role') AS role, json_extract(data, '$.verdict') AS verdict
FROM event WHERE feature = 'x' ORDER BY seq;

-- policy nào bị vượt nhiều nhất
SELECT json_extract(data, '$.policy') AS policy, count(*) FROM event
WHERE type = 'policy.overridden' GROUP BY 1 ORDER BY 2 DESC;
```
